import { getStore } from '@netlify/blobs';
import type { Context } from '@netlify/server';
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { checklistNotes, checklistPhotos, checklists, clientBuildings, clients } from '../../db/schema.js';
import { allowed, frequencies, scheduledOn } from '../../src/workspace-model.js';
import { forbidden, InputError, json, readObject, type Access } from './access.js';

type Validators = {
  uuid: (value: unknown) => string;
  day: (value: unknown) => string;
  text: (value: unknown, max?: number, required?: boolean) => string;
  photoType: (bytes: Uint8Array) => string | null;
  readPhoto: (request: Request) => Promise<ArrayBuffer | null>;
};

export async function seedBuildings(database: Pick<typeof db, 'insert'>, owner: string, clientId: string, locations: { name: string }[]) {
  if (locations.length) await database.insert(clientBuildings).values(locations.map(({ name }) => ({ owner, clientId, name, sourceLocation: name })))
    .onConflictDoNothing({ target: [clientBuildings.clientId, clientBuildings.sourceLocation] });
}

export async function operationData(access: Access) {
  const buildings = allowed(access, 'buildings') && (access.buildingIds === null || access.buildingIds.length) ? await db.select().from(clientBuildings).where(and(
    eq(clientBuildings.owner, access.owner), access.buildingIds === null ? undefined : inArray(clientBuildings.id, access.buildingIds),
  )).orderBy(clientBuildings.name) : [];
  const schedules = buildings.length ? await db.select().from(checklists).where(and(eq(checklists.owner, access.owner), inArray(checklists.buildingId, buildings.map(({ id }) => id)))).orderBy(checklists.startsOn, checklists.title) : [];
  return { buildings, schedules };
}

function evidenceStore() { return getStore({ name: 'crm-checklist-evidence', consistency: 'strong' }); }
function evidenceKey(owner: string, id: string, namespace: string) { return `${namespace}/${encodeURIComponent(owner)}/${id}`; }

function checklistLocation(value: unknown) {
  if (value == null) return null;
  const invalid = () => new InputError('Send valid checklist location coordinates and accuracy.');
  if (typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const { latitude, longitude, accuracy } = value as Record<string, unknown>;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180
    || typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0) throw invalid();
  return { latitude, longitude, accuracy, capturedAt: new Date().toISOString() };
}

function photoLocation(request: Request) {
  const header = request.headers.get('x-checklist-location');
  if (header === null) return null;
  if (header.length > 256) throw new InputError('Send valid checklist location coordinates and accuracy.');
  let value: unknown;
  try { value = JSON.parse(header); } catch { throw new InputError('Send valid checklist location coordinates and accuracy.'); }
  return checklistLocation(value);
}

const noteColumns = { checklistId: checklistNotes.checklistId, due: checklistNotes.due, item: checklistNotes.item,
  body: checklistNotes.body, updatedAt: checklistNotes.updatedAt, updatedBy: checklistNotes.updatedBy, location: checklistNotes.location };
const photoColumns = { id: checklistPhotos.id, checklistId: checklistPhotos.checklistId, due: checklistPhotos.due, item: checklistPhotos.item,
  uploadedAt: checklistPhotos.uploadedAt, uploadedBy: checklistPhotos.uploadedBy, location: checklistPhotos.location };

