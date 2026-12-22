import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import type { Context } from '@netlify/server';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { connections, contacts } from '../../db/schema.js';
import { json } from './access.js';
import { checkConnection, domainOf, LookupError, pollDetails, providers, revealDetails, searchCompanies, searchPeople, type Credentials, type Details, type Hit, type Provider } from './prospecting-providers.js';

const store = () => getStore({ name: 'crm-prospecting-key-material', consistency: 'strong' });
const scope = (owner: string) => and(eq(connections.owner, owner), eq(connections.provider, 'prospecting'));
const lock = (owner: string) => sql`select pg_advisory_xact_lock(hashtextextended(${owner}, 492701))`;
const isId = (id: unknown): id is string => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
const keyPath = (namespace: string, owner: string, version: string) => `${namespace}/${encodeURIComponent(owner)}/${version}`;
const isProvider = (value: unknown): value is Provider => typeof value === 'string' && Object.hasOwn(providers, value);
type Selection = { kind: 'person' | 'company'; hit: Hit };
type Pending = { kind: 'person' | 'company'; job: string; email: boolean; phone: boolean };

function seal(credentials: Credentials, key: Buffer, path: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Uint8Array.from(key), Uint8Array.from(iv));
  cipher.setAAD(new TextEncoder().encode(path));
  const encrypted = [iv, cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final(), cipher.getAuthTag()];
  return Buffer.concat(encrypted.map((part) => Uint8Array.from(part))).toString('base64url');
}

function unseal(value: string, key: Buffer, path: string): Credentials {
  try {
    const bytes = Uint8Array.from(Buffer.from(value, 'base64url'));
    const cipher = createDecipheriv('aes-256-gcm', Uint8Array.from(key), bytes.subarray(0, 12));
    cipher.setAAD(new TextEncoder().encode(path));
    cipher.setAuthTag(bytes.subarray(-16));
    return JSON.parse(cipher.update(bytes.subarray(12, -16), undefined, 'utf8') + cipher.final('utf8'));
  } catch { throw new LookupError('This provider connection needs to be reconnected.', 409); }
}

function signatures(key: Buffer, context: string) {
  const sign = (body: string, purpose: string) => createHmac('sha256', Uint8Array.from(key)).update(`${purpose}\0${context}\0${body}`).digest('base64url');
  return {
    mint(data: Selection | Pending, purpose: string) {
      const body = Buffer.from(JSON.stringify({ ...data, expires: Date.now() + 15 * 60_000 })).toString('base64url');
      return `${body}.${sign(body, purpose)}`;
    },
    read<Value>(token: unknown, purpose: string): Value {
      try {
        if (typeof token !== 'string' || token.length > 4000) throw new Error();
        const [body, signature, extra] = token.split('.');
        const expected = new TextEncoder().encode(sign(body, purpose));
        const received = new TextEncoder().encode(signature);
        if (extra !== undefined || expected.length !== received.length || !timingSafeEqual(expected, received)) throw new Error();
        const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (data.expires <= Date.now()) throw new Error();
        return data;
      } catch { throw new LookupError('This lookup expired or belongs to a different profile. Run the search again.', 409); }
    },
  };
}

async function deleteKey(path: string) {
  try { await store().delete(path); }
  catch { console.error('CRM: Could not remove disconnected prospecting key material.'); }
}

function limitedDetails(details: Details, email: boolean, phone: boolean) {
  return { ...details, email: email ? details.email : undefined, phone: phone ? details.phone : undefined, restrictedPhone: phone && details.restrictedPhone };
}

