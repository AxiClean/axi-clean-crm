import { getStore } from '@netlify/blobs';
import type { Context } from '@netlify/server';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { bids, contacts, proposals, proposalSettings, type ProposalArea, type ProposalOption, type ProposalPricing } from '../../db/schema.js';
import { allowed } from '../../src/workspace-model.js';
import { clientProposalView, defaultProposalSettings, hexColorPattern, isExpired, maxLogoBytes, senderFrom, maxAreas, maxPhotosPerArea, maxPhotosPerProposal, maxTasksPerArea, optionQuote, propertyTemplates } from '../../src/proposal-model.js';
import { maxMoneyCents } from '../../src/model.js';
import { forbidden, InputError, json, readObject, type Access } from './access.js';

type Validators = {
  uuid: (value: unknown) => string;
  day: (value: unknown) => string;
  text: (value: unknown, max?: number, required?: boolean) => string;
  photoType: (bytes: Uint8Array) => string | null;
  readPhoto: (request: Request) => Promise<ArrayBuffer | null>;
};
type Payload = Record<string, unknown>;
type Proposal = typeof proposals.$inferSelect;

type ProposalStatus = Proposal['status'];
const editable: ProposalStatus[] = ['Draft', 'Sent', 'Viewed'];
const open: ProposalStatus[] = ['Sent', 'Viewed'];
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 2 * 1024 * 1024;
const localId = /^[\w-]{1,40}$/;
const tokenPattern = /^[\w-]{43}$/;

const namespace = (context: Context) => context.deploy.context === 'production' ? 'production' : 'preview';
const photoStore = () => getStore({ name: 'crm-proposal-photos', consistency: 'strong' });
const photoKey = (space: string, owner: string, proposalId: string, photoId: string) => `${space}/${encodeURIComponent(owner)}/${proposalId}/${photoId}`;
const logoStore = () => getStore({ name: 'crm-brand-logos', consistency: 'strong' });
const logoKey = (space: string, owner: string, logoId: string) => `${space}/${encodeURIComponent(owner)}/${logoId}`;
const logoPattern = /^[\da-f-]{36}$/i;
const photoIds = (areas: ProposalArea[]) => areas.flatMap(({ photos }) => photos);
const today = () => new Date().toISOString().slice(0, 10);
const expired = (proposal: Pick<Proposal, 'validUntil'>) => isExpired(proposal.validUntil, today());

async function discardPhotos(context: Context, owner: string, proposalId: string, ids: string[]) {
  const store = photoStore();
  await Promise.all(ids.map((id) => store.delete(photoKey(namespace(context), owner, proposalId, id)).catch(() => console.error('CRM: Proposal photo cleanup failed.'))));
}