async function readReport(url: URL, access: Access, { day, uuid }: Validators) {
  const from = day(url.searchParams.get('from'));
  const to = day(url.searchParams.get('to'));
  if (to < from) throw new InputError('Choose an end date on or after the start date.');
  const client = url.searchParams.get('client');
  const requested = url.searchParams.getAll('building');
  if (requested.length > 300) throw new InputError('Choose up to 300 specific buildings or select all matching buildings.');
  const ids = [...new Set(requested.map(uuid))];
  const { owner, buildingIds } = access;
  const buildings = buildingIds?.length === 0 ? [] : await db.select({ id: clientBuildings.id, clientId: clientBuildings.clientId,
    name: clientBuildings.name, address: clientBuildings.address }).from(clientBuildings).where(and(
    eq(clientBuildings.owner, owner), client ? eq(clientBuildings.clientId, uuid(client)) : undefined,
    ids.length ? inArray(clientBuildings.id, ids) : undefined, buildingIds === null ? undefined : inArray(clientBuildings.id, buildingIds),
  )).orderBy(clientBuildings.name);
  const empty = { from, to, buildings, schedules: [], photos: [], notes: [] };
  if (!buildings.length) return json(empty);
  const scheduleScope = and(eq(checklists.owner, owner), inArray(checklists.buildingId, buildings.map(({ id }) => id)),
    lte(checklists.startsOn, to), or(isNull(checklists.endsOn), gte(checklists.endsOn, from)));
  const [schedules, photos, notes] = await Promise.all([
    db.select({ id: checklists.id, buildingId: checklists.buildingId, title: checklists.title, items: checklists.items,
      startsOn: checklists.startsOn, endsOn: checklists.endsOn, repeats: checklists.repeats }).from(checklists).where(scheduleScope),
    db.select(photoColumns).from(checklistPhotos).innerJoin(checklists, eq(checklists.id, checklistPhotos.checklistId))
      .where(and(scheduleScope, eq(checklistPhotos.owner, owner), gte(checklistPhotos.due, from), lte(checklistPhotos.due, to)))
      .orderBy(checklistPhotos.uploadedAt, checklistPhotos.id),
    db.select(noteColumns).from(checklistNotes).innerJoin(checklists, eq(checklists.id, checklistNotes.checklistId))
      .where(and(scheduleScope, eq(checklistNotes.owner, owner), gte(checklistNotes.due, from), lte(checklistNotes.due, to))),
  ]);
  return json({ from, to, buildings, schedules, photos, notes });
}

