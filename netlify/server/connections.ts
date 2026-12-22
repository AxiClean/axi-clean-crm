import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { and, eq, inArray, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { businessEntries, connections, contacts, taskFields, tasks } from '../../db/schema.js';
import { createReadReceipt } from './email-receipts.js';

type User = { id: string; email: string };
type Provider = 'gmail' | 'bank';
type Connection = typeof connections.$inferSelect;
type Body = Record<string, unknown>;
type Session = { expires: number; state?: string; verifier?: string; linkToken?: string };
class ProviderError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const scopes = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
const credentials = (provider: Provider) => provider === 'bank' ? [process.env.PLAID_CLIENT_ID, process.env.PLAID_SECRET] : [process.env.GMAIL_CLIENT_ID, process.env.GMAIL_CLIENT_SECRET];
const sandbox = () => process.env.PLAID_ENV === 'sandbox';
const eligibleBankEmails = () => (process.env.PLAID_ALLOWED_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
const eligible = (user: User) => eligibleBankEmails().includes(user.email.toLowerCase());
const json = (value: unknown, status = 200, cookie?: string) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
const connectionScope = (owner: string, provider: string) => and(eq(connections.owner, owner), eq(connections.provider, provider));
const requestProvider = (url: string, options?: RequestInit) => fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });

function key(provider: Provider) {
  return Uint8Array.from(createHash('sha256').update(`axi-clean:connection:${provider}:v1\0${credentials(provider)[1] ?? ''}`).digest());
}

function seal(provider: Provider, scope: string, value: string) {
  const iv = Uint8Array.from(randomBytes(12));
  const cipher = createCipheriv('aes-256-gcm', key(provider), iv);
  cipher.setAAD(new TextEncoder().encode(scope));
  const parts = [cipher.update(value, 'utf8'), cipher.final()].map((part) => Uint8Array.from(part));
  return Buffer.concat([iv, Uint8Array.from(cipher.getAuthTag()), ...parts]).toString('base64url');
}