async function readStoredPhoto(context: Context, owner: string, proposalId: string, photoId: string) {
  const store = photoStore();
  const space = namespace(context);
  const found = await store.getWithMetadata(photoKey(space, owner, proposalId, photoId), { type: 'stream' })
    ?? (space !== 'production' ? await store.getWithMetadata(photoKey('production', owner, proposalId, photoId), { type: 'stream' }) : null);
  const type = String(found?.metadata?.type ?? '');
  if (!found || !imageTypes.includes(type)) return json({ error: 'Photo not found.' }, 404);
  return new Response(found.data, { headers: { 'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}

async function readStoredLogo(context: Context, owner: string, logoId: string) {
  if (!logoPattern.test(logoId)) return json({ error: 'Logo not found.' }, 404);
  const store = logoStore();
  const space = namespace(context);
  const found = await store.getWithMetadata(logoKey(space, owner, logoId), { type: 'stream' })
    ?? (space !== 'production' ? await store.getWithMetadata(logoKey('production', owner, logoId), { type: 'stream' }) : null);
  const type = String(found?.metadata?.type ?? '');
  if (!found || !imageTypes.includes(type)) return json({ error: 'Logo not found.' }, 404);
  // Logo ids change on every upload, so a stored logo never changes under the same URL.
  return new Response(found.data, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
}

// A replaced logo stays stored while any proposal still shows it.
async function discardLogo(context: Context, owner: string, logoId: string | null) {
  if (!logoId) return;
  try {
    const [used] = await db.select({ id: proposals.id }).from(proposals).where(and(eq(proposals.owner, owner), sql`${proposals.sender}->>'logo' = ${logoId}`)).limit(1);
    if (!used) await logoStore().delete(logoKey(namespace(context), owner, logoId));
  } catch { console.error('CRM: Brand logo cleanup failed.'); }
}

function color(value: unknown) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !hexColorPattern.test(value)) throw new InputError('Choose a valid brand color.');
  return value.toLowerCase();
}

function website(value: unknown, { text }: Validators) {
  const result = text(value, 200);
  if (result && (/\s/.test(result) || !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(result))) throw new InputError('Enter a valid website, like www.example.com.');
  return result;
}

function finite(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new InputError('Enter a valid number.');
  return Math.round(value * 100) / 100;
}

function whole(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new InputError('Enter a valid number.');
  return value;
}

function email(value: unknown, { text }: Validators) {
  const result = text(value, 254);
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new InputError('Enter a valid client email address.');
  return result;
}

function parseAreas(value: unknown, existing: ProposalArea[], { text }: Validators): ProposalArea[] {
  if (!Array.isArray(value) || !value.length || value.length > maxAreas) throw new InputError(`Add between 1 and ${maxAreas} areas.`);
  const saved = new Map(existing.map((area) => [area.id, area.photos]));
  const ids = new Set<string>();
  return value.map((area) => {
    if (!area || typeof area !== 'object' || Array.isArray(area)) throw new InputError('Enter valid area details.');
    const id = typeof area.id === 'string' && localId.test(area.id) ? area.id : '';
    if (!id || ids.has(id)) throw new InputError('Reload the proposal and try again.');
    ids.add(id);
    if (!Array.isArray(area.tasks) || area.tasks.length > maxTasksPerArea) throw new InputError(`Keep each area to ${maxTasksPerArea} tasks or fewer.`);
    return {
      id, name: text(area.name, 140, true) || '', floor: text(area.floor, 60), notes: text(area.notes, 2000),
      tasks: area.tasks.map((task: unknown) => {
        if (!task || typeof task !== 'object' || Array.isArray(task)) throw new InputError('Enter valid tasks.');
        const { label, included } = task as Payload;
        return { label: text(label, 200, true), included: included === true };
      }),
      // Photos are attached through the upload route; a save can keep or drop them but never add new references.
      photos: Array.isArray(area.photos) ? area.photos.filter((photo: unknown): photo is string => typeof photo === 'string' && (saved.get(id) ?? []).includes(photo)) : [],
    };
  });
}

function parsePricing(value: unknown): ProposalPricing {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Enter the pricing details.');
  const pricing = value as Payload;
  return {
    crew: whole(pricing.crew, 1, 50), hoursPerCleaner: finite(pricing.hoursPerCleaner, 0, 24),
    rate: whole(pricing.rate, 0, 100000), payrollTax: whole(pricing.payrollTax, 0, 100),
    overhead: whole(pricing.overhead, 0, 100000000), margin: whole(pricing.margin, 20, 60),
  };
}

function parseOptions(value: unknown, pricing: ProposalPricing, { text }: Validators): ProposalOption[] {
  if (!Array.isArray(value) || !value.length || value.length > 3) throw new InputError('Offer between 1 and 3 service options.');
  const ids = new Set<string>();
  const options = value.map((option) => {
    if (!option || typeof option !== 'object' || Array.isArray(option)) throw new InputError('Enter valid service options.');
    const id = typeof option.id === 'string' && localId.test(option.id) ? option.id : '';
    if (!id || ids.has(id)) throw new InputError('Reload the proposal and try again.');
    ids.add(id);
    return { id, name: text(option.name, 60, true), visits: whole(option.visits, 0, 7), extraHours: finite(option.extraHours, 0, 12), extras: text(option.extras, 1000), recommended: option.recommended === true };
  });
  if (options.filter(({ recommended }) => recommended).length > 1) throw new InputError('Recommend one option at most.');
  if (options.some((option) => optionQuote(pricing, option).amount > maxMoneyCents)) throw new InputError('An option price exceeds the allowed amount.');
  return options;
}

async function ownedContact(value: unknown, owner: string, { uuid }: Validators) {
  if (value === null || value === undefined || value === '') return null;
  const contactId = uuid(value);
  const [contact] = await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.owner, owner)));
  if (!contact) throw new InputError('That contact is not in this workspace.');
  return contactId;
}

