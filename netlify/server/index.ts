import { getIdentityConfig } from '@netlify/identity';
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/server';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { activities, bids, businessEntries, clientBuildings, clientMonths, clients, contacts, dashboardPreferences, inventoryItems, locationExpenses, stages, supplies, taskFields, tasks } from '../../db/schema.js';
import { activityKinds, bidPeriods, bidStatuses, dashboardWidgets, defaultStages, maxBidLocations, maxClientLocations, maxMoneyCents, maxStock, operationsLocations, reorderQuantity } from '../../src/model.js';
import { allowed, resourceSections } from '../../src/workspace-model.js';
import { forbidden, InputError, json, readObject, resolveAccess, teamRoute, type Access, type Actor } from './access.js';
import { operationData, operationsRoute, seedBuildings } from './operations.js';
import { importRoute } from './imports.js';
import { handleConnection } from './connections.js';
import { handleCampaign, twilioOptOut } from './campaigns.js';
import { emailReadReceipt } from './email-receipts.js';
import { lookupRoute } from './prospecting.js';
import { domainOf } from './prospecting-providers.js';
import { getOrCreateSubscription, subscriptionRoute } from './subscriptions.js';
import { canResearchBusiness, canStartPropertyResearch, newPropertyResearch, runContactResearch, visiblePropertyResearch } from './property-research.js';
import { linkedinProfile } from './decision-makers.js';
import { proposalData, proposalsRoute, proposalViewRoute } from './proposals.js';

export const config: Config = { path: '/api/*' };

type Payload = Record<string, unknown>;

function text(value: unknown, max = 140, required = false) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > max || (required && !result)) throw new InputError('Check the required fields and text lengths.');
  return result;
}

function contactDetails(payload: Payload) {
  const email = text(payload.email, 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Enter a valid email address.');
  return { email, phone: text(payload.phone, 50) };
}

const researchSubject = ({ company, address, website }: { company: string; address: string; website: string }) => ({ company, address, website });

function choice(value: unknown, options: string[]) {
  if (typeof value !== 'string' || !options.includes(value)) throw new InputError('Choose a valid option.');
  return value;
}

function integer(value: unknown, min = 0, max = 2147483647) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new InputError('Enter a valid number.');
  return value;
}

function parseLocations(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > maxClientLocations) {
    throw new InputError(`Enter between 1 and ${maxClientLocations} client locations.`);
  }
  return value.map((location) => {
    if (!location || typeof location !== 'object' || Array.isArray(location)) throw new InputError('Enter valid location details.');
    return {
      name: text(location.name, 140, true),
      revenue: integer(location.revenue),
      profit: integer(location.profit, -maxMoneyCents),
    };
  });
}

function parseBidLocations(value: unknown) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || !value.length || value.length > maxBidLocations) throw new InputError(`Enter between 1 and ${maxBidLocations} bid locations.`);
  return value.map((location) => {
    if (!location || typeof location !== 'object' || Array.isArray(location)) throw new InputError('Enter valid bid location details.');
    return { name: text(location.name, 140, true), amount: integer(location.amount) };
  });
}

function day(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError('Enter a valid date.');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value || value.startsWith('0000')) throw new InputError('Enter a valid date.');
  return value;
}

function uuid(value: unknown) {
  if (typeof value !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)) throw new InputError('Select a contact or record.');
  return value;
}

const pendingOrderFields = { id: locationExpenses.id, inventoryItemId: locationExpenses.inventoryItemId,
  orderedOn: locationExpenses.orderedOn, orderedQuantity: locationExpenses.orderedQuantity };

async function inventoryOrder(owner: string, moderator: boolean, payload: Payload, itemId: string | null) {
  const orderId = uuid(payload.orderId);
  const purchase = itemId === null ? { itemId: uuid(payload.inventoryItemId), orderedOn: day(payload.orderedOn),
    orderedQuantity: integer(payload.orderedQuantity, 1, maxStock), amount: integer(payload.amount, 1) } : null;
  const notFound = (record: string) => json({ error: `${record} not found.` }, 404);
  return db.transaction(async (transaction) => {
    const inventoryId = purchase?.itemId ?? itemId!;
    const [item] = await transaction.select().from(inventoryItems).where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.owner, owner))).for('update');
    if (!item) return notFound('Inventory item');
    const scope = and(eq(locationExpenses.id, orderId), eq(locationExpenses.inventoryItemId, item.id), eq(locationExpenses.owner, owner));
    const [existing] = await transaction.select().from(locationExpenses).where(scope).for('update');
    const result = (expense: typeof locationExpenses.$inferSelect, inventoryItem = item, status = 200) => {
      const { id, inventoryItemId, orderedOn, orderedQuantity, receivedAt } = expense;
      return json({ item: inventoryItem, order: receivedAt ? null : { id, inventoryItemId, orderedOn, orderedQuantity },
        ...(moderator && { expense }) }, status);
    };
    if (purchase) {
      if (existing) return result(existing);
      if (!reorderQuantity(item)) return json({ error: 'This item is no longer on the shopping list. Refresh your workspace.' }, 409);
      const [client] = await transaction.select({ id: clients.id }).from(clients).where(and(eq(clients.id, item.clientId), eq(clients.owner, owner)));
      if (!client) return notFound('Client account');
      const { orderedOn, orderedQuantity, amount } = purchase;
      const [expense] = await transaction.insert(locationExpenses).values({ id: orderId, owner, clientId: client.id,
        location: item.location, month: `${orderedOn.slice(0, 7)}-01`, category: 'Supplies', amount,
        inventoryItemId: item.id, orderItemName: item.name, orderedOn, orderedQuantity,
      }).onConflictDoNothing().returning();
      return expense ? result(expense, item, 201) : json({ error: 'An order is already recorded. Refresh your workspace to view it.' }, 409);
    }
    if (!existing?.orderedQuantity) return notFound('Order');
    if (existing.receivedAt) return result(existing);
    const quantity = item.quantity + existing.orderedQuantity;
    if (quantity > maxStock) throw new InputError('Receiving this order would exceed the stock limit. Check the quantity on hand.');
    const [restocked] = await transaction.update(inventoryItems).set({ quantity })
      .where(and(eq(inventoryItems.id, item.id), eq(inventoryItems.owner, owner))).returning();
    const [expense] = await transaction.update(locationExpenses).set({ receivedAt: new Date() }).where(scope).returning();
    return result(expense, restocked);
  });
}