function unseal(provider: Provider, scope: string, value: string) {
  const bytes = Uint8Array.from(Buffer.from(value, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', key(provider), bytes.subarray(0, 12));
  cipher.setAAD(new TextEncoder().encode(scope));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([Uint8Array.from(cipher.update(bytes.subarray(28))), Uint8Array.from(cipher.final())]).toString('utf8');
}

const cookieName = (provider: Provider) => `__Host-axi-${provider}`;
const cookie = (provider: Provider, value: string, age = 0) => `${cookieName(provider)}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const sessionCookie = (provider: Provider, owner: string, fields: Omit<Session, 'expires'>, age: number) => cookie(provider, seal(provider, `session:${owner}`, JSON.stringify({ ...fields, expires: Date.now() + age * 1000 })), age);

function session(request: Request, provider: Provider, owner: string): Session {
  const prefix = `${cookieName(provider)}=`;
  const value = request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
  try {
    const data = JSON.parse(unseal(provider, `session:${owner}`, value ?? ''));
    if (data.expires > Date.now()) return data;
  } catch {}
  throw new ProviderError('This connection session expired. Start again.');
}

function storedCredential(row: Connection, provider: Provider) {
  try { return unseal(provider, `credential:${row.owner}`, row.credential); }
  catch { throw new ProviderError('This connection can no longer be opened. Disconnect and reconnect it.', 409); }
}

function redirect(location: string, sessionHeader: string) {
  return new Response(null, { status: 303, headers: { Location: location, 'Set-Cookie': sessionHeader, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

async function plaid(endpoint: string, body: Body) {
  const [id, secret] = credentials('bank');
  const host = sandbox() ? 'https://sandbox.plaid.com' : 'https://production.plaid.com';
  const response = await requestProvider(`${host}/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PLAID-CLIENT-ID': id!, 'PLAID-SECRET': secret! }, body: JSON.stringify(body) });
  const result = await response.json();
  if (response.ok || endpoint === 'item/remove' && result.error_code === 'ITEM_NOT_FOUND') return result;
  if (result.error_code === 'ITEM_LOGIN_REQUIRED') throw new ProviderError('The bank needs a new sign-in. Disconnect and reconnect it.', 409);
  if (result.error_code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION') throw new ProviderError('Bank activity changed during the sync. Try again.', 409);
  throw new ProviderError('The bank provider could not complete the request. Try again shortly.', 502);
}

const bankProviders = () => or(eq(connections.provider, 'bank'), like(connections.provider, 'bank:%'));
const bankRows = (owner: string) => db.select().from(connections).where(and(eq(connections.owner, owner), bankProviders())).orderBy(connections.provider);

function bankStatus(rows: Connection[], available = true) {
  return { available, sandbox: sandbox(), banks: rows.map(({ provider, label, syncedAt, syncEmail }) => ({ id: provider, label, syncedAt, automatic: Boolean(syncEmail) })) };
}

async function syncBank(owner: string, row: Connection, email?: string) {
  const accessToken = storedCredential(row, 'bank');
  const scope = connectionScope(owner, row.provider);
  const legacy = row.provider === 'bank';
  if (email) await db.update(connections).set({ syncEmail: email.toLowerCase() }).where(and(scope, eq(connections.credential, row.credential)));
  let cursor = row.cursor ?? '';
  let hasMore = true;
  const started = Date.now();
  const changes = new Map<string, typeof businessEntries.$inferInsert | null>();
  for (let page = 0; page < 15 && hasMore; page++) {
    if (Date.now() - started > 15_000) throw new ProviderError('Bank sync took too long. Try again shortly.', 503);
    const result = await plaid('transactions/sync', { access_token: accessToken, cursor, count: 500 });
    if (result.transactions_update_status === 'NOT_READY') return;
    for (const item of [...result.added, ...result.modified]) {
      const amount = Math.round(item.amount * 100);
      const sourceId = legacy ? item.transaction_id : `${row.provider}:${item.transaction_id}`;
      if (item.pending || item.iso_currency_code !== 'USD' || !Number.isInteger(amount) || !amount || Math.abs(amount) > 2147483647) changes.set(sourceId, null);
      else changes.set(sourceId, { owner, sourceId, bankProvider: legacy ? null : row.provider, date: item.date, amount, kind: 'unreviewed', description: String(item.merchant_name || item.name || 'Bank transaction').slice(0, 180) });
    }
    for (const item of result.removed) changes.set(legacy ? item.transaction_id : `${row.provider}:${item.transaction_id}`, null);
    cursor = result.next_cursor;
    hasMore = result.has_more;
  }
  if (hasMore) throw new ProviderError('The bank returned too much history to sync in one request.', 422);
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(connections).where(scope).for('update');
    if (!current || current.cursor !== row.cursor || current.credential !== row.credential) throw new ProviderError('The bank connection changed. Try again.', 409);
    const removed = [...changes].filter(([, value]) => !value).map(([id]) => id);
    const updated = [...changes.values()].filter((value): value is typeof businessEntries.$inferInsert => value !== null);
    for (let offset = 0; offset < removed.length; offset += 500) await tx.delete(businessEntries).where(and(eq(businessEntries.owner, owner), inArray(businessEntries.sourceId, removed.slice(offset, offset + 500))));
    for (let offset = 0; offset < updated.length; offset += 500) {
      await tx.insert(businessEntries).values(updated.slice(offset, offset + 500)).onConflictDoUpdate({ target: [businessEntries.owner, businessEntries.sourceId], set: {
        date: sql`excluded.date`, description: sql`excluded.description`, amount: sql`excluded.amount`, kind: sql`case when ${businessEntries.kind} <> 'excluded' and (${businessEntries.amount} <> excluded.amount or ${businessEntries.date} <> excluded.date) then 'unreviewed' else ${businessEntries.kind} end`,
      } });
    }
    await tx.update(connections).set({ cursor, syncedAt: new Date() }).where(scope);
  });
}

export async function refreshConnectedBanks() {
  const emails = eligibleBankEmails();
  if (!emails.length || !credentials('bank').every(Boolean)) return;
  const due = await db.select().from(connections).where(and(bankProviders(), inArray(connections.syncEmail, emails),
    or(isNull(connections.syncAttemptedAt), sql`${connections.syncAttemptedAt} < now() - interval '30 minutes'`)))
    .orderBy(sql`${connections.syncAttemptedAt} asc nulls first`, connections.owner, connections.provider).limit(6);
  await Promise.allSettled(due.map(async (row) => {
    const [claimed] = await db.update(connections).set({ syncAttemptedAt: new Date() }).where(and(connectionScope(row.owner, row.provider),
      eq(connections.credential, row.credential), or(isNull(connections.syncAttemptedAt), sql`${connections.syncAttemptedAt} < now() - interval '30 minutes'`))).returning({ provider: connections.provider });
    if (claimed) await syncBank(row.owner, row);
  }));
}