export async function operationsRoute(request: Request, context: Context, url: URL, access: Access, tools: Validators) {
  const [, , resource, rawId, rawDay, rawItem, extra] = url.pathname.split('/');
  const { method } = request;
  const { owner } = access;
  const { uuid, day, text, photoType, readPhoto } = tools;
  if (!allowed(access, 'buildings', method !== 'GET')) return forbidden();
  if (extra) return json({ error: 'Not found.' }, 404);
  const id = rawId ? uuid(rawId) : null;
  const buildingScope = (buildingId: string) => and(eq(clientBuildings.id, buildingId), eq(clientBuildings.owner, owner));
  const mayUse = (buildingId: string) => access.buildingIds === null || access.buildingIds.includes(buildingId);
  const namespace = context.deploy.context === 'production' ? 'production' : 'preview';
  if (resource === 'building-report') return method === 'GET' && !id && !rawDay ? readReport(url, access, tools) : json({ error: 'Method not allowed.' }, 405);
  if (resource === 'checklist-notes') {
    if (method === 'GET' && !id && !rawDay) {
      const due = day(url.searchParams.get('day'));
      if (access.buildingIds?.length === 0) return json([]);
      const rows = await db.select(noteColumns).from(checklistNotes).innerJoin(checklists, eq(checklists.id, checklistNotes.checklistId))
        .where(and(eq(checklistNotes.owner, owner), eq(checklists.owner, owner), eq(checklistNotes.due, due),
          access.buildingIds === null ? undefined : inArray(checklists.buildingId, access.buildingIds)));
      return json(rows);
    }
    if (method !== 'PATCH' || !id || !rawDay || !rawItem || !/^\d{1,2}$/.test(rawItem)) return json({ error: 'Method not allowed.' }, 405);
    const due = day(rawDay);
    const item = Number(rawItem);
    const body = await readObject(request);
    if (typeof body.note !== 'string') throw new InputError('Enter a note or leave it blank to clear it.');
    const note = text(body.note, 2000);
    const location = note ? checklistLocation(body.location) : null;
    return db.transaction(async (transaction) => {
      const [checklist] = await transaction.select().from(checklists).where(and(eq(checklists.id, id), eq(checklists.owner, owner))).for('update');
      if (!checklist || !mayUse(checklist.buildingId) || item >= checklist.items.length || !scheduledOn(checklist, due)) return json({ error: 'Checklist item not found for that date.' }, 404);
      if (!note) {
        await transaction.delete(checklistNotes).where(and(eq(checklistNotes.owner, owner), eq(checklistNotes.checklistId, id), eq(checklistNotes.due, due), eq(checklistNotes.item, item)));
        return json({ note: null });
      }
      const values = { body: note, updatedBy: access.actor.email, updatedAt: new Date(), ...(location && { location }) };
      const [saved] = await transaction.insert(checklistNotes).values({ owner, checklistId: id, due, item, ...values }).onConflictDoUpdate({
        target: [checklistNotes.checklistId, checklistNotes.due, checklistNotes.item], set: values, setWhere: eq(checklistNotes.owner, owner),
      }).returning(noteColumns);
      return json({ note: saved });
    });
  }
  if (resource === 'buildings') {
    if ((!id && method !== 'POST') || (id && method !== 'PATCH') || rawDay) return json({ error: 'Method not allowed.' }, 405);
    if ((!id && access.buildingIds !== null) || (id && !mayUse(id))) return forbidden();
    const body = await readObject(request);
    const values = { name: text(body.name, 140, true), address: text(body.address, 500) };
    if (id) {
      const [row] = await db.update(clientBuildings).set(values).where(buildingScope(id)).returning();
      return row ? json(row) : json({ error: 'Building not found.' }, 404);
    }
    const clientId = uuid(body.clientId);
    const [client] = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, clientId), eq(clients.owner, owner)));
    if (!client) return json({ error: 'Client not found.' }, 404);
    const [row] = await db.insert(clientBuildings).values({ owner, clientId, ...values }).returning();
    return json(row, 201);
  }
  if (resource === 'checklists') {
    if ((!id && method !== 'POST') || (id && !['PATCH', 'DELETE'].includes(method)) || rawDay) return json({ error: 'Method not allowed.' }, 405);
    if (id) {
      const body = method === 'PATCH' ? await readObject(request) : {};
      return db.transaction(async (transaction) => {
        const scope = and(eq(checklists.id, id), eq(checklists.owner, owner));
        const [existing] = await transaction.select().from(checklists).where(scope).for('update');
        if (!existing || !mayUse(existing.buildingId)) return json({ error: 'Checklist not found.' }, 404);
        const [latestPhoto] = await transaction.select({ due: checklistPhotos.due }).from(checklistPhotos).where(and(eq(checklistPhotos.checklistId, id), eq(checklistPhotos.owner, owner))).orderBy(desc(checklistPhotos.due)).limit(1);
        const [latestNote] = await transaction.select({ due: checklistNotes.due }).from(checklistNotes).where(and(eq(checklistNotes.checklistId, id), eq(checklistNotes.owner, owner))).orderBy(desc(checklistNotes.due)).limit(1);
        const latestDay = [latestPhoto?.due ?? '', latestNote?.due ?? ''].sort().at(-1)!;
        if (method === 'DELETE') {
          if (latestDay) return json({ error: 'This checklist has photos or work notes. Set an end date to stop future occurrences without removing that history.' }, 409);
          await transaction.delete(checklists).where(scope);
          return json({ id });
        }
        const endsOn = body.endsOn ? day(body.endsOn) : null;
        if (endsOn && (endsOn < existing.startsOn || endsOn < latestDay)) throw new InputError('The end date can’t hide existing work or be earlier than the start date.');
        const [saved] = await transaction.update(checklists).set({ title: text(body.title, 180, true), endsOn }).where(scope).returning();
        return json(saved);
      });
    }
    const body = await readObject(request);
    const buildingId = uuid(body.buildingId);
    if (!mayUse(buildingId)) return forbidden();
    const [building] = await db.select({ id: clientBuildings.id }).from(clientBuildings).where(buildingScope(buildingId));
    if (!building) return json({ error: 'Building not found.' }, 404);
    const startsOn = day(body.startsOn);
    const endsOn = body.endsOn ? day(body.endsOn) : null;
    if (endsOn && endsOn < startsOn) throw new InputError('The end date must be on or after the start date.');
    if (typeof body.repeats !== 'string' || !Object.hasOwn(frequencies, body.repeats)) throw new InputError('Choose a repeat schedule.');
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) throw new InputError('Enter between 1 and 30 checklist items.');
    const [saved] = await db.insert(checklists).values({ owner, buildingId, title: text(body.title, 180, true), startsOn, endsOn,
      repeats: body.repeats as keyof typeof frequencies, items: body.items.map((item) => text(item, 240, true)),
    }).returning();
    return json(saved, 201);
  }
  if (method === 'GET' && !id) {
    const date = day(url.searchParams.get('day'));
    if (access.buildingIds?.length === 0) return json([]);
    const rows = await db.select(photoColumns)
      .from(checklistPhotos).innerJoin(checklists, eq(checklists.id, checklistPhotos.checklistId)).where(and(
        eq(checklistPhotos.owner, owner), eq(checklists.owner, owner), eq(checklistPhotos.due, date),
        access.buildingIds === null ? undefined : inArray(checklists.buildingId, access.buildingIds),
      )).orderBy(checklistPhotos.uploadedAt);
    return json(rows);
  }
  if (method === 'GET' && id && !rawDay) {
    const [photo] = await db.select({ buildingId: checklists.buildingId }).from(checklistPhotos).innerJoin(checklists, eq(checklists.id, checklistPhotos.checklistId))
      .where(and(eq(checklistPhotos.id, id), eq(checklistPhotos.owner, owner), eq(checklists.owner, owner)));
    if (!photo || !mayUse(photo.buildingId)) return json({ error: 'Photo not found.' }, 404);
    const store = evidenceStore();
    const image = await store.getWithMetadata(evidenceKey(owner, id, namespace), { type: 'stream' }) ?? (namespace === 'preview' ? await store.getWithMetadata(evidenceKey(owner, id, 'production'), { type: 'stream' }) : null);
    const type = image?.metadata?.type;
    if (!image || typeof type !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) return json({ error: 'Photo not found.' }, 404);
    return new Response(image.data, { headers: { 'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (method !== 'POST' || !id || !rawDay || !rawItem || !/^\d{1,2}$/.test(rawItem)) return json({ error: 'Method not allowed.' }, 405);
  const due = day(rawDay);
  const item = Number(rawItem);
  const type = request.headers.get('content-type') ?? '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new InputError('Choose a JPEG, PNG, or WebP image.');
  const location = photoLocation(request);
  if (Number(request.headers.get('content-length')) > 2 * 1024 * 1024) return json({ error: 'Choose an image under 2 MB.' }, 413);
  const bytes = await readPhoto(request);
  if (!bytes) return json({ error: 'Choose an image under 2 MB.' }, 413);
  if (photoType(new Uint8Array(bytes)) !== type) throw new InputError('Choose a valid JPEG, PNG, or WebP image.');
  const photoId = crypto.randomUUID();
  const key = evidenceKey(owner, photoId, namespace);
  let stored = false;
  try {
    return await db.transaction(async (transaction) => {
      const [checklist] = await transaction.select().from(checklists).where(and(eq(checklists.id, id), eq(checklists.owner, owner))).for('update');
      if (!checklist || !mayUse(checklist.buildingId) || item >= checklist.items.length || !scheduledOn(checklist, due)) return json({ error: 'Checklist item not found for that date.' }, 404);
      const [count] = await transaction.select({ total: sql<number>`count(*)::int` }).from(checklistPhotos).where(and(eq(checklistPhotos.checklistId, id), eq(checklistPhotos.owner, owner), eq(checklistPhotos.due, due), eq(checklistPhotos.item, item)));
      if (count.total >= 6) throw new InputError('This item already has six photos for this date.');
      await evidenceStore().set(key, bytes, { metadata: { type } });
      stored = true;
      const [saved] = await transaction.insert(checklistPhotos).values({ id: photoId, owner, checklistId: id, due, item, uploadedBy: access.actor.email, location }).returning();
      return json(saved, 201);
    });
  } catch (error) {
    if (stored) await evidenceStore().delete(key).catch(() => console.error('CRM: checklist photo cleanup failed.'));
    throw error;
  }
}
