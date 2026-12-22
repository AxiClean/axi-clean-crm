import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { subscriptions } from '../../db/schema.js';
import { json, readObject, type Access } from './access.js';

export type SubscriptionInfo = {
  status: 'trial' | 'active' | 'expired' | 'canceled';
  trialStartedAt: string;
  trialEndsAt: string;
  subscribedAt: string | null;
  plan: string;
  price: number;
  priceDollars: number;
  daysRemaining: number;
  isTrial: boolean;
  isExpired: boolean;
  isActive: boolean;
  cardLast4?: string | null;
  cardBrand?: string | null;
};

export function formatSubscription(record: typeof subscriptions.$inferSelect, now = new Date()): SubscriptionInfo {
  const trialEnds = new Date(record.trialEndsAt);
  const msRemaining = trialEnds.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));

  let status = record.status;
  if (status === 'trial' && now > trialEnds) {
    status = 'expired';
  }

  return {
    status,
    trialStartedAt: record.trialStartedAt.toISOString(),
    trialEndsAt: record.trialEndsAt.toISOString(),
    subscribedAt: record.subscribedAt ? record.subscribedAt.toISOString() : null,
    plan: record.plan,
    price: record.price,
    priceDollars: Math.round(record.price / 100),
    daysRemaining,
    isTrial: status === 'trial',
    isExpired: status === 'expired',
    isActive: status === 'active',
    cardLast4: record.cardLast4,
    cardBrand: record.cardBrand,
  };
}

export async function getOrCreateSubscription(owner: string): Promise<SubscriptionInfo> {
  const [existing] = await db.select().from(subscriptions).where(eq(subscriptions.owner, owner));
  const now = new Date();
  if (!existing) {
    const trialStartedAt = now;
    const trialEndsAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days free trial
    const [inserted] = await db.insert(subscriptions).values({
      owner,
      status: 'trial',
      trialStartedAt,
      trialEndsAt,
      plan: 'monthly',
      price: 3900,
    }).onConflictDoNothing().returning();

    const record = inserted || (await db.select().from(subscriptions).where(eq(subscriptions.owner, owner)))[0];
    return formatSubscription(record, now);
  }
  return formatSubscription(existing, now);
}

export async function subscribeWorkspace(
  owner: string,
  paymentDetails?: { cardholderName?: string; cardNumber?: string; expDate?: string }
): Promise<SubscriptionInfo> {
  const now = new Date();
  const rawNumber = paymentDetails?.cardNumber?.replace(/\D/g, '') || '';
  const cardLast4 = rawNumber.length >= 4 ? rawNumber.slice(-4) : '4242';
  const cardBrand = rawNumber.startsWith('3') ? 'Amex' : rawNumber.startsWith('5') ? 'Mastercard' : 'Visa';

  await getOrCreateSubscription(owner);

  const [updated] = await db.update(subscriptions).set({
    status: 'active',
    subscribedAt: now,
    cardLast4,
    cardBrand,
    price: 3900,
  }).where(eq(subscriptions.owner, owner)).returning();

  return formatSubscription(updated, now);
}

export async function simulateTrial(owner: string, state: 'expired' | 'active' | 'reset'): Promise<SubscriptionInfo> {
  const now = new Date();
  await getOrCreateSubscription(owner);

  if (state === 'expired') {
    const trialEndsAt = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 1 day in the past
    const [updated] = await db.update(subscriptions).set({
      status: 'trial',
      trialEndsAt,
      subscribedAt: null,
    }).where(eq(subscriptions.owner, owner)).returning();
    return formatSubscription(updated, now);
  }

  if (state === 'active') {
    const [updated] = await db.update(subscriptions).set({
      status: 'active',
      subscribedAt: now,
      cardLast4: '4242',
      cardBrand: 'Visa',
    }).where(eq(subscriptions.owner, owner)).returning();
    return formatSubscription(updated, now);
  }

  // reset
  const trialEndsAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const [updated] = await db.update(subscriptions).set({
    status: 'trial',
    trialStartedAt: now,
    trialEndsAt,
    subscribedAt: null,
  }).where(eq(subscriptions.owner, owner)).returning();
  return formatSubscription(updated, now);
}

export async function subscriptionRoute(request: Request, path: string, access: Access) {
  const { owner, moderator } = access;
  const method = request.method;

  if (path === '/api/subscription' && method === 'GET') {
    const info = await getOrCreateSubscription(owner);
    return json(info);
  }

  if (path === '/api/subscription/subscribe' && method === 'POST') {
    if (!moderator) return json({ error: 'Only the workspace owner can manage the subscription.' }, 403);
    const body = await readObject(request).catch(() => ({}));
    const info = await subscribeWorkspace(owner, body as { cardholderName?: string; cardNumber?: string; expDate?: string });
    return json({ success: true, subscription: info });
  }

  if (path === '/api/subscription/simulate-trial' && method === 'POST') {
    if (!moderator) return json({ error: 'Only the workspace owner can simulate trial states.' }, 403);
    const body = await readObject(request).catch(() => ({})) as { state?: 'expired' | 'active' | 'reset' };
    const state = body.state === 'expired' || body.state === 'active' || body.state === 'reset' ? body.state : 'reset';
    const info = await simulateTrial(owner, state);
    return json({ success: true, subscription: info });
  }

  return json({ error: 'Not found.' }, 404);
}