async function bank(request: Request, user: User, action: string, url: URL, body: Body) {
  const owner = user.id;
  if (action === 'link') {
    if ((await bankRows(owner)).length >= 10) throw new ProviderError('This workspace supports up to 10 bank connections.');
    const { link_token: linkToken } = await plaid('link/token/create', { user: { client_user_id: owner }, client_name: 'Axi Clean CRM', products: ['transactions'], country_codes: ['US'], language: 'en', redirect_uri: `${url.origin}/`, transactions: { days_requested: 365 } });
    return json({ linkToken }, 200, sessionCookie('bank', owner, { linkToken }, 1800));
  }
  if (action === 'resume') return json({ linkToken: session(request, 'bank', owner).linkToken });
  if (action === 'connect') {
    session(request, 'bank', owner);
    if (typeof body.publicToken !== 'string' || !/^public-(sandbox|development|production)-[\da-f-]{36}$/i.test(body.publicToken)) throw new ProviderError('Bank Link returned an invalid connection.');
    const { access_token: accessToken, item_id: itemId } = await plaid('item/public_token/exchange', { public_token: body.publicToken });
    if (typeof itemId !== 'string' || !/^[\w-]{1,100}$/.test(itemId)) throw new ProviderError('Plaid returned an invalid bank connection.', 502);
    const label = typeof body.institution === 'string' ? body.institution.trim().slice(0, 100) || 'Plaid' : 'Plaid';
    const provider = `bank:${itemId}`;
    await db.insert(connections).values({ owner, provider, label, syncEmail: user.email.toLowerCase(), credential: seal('bank', `credential:${owner}`, accessToken) }).onConflictDoNothing();
    return json({ ...bankStatus(await bankRows(owner)), connectedId: provider }, 200, cookie('bank', ''));
  }
  const rows = await bankRows(owner);
  const row = rows.find(({ provider }) => provider === body.id);
  if (!row) throw new ProviderError('Connect a bank first.', 409);
  if (action === 'sync') { await syncBank(owner, row, user.email); return json(bankStatus(await bankRows(owner))); }
  if (body.confirm !== true) throw new ProviderError('Confirm removal of imported bank transactions.');
  await db.transaction(async (tx) => {
    const scope = connectionScope(owner, row.provider);
    const [current] = await tx.select().from(connections).where(scope).for('update');
    if (!current || current.credential !== row.credential) throw new ProviderError('The connection changed. Try again.', 409);
    let accessToken: string | undefined;
    try { accessToken = storedCredential(current, 'bank'); } catch {}
    if (accessToken) await plaid('item/remove', { access_token: accessToken });
    await tx.delete(businessEntries).where(and(eq(businessEntries.owner, owner), isNotNull(businessEntries.sourceId), row.provider === 'bank' ? isNull(businessEntries.bankProvider) : eq(businessEntries.bankProvider, row.provider)));
    await tx.delete(connections).where(scope);
  });
  return json(bankStatus(await bankRows(owner)));
}

