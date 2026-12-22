import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { contacts, emailCampaigns, smsCampaigns, smsConsents, smsDeliveries, smsOptOuts } from '../../db/schema.js';
import { campaignPhone, campaignTime } from '../../src/campaign-model.js';
import { InputError as InvalidBody, json, readObject } from './access.js';
import { getOrCreateSubscription } from './subscriptions.js';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const mailId = /^[a-z\d]{10}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const smtpEscape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const configuredOwner = (email: string) => Boolean(email) && email.trim().toLowerCase() === process.env.CAMPAIGN_OWNER_EMAIL?.trim().toLowerCase();
const twilioReady = () => /^AC[\da-f]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID ?? '') && Boolean(process.env.TWILIO_AUTH_TOKEN) && /^MG[\da-f]{32}$/i.test(process.env.TWILIO_MESSAGING_SERVICE_SID ?? '');
const mailchimpRegion = () => process.env.MAILCHIMP_API_KEY?.match(/-(us\d+)$/)?.[1];
const supportedRequest = (request: Request, url: URL) => request.headers.get('origin') === url.origin && /^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '');

class InputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function field(value: unknown, max: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > max) throw new InputError('Fill in all fields and check their length.');
  return text;
}

async function smsOverview(owner: string) {
  const optedIn = await db.select({ contactId: smsConsents.contactId, phone: smsConsents.phone, currentPhone: contacts.phone, blocked: smsOptOuts.blocked })
    .from(smsConsents).innerJoin(contacts, and(eq(contacts.owner, owner), eq(contacts.id, smsConsents.contactId)))
    .leftJoin(smsOptOuts, eq(smsOptOuts.phone, smsConsents.phone)).where(eq(smsConsents.owner, owner));
  const campaigns = await db.select({ id: smsCampaigns.id, name: smsCampaigns.name, dueAt: smsCampaigns.dueAt, canceled: smsCampaigns.canceled })
    .from(smsCampaigns).where(eq(smsCampaigns.owner, owner)).orderBy(desc(smsCampaigns.dueAt)).limit(40);
  const counts = campaigns.length ? await db.select({ campaignId: smsDeliveries.campaignId, state: smsDeliveries.state, count: sql<number>`count(*)::int` })
    .from(smsDeliveries).where(inArray(smsDeliveries.campaignId, campaigns.map(({ id }) => id))).groupBy(smsDeliveries.campaignId, smsDeliveries.state) : [];
  return json({ optedIn: optedIn.filter((row) => !row.blocked && campaignPhone(row.currentPhone) === row.phone).map(({ contactId }) => contactId),
    campaigns: campaigns.map((campaign) => ({ ...campaign, counts: counts.filter((count) => count.campaignId === campaign.id) })) });
}