const removable = { contacts, activities, bids, clients, clientMonths, inventoryItems, locationExpenses, supplies, businessEntries, tasks };
const maxPhotoBytes = 2 * 1024 * 1024;

function photoNamespace(context: Context) {
  return context.deploy.context === 'production' ? 'production' : 'preview';
}

function photoStore() { return getStore({ name: 'crm-profile-photos', consistency: 'strong' }); }

function photoKey(owner: string, id: string, version: string, namespace: string) {
  return `${namespace}/${encodeURIComponent(owner)}/${id}/${version}`;
}

async function discardPhoto(context: Context, owner: string, id: string, version: string) {
  try { await photoStore().delete(photoKey(owner, id, version, photoNamespace(context))); }
  catch { console.error('CRM: Profile photo cleanup failed.'); }
}

function photoType(bytes: Uint8Array) {
  const startsWith = (signature: number[], offset = 0) => signature.every((byte, index) => bytes[index + offset] === byte);
  if (startsWith([255, 216, 255])) return 'image/jpeg';
  if (startsWith([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8)) return 'image/webp';
  return null;
}

async function readPhoto(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return new ArrayBuffer(0);
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxPhotoBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const photo = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { photo.set(chunk, offset); offset += chunk.byteLength; }
  return photo.buffer;
}

async function verifiedActor(context: Context): Promise<Actor | null> {
  const token = context.cookies.get('nf_jwt');
  if (!token) return null;
  const identityUrl = getIdentityConfig()?.url;
  const endpoint = identityUrl
    ? new URL(`${identityUrl.replace(/\/$/, '')}/user`)
    : new URL('/.netlify/identity/user', context.site.url);
  if (endpoint.protocol === 'http:') endpoint.protocol = 'https:';
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(6000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Identity verification is unavailable.');
  const user = await response.json();
  return typeof user.id === 'string' && user.id && user.confirmed_at && typeof user.email === 'string'
    ? { id: user.id, email: user.email.trim().toLowerCase() } : null;
}

async function stageLabels(owner: string, database: Pick<typeof db, 'select'> = db) {
  const [row] = await database.select({ labels: stages.labels }).from(stages).where(eq(stages.owner, owner));
  return row?.labels ?? defaultStages;
}

const lockStages = (owner: string) => sql`select pg_advisory_xact_lock(hashtextextended(${owner}, 330821))`;
const sameLabels = (expected: unknown, current: string[]) => Array.isArray(expected)
  && expected.length === current.length && current.every((label, index) => label === expected[index]);
const stageConflict = () => json({ error: 'Relationship stages changed in another tab. Reload the workspace and try again.' }, 409);

async function workspace(access: Access) {
  const { owner, actor, moderator, permissions, buildingIds } = access;
  const subscription = await getOrCreateSubscription(owner);
  if (subscription.isExpired) {
    return {
      subscription,
      locked: true,
      contacts: [],
      profileNames: [],
      clientSummaries: [],
      activities: [],
      tasks: [],
      bids: [],
      proposals: [],
      proposalSettings: null,
      clients: [],
      clientMonths: [],
      inventoryItems: [],
      pendingInventoryOrders: [],
      stages: defaultStages,
      dashboardPreferences: null,
      buildings: [],
      checklists: [],
      calendarSchedule: [],
      access: { moderator, permissions, buildingIds },
    };
  }
  const [ops, proposalRecords, history, followups, deals, accounts, months, inventory, orders, labels, [preferences], expenses, suppliesList, ledger] = await Promise.all([
    operationData(access),
    proposalData(access),
    allowed(access, 'activities') ? db.select().from(activities).where(eq(activities.owner, owner)).orderBy(desc(activities.occurredAt)) : [],
    allowed(access, 'tasks') ? db.select(taskFields).from(tasks).where(eq(tasks.owner, owner)).orderBy(tasks.due) : [],
    allowed(access, 'bids') ? db.select().from(bids).where(eq(bids.owner, owner)).orderBy(desc(bids.createdAt)) : [],
    allowed(access, 'clients') ? db.select().from(clients).where(eq(clients.owner, owner)) : [],
    allowed(access, 'clients') ? db.select().from(clientMonths).where(eq(clientMonths.owner, owner)) : [],
    allowed(access, 'inventory') ? db.select().from(inventoryItems).where(eq(inventoryItems.owner, owner)) : [],
    allowed(access, 'inventory') ? db.select(pendingOrderFields).from(locationExpenses).where(and(eq(locationExpenses.owner, owner), isNotNull(locationExpenses.inventoryItemId), isNull(locationExpenses.receivedAt))) : [],
    allowed(access, 'contacts') ? stageLabels(owner) : [],
    db.select({ widgetOrder: dashboardPreferences.widgetOrder, hiddenWidgets: dashboardPreferences.hiddenWidgets }).from(dashboardPreferences).where(eq(dashboardPreferences.owner, actor.id)),
    moderator ? db.select().from(locationExpenses).where(eq(locationExpenses.owner, owner)).orderBy(locationExpenses.category) : [],
    moderator ? db.select().from(supplies).where(eq(supplies.owner, owner)).orderBy(supplies.name) : [],
    moderator ? db.select().from(businessEntries).where(eq(businessEntries.owner, owner)).orderBy(desc(businessEntries.date), businessEntries.id) : [],
  ]);
  const relatedClientIds = [...new Set([...ops.buildings, ...inventory].map(({ clientId }) => clientId))];
  const clientSummaries = !allowed(access, 'clients') && (relatedClientIds.length || (allowed(access, 'buildings', true) && buildingIds === null))
    ? (await db.select({ id: clients.id, contactId: clients.contactId, locations: clients.locations }).from(clients).where(and(eq(clients.owner, owner), allowed(access, 'buildings', true) && buildingIds === null ? undefined : inArray(clients.id, relatedClientIds))))
      .map(({ locations, ...client }) => ({ ...client, ...(allowed(access, 'inventory') ? { locationNames: locations?.map(({ name }) => name) ?? ['Main location'] } : {}) })) : [];
  const references = [...new Set([...history, ...followups, ...deals, ...accounts, ...clientSummaries].flatMap(({ contactId }) => contactId ? [contactId] : []))];
  const people = allowed(access, 'contacts') ? await db.select().from(contacts).where(eq(contacts.owner, owner)).orderBy(desc(contacts.createdAt)) : [];
  const profileNames = !allowed(access, 'contacts') && references.length ? await db.select({ id: contacts.id, company: contacts.company, person: contacts.person })
    .from(contacts).where(and(eq(contacts.owner, owner), inArray(contacts.id, references))) : [];
  return { ...ops, ...proposalRecords, contacts: people, profileNames, clientSummaries, activities: history, tasks: followups, bids: deals, clients: accounts, clientMonths: months, inventoryItems: inventory, pendingInventoryOrders: orders,
    ...(moderator ? { locationExpenses: expenses, supplies: suppliesList, businessEntries: ledger } : {}),
    stages: labels, dashboardPreferences: preferences ?? null, access: { moderator, permissions, buildingIds },
    subscription, locked: false };
}

async function linkedBusiness(value: unknown, owner: string, database: Pick<typeof db, 'select'>) {
  const businessId = uuid(value);
  const [business] = await database.select({ company: contacts.company }).from(contacts)
    .where(and(eq(contacts.id, businessId), eq(contacts.owner, owner), eq(contacts.person, '')));
  if (!business?.company) throw new InputError('Choose a business profile from your workspace.');
  return { businessId, company: business.company };
}

async function ownedContact(id: unknown, owner: string) {
  const contactId = uuid(id);
  const [contact] = await db.select({ id: contacts.id }).from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.owner, owner)));
  if (!contact) throw new InputError('That contact is not in this workspace.');
  return contactId;
}

