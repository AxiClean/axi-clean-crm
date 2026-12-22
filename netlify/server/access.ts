import { and, eq, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { clientBuildings, workspaceMembers } from '../../db/schema.js';
import { permissionSections } from '../../src/workspace-model.js';

export type Actor = { id: string; email: string };
type Permissions = Record<string, 'view' | 'edit'>;
export type Access = { owner: string; actor: Actor; moderator: boolean; permissions: Permissions; buildingIds: string[] | null };

export class InputError extends Error {}
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const forbidden = () => json({ error: 'You don’t have access to do that in this workspace.' }, 403);
const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);

export async function resolveAccess(actor: Actor, workspace?: string | null): Promise<Access | null> {
  if (!workspace || workspace === actor.id) return { owner: actor.id, actor, moderator: true, permissions: {}, buildingIds: null };
  if (!isUuid(workspace)) return null;
  const [membership] = await db.select().from(workspaceMembers).where(and(eq(workspaceMembers.owner, workspace), eq(workspaceMembers.userId, actor.id)));
  return membership ? { owner: workspace, actor, moderator: false, permissions: membership.permissions, buildingIds: membership.buildingIds } : null;
}

const memberMatch = (actor: Actor) => or(eq(workspaceMembers.userId, actor.id), and(isNull(workspaceMembers.userId), eq(workspaceMembers.email, actor.email)));

export async function readObject(request: Request, limit = 24000) {
  if (Number(request.headers.get('content-length')) > limit) throw new InputError('The request is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new InputError('Enter the required details.');
  const decoder = new TextDecoder();
  let raw = '';
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > limit) { await reader.cancel(); throw new InputError('The request is too large.'); }
      raw += decoder.decode(chunk.value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  let body: unknown;
  try { body = JSON.parse(raw + decoder.decode()); } catch { throw new InputError('Send a valid request.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InputError('Enter the required details.');
  return body as Record<string, unknown>;
}

export async function teamRoute(request: Request, path: string, actor: Actor, access?: Access) {
  const { method } = request;
  if (path === '/api/workspaces' && method === 'GET') {
    const rows = await db.select({ id: workspaceMembers.id, owner: workspaceMembers.owner, label: workspaceMembers.workspaceLabel, userId: workspaceMembers.userId }).from(workspaceMembers).where(memberMatch(actor));
    return json(rows.map(({ userId, ...row }) => ({ ...row, joined: Boolean(userId) })));
  }
  const invite = /^\/api\/workspaces\/([\da-f-]+)\/join$/i.exec(path);
  if (invite && method === 'POST' && isUuid(invite[1])) {
    const [joined] = await db.update(workspaceMembers).set({ userId: actor.id }).where(and(eq(workspaceMembers.id, invite[1]), memberMatch(actor))).returning({ owner: workspaceMembers.owner });
    return joined ? json(joined) : json({ error: 'No invitation is available for your verified email.' }, 404);
  }
  if (!access?.moderator) return forbidden();
  const match = /^\/api\/team(?:\/([\da-f-]+))?$/i.exec(path);
  if (!match || (match[1] && !isUuid(match[1]))) return json({ error: 'Not found.' }, 404);
  const [, id] = match;
  const { owner } = access;
  if (!id && method === 'GET') {
    const rows = await db.select().from(workspaceMembers).where(eq(workspaceMembers.owner, owner)).orderBy(workspaceMembers.email);
    return json(rows.map(({ userId, ...row }) => ({ ...row, joined: Boolean(userId) })));
  }
  if (id && method === 'DELETE') {
    const [removed] = await db.delete(workspaceMembers).where(and(eq(workspaceMembers.id, id), eq(workspaceMembers.owner, owner))).returning({ id: workspaceMembers.id });
    return removed ? json(removed) : json({ error: 'Team member not found.' }, 404);
  }
  if ((!id && method !== 'POST') || (id && method !== 'PATCH')) return json({ error: 'Method not allowed.' }, 405);
  const body = await readObject(request);
  const permissions: Permissions = {};
  if (!body.permissions || typeof body.permissions !== 'object' || Array.isArray(body.permissions)) throw new InputError('Choose permissions for this teammate.');
  for (const [key, level] of Object.entries(body.permissions)) {
    if (!Object.hasOwn(permissionSections, key) || !['view', 'edit'].includes(level)) throw new InputError('Choose valid permissions.');
    permissions[key] = level as 'view' | 'edit';
  }
  let buildingIds: string[] | null = null;
  if (body.buildingIds !== null && body.buildingIds !== undefined) {
    if (!Array.isArray(body.buildingIds) || !body.buildingIds.every(isUuid) || body.buildingIds.length > 300) throw new InputError('Choose valid buildings.');
    const buildings = await db.select({ id: clientBuildings.id }).from(clientBuildings).where(eq(clientBuildings.owner, owner));
    const owned = new Set(buildings.map((building) => building.id));
    buildingIds = [...new Set<string>(body.buildingIds)];
    if (buildingIds.some((building) => !owned.has(building))) throw new InputError('Choose buildings from this workspace.');
  }
  if (id) {
    const [saved] = await db.update(workspaceMembers).set({ permissions, buildingIds }).where(and(eq(workspaceMembers.id, id), eq(workspaceMembers.owner, owner))).returning({ id: workspaceMembers.id });
    return saved ? json(saved) : json({ error: 'Team member not found.' }, 404);
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || email === actor.email) throw new InputError('Enter a teammate’s email address, not your own.');
  const [saved] = await db.insert(workspaceMembers).values({ owner, workspaceLabel: actor.email, email, permissions, buildingIds }).onConflictDoNothing({ target: [workspaceMembers.owner, workspaceMembers.email] }).returning({ id: workspaceMembers.id });
  return saved ? json(saved, 201) : json({ error: 'That email is already on your team.' }, 409);
}
