import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { activities, bids, clientBuildings, clientMonths, clients, contacts, inventoryItems, tasks } from '../../db/schema.js';
import { activityKinds, bidStatuses, maxClientLocations, maxMoneyCents, maxStock } from '../../src/model.js';
import { importTypes } from '../../src/import-model.js';
import { allowed } from '../../src/workspace-model.js';
import { forbidden, InputError, json, readObject, type Access } from './access.js';
import { seedBuildings } from './operations.js';

type Helpers = { day: (value: unknown) => string; stageLabels: (owner: string, database: Pick<typeof db, 'select'>) => Promise<string[]> };
type Row = Record<string, unknown>;
const folded = (value: string) => value.trim().toLowerCase();
const idFor = async (owner: string, target: string, values: unknown) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([owner, target, values])));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

function cell(row: Row, key: string, limit: number, required = false) {
  const value = row[key];
  if (value != null && !['string', 'number', 'boolean'].includes(typeof value)) throw new InputError(`“${key}” must be a spreadsheet cell.`);
  const text = String(value ?? '').trim();
  if ((required && !text) || text.length > limit) throw new InputError(`Check the “${key}” column${required ? ' (required)' : ''}.`);
  return text;
}

function money(value: string, signed = false) {
  const normalized = value.replaceAll(',', '').replace(/^\$/, '');
  const cents = Math.round(Number(normalized) * 100);
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized) || !Number.isSafeInteger(cents) || cents < (signed ? -maxMoneyCents : 0) || cents > maxMoneyCents) throw new InputError('Enter a valid dollar amount, such as 1234.50.');
  return cents;
}

function flag(value: string) {
  const state = folded(value);
  if (!['', 'no', 'false', '0', 'yes', 'true', '1'].includes(state)) throw new InputError('Use Yes or No for checkbox columns.');
  return ['yes', 'true', '1'].includes(state);
}