async function settingsFor(owner: string) {
  const [row] = await db.select().from(proposalSettings).where(eq(proposalSettings.owner, owner));
  return row ?? { owner, ...defaultProposalSettings };
}

async function proposalValues(payload: Payload, owner: string, tools: Validators) {
  const { text, day } = tools;
  const propertyType = typeof payload.propertyType === 'string' && Object.hasOwn(propertyTemplates, payload.propertyType) ? payload.propertyType : null;
  if (!propertyType) throw new InputError('Choose a property type.');
  const pricing = parsePricing(payload.pricing);
  const settings = await settingsFor(owner);
  return {
    contactId: await ownedContact(payload.contactId, owner, tools), propertyType,
    propertyName: text(payload.propertyName, 140, true), address: text(payload.address, 300),
    squareFeet: payload.squareFeet === null || payload.squareFeet === undefined || payload.squareFeet === '' ? null : whole(payload.squareFeet, 1, 10000000),
    floorType: text(payload.floorType, 60), clientName: text(payload.clientName, 140), clientEmail: email(payload.clientEmail, tools),
    areas: parseAreas(payload.areas, [], tools), pricing, options: parseOptions(payload.options, pricing, tools),
    coverLetter: text(payload.coverLetter, 4000), terms: text(payload.terms, 8000),
    validUntil: payload.validUntil === null || payload.validUntil === undefined || payload.validUntil === '' ? null : day(payload.validUntil),
    sender: senderFrom(settings), updatedAt: new Date(),
  };
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
type BidStatus = 'Draft' | 'Sent' | 'Won' | 'Lost';
const bidStatusFor: Record<ProposalStatus, BidStatus> = { Draft: 'Draft', Sent: 'Sent', Viewed: 'Sent', Accepted: 'Won', Declined: 'Lost' };
type Synced = { proposal: Proposal; bid: typeof bids.$inferSelect | null; contact: typeof contacts.$inferSelect | null };

// The bid pipeline uses the same fields as the Bidding page: a monthly price, estimated profit and status, linked to a contact.
function bidValues(proposal: Proposal) {
  const chosen = proposal.options.find(({ recommended }) => recommended) ?? proposal.options[0];
  const quote = proposal.status === 'Accepted' && proposal.acceptedOption ? proposal.acceptedOption : chosen ? optionQuote(proposal.pricing, chosen) : null;
  return { title: `${proposal.propertyName} cleaning`.slice(0, 180), amount: Math.min(quote?.amount ?? 0, maxMoneyCents), estimatedProfit: quote?.estimatedProfit ?? null, billingPeriod: 'monthly' as const, locations: null };
}

// Bids need a contact. Reuse a contact in this workspace with the same name, or create one from the proposal's client details.
async function contactForProposal(executor: Executor, proposal: Proposal) {
  const company = proposal.propertyName.trim();
  const person = proposal.clientName.trim();
  const matches = await executor.select().from(contacts)
    .where(and(eq(contacts.owner, proposal.owner), sql`lower(${contacts.company}) = lower(${company})`)).orderBy(asc(contacts.createdAt)).limit(50);
  const business = matches.find((contact) => !contact.person) ?? null;
  const existing = person ? matches.find((contact) => contact.person.toLowerCase() === person.toLowerCase()) : business;
  if (existing) return { id: existing.id, created: null };
  const [created] = await executor.insert(contacts).values({
    owner: proposal.owner, company: business?.company ?? company, person, email: person ? proposal.clientEmail : '',
    address: business ? '' : proposal.address, businessId: person ? business?.id ?? null : null,
  }).returning();
  return { id: created.id, created };
}

async function syncBid(executor: Executor, proposal: Proposal, { status, createContact }: { status?: BidStatus; createContact: boolean }): Promise<Synced> {
  let contactId = proposal.contactId;
  let contact: Synced['contact'] = null;
  if (!contactId && createContact) ({ id: contactId, created: contact } = await contactForProposal(executor, proposal));
  if (!contactId) return { proposal, bid: null, contact: null };
  const values = { ...bidValues(proposal), contactId };
  const wonOn = proposal.respondedAt ? new Date(proposal.respondedAt).toISOString().slice(0, 10) : today();
  let bid: Synced['bid'] = null;
  if (proposal.bidId) {
    [bid] = await executor.update(bids).set({ ...values, ...(status ? { status, wonOn: status === 'Won' ? wonOn : null } : {}) })
      .where(and(eq(bids.id, proposal.bidId), eq(bids.owner, proposal.owner))).returning();
  }
  if (!bid) {
    const next = status ?? bidStatusFor[proposal.status];
    [bid] = await executor.insert(bids).values({ owner: proposal.owner, ...values, status: next, wonOn: next === 'Won' ? wonOn : null }).returning();
  }
  if (bid.id !== proposal.bidId || contactId !== proposal.contactId) {
    [proposal] = await executor.update(proposals).set({ bidId: bid.id, contactId }).where(and(eq(proposals.id, proposal.id), eq(proposals.owner, proposal.owner))).returning();
  }
  return { proposal, bid, contact };
}

async function syncAfter(proposal: Proposal, status: BidStatus | undefined, createContact: boolean): Promise<Synced> {
  try {
    return await db.transaction(async (transaction) => {
      const [current] = await transaction.select().from(proposals).where(and(eq(proposals.id, proposal.id), eq(proposals.owner, proposal.owner))).for('update');
      return current ? syncBid(transaction, current, { status, createContact }) : { proposal, bid: null, contact: null };
    });
  } catch {
    console.error('CRM: Proposal bid pipeline sync failed.');
    return { proposal, bid: null, contact: null };
  }
}

const synced = ({ proposal, bid, contact }: Synced, status = 200) => json({ ...proposal, bid, contact }, status);

const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function proposalData(access: Access) {
  if (!allowed(access, 'bids')) return { proposals: [], proposalSettings: null };
  const [rows, [settings]] = await Promise.all([
    db.select().from(proposals).where(eq(proposals.owner, access.owner)).orderBy(desc(proposals.updatedAt)),
    db.select().from(proposalSettings).where(eq(proposalSettings.owner, access.owner)),
  ]);
  return { proposals: rows, proposalSettings: settings ?? null };
}

export async function proposalsRoute(request: Request, context: Context, path: string, access: Access, tools: Validators) {
  const { owner } = access;
  const { method } = request;
  const logoMatch = /^\/api\/proposalSettings\/logo(?:\/([\w-]{1,40}))?$/.exec(path);
  if (logoMatch) {
    const [, logoId] = logoMatch;
    if (method === 'GET' && logoId) {
      if (!allowed(access, 'bids')) return forbidden();
      return readStoredLogo(context, owner, logoId);
    }
    if (logoId) return json({ error: 'Method not allowed.' }, 405);
    if (!allowed(access, 'bids', true)) return forbidden();
    const current = await settingsFor(owner);
    const { owner: _owner, ...defaults } = current;
    if (method === 'PUT') {
      const type = request.headers.get('content-type') ?? '';
      if (!imageTypes.includes(type)) throw new InputError('Choose a PNG, JPEG, or WebP logo.');
      if (Number(request.headers.get('content-length')) > maxLogoBytes) return json({ error: 'Choose a logo under 1 MB.' }, 413);
      const bytes = await tools.readPhoto(request);
      if (!bytes || !bytes.byteLength || bytes.byteLength > maxLogoBytes) return json({ error: 'Choose a logo under 1 MB.' }, 413);
      if (tools.photoType(new Uint8Array(bytes)) !== type) throw new InputError('Choose a valid PNG, JPEG, or WebP logo.');
      const nextId = crypto.randomUUID();
      await logoStore().set(logoKey(namespace(context), owner, nextId), bytes, { metadata: { type } });
      const [saved] = await db.insert(proposalSettings).values({ ...defaults, owner, logoId: nextId })
        .onConflictDoUpdate({ target: proposalSettings.owner, set: { logoId: nextId } }).returning();
      if (current.logoId && current.logoId !== nextId) await discardLogo(context, owner, current.logoId);
      return json(saved);
    }
    if (method === 'DELETE') {
      const [saved] = await db.insert(proposalSettings).values({ ...defaults, owner, logoId: null })
        .onConflictDoUpdate({ target: proposalSettings.owner, set: { logoId: null } }).returning();
      await discardLogo(context, owner, current.logoId);
      return json(saved);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }
  if (path === '/api/proposalSettings') {
    if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
    if (!allowed(access, 'bids', true)) return forbidden();
    const body = await readObject(request, 16000);
    const values = {
      company: tools.text(body.company, 140), email: email(body.email, tools), phone: tools.text(body.phone, 50), terms: tools.text(body.terms, 8000),
      tagline: tools.text(body.tagline, 160), website: website(body.website, tools), address: tools.text(body.address, 300),
      brandColor: color(body.brandColor), accentColor: color(body.accentColor),
      rate: whole(body.rate, 0, 100000), payrollTax: whole(body.payrollTax, 0, 100), overhead: whole(body.overhead, 0, 100000000), margin: whole(body.margin, 20, 60),
    };
    const [saved] = await db.insert(proposalSettings).values({ owner, ...values }).onConflictDoUpdate({ target: proposalSettings.owner, set: values }).returning();
    return json(saved);
  }
  const match = /^\/api\/proposals(?:\/([\da-f-]{36})(?:\/(send|withdraw|duplicate|photos)(?:\/([\w-]{1,40}))?)?)?$/i.exec(path);
  if (!match) return json({ error: 'Not found.' }, 404);
  const [, rawId, action, part] = match;
  const id = rawId ? tools.uuid(rawId) : null;
  const scope = id ? and(eq(proposals.id, id), eq(proposals.owner, owner)) : undefined;
  const notFound = () => json({ error: 'Proposal not found.' }, 404);
  const locked = () => json({ error: 'This proposal has a client decision and can no longer be edited. Duplicate it to start a new version.' }, 409);

  if (action === 'photos' && method === 'GET' && id && part) {
    if (!allowed(access, 'bids')) return forbidden();
    const [row] = await db.select({ areas: proposals.areas }).from(proposals).where(scope);
    if (!row || !photoIds(row.areas).includes(part)) return json({ error: 'Photo not found.' }, 404);
    return readStoredPhoto(context, owner, id, part);
  }
  if (!allowed(access, 'bids', true)) return forbidden();
  const createContact = allowed(access, 'contacts', true);

  if (!id) {
    if (method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const values = await proposalValues(await readObject(request, 120000), owner, tools);
    const result = await db.transaction(async (transaction) => {
      const [saved] = await transaction.insert(proposals).values({ owner, ...values }).returning();
      return syncBid(transaction, saved, { createContact });
    });
    return synced(result, 201);
  }

  if (!action) {
    if (method === 'DELETE') {
      const [deleted] = await db.delete(proposals).where(scope).returning();
      if (!deleted) return notFound();
      await discardPhotos(context, owner, id, photoIds(deleted.areas));
      return json({ id });
    }
    if (method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
    const body = await readObject(request, 120000);
    const values = await proposalValues(body, owner, tools);
    const result = await db.transaction(async (transaction) => {
      const [existing] = await transaction.select().from(proposals).where(scope).for('update');
      if (!existing) return { response: notFound() };
      if (!editable.includes(existing.status)) return { response: locked() };
      const [saved] = await transaction.update(proposals).set({ ...values, areas: parseAreas(body.areas, existing.areas, tools) }).where(scope).returning();
      const kept = new Set(photoIds(saved.areas));
      return { saved: await syncBid(transaction, saved, { createContact }), dropped: photoIds(existing.areas).filter((photo) => !kept.has(photo)) };
    });
    if (result.response) return result.response;
    if (result.dropped.length) await discardPhotos(context, owner, id, result.dropped);
    return synced(result.saved);
  }

  if (action === 'photos') {
    if (method === 'PUT' && part) {
      const type = request.headers.get('content-type') ?? '';
      if (!imageTypes.includes(type)) throw new InputError('Choose a JPEG, PNG, or WebP image.');
      if (Number(request.headers.get('content-length')) > maxPhotoBytes) return json({ error: 'Choose an image under 2 MB.' }, 413);
      const bytes = await tools.readPhoto(request);
      if (!bytes || !bytes.byteLength) return json({ error: 'Choose an image under 2 MB.' }, 413);
      if (tools.photoType(new Uint8Array(bytes)) !== type) throw new InputError('Choose a valid JPEG, PNG, or WebP image.');
      const photoId = crypto.randomUUID();
      const result = await db.transaction(async (transaction) => {
        const [existing] = await transaction.select().from(proposals).where(scope).for('update');
        if (!existing) return notFound();
        if (!editable.includes(existing.status)) return locked();
        const area = existing.areas.find((entry) => entry.id === part);
        if (!area) return json({ error: 'Save the proposal before adding photos to a new area.' }, 409);
        if (area.photos.length >= maxPhotosPerArea) throw new InputError(`Each area can include up to ${maxPhotosPerArea} photos.`);
        if (photoIds(existing.areas).length >= maxPhotosPerProposal) throw new InputError(`A proposal can include up to ${maxPhotosPerProposal} photos.`);
        await photoStore().set(photoKey(namespace(context), owner, id, photoId), bytes, { metadata: { type } });
        const areas = existing.areas.map((entry) => entry.id === part ? { ...entry, photos: [...entry.photos, photoId] } : entry);
        const [saved] = await transaction.update(proposals).set({ areas, updatedAt: new Date() }).where(scope).returning();
        return json(saved);
      });
      return result;
    }
    if (method === 'DELETE' && part) {
      const result = await db.transaction(async (transaction) => {
        const [existing] = await transaction.select().from(proposals).where(scope).for('update');
        if (!existing) return { response: notFound() };
        if (!editable.includes(existing.status)) return { response: locked() };
        if (!photoIds(existing.areas).includes(part)) return { response: json({ error: 'Photo not found.' }, 404) };
        const areas = existing.areas.map((entry) => ({ ...entry, photos: entry.photos.filter((photo) => photo !== part) }));
        const [saved] = await transaction.update(proposals).set({ areas, updatedAt: new Date() }).where(scope).returning();
        return { saved };
      });
      if (result.response) return result.response;
      await discardPhotos(context, owner, id, [part]);
      return json(result.saved);
    }
    return json({ error: 'Method not allowed.' }, 405);
  }

  if (method !== 'POST' || part) return json({ error: 'Method not allowed.' }, 405);
  if (action === 'send') {
    const settings = await settingsFor(owner);
    const [existing] = await db.select().from(proposals).where(scope);
    if (!existing) return notFound();
    if (!editable.includes(existing.status)) return locked();
    if (expired(existing)) throw new InputError('The “valid until” date has passed. Choose a later date before sending.');
    const [saved] = await db.update(proposals).set({
      status: existing.status === 'Draft' ? 'Sent' : existing.status, shareToken: existing.shareToken ?? newToken(),
      sentAt: existing.sentAt ?? new Date(), sender: senderFrom(settings), updatedAt: new Date(),
    }).where(and(scope, inArray(proposals.status, editable))).returning();
    return saved ? synced(await syncAfter(saved, existing.status === 'Draft' ? 'Sent' : undefined, createContact)) : locked();
  }
  if (action === 'withdraw') {
    const [saved] = await db.update(proposals).set({ status: 'Draft', shareToken: null, sentAt: null, viewedAt: null, updatedAt: new Date() })
      .where(and(scope, inArray(proposals.status, open))).returning();
    return saved ? synced(await syncAfter(saved, 'Draft', createContact)) : json({ error: 'Only a sent proposal can be withdrawn.' }, 409);
  }
  if (action === 'duplicate') {
    const [existing] = await db.select().from(proposals).where(scope);
    if (!existing) return notFound();
    const { id: _id, bidId: _bid, shareToken: _token, sentAt: _sent, viewedAt: _viewed, respondedAt: _responded, acceptedOption: _accepted, signerName: _signer, signerTitle: _title, clientNote: _note, createdAt: _created, ...copy } = existing;
    const result = await db.transaction(async (transaction) => {
      const [saved] = await transaction.insert(proposals).values({ ...copy, propertyName: existing.propertyName.slice(0, 131) + ' (copy)', status: 'Draft', validUntil: null, areas: existing.areas.map((area) => ({ ...area, photos: [] })), updatedAt: new Date() }).returning();
      return syncBid(transaction, saved, { createContact });
    });
    return synced(result, 201);
  }
  return json({ error: 'Not found.' }, 404);
}

const clientView = (proposal: Proposal) => clientProposalView(proposal, today());

// Public route for the client link. The unguessable token is the only credential, so it exposes the client-facing proposal only.
export async function proposalViewRoute(request: Request, context: Context, path: string, tools: Validators) {
  const match = /^\/api\/proposal-view\/([\w-]+)(?:\/photos\/([\da-f-]{36})|\/(logo))?$/i.exec(path);
  if (!match || !tokenPattern.test(match[1])) return json({ error: 'This proposal link is not valid.' }, 404);
  const [, token, photoId, logo] = match;
  const scope = eq(proposals.shareToken, token);
  try {
    if (logo) {
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      const [row] = await db.select({ owner: proposals.owner, sender: proposals.sender }).from(proposals).where(scope);
      if (!row?.sender?.logo) return json({ error: 'Logo not found.' }, 404);
      return await readStoredLogo(context, row.owner, row.sender.logo);
    }
    if (request.method === 'GET' && photoId) {
      const [row] = await db.select({ id: proposals.id, owner: proposals.owner, areas: proposals.areas }).from(proposals).where(scope);
      if (!row || !photoIds(row.areas).includes(photoId)) return json({ error: 'Photo not found.' }, 404);
      return await readStoredPhoto(context, row.owner, row.id, photoId);
    }
    if (request.method === 'GET') {
      const [row] = await db.select().from(proposals).where(scope);
      if (!row) return json({ error: 'This proposal link is no longer active. Ask the sender for a new link.' }, 404);
      if (row.status === 'Sent') {
        const [viewed] = await db.update(proposals).set({ status: 'Viewed', viewedAt: new Date() }).where(and(scope, eq(proposals.status, 'Sent'))).returning();
        return json(clientView(viewed ?? row));
      }
      return json(clientView(row));
    }
    if (request.method !== 'POST' || photoId) return json({ error: 'Method not allowed.' }, 405);
    if (request.headers.get('sec-fetch-site') === 'cross-site' || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: 'Send a same-origin JSON request.' }, 415);
    const body = await readObject(request, 4000);
    const [row] = await db.select().from(proposals).where(scope);
    if (!row) return json({ error: 'This proposal link is no longer active. Ask the sender for a new link.' }, 404);
    if (!open.includes(row.status)) return json({ error: 'A response has already been recorded for this proposal.' }, 409);
    if (expired(row)) return json({ error: 'This proposal has expired. Ask the sender for an updated proposal.' }, 409);
    let values: Partial<Proposal>;
    if (body.action === 'accept') {
      const option = row.options.find(({ id }) => id === body.optionId);
      if (!option) throw new InputError('Choose a service option.');
      if (body.agree !== true) throw new InputError('Confirm that you agree to the terms.');
      const quote = optionQuote(row.pricing, option);
      values = { status: 'Accepted', acceptedOption: { id: option.id, name: option.name, visits: option.visits, extras: option.extras, amount: quote.amount, estimatedProfit: quote.estimatedProfit },
        signerName: tools.text(body.signerName, 140, true), signerTitle: tools.text(body.signerTitle, 140), clientNote: tools.text(body.note, 1000) || null };
    } else if (body.action === 'decline') {
      values = { status: 'Declined', clientNote: tools.text(body.note, 1000) || null, signerName: tools.text(body.signerName, 140) || null };
    } else throw new InputError('Choose to accept or decline the proposal.');
    const [saved] = await db.update(proposals).set({ ...values, respondedAt: new Date(), updatedAt: new Date() }).where(and(scope, inArray(proposals.status, open))).returning();
    if (saved) await syncAfter(saved, saved.status === 'Accepted' ? 'Won' : 'Lost', false);
    return saved ? json(clientView(saved)) : json({ error: 'A response has already been recorded for this proposal.' }, 409);
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, 400);
    console.error('CRM: Proposal link request failed.');
    return json({ error: 'This proposal is temporarily unavailable. Please try again.' }, 503);
  }
}