export async function lookupRoute(request: Request, context: Context, owner: string, action: string) {
  try {
    const method = request.method;
    if (!(action === 'connection' ? ['GET', 'PUT', 'DELETE'].includes(method) : method === 'POST')) return json({ error: 'Method not allowed.' }, 405);
    const namespace = context.deploy.context === 'production' ? 'production' : 'non-production';
    const [row] = await db.select().from(connections).where(scope(owner));
    const [version = '', encrypted = ''] = row?.credential.split('.') ?? [];
    const path = isId(version) ? keyPath(namespace, owner, version) : null;
    const keyForRow = async () => path ? store().get(path, { type: 'text' }) : null;

    if (action === 'connection' && method === 'GET') {
      return json({ provider: path && isProvider(row?.label) && await keyForRow() ? row.label : null, defaultProvider: 'apollo' });
    }
    if (action === 'connection' && method === 'DELETE') {
      const deleted = await db.transaction(async (transaction) => {
        await transaction.execute(lock(owner));
        const [active] = await transaction.delete(connections).where(scope(owner)).returning({ credential: connections.credential });
        return active?.credential.split('.')[0];
      });
      if (isId(deleted)) await deleteKey(keyPath(namespace, owner, deleted));
      return json({ provider: null, defaultProvider: 'apollo' });
    }

    const raw = await request.text();
    if (raw.length > 12_000) throw new LookupError('This lookup request was too large.', 413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new LookupError('Enter valid lookup details.');

    if (action === 'connection') {
      const { provider } = body;
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
      if (!isProvider(provider) || !/^[\x21-\x7e]{1,2048}$/.test(key) || (provider === 'zoominfo' && !/^[\w.-]{1,256}$/.test(clientId))) throw new LookupError('Enter valid credentials for the selected provider.');
      const credentials = { provider, key, ...(provider === 'zoominfo' ? { clientId } : {}) };
      await checkConnection(credentials);
      const nextVersion = randomUUID();
      const nextPath = keyPath(namespace, owner, nextVersion);
      const encryptionKey = randomBytes(32);
      const value = { owner, provider: 'prospecting', label: provider, credential: `${nextVersion}.${seal(credentials, encryptionKey, nextPath)}` };
      await store().set(nextPath, encryptionKey.toString('base64url'));
      let previousVersion;
      try {
        previousVersion = await db.transaction(async (transaction) => {
          await transaction.execute(lock(owner));
          const [previous] = await transaction.select({ credential: connections.credential }).from(connections).where(scope(owner));
          await transaction.insert(connections).values(value).onConflictDoUpdate({ target: [connections.owner, connections.provider], set: { label: value.label, credential: value.credential } });
          return previous?.credential.split('.')[0];
        });
      } catch (error) { await deleteKey(nextPath); throw error; }
      if (isId(previousVersion)) await deleteKey(keyPath(namespace, owner, previousVersion));
      return json({ provider, defaultProvider: 'apollo' });
    }

    if (!isId(body.profileId)) throw new LookupError('Choose a valid profile.');
    const [profile] = await db.select().from(contacts).where(and(eq(contacts.owner, owner), eq(contacts.id, body.profileId)));
    if (!profile) throw new LookupError('Profile not found.', 404);
    const responseKey = await keyForRow();
    if (!row || !path || !responseKey) throw new LookupError('Connect a lookup provider to get started.', 409);
    const encryptionKey = Buffer.from(responseKey, 'base64url');
    const credentials = unseal(encrypted, encryptionKey, path);
    const signed = signatures(encryptionKey, `${path}:${profile.id}`);

    if (action === 'poll') {
      const pending = signed.read<Pending>(body.token, 'pending');
      const details = await pollDetails(credentials, pending.job, pending.kind);
      return json(details ? { details: limitedDetails(details, pending.email, pending.phone) } : { pending: true });
    }

    const [business] = profile.businessId ? await db.select({ website: contacts.website }).from(contacts)
      .where(and(eq(contacts.owner, owner), eq(contacts.id, profile.businessId), eq(contacts.person, ''))) : [];
    const website = domainOf(profile.website || business?.website);
    if (action === 'search') {
      const page = typeof body.page === 'number' && Number.isInteger(body.page) && body.page >= 1 && body.page <= 500 ? body.page : 1;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 100) : '';
      const company = body.company ? signed.read<Selection>(body.company, 'selection') : undefined;
      if (company && company.kind !== 'company') throw new LookupError('Choose a matching business.');
      if (!website && !company && profile.company) {
        const results = await searchCompanies(credentials, profile.company, page);
        return json({ kind: 'company', more: results.more && page < 500, rows: results.rows.map((hit) => ({ ...hit, token: signed.mint({ kind: 'company', hit }, 'selection') })) });
      }
      if (!profile.person && !website && !company) throw new LookupError('Add a business name or website to narrow this search.');
      const results = await searchPeople(credentials, { ...profile, website }, company?.hit, title, page);
      return json({ kind: 'person', more: results.more && page < 500, rows: results.rows.map((hit) => ({ ...hit, token: signed.mint({ kind: 'person', hit }, 'selection') })) });
    }

    const selected: Selection = body.token ? signed.read<Selection>(body.token, 'selection') : {
      kind: 'company', hit: { id: '', name: profile.company, domain: website, title: '', company: '', location: '' },
    };
    if (selected.kind === 'company' && (profile.person || !selected.hit.id && !selected.hit.domain)) throw new LookupError('Choose a matching business or add its website.');
    const decisionMaker = selected.kind === 'person' && !profile.person;
    const options = { email: selected.kind === 'person' && (decisionMaker || !profile.email), phone: decisionMaker || !profile.phone };
    if (!options.email && !options.phone) throw new LookupError('This profile already has the available contact fields.');
    const { details, job } = await revealDetails(credentials, selected.hit, selected.kind, options);
    return json({ details: limitedDetails(details, options.email, options.phone), ...(job ? { token: signed.mint({ ...options, kind: selected.kind, job }, 'pending') } : {}) });
  } catch (error) {
    if (error instanceof LookupError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: 'Send valid JSON.' }, 400);
    console.error('CRM: Prospecting request failed.');
    return json({ error: 'Lookup is temporarily unavailable.' }, 503);
  }
}