export async function importRoute(request: Request, access: Access, helpers: Helpers) {
  if (!allowed(access, 'imports', true)) return forbidden();
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const { owner } = access;
  const body = await readObject(request, 1500000);
  const target = body.target;
  if (typeof target !== 'string' || !Object.hasOwn(importTypes, target)) throw new InputError('Choose a record type.');
  const kind = target as keyof typeof importTypes;
  const definition = importTypes[kind];
  if (!allowed(access, definition.section, true) || (kind === 'buildings' && access.buildingIds !== null)) return forbidden();
  if (!['contacts', 'businesses', 'buildings', 'inventory', 'monthly'].includes(kind) && !allowed(access, 'contacts')) return forbidden();
  if (['buildings', 'inventory', 'monthly'].includes(kind) && !allowed(access, 'clients')) return forbidden();
  if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 250) throw new InputError('Import between 1 and 250 rows at a time.');
  const rows = body.rows;
  return db.transaction(async (transaction) => {
    await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${owner}, 330821))`);
    const profiles = await transaction.select().from(contacts).where(eq(contacts.owner, owner));
    const accounts = await transaction.select().from(clients).where(eq(clients.owner, owner));
    const buildings = ['buildings', 'inventory', 'monthly'].includes(kind) ? await transaction.select().from(clientBuildings).where(eq(clientBuildings.owner, owner)) : [];
    const labels = await helpers.stageLabels(owner, transaction);
    const exact = (query: string, values: string[]) => values.some((value) => value && folded(query) === folded(value));
    function contact(reference: string, businessOnly = false) {
      const matches = profiles.filter((person) => (!businessOnly || !person.person) && exact(reference, [person.id, person.email, person.person || person.company, [person.person, person.company].filter(Boolean).join(' · ')]));
      if (matches.length !== 1) throw new InputError(`Use an existing, unique ${businessOnly ? 'business name' : 'contact email or profile name'} for “${reference}”.`);
      return matches[0];
    }
    function client(reference: string) {
      const matches = accounts.filter((account) => {
        const profile = profiles.find(({ id }) => id === account.contactId);
        return exact(reference, [account.id, profile?.company || profile?.person || '', account.service]);
      });
      if (matches.length !== 1) throw new InputError(`Use an existing, unique client name or ID for “${reference}”.`);
      return matches[0];
    }
    function buildingName(clientId: string, name: string) {
      const names = [...new Set([...buildings.filter((building) => building.clientId === clientId).map((building) => building.name),
        ...(accounts.find(({ id }) => id === clientId)?.locations ?? []).map((location) => location.name)])].filter((label) => folded(label) === folded(name));
      if (names.length !== 1) throw new InputError(`“${name}” must match a building on the selected client.`);
      return names[0];
    }
    const monthly = new Map<string, { clientId: string; month: string; locations: { name: string; revenue: number; profit: number }[] }>();
    let imported = 0, skipped = 0;
    for (const [index, input] of rows.entries()) {
      try {
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Enter a valid row.');
        const row = input as Row;
        const get = (key: string, limit = 180, required = false) => cell(row, key, limit, required);
        const isolate = (values: unknown) => idFor(owner, kind, values);
        let inserted: unknown;
        if (kind === 'contacts' || kind === 'businesses') {
          const person = kind === 'contacts' ? get('person', 140, true) : '';
          const business = person && get('business') ? contact(get('business'), true) : null;
          const company = business?.company ?? get('company', 140, !person);
          const email = get('email', 254).toLowerCase();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Enter a valid email address.');
          const stageText = get('stage');
          const stage = stageText ? labels.findIndex((label) => folded(label) === folded(stageText)) : 0;
          if (stage < 0) throw new InputError('The stage must match a saved relationship stage.');
          const values = { owner, person, company, email, phone: get('phone', 50), address: get('address', 500), businessId: business?.id ?? null, stage, priority: flag(get('priority')) };
          if (profiles.some((profile) => Boolean(person) === Boolean(profile.person) && (email ? folded(profile.email) === email : folded(profile.person) === folded(person) && folded(profile.company) === folded(company)))) { skipped += 1; continue; }
          const [profile] = await transaction.insert(contacts).values({ id: await isolate([person, company, email]), ...values }).onConflictDoNothing().returning();
          if (profile) profiles.push(profile);
          inserted = profile;
        } else if (kind === 'clients') {
          const contactId = contact(get('contact', 254, true)).id;
          const service = get('service');
          const names = [...new Set(get('buildings', 3000, true).split(/[;\n]/).map((name) => name.trim()).filter(Boolean))];
          if (!names.length || names.length > maxClientLocations || names.some((name) => name.length > 140)) throw new InputError(`Enter up to ${maxClientLocations} building names, separated by semicolons.`);
          if (accounts.some((account) => account.contactId === contactId && folded(account.service) === folded(service))) { skipped += 1; continue; }
          const locations = names.map((name) => ({ name, revenue: 0, profit: 0 }));
          const [account] = await transaction.insert(clients).values({ id: await isolate([contactId, service]), owner, contactId, service, locations, revenue: 0, cost: 0 }).onConflictDoNothing().returning();
          if (account) { accounts.push(account); await seedBuildings(transaction, owner, account.id, locations); }
          inserted = account;
        } else if (kind === 'buildings') {
          const clientId = client(get('client', 254, true)).id;
          const name = get('building', 140, true);
          const address = get('address', 500);
          if (buildings.some((building) => building.clientId === clientId && folded(building.name) === folded(name))) { skipped += 1; continue; }
          const [building] = await transaction.insert(clientBuildings).values({ id: await isolate([clientId, folded(name)]), owner, clientId, name, address }).onConflictDoNothing().returning();
          if (building) buildings.push(building);
          inserted = building;
        } else if (kind === 'tasks') {
          const values = { owner, contactId: contact(get('contact', 254, true)).id, title: get('title', 180, true), due: helpers.day(get('due', 10, true)) };
          const completedAt = flag(get('completed')) ? new Date() : null;
          [inserted] = await transaction.insert(tasks).values({ id: await isolate(values), ...values, completedAt }).onConflictDoNothing().returning({ id: tasks.id });
        } else if (kind === 'bids') {
          const statusInput = get('status');
          const status = statusInput ? bidStatuses.find((label) => folded(label) === folded(statusInput)) : bidStatuses[0];
          if (!status) throw new InputError(`Use a bid status: ${bidStatuses.join(', ')}.`);
          const period = folded(get('billingPeriod')) || 'monthly';
          if (period !== 'monthly' && period !== 'annual') throw new InputError('Use Monthly or Annual for the billing period.');
          const profit = get('estimatedProfit');
          const values = { owner, contactId: contact(get('contact', 254, true)).id, title: get('title', 180, true), amount: money(get('amount', 40, true)), estimatedProfit: profit ? money(profit, true) : null,
            billingPeriod: period, status, wonOn: status === 'Won' ? helpers.day(get('wonOn', 10, true)) : null } as const;
          [inserted] = await transaction.insert(bids).values({ id: await isolate(values), ...values }).onConflictDoNothing().returning({ id: bids.id });
        } else if (kind === 'activities') {
          const label = get('kind', 40, true);
          const activityKind = activityKinds.find((option) => folded(option) === folded(label));
          if (!activityKind) throw new InputError(`Use an activity type: ${activityKinds.join(', ')}.`);
          const when = get('occurredAt', 35, true);
          const occurredAt = new Date(when);
          if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2}))?$/.test(when) || !Number.isFinite(+occurredAt) || +occurredAt > Date.now() + 60000) throw new InputError('Use an activity date or an ISO timestamp with a timezone.');
          helpers.day(when.slice(0, 10));
          const reference = get('contact', 254, activityKind !== 'Drop-in');
          const values = { owner, kind: activityKind, occurredAt, contactId: reference ? contact(reference).id : null, notes: get('notes', 6000, activityKind === 'Note') };
          [inserted] = await transaction.insert(activities).values({ id: await isolate(values), ...values }).onConflictDoNothing().returning({ id: activities.id });
        } else if (kind === 'inventory') {
          const clientId = client(get('client', 254, true)).id;
          const location = buildingName(clientId, get('building', 140, true));
          const stock = (key: string, required = false) => {
            const value = get(key, 12, required);
            if (!value) return null;
            if (!/^\d+$/.test(value) || Number(value) > maxStock) throw new InputError(`“${key}” must be a whole stock quantity.`);
            return Number(value);
          };
          const reorderAt = stock('reorderAt');
          const targetStock = stock('targetStock');
          if ((reorderAt === null) !== (targetStock === null) || (reorderAt !== null && targetStock! <= reorderAt)) throw new InputError('Set a target above the reorder threshold, or leave both blank.');
          const values = { owner, clientId, location, name: get('name', 140, true), quantity: stock('quantity', true)!, reorderAt, targetStock };
          [inserted] = await transaction.insert(inventoryItems).values({ id: await isolate([clientId, location, values.name]), ...values }).onConflictDoNothing().returning({ id: inventoryItems.id });
        } else {
          const clientId = client(get('client', 254, true)).id;
          const value = get('month', 10, true);
          const month = helpers.day(value.length === 7 ? `${value}-01` : value);
          if (!month.endsWith('-01')) throw new InputError('Use YYYY-MM or the first day of a month.');
          const key = `${clientId}/${month}`;
          const group = monthly.get(key) ?? { clientId, month, locations: [] };
          const name = buildingName(clientId, get('building', 140, true));
          if (group.locations.some((location) => location.name === name)) throw new InputError('Use one row per building per client and month.');
          if (group.locations.length >= maxClientLocations) throw new InputError(`Each month supports up to ${maxClientLocations} buildings.`);
          group.locations.push({ name, revenue: money(get('revenue', 40, true)), profit: money(get('profit', 40, true), true) });
          monthly.set(key, group);
          continue;
        }
        if (inserted) imported += 1;
        else skipped += 1;
      } catch (error) {
        if (error instanceof InputError) {
          const rowNumber = Number.isSafeInteger(input?.sourceRow) && input.sourceRow >= 2 ? input.sourceRow : index + 2;
          throw new InputError(`Spreadsheet row ${rowNumber}: ${error.message} No rows were saved.`);
        }
        throw error;
      }
    }
    for (const group of monthly.values()) {
      const [result] = await transaction.insert(clientMonths).values({ owner, ...group }).onConflictDoNothing({ target: [clientMonths.clientId, clientMonths.month] }).returning({ id: clientMonths.id });
      if (result) imported += group.locations.length;
      else skipped += group.locations.length;
    }
    return json({ imported, skipped }, 201);
  });
}