async function googleToken(params: Record<string, string>) {
  const [id, secret] = credentials('gmail');
  const result = await requestProvider('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ ...params, client_id: id!, client_secret: secret! }) });
  if (!result.ok) throw new ProviderError(result.status === 400 ? 'Google authorization expired or was revoked. Reconnect Gmail.' : 'Google authorization is temporarily unavailable.', result.status === 400 ? 409 : 502);
  return result.json();
}

async function gmailRequest(path: string, token: string, body?: Body) {
  const result = await requestProvider(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (path === 'messages/send' && result.status >= 500) throw new ProviderError('Gmail did not confirm the send. Check Sent in Gmail before trying again.', 502);
  if (!result.ok) throw new ProviderError(result.status === 404 ? 'That message is no longer available.' : 'Gmail could not complete the request. Check permissions or reconnect your mailbox.', result.status === 404 ? 404 : 502);
  return result.json();
}

type MailPart = { filename?: string; mimeType?: string; parts?: MailPart[]; body?: { data?: string }; headers?: { name: string; value: string }[] };
type GmailMessage = { id: string; payload?: MailPart; snippet?: string };
function summarize(message: GmailMessage) {
  const get = (name: string) => message.payload?.headers?.find((header) => header.name.toLowerCase() === name)?.value ?? '';
  return { id: message.id, from: get('from'), to: get('to'), subject: get('subject'), snippet: message.snippet ?? '' };
}

function plainText(part?: MailPart): string {
  if (!part || part.filename) return '';
  if (part.mimeType === 'text/plain' && typeof part.body?.data === 'string') return Buffer.from(part.body.data.slice(0, 80000), 'base64url').toString('utf8');
  return (part.parts ?? []).map(plainText).filter(Boolean).join('\n').slice(0, 60000);
}

async function gmail(request: Request, owner: string, action: string, url: URL, body: Body, row?: Connection) {
  const callback = `${url.origin}/api/gmail/callback`;
  if (action === 'start') {
    if (request.headers.get('sec-fetch-site') === 'cross-site') throw new ProviderError('Start the connection from Messages.', 403);
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const params = new URLSearchParams({ client_id: credentials('gmail')[0]!, redirect_uri: callback, response_type: 'code', scope: scopes.join(' '), access_type: 'offline', prompt: 'consent select_account', state, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, sessionCookie('gmail', owner, { state, verifier }, 600));
  }
  if (action === 'callback') {
    try {
      const { state, verifier } = session(request, 'gmail', owner);
      const code = url.searchParams.get('code');
      if (!code || !state || !verifier || state !== url.searchParams.get('state')) throw new ProviderError('Invalid Gmail callback.');
      const result = await googleToken({ code, code_verifier: verifier, redirect_uri: callback, grant_type: 'authorization_code' });
      if (!result.refresh_token || !scopes.every((scope) => result.scope?.split(' ').includes(scope))) throw new ProviderError('Gmail did not grant both permissions.');
      const { emailAddress } = await gmailRequest('profile', result.access_token);
      if (typeof emailAddress !== 'string' || !/^[^\s@<>]+@[^\s@<>]+$/.test(emailAddress)) throw new ProviderError('Google did not return a mailbox address.');
      const values = { label: emailAddress, credential: seal('gmail', `credential:${owner}`, result.refresh_token) };
      await db.insert(connections).values({ owner, provider: 'gmail', ...values }).onConflictDoUpdate({ target: [connections.owner, connections.provider], set: values });
      return redirect('/#/messages', cookie('gmail', ''));
    } catch { return redirect('/?gmail=failed#/messages', cookie('gmail', '')); }
  }
  if (!row) throw new ProviderError('Connect Gmail first.', 409);
  if (action === 'disconnect') {
    let token: string | undefined;
    try { token = storedCredential(row, 'gmail'); } catch {}
    if (token) {
      const response = await requestProvider('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token }) });
      if (!response.ok && response.status !== 400) throw new ProviderError('Google could not revoke access. Try again shortly.', 502);
    }
    await db.delete(connections).where(and(connectionScope(owner, 'gmail'), eq(connections.credential, row.credential)));
    return json({ available: true, label: null });
  }
  const refresh = () => googleToken({ refresh_token: storedCredential(row, 'gmail'), grant_type: 'refresh_token' });
  if (action === 'inbox') {
    const { access_token: accessToken } = await refresh();
    const params = new URLSearchParams({ labelIds: url.searchParams.get('folder') === 'sent' ? 'SENT' : 'INBOX', maxResults: '12' });
    const page = url.searchParams.get('page');
    if (page && page.length <= 300) params.set('pageToken', page);
    const result = await gmailRequest(`messages?${params}`, accessToken);
    const messages = await Promise.all((result.messages ?? []).map(async ({ id }: GmailMessage) => {
      try { return summarize(await gmailRequest(`messages/${encodeURIComponent(id)}?format=metadata`, accessToken)); }
      catch (error) { if (error instanceof ProviderError && error.status === 404) return null; throw error; }
    }));
    return json({ messages: messages.filter(Boolean), next: result.nextPageToken ?? null });
  }
  if (action === 'message') {
    const id = url.searchParams.get('id') ?? '';
    if (!/^[a-f\d]{8,64}$/i.test(id)) throw new ProviderError('Choose a valid message.');
    const { access_token: accessToken } = await refresh();
    const message = await gmailRequest(`messages/${id}?format=full`, accessToken);
    return json({ ...summarize(message), text: plainText(message.payload) });
  }
  const { subject, message, requestReadReceipt } = body;
  let { to } = body;
  let contactId: string | undefined;
  if (body.contactId !== undefined) {
    if (typeof body.contactId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(body.contactId)) throw new ProviderError('Choose a saved contact.');
    const [contact] = await db.select({ id: contacts.id, email: contacts.email }).from(contacts).where(and(eq(contacts.id, body.contactId), eq(contacts.owner, owner)));
    if (!contact) throw new ProviderError('That contact is not in this workspace.', 404);
    if (!contact.email || contact.email !== to) throw new ProviderError('The contact’s email address changed. Refresh the profile before sending.', 409);
    contactId = contact.id;
    to = contact.email;
  }
  if (typeof to !== 'string' || to.length > 254 || !/^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d](?:[a-z\d.-]*[a-z\d])?\.[a-z]{2,}$/i.test(to)) throw new ProviderError('Enter one valid recipient email.');
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 120 || /[\r\n]/.test(subject) || typeof message !== 'string' || !message.trim() || message.length > 10000) throw new ProviderError('Enter a subject and message within the length limits.');
  const receipt = contactId && requestReadReceipt === true ? createReadReceipt(url.origin) : null;
  const content = receipt ? `${message}\r\n\r\n---\r\nPlease confirm you’ve read this email using the link below. Opening the link alone does not send a confirmation.\r\n${receipt.link}` : message;
  const title = subject.trim();
  const encodedSubject = [...title.matchAll(/.{1,10}/gsu)].map(([chunk]) => `=?UTF-8?B?${Buffer.from(chunk).toString('base64')}?=`).join('\r\n ');
  const encodedBody = Buffer.from(content).toString('base64').match(/.{1,76}/g)?.join('\r\n');
  const raw = Buffer.from(`From: ${row.label}\r\nTo: ${to}\r\nSubject: ${encodedSubject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodedBody}`).toString('base64url');
  const { access_token: accessToken } = await refresh();
  try { await gmailRequest('messages/send', accessToken, { raw }); }
  catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('Gmail did not confirm the send. Check Sent in Gmail before trying again.', 502);
  }
  if (!contactId) return json({ sent: true });
  const completedAt = new Date();
  try {
    const [task] = await db.insert(tasks).values({
      owner, contactId, title: `Email sent: ${title}`, due: completedAt.toISOString().slice(0, 10), completedAt,
      ...(receipt ? { readReceiptHash: receipt.readReceiptHash, readReceiptExpiresAt: new Date(completedAt.getTime() + 90 * 86400000) } : {}),
    }).returning(taskFields);
    return json({ sent: true, task: task ?? null });
  } catch {
    console.error('CRM: Could not log sent contact email as a task.');
    return json({ sent: true, task: null });
  }
}

export async function handleConnection(request: Request, user: User, provider: Provider, action: string) {
  const reads = provider === 'gmail' ? ['status', 'start', 'callback', 'inbox', 'message'] : ['status'];
  const writes = provider === 'gmail' ? ['send', 'disconnect'] : ['link', 'resume', 'connect', 'sync', 'disconnect'];
  if (!reads.includes(action) && !writes.includes(action)) return json({ error: 'Not found.' }, 404);
  if (request.method !== (reads.includes(action) ? 'GET' : 'POST')) return json({ error: 'Method not allowed.' }, 405);
  const url = new URL(request.url);
  try {
    let body: Body = {};
    if (writes.includes(action)) {
      if (request.headers.get('origin') !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'Send a same-origin JSON request.' }, 415);
      const reader = request.body?.getReader();
      if (!reader) return json({ error: 'Invalid request.' }, 400);
      const decoder = new TextDecoder();
      let raw = '', length = 0;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        length += chunk.value.byteLength;
        if (length > 48000) { await reader.cancel(); return json({ error: 'This request is too large.' }, 413); }
        raw += decoder.decode(chunk.value, { stream: true });
      }
      try { body = JSON.parse(raw + decoder.decode()); } catch { return json({ error: 'Invalid request.' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Invalid request.' }, 400);
    }
    const available = credentials(provider).every(Boolean) && (provider !== 'bank' || eligible(user));
    if (provider === 'gmail' && !available) return action === 'status'
      ? json({ available: false, label: null })
      : json({ error: 'Gmail is not configured for this workspace.' }, 503);
    if (provider === 'bank' && action === 'status') return json(bankStatus(available ? await bankRows(user.id) : [], available));
    if (!available) return json({ error: 'This connection is not configured for this workspace.' }, 503);
    if (provider === 'bank') return await bank(request, user, action, url, body);
    const [row] = await db.select().from(connections).where(connectionScope(user.id, provider));
    if (action === 'status') return json({ available, label: row?.label ?? null });
    return await gmail(request, user.id, action, url, body, row);
  } catch (error) {
    if (error instanceof ProviderError) return json({ error: error.message }, error.status);
    console.error('CRM: Provider request failed.');
    return json({ error: 'The connection is temporarily unavailable. Try again shortly.' }, 503);
  }
}