async function ownedLocation(payload: Payload, owner: string) {
  const clientId = uuid(payload.clientId);
  const location = text(payload.location, 140, true);
  const [client] = await db.select().from(clients).where(and(eq(clients.id, clientId), eq(clients.owner, owner)));
  if (!client) throw new InputError('That client account is not in this workspace.');
  const [months, expenses, inventory] = await Promise.all([
    db.select().from(clientMonths).where(and(eq(clientMonths.clientId, clientId), eq(clientMonths.owner, owner))),
    db.select().from(locationExpenses).where(and(eq(locationExpenses.clientId, clientId), eq(locationExpenses.owner, owner))),
    db.select().from(supplies).where(and(eq(supplies.clientId, clientId), eq(supplies.owner, owner))),
  ]);
  if (!operationsLocations(client, months, expenses, inventory).includes(location)) throw new InputError('Choose a saved location for this client.');
  return { clientId, location };
}

export default async function handler(request: Request, context: Context) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/email-read/')) return emailReadReceipt(request, url);
  if (path === '/api/twilio/opt-out') return twilioOptOut(request, url, context.site.url);
  if (path.startsWith('/api/proposal-view/')) return proposalViewRoute(request, context, path, { uuid, day, text, photoType, readPhoto });
  const proposalsReq = /^\/api\/(?:proposals|proposalSettings)(?:\/|$)/.test(path);
  const campaign = /^\/api\/campaigns\/([a-z-]+)$/.exec(path);
  const integration = /^\/api\/(bank|gmail)\/([a-z]+)$/.exec(path);
  const match = /^\/api\/(contacts|activities|bids|clients|clientMonths|inventoryItems|inventoryOrders|tasks|stages|dashboardPreferences|locationExpenses|supplies|businessEntries)(?:\/([\da-fA-F-]+))?$/.exec(path);
  const photoMatch = /^\/api\/contact-photo\/([\da-fA-F-]+)(?:\/([\da-fA-F-]+))?$/.exec(path);
  const researchMatch = /^\/api\/contact-research\/([\da-fA-F-]+)$/.exec(path);
  const team = /^\/api\/(?:team|workspaces)(?:\/|$)/.test(path);
  const ownTeams = /^\/api\/workspaces(?:\/|$)/.test(path);
  const ops = /^\/api\/(?:buildings|checklists|checklist-evidence|checklist-notes|building-report)(?:\/|$)/.test(path);
  const importing = path === '/api/import';
  const lookup = /^\/api\/prospecting\/(connection|search|reveal|poll)$/.exec(path);
  const subscriptionReq = path.startsWith('/api/subscription');
  const binary = photoMatch || (path.startsWith('/api/checklist-evidence/') && request.method === 'POST') || (proposalsReq && request.method === 'PUT');
  if (!['/api/workspace', '/api/task-read-status'].includes(path) && !match && !photoMatch && !researchMatch && !integration && !campaign && !team && !ops && !importing && !lookup && !subscriptionReq && !proposalsReq) return json({ error: 'Not found.' }, 404);
  const isRead = request.method === 'GET' && ['/api/workspace', '/api/task-read-status'].includes(path);
  const isDelete = request.method === 'DELETE' && match && Object.hasOwn(removable, match[1]) && Boolean(match[2]);
  if (!integration && !campaign && !team && !ops && !importing && !photoMatch && !researchMatch && !lookup && !subscriptionReq && !proposalsReq && !isRead && !isDelete && (!match || !['POST', 'PATCH'].includes(request.method))) return json({ error: 'Method not allowed.' }, 405);
  if (request.method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' || (!binary && !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')))) {
    return json({ error: 'Send a same-origin JSON request.' }, 415);
  }
  let actor: Actor | null;
  try {
    actor = await verifiedActor(context);
  } catch {
    console.error('CRM: Identity session verification failed.');
    return json({ error: 'We couldn’t verify your sign-in right now. Please try again.' }, 503);
  }
  if (!actor) return json({ error: 'Sign in to access your workspace.' }, 401);
  try {
    if (ownTeams) return await teamRoute(request, path, actor);
    const access = await resolveAccess(actor, request.headers.get('x-crm-workspace') ?? ((photoMatch || proposalsReq || path.startsWith('/api/checklist-evidence/')) && request.method === 'GET' ? url.searchParams.get('workspace') : null));
    if (!access) return forbidden();
    const { owner } = access;
    if (integration) return access.moderator ? await handleConnection(request, actor, integration[1] === 'bank' ? 'bank' : 'gmail', integration[2]) : forbidden();
    if (campaign) return access.moderator ? await handleCampaign(request, url, actor, campaign[1]) : forbidden();
    if (team) return await teamRoute(request, path, actor, access);
    if (ops) return await operationsRoute(request, context, url, access, { uuid, day, text, photoType, readPhoto });
    if (importing) return await importRoute(request, access, { day, stageLabels });
    if (lookup) return access.moderator ? await lookupRoute(request, context, access.owner, lookup[1]) : forbidden();
    if (subscriptionReq) return await subscriptionRoute(request, path, access);
    const subscription = await getOrCreateSubscription(access.owner);
    if (subscription.isExpired && request.method !== 'GET') {
      return json({
        error: 'Your 7-day free trial has expired. Subscribe to Axi Clean CRM for $39/month to continue using your workspace.',
        subscriptionExpired: true,
        price: 3900,
      }, 402);
    }
    if (proposalsReq) return await proposalsRoute(request, context, path, access, { uuid, day, text, photoType, readPhoto });
    if (path === '/api/task-read-status') {
      if (!allowed(access, 'tasks')) return forbidden();
      const reads = await db.select({ id: tasks.id, readConfirmedAt: tasks.readConfirmedAt }).from(tasks)
        .where(and(eq(tasks.owner, owner), isNotNull(tasks.readConfirmedAt)));
      return json(reads);
    }
    if (isRead) return json(await workspace(access));
    if (researchMatch) {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
      if (!allowed(access, 'contacts', request.method === 'POST')) return forbidden();
      const scope = and(eq(contacts.id, uuid(researchMatch[1])), eq(contacts.owner, owner), eq(contacts.person, ''));
      if (request.method === 'GET') {
        const [business] = await db.select({ company: contacts.company, address: contacts.address, website: contacts.website, research: contacts.research }).from(contacts).where(scope);
        return business ? json({ ...researchSubject(business), research: visiblePropertyResearch(business.research) }) : json({ error: 'Business not found.' }, 404);
      }
      const subject = await readObject(request, 3000);
      const stale = (business: typeof contacts.$inferSelect) => ['company', 'address', 'website'].some((field) => business[field as 'company'] !== subject[field]);
      const result = await db.transaction(async (transaction) => {
        const [business] = await transaction.select().from(contacts).where(scope).for('update');
        if (!business) return null;
        if (stale(business)) return { business, job: null };
        if (!canResearchBusiness(business)) throw new InputError('Add a full U.S. street address or a website to this business first.');
        if (!canStartPropertyResearch(business.research)) return { business, job: null };
        const job = newPropertyResearch();
        await transaction.update(contacts).set({ research: job }).where(scope);
        return { business, job };
      });
      if (!result) return json({ error: 'Business not found.' }, 404);
      if (stale(result.business)) return json({ ...researchSubject(result.business), research: null });
      if (result.job) context.waitUntil(runContactResearch(result.business, result.job));
      const research = result.job ?? visiblePropertyResearch(result.business.research);
      if (!result.job && research?.status !== 'searching' && research?.status !== 'limited') return json({ error: 'Wait one minute between searches for this business.' }, 429);
      return json({ ...researchSubject(result.business), research }, result.job ? 202 : 200);
    }
    if (photoMatch) {
      if (!allowed(access, 'contacts', request.method !== 'GET')) return forbidden();
      const contactId = uuid(photoMatch[1]);
      const scope = and(eq(contacts.id, contactId), eq(contacts.owner, owner));
      const namespace = photoNamespace(context);
      if (request.method === 'GET' && photoMatch[2]) {
        const version = uuid(photoMatch[2]);
        const [contact] = await db.select({ photo: contacts.photo }).from(contacts).where(and(scope, eq(contacts.photo, version)));
        if (!contact) return json({ error: 'Photo not found.' }, 404);
        const store = photoStore();
        const key = photoKey(owner, contactId, version, namespace);
        const found = await store.getWithMetadata(key, { type: 'stream' }) ?? (namespace !== 'production'
          ? await store.getWithMetadata(photoKey(owner, contactId, version, 'production'), { type: 'stream' }) : null);
        const type = found?.metadata?.type;
        if (!found || !['image/jpeg', 'image/png', 'image/webp'].includes(String(type))) return json({ error: 'Photo not found.' }, 404);
        return new Response(found.data, { headers: { 'Content-Type': String(type), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (photoMatch[2] || !['PUT', 'DELETE'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
      const uploading = request.method === 'PUT';
      const header = request.headers.get('content-type');
      if (uploading && !['image/jpeg', 'image/png', 'image/webp'].includes(header ?? '')) throw new InputError('Choose a JPEG, PNG, or WebP image.');
      if (uploading && Number(request.headers.get('content-length')) > maxPhotoBytes) return json({ error: 'Choose an image under 2 MB.' }, 413);
      const bytes = uploading ? await readPhoto(request) : null;
      if (uploading && !bytes) return json({ error: 'Choose an image under 2 MB.' }, 413);
      if (bytes && photoType(new Uint8Array(bytes)) !== header) throw new InputError('Choose a valid JPEG, PNG, or WebP image.');
      const version = bytes ? crypto.randomUUID() : null;
      let previousPhoto: string | null = null;
      const updated = await db.transaction(async (transaction) => {
        await transaction.execute(lockStages(owner));
        const [contact] = await transaction.select({ photo: contacts.photo }).from(contacts).where(scope);
        if (!contact) return null;
        previousPhoto = contact.photo;
        if (bytes && version) await photoStore().set(photoKey(owner, contactId, version, namespace), bytes, { metadata: { type: header } });
        const [row] = await transaction.update(contacts).set({ photo: version }).where(scope).returning();
        return row;
      });
      if (!updated) return json({ error: 'Profile not found.' }, 404);
      if (previousPhoto) await discardPhoto(context, owner, contactId, previousPhoto);
      return json(updated);
    }
    const [, resource, rawId] = match!;
    const id = rawId ? uuid(rawId) : null;
    if (!access.moderator && ['locationExpenses', 'supplies', 'businessEntries'].includes(resource)) return forbidden();
    const required = resourceSections[resource as keyof typeof resourceSections];
    if (required && !allowed(access, required, true)) return forbidden();
    if (!access.moderator && (resource === 'stages' || (isDelete && ['contacts', 'clients'].includes(resource)))) return forbidden();
    if (isDelete && id) {
      if (resource === 'contacts') {
        const result = await db.transaction(async (transaction) => {
          await transaction.execute(lockStages(owner));
          const [bid] = await transaction.select({ id: bids.id }).from(bids).where(and(eq(bids.owner, owner), eq(bids.contactId, id))).limit(1);
          const [client] = await transaction.select({ id: clients.id }).from(clients).where(and(eq(clients.owner, owner), eq(clients.contactId, id))).limit(1);
          if (bid || client) return { blocked: true } as const;
          const [deleted] = await transaction.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.owner, owner))).returning({ id: contacts.id, photo: contacts.photo });
          return { deleted };
        });
        if (result.blocked) return json({ error: 'Reassign or delete the linked bids and client accounts before deleting this profile.' }, 409);
        if (!result.deleted) return json({ error: 'Profile not found.' }, 404);
        if (result.deleted.photo) await discardPhoto(context, owner, id, result.deleted.photo);
        return json({ id });
      }
      if (resource === 'clients') {
        const [building] = await db.select({ id: clientBuildings.id }).from(clientBuildings).where(and(eq(clientBuildings.clientId, id), eq(clientBuildings.owner, owner))).limit(1);
        if (building) {
          const existing = await db.execute(sql`select 1 from building_checklists join client_buildings on client_buildings.id = building_checklists.building_id where client_buildings.client_id = ${id} and client_buildings.owner = ${owner} and building_checklists.owner = ${owner} and (exists (select 1 from checklist_photos where checklist_photos.checklist_id = building_checklists.id and checklist_photos.owner = ${owner}) or exists (select 1 from checklist_notes where checklist_notes.checklist_id = building_checklists.id and checklist_notes.owner = ${owner})) limit 1`);
          if (existing.rows.length) return json({ error: 'This client has checklist photos or work notes and can’t be deleted.' }, 409);
        }
      }
      if (resource === 'businessEntries') {
        const [deleted] = await db.delete(businessEntries).where(and(eq(businessEntries.id, id), eq(businessEntries.owner, owner), isNull(businessEntries.sourceId))).returning({ id: businessEntries.id });
        return deleted ? json(deleted) : json({ error: 'Record not found.' }, 404);
      }
      const table = removable[resource as keyof typeof removable];
      const [deleted] = await db.delete(table).where(and(eq(table.id, id), eq(table.owner, owner))).returning({ id: table.id });
      return deleted ? json(deleted) : json({ error: 'Record not found.' }, 404);
    }
    if ((request.method === 'POST' && id) || (request.method === 'PATCH' && !id && !['stages', 'dashboardPreferences'].includes(resource))) return json({ error: 'Method not allowed.' }, 405);
    const raw = await request.text();
    if (raw.length > 24000) return json({ error: 'This record is too large.' }, 413);
    let payload: Payload;
    try { payload = JSON.parse(raw); } catch { throw new InputError('Invalid request.'); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new InputError('Invalid request.');

    let saved;
    switch (resource) {
      case 'inventoryOrders': return await inventoryOrder(owner, access.moderator, payload, id);
      case 'contacts': {
        let research: { profile: typeof contacts.$inferSelect; job: ReturnType<typeof newPropertyResearch> } | null = null;
        const response = await db.transaction(async (transaction) => {
          await transaction.execute(lockStages(owner));
          const scope = id ? and(eq(contacts.id, id), eq(contacts.owner, owner)) : undefined;
          const [existing] = scope ? await transaction.select().from(contacts).where(scope) : [];
          if (id && !existing) return json({ error: 'Profile not found.' }, 404);
          const labels = await stageLabels(owner, transaction);
          if (payload.stageLabels !== undefined && !sameLabels(payload.stageLabels, labels)) return stageConflict();
          const fields = { ...existing, ...payload };
          if (existing && payload.fillMissingContactDetails === true) {
            fields.email = existing.email || payload.email;
            fields.phone = existing.phone || payload.phone;
            fields.jobTitle = existing.jobTitle || payload.jobTitle;
            fields.linkedin = existing.linkedin || payload.linkedin as string;
          }
          const person = text(fields.person);
          if (existing && !existing.person && person) {
            const [child] = await transaction.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.owner, owner), eq(contacts.businessId, existing.id))).limit(1);
            if (child) throw new InputError('Unlink the contacts before changing this business into a person profile.');
          }
          if (fields.businessId && (!person || fields.businessId === id)) throw new InputError('Only a person can be linked to a separate business profile.');
          const business = fields.businessId ? await linkedBusiness(fields.businessId, owner, transaction) : null;
          const company = business?.company ?? text(fields.company);
          if (!company && !person) throw new InputError('Enter a company or contact name.');
          const website = text(fields.website, 254);
          if (website && !domainOf(website)) throw new InputError('Enter a business website such as example.com.');
          const linkedinInput = person ? text(fields.linkedin, 500) : '';
          const linkedin = linkedinProfile(linkedinInput);
          if (linkedinInput && !linkedin) throw new InputError('Enter a LinkedIn profile URL such as https://www.linkedin.com/in/name.');
          const values = { company, person, ...contactDetails(fields), website: domainOf(website), linkedin, jobTitle: person ? text(fields.jobTitle) : '', stage: integer(fields.stage, 0, labels.length - 1),
            address: text(fields.address, 500), businessId: business?.businessId ?? null, priority: fields.priority === true };
          const subjectChanged = !existing || Boolean(existing.person) !== Boolean(person)
            || existing.company !== values.company || existing.address !== values.address || existing.website !== values.website;
          const job = subjectChanged && canResearchBusiness(values) ? newPropertyResearch() : null;
          const researchValues = subjectChanged ? { research: job } : {};
          const [contact] = scope
            ? await transaction.update(contacts).set({ ...values, ...researchValues }).where(scope).returning()
            : await transaction.insert(contacts).values({ owner, ...values, ...researchValues }).returning();
          if (contact && job) research = { profile: contact, job };
          if (existing && !person && existing.company !== company) {
            await transaction.update(contacts).set({ company }).where(and(eq(contacts.owner, owner), eq(contacts.businessId, existing.id)));
          }
          return contact ? json(contact, id ? 200 : 201) : json({ error: 'Record not found.' }, 404);
        });
        const started = research as { profile: typeof contacts.$inferSelect; job: ReturnType<typeof newPropertyResearch> } | null;
        if (started) context.waitUntil(runContactResearch(started.profile, started.job));
        return response;
      }
      case 'activities': {
        const kind = choice(payload.kind, activityKinds);
        const isDropIn = kind === 'Drop-in';
        const occurredAt = isDropIn && payload.occurredAt === undefined ? new Date() : new Date(text(payload.occurredAt, 28, true));
        if (!Number.isFinite(+occurredAt) || +occurredAt > Date.now() + 60000) throw new InputError('Choose a valid activity time that is not in the future.');
        const activityValues = { owner, occurredAt, kind, notes: text(payload.notes, 6000, kind === 'Note') };
        if (payload.newContact !== undefined) {
          if (!allowed(access, 'contacts', true)) return forbidden();
          if (id) throw new InputError('Choose a saved profile when editing an activity.');
          const { newContact } = payload;
          if (!newContact || typeof newContact !== 'object' || Array.isArray(newContact) || payload.contactId !== undefined) throw new InputError('Choose an existing contact or enter a new one.');
          const details = newContact as Payload;
          const person = text(details.person, 140, !isDropIn);
          const contactValues = contactDetails(details);
          const result = await db.transaction(async (transaction) => {
            await transaction.execute(lockStages(owner));
            const business = person && details.businessContactId ? await linkedBusiness(details.businessContactId, owner, transaction) : null;
            const company = business?.company ?? text(details.company);
            if (!person && !company) throw new InputError('Enter a name to create a contact or business.');
            const [contact] = await transaction.insert(contacts).values({ owner, person, company, businessId: business?.businessId, ...contactValues }).returning();
            const [activity] = await transaction.insert(activities).values({ ...activityValues, contactId: contact.id }).returning();
            return { activity, contact };
          });
          return json(result, 201);
        }
        const contactId = isDropIn && payload.contactId === undefined ? null : await ownedContact(payload.contactId, owner);
        [saved] = id ? await db.update(activities).set({ ...activityValues, contactId }).where(and(eq(activities.id, id), eq(activities.owner, owner))).returning()
          : await db.insert(activities).values({ ...activityValues, contactId }).returning();
        break;
      }
      case 'tasks': {
        if (id && typeof payload.completed === 'boolean') {
          [saved] = await db.update(tasks).set({ completedAt: payload.completed ? new Date() : null })
            .where(and(eq(tasks.id, id), eq(tasks.owner, owner))).returning(taskFields);
          break;
        }
        const values = { contactId: await ownedContact(payload.contactId, owner), title: text(payload.title, 180, true), due: day(payload.due) };
        [saved] = id ? await db.update(tasks).set(values).where(and(eq(tasks.id, id), eq(tasks.owner, owner))).returning(taskFields)
          : await db.insert(tasks).values({ owner, ...values }).returning(taskFields);
        break;
      }
      case 'bids': {
        const status = choice(payload.status, bidStatuses);
        const billingPeriod = choice(payload.billingPeriod, bidPeriods) as 'monthly' | 'annual';
        const locations = parseBidLocations(payload.locations);
        const amount = locations ? locations.reduce((total, location) => total + location.amount, 0) : integer(payload.amount);
        if (amount > maxMoneyCents) throw new InputError('The combined bid price exceeds the allowed amount.');
        const estimatedProfit = payload.estimatedProfit === null ? null : payload.estimatedProfit === undefined ? undefined : integer(payload.estimatedProfit, -maxMoneyCents);
        const values = { contactId: await ownedContact(payload.contactId, owner), title: text(payload.title, 180, true), amount, estimatedProfit, billingPeriod, locations, status, wonOn: status === 'Won' ? day(payload.wonOn) : null };
        [saved] = id ? await db.update(bids).set(values).where(and(eq(bids.id, id), eq(bids.owner, owner))).returning()
          : await db.insert(bids).values({ owner, ...values }).returning();
        break;
      }
      case 'clients': {
        const values = { locations: parseLocations(payload.locations), contactId: await ownedContact(payload.contactId, owner), service: text(payload.service, 180) };
        saved = await db.transaction(async (transaction) => {
          const [client] = id ? await transaction.update(clients).set(values).where(and(eq(clients.id, id), eq(clients.owner, owner))).returning()
            : await transaction.insert(clients).values({ owner, revenue: 0, cost: 0, ...values }).returning();
          if (client) await seedBuildings(transaction, owner, client.id, values.locations);
          return client;
        });
        break;
      }
      case 'inventoryItems': {
        if (id && payload.restock === true) {
          const [item] = await db.select().from(inventoryItems).where(and(eq(inventoryItems.id, id), eq(inventoryItems.owner, owner)));
          if (!item) return json({ error: 'Inventory item not found.' }, 404);
          if (!reorderQuantity(item)) return json(item);
          [saved] = await db.update(inventoryItems).set({ quantity: item.targetStock! }).where(and(
            eq(inventoryItems.id, id), eq(inventoryItems.owner, owner), eq(inventoryItems.quantity, item.quantity),
            eq(inventoryItems.reorderAt, item.reorderAt!), eq(inventoryItems.targetStock, item.targetStock!),
          )).returning();
          if (!saved) return json({ error: 'Stock changed. Reload the workspace before marking it restocked.' }, 409);
          break;
        }
        const clientId = uuid(payload.clientId);
        const [client] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, clientId), eq(clients.owner, owner)));
        if (!client) return json({ error: 'Client account not found.' }, 404);
        const reorderAt = payload.reorderAt == null ? null : integer(payload.reorderAt, 0, maxStock - 1);
        const targetStock = reorderAt === null ? null : integer(payload.targetStock, reorderAt + 1, maxStock);
        const values = { name: text(payload.name, 140, true), location: text(payload.location, 140, true), quantity: integer(payload.quantity, 0, maxStock), reorderAt, targetStock };
        [saved] = id ? await db.update(inventoryItems).set(values).where(and(eq(inventoryItems.id, id), eq(inventoryItems.owner, owner), eq(inventoryItems.clientId, clientId))).returning()
          : await db.insert(inventoryItems).values({ owner, clientId, ...values }).returning();
        break;
      }
      case 'clientMonths': {
        const clientId = uuid(payload.clientId);
        const month = day(payload.month);
        if (!month.endsWith('-01')) throw new InputError('Choose a valid reporting month.');
        const locations = parseLocations(payload.locations);
        const [client] = await db.select({ id: clients.id }).from(clients)
          .where(and(eq(clients.id, clientId), eq(clients.owner, owner)));
        if (!client) return json({ error: 'Client account not found.' }, 404);
        if (id) {
          [saved] = await db.update(clientMonths).set({ locations }).where(and(eq(clientMonths.id, id), eq(clientMonths.owner, owner), eq(clientMonths.clientId, clientId), eq(clientMonths.month, month))).returning();
          break;
        }
        const insert = db.insert(clientMonths).values({ owner, clientId, month, locations });
        const target = [clientMonths.clientId, clientMonths.month];
        if (payload.createOnly === true) {
          [saved] = await insert.onConflictDoNothing({ target }).returning();
          if (!saved) return json({ error: 'Figures already exist for this client and reporting month.' }, 409);
        } else {
          [saved] = await insert.onConflictDoUpdate({ target, set: { locations }, setWhere: eq(clientMonths.owner, owner) }).returning();
        }
        break;
      }
      case 'locationExpenses': {
        const month = day(payload.month);
        if (!month.endsWith('-01')) throw new InputError('Choose a valid reporting month.');
        const values = { ...await ownedLocation(payload, owner), month, category: text(payload.category, 100, true), amount: integer(payload.amount, 1) };
        [saved] = id ? await db.update(locationExpenses).set(values).where(and(eq(locationExpenses.id, id), eq(locationExpenses.owner, owner))).returning()
          : await db.insert(locationExpenses).values({ owner, ...values }).returning();
        break;
      }
      case 'supplies': {
        const values = { ...await ownedLocation(payload, owner), name: text(payload.name, 100, true), unit: text(payload.unit, 40, true), quantity: integer(payload.quantity), threshold: payload.threshold === null ? null : integer(payload.threshold) };
        [saved] = id ? await db.update(supplies).set(values).where(and(eq(supplies.id, id), eq(supplies.owner, owner))).returning()
          : await db.insert(supplies).values({ owner, ...values }).returning();
        break;
      }
      case 'businessEntries': {
        let existing;
        if (id) {
          [existing] = await db.select().from(businessEntries).where(and(eq(businessEntries.id, id), eq(businessEntries.owner, owner)));
          if (!existing) return json({ error: 'Record not found.' }, 404);
        }
        if (existing?.sourceId) {
          const kind = choice(payload.kind, [existing.amount > 0 ? 'expense' : 'income', 'excluded', 'unreviewed']) as typeof businessEntries.$inferInsert.kind;
          [saved] = await db.update(businessEntries).set({ kind }).where(and(eq(businessEntries.id, existing.id), eq(businessEntries.owner, owner), eq(businessEntries.amount, existing.amount))).returning();
        } else {
          const kind = choice(payload.kind, ['income', 'expense']) as 'income' | 'expense';
          const values = { kind, date: day(payload.date), description: text(payload.description, 180, true), amount: integer(payload.amount, 1) };
          [saved] = id ? await db.update(businessEntries).set(values).where(and(eq(businessEntries.id, id), eq(businessEntries.owner, owner), isNull(businessEntries.sourceId))).returning()
            : await db.insert(businessEntries).values({ owner, ...values }).returning();
        }
        break;
      }
      case 'dashboardPreferences': {
        if (id || request.method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
        const keys = Object.keys(dashboardWidgets);
        const validate = (value: unknown) => {
          if (!Array.isArray(value) || value.length > keys.length || new Set(value).size !== value.length) throw new InputError('Choose a valid dashboard layout.');
          return value.map((key) => choice(key, keys));
        };
        const values = { widgetOrder: validate(payload.widgetOrder), hiddenWidgets: validate(payload.hiddenWidgets) };
        await db.insert(dashboardPreferences).values({ owner: actor.id, ...values }).onConflictDoUpdate({ target: dashboardPreferences.owner, set: values });
        return json(values);
      }
      case 'stages': {
        if (id || request.method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
        if (!Array.isArray(payload.labels) || !payload.labels.length || payload.labels.length > 30) throw new InputError('Keep between 1 and 30 stages.');
        const labels = payload.labels.map((label) => text(label, 65, true));
        if (new Set(labels.map((label) => label.toLowerCase())).size !== labels.length) throw new InputError('Give each stage a unique name.');
        const { positions } = payload;
        if (!Array.isArray(positions) || positions.length !== labels.length) throw new InputError('Reload the workspace before editing stages.');
        const destination = payload.destination === null ? null : integer(payload.destination, 0, labels.length - 1);
        return await db.transaction(async (transaction) => {
          await transaction.execute(lockStages(owner));
          const current = await stageLabels(owner, transaction);
          if (!sameLabels(payload.previousLabels, current)) return stageConflict();
          const kept = new Map<number, number>();
          let minimum = 0;
          for (const [index, position] of positions.entries()) {
            if (position === null) { minimum = current.length; continue; }
            const original = integer(position, minimum, current.length - 1);
            kept.set(original, index);
            minimum = original + 1;
          }
          const removed = current.flatMap((_, index) => kept.has(index) ? [] : [index]);
          if (removed.length && destination === null) {
            const [affected] = await transaction.select({ id: contacts.id }).from(contacts)
              .where(and(eq(contacts.owner, owner), inArray(contacts.stage, removed))).limit(1);
            if (affected) throw new InputError('Choose a stage for contacts assigned to deleted stages.');
          }
          const moves = [...kept].filter(([from, to]) => from !== to);
          if (destination !== null) moves.push(...removed.map((from): [number, number] => [from, destination]).filter(([from, to]) => from !== to));
          const contactStages = moves.length ? await transaction.update(contacts).set({
            stage: sql`case ${contacts.stage} ${sql.join(moves.map(([from, to]) => sql`when ${from} then ${to}`), sql` `)} else ${contacts.stage} end`,
          }).where(and(eq(contacts.owner, owner), inArray(contacts.stage, moves.map(([from]) => from))))
            .returning({ id: contacts.id, stage: contacts.stage }) : [];
          await transaction.insert(stages).values({ owner, labels }).onConflictDoUpdate({ target: stages.owner, set: { labels } });
          return json({ labels, contactStages });
        });
      }
    }
    return saved ? json(saved, id ? 200 : 201) : json({ error: 'Record not found.' }, 404);
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, 400);
    console.error(isRead ? 'CRM: Workspace read failed.' : 'CRM: Workspace update failed.');
    return json({ error: 'The workspace is temporarily unavailable. Please try again.' }, 503);
  }
}