async function smsWrite(owner: string, email: string, action: string, body: Record<string, unknown>) {
  if (action === 'consent') {
    const contactId = field(body.contactId, 36);
    if (!uuidPattern.test(contactId)) throw new InputError('Select a contact.');
    if (body.granted === false) {
      await db.delete(smsConsents).where(and(eq(smsConsents.owner, owner), eq(smsConsents.contactId, contactId)));
    } else {
      const [contact] = await db.select({ phone: contacts.phone }).from(contacts).where(and(eq(contacts.owner, owner), eq(contacts.id, contactId)));
      const phone = campaignPhone(contact?.phone);
      if (!phone || campaignPhone(body.phone) !== phone || body.granted !== true) throw new InputError('The contact’s number changed. Reload and verify their permission.');
      const [blocked] = await db.select().from(smsOptOuts).where(and(eq(smsOptOuts.phone, phone), eq(smsOptOuts.blocked, true)));
      if (blocked) throw new InputError('This number opted out. Only the recipient can remove the carrier opt-out.');
      const evidence = field(body.evidence, 300);
      await db.insert(smsConsents).values({ owner, contactId, phone, evidence }).onConflictDoUpdate({ target: [smsConsents.owner, smsConsents.contactId], set: { phone, evidence, recordedAt: new Date() } });
    }
    return json({ saved: true });
  }
  const id = field(body.id, 36);
  if (!uuidPattern.test(id)) throw new InputError('Invalid campaign.');
  if (action === 'cancel') {
    await db.transaction(async (tx) => {
      const [campaign] = await tx.update(smsCampaigns).set({ canceled: true }).where(and(eq(smsCampaigns.id, id), eq(smsCampaigns.owner, owner))).returning({ id: smsCampaigns.id });
      if (campaign) await tx.update(smsDeliveries).set({ state: 'skipped' }).where(and(eq(smsDeliveries.campaignId, id), eq(smsDeliveries.state, 'queued')));
    });
    return json({ saved: true });
  }
  const name = field(body.name, 100);
  const message = `${field(body.message, 450)}\nReply STOP to opt out.`;
  const dueAt = campaignTime(body.dueAt, 2);
  if (!dueAt) throw new InputError('Choose a send time at least two minutes from now.');
  if (!Array.isArray(body.contactIds) || !body.contactIds.length || body.contactIds.length > 50 || !body.contactIds.every((id) => typeof id === 'string' && uuidPattern.test(id))) {
    throw new InputError('Select between 1 and 50 opted-in contacts.');
  }
  const contactIds = [...new Set<string>(body.contactIds)];
  return db.transaction(async (tx) => {
    const audience = await tx.select({ contactId: contacts.id, contactPhone: contacts.phone, phone: smsConsents.phone, blocked: smsOptOuts.blocked })
      .from(smsConsents).innerJoin(contacts, and(eq(contacts.owner, owner), eq(contacts.id, smsConsents.contactId)))
      .leftJoin(smsOptOuts, eq(smsOptOuts.phone, smsConsents.phone))
      .where(and(eq(smsConsents.owner, owner), inArray(contacts.id, contactIds)));
    if (audience.length !== contactIds.length || audience.some((row) => row.blocked || campaignPhone(row.contactPhone) !== row.phone)) throw new InputError('One or more contacts no longer have consent for their current number. Reload the audience.');
    const recipients = [...new Map(audience.map((row) => [row.phone, row])).values()];
    const [campaign] = await tx.insert(smsCampaigns).values({ id, owner, operatorEmail: email, name, body: message, dueAt }).onConflictDoNothing().returning({ id: smsCampaigns.id });
    if (campaign) await tx.insert(smsDeliveries).values(recipients.map(({ phone, contactId }) => ({ campaignId: id, phone, contactId })));
    else {
      const [existing] = await tx.select({ id: smsCampaigns.id }).from(smsCampaigns).where(and(eq(smsCampaigns.id, id), eq(smsCampaigns.owner, owner)));
      if (!existing) throw new InputError('Use a new campaign ID.');
    }
    return json({ saved: true });
  });
}

async function mailchimpRequest(path: string, method = 'GET', body?: object) {
  const response = await fetch(`https://${mailchimpRegion()}.api.mailchimp.com/3.0/${path}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(7000),
    headers: { Authorization: `Basic ${Buffer.from(`crm:${process.env.MAILCHIMP_API_KEY}`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new InputError('Mailchimp did not accept the request. Check your sender, audience, and scheduling plan in Mailchimp.', 502);
  return response.status === 204 || method === 'DELETE' ? null : response.json();
}

async function mailchimpRoute(owner: string, action: string, body?: Record<string, unknown>) {
  const ownerScope = and(eq(emailCampaigns.owner, owner), eq(emailCampaigns.provider, 'mailchimp'));
  if (action === 'emails') return json({ campaigns: await db.select({ id: emailCampaigns.remoteId, name: emailCampaigns.subject, dueAt: emailCampaigns.dueAt }).from(emailCampaigns).where(ownerScope).orderBy(desc(emailCampaigns.createdAt)).limit(40) });
  if (action === 'audiences') {
    const { lists } = await mailchimpRequest('lists?count=100&fields=lists.id,lists.name,lists.stats.member_count');
    return json({ audiences: lists.map((list: { id: string; name: string; stats?: { member_count?: number } }) => ({ id: list.id, name: list.name, subscribers: list.stats?.member_count ?? 0 })) });
  }
  if (action === 'email-schedule') {
    const id = field(body?.id, 10);
    const dueAt = campaignTime(body?.dueAt, 20);
    if (!mailId.test(id) || !dueAt || dueAt.getUTCMinutes() % 15 || dueAt.getUTCSeconds() || dueAt.getUTCMilliseconds()) throw new InputError('Choose a 15-minute time slot at least 20 minutes from now.');
    const scope = and(ownerScope, eq(emailCampaigns.remoteId, id));
    const [draft] = await db.select({ dueAt: emailCampaigns.dueAt }).from(emailCampaigns).where(scope);
    if (!draft || draft.dueAt) throw new InputError('Choose a draft from this workspace.');
    const remote = await mailchimpRequest(`campaigns/${id}?fields=status,send_time`);
    if (remote.status === 'save') await mailchimpRequest(`campaigns/${id}/actions/schedule`, 'POST', { schedule_time: dueAt.toISOString() });
    else if (remote.status !== 'schedule' || !remote.send_time || !Number.isFinite(Date.parse(remote.send_time))) throw new InputError('The draft is no longer available for scheduling. Check its status in Mailchimp.');
    await db.update(emailCampaigns).set({ dueAt: remote.status === 'schedule' ? new Date(remote.send_time) : dueAt }).where(scope);
    return json({ scheduled: true });
  }
  const audience = field(body?.audience, 10);
  const from = field(body?.from, 100);
  const replyTo = field(body?.replyTo, 254);
  const subject = field(body?.subject, 150);
  const message = field(body?.message, 8000);
  if (!mailId.test(audience) || !emailPattern.test(replyTo)) throw new InputError('Choose a Mailchimp audience and enter a valid reply-to email.');
  const campaign = await mailchimpRequest('campaigns', 'POST', { type: 'regular', recipients: { list_id: audience }, settings: { title: subject, subject_line: subject, from_name: from, reply_to: replyTo } });
  if (!mailId.test(campaign?.id)) throw new InputError('Mailchimp did not return a campaign ID.', 502);
  try {
    await mailchimpRequest(`campaigns/${campaign.id}/content`, 'PUT', { html: `<html><body>${smtpEscape(message).split(/\r?\n/).map((line) => `<div>${line || '&nbsp;'}</div>`).join('')}<p><a href="*|UNSUB|*">Unsubscribe</a><br>*|LIST:ADDRESS|*</p></body></html>` });
    await db.insert(emailCampaigns).values({ owner, provider: 'mailchimp', remoteId: campaign.id, subject });
  } catch (error) {
    await mailchimpRequest(`campaigns/${campaign.id}`, 'DELETE').catch(() => {});
    throw error;
  }
  return json({ id: campaign.id });
}

export async function handleCampaign(request: Request, url: URL, actor: { id: string; email: string }, action: string) {
  const reads = ['status', 'texts', 'audiences', 'emails'];
  const writes = ['consent', 'schedule', 'cancel', 'email-draft', 'email-schedule'];
  if (!reads.includes(action) && !writes.includes(action)) return json({ error: 'Not found.' }, 404);
  if (request.method !== (reads.includes(action) ? 'GET' : 'POST')) return json({ error: 'Method not allowed.' }, 405);
  const enabled = configuredOwner(actor.email);
  if (action === 'status') return json({ sms: enabled && twilioReady(), email: enabled && Boolean(mailchimpRegion()) });
  if (!enabled) return json({ error: 'Campaigns are not connected for this workspace.' }, 403);
  const emailAction = ['audiences', 'emails'].includes(action) || action.startsWith('email-');
  if (emailAction ? !mailchimpRegion() : !twilioReady()) return json({ error: 'This campaign provider is not configured.' }, 503);
  try {
    if (action === 'texts') return await smsOverview(actor.id);
    if (reads.includes(action)) return await mailchimpRoute(actor.id, action);
    if (!supportedRequest(request, url)) return json({ error: 'Send a same-origin JSON request.' }, 415);
    if (!['cancel', 'consent'].includes(action) && (await getOrCreateSubscription(actor.id)).isExpired) return json({ error: 'An active trial or subscription is required to schedule campaigns.' }, 402);
    const body = await readObject(request, 32000);
    return await (emailAction ? mailchimpRoute(actor.id, action, body) : smsWrite(actor.id, actor.email, action, body));
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, error.status);
    if (error instanceof InvalidBody) return json({ error: error.message }, 400);
    return json({ error: 'The campaign request could not be completed. Check the campaign list before retrying.' }, 503);
  }
}

export async function twilioOptOut(request: Request, url: URL, siteUrl?: string) {
  if (request.method !== 'POST' || !twilioReady() || !siteUrl || url.search || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return new Response(null, { status: 403 });
  const raw = await request.text();
  if (raw.length > 16000) return new Response(null, { status: 413 });
  const params = new URLSearchParams(raw);
  const signature = request.headers.get('x-twilio-signature') ?? '';
  const keys = [...new Set(params.keys())].sort();
  if (keys.length !== [...params.keys()].length || !/^[\w+/]{27}=$/.test(signature)) return new Response(null, { status: 403 });
  const input = new URL('/api/twilio/opt-out', siteUrl).href + keys.map((key) => key + params.get(key)).join('');
  const expected = createHmac('sha1', process.env.TWILIO_AUTH_TOKEN!).update(input).digest('base64');
  if (!timingSafeEqual(new TextEncoder().encode(expected), new TextEncoder().encode(signature)) || params.get('AccountSid') !== process.env.TWILIO_ACCOUNT_SID || params.get('MessagingServiceSid') !== process.env.TWILIO_MESSAGING_SERVICE_SID) return new Response(null, { status: 403 });
  const phone = campaignPhone(params.get('From'));
  const type = params.get('OptOutType');
  if (phone && type === 'STOP') {
    await db.transaction(async (tx) => {
      await tx.insert(smsOptOuts).values({ phone, blocked: true }).onConflictDoUpdate({ target: smsOptOuts.phone, set: { blocked: true } });
      await tx.delete(smsConsents).where(eq(smsConsents.phone, phone));
    });
  }
  if (phone && type === 'START') await db.update(smsOptOuts).set({ blocked: false }).where(eq(smsOptOuts.phone, phone));
  return new Response('<Response/>', { headers: { 'Content-Type': 'text/xml' } });
}

export async function sendDueTexts() {
  if (!twilioReady()) return;
  const now = new Date();
  await db.update(smsDeliveries).set({ state: 'unknown' }).where(and(eq(smsDeliveries.state, 'sending'), lt(smsDeliveries.claimedAt, new Date(now.getTime() - 900_000))));
  const due = await db.select({ delivery: smsDeliveries, campaign: smsCampaigns }).from(smsDeliveries).innerJoin(smsCampaigns, eq(smsDeliveries.campaignId, smsCampaigns.id))
    .where(and(eq(smsDeliveries.state, 'queued'), eq(smsCampaigns.canceled, false), lte(smsCampaigns.dueAt, now))).orderBy(asc(smsCampaigns.dueAt)).limit(8);
  await Promise.allSettled(due.map(async ({ delivery, campaign }) => {
    const setState = (state: 'submitted' | 'failed' | 'unknown' | 'skipped') => db.update(smsDeliveries).set({ state }).where(and(eq(smsDeliveries.id, delivery.id), eq(smsDeliveries.state, 'sending')));
    const [claimed] = await db.update(smsDeliveries).set({ state: 'sending', claimedAt: now }).where(and(eq(smsDeliveries.id, delivery.id), eq(smsDeliveries.state, 'queued'))).returning({ id: smsDeliveries.id });
    if (!claimed) return;
    if (!configuredOwner(campaign.operatorEmail) || !delivery.contactId || (await getOrCreateSubscription(campaign.owner)).isExpired) { await setState('skipped'); return; }
    const [consent] = await db.select({ phone: contacts.phone, blocked: smsOptOuts.blocked, canceled: smsCampaigns.canceled }).from(smsConsents)
      .innerJoin(contacts, and(eq(contacts.owner, campaign.owner), eq(contacts.id, smsConsents.contactId)))
      .innerJoin(smsCampaigns, and(eq(smsCampaigns.id, campaign.id), eq(smsCampaigns.owner, campaign.owner)))
      .leftJoin(smsOptOuts, eq(smsOptOuts.phone, smsConsents.phone))
      .where(and(eq(smsConsents.owner, campaign.owner), eq(smsConsents.contactId, delivery.contactId), eq(smsConsents.phone, delivery.phone)));
    if (!consent || consent.blocked || consent.canceled || campaignPhone(consent.phone) !== delivery.phone) { await setState('skipped'); return; }
    let state: 'submitted' | 'failed' | 'unknown' = 'unknown';
    try {
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
        headers: { Authorization: `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: delivery.phone, MessagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID!, Body: campaign.body }),
      });
      if (response.ok) state = 'submitted';
      else if (response.status >= 400 && response.status < 500) state = 'failed';
    } catch {}
    await setState(state);
  }));
}
