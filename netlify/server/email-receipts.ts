import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { tasks } from '../../db/schema.js';

function receiptHash(code: string) {
  return createHash('sha256').update(code).digest('hex');
}

export function createReadReceipt(origin: string) {
  const code = randomBytes(32).toString('base64url');
  return { link: new URL(`/api/email-read/${code}`, origin).href, readReceiptHash: receiptHash(code) };
}

function page(title: string, message: string, status: number, showForm = false) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Axi Clean</title><style>
    *{box-sizing:border-box}body{margin:0;background:#eef3fb;color:#132645;font:16px/1.6 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:1.25rem}main{width:min(100%,30rem);background:white;border:1px solid #d9e4f2;border-top:4px solid #225bcc;border-radius:16px;padding:clamp(1.5rem,6vw,2.5rem)}small{color:#225bcc;font-weight:700;letter-spacing:.14em}h1{line-height:1.15;margin:.5rem 0 .75rem}p{margin:0;color:#435979}button{margin-top:1.25rem;border:0;border-radius:8px;padding:.7rem 1rem;background:#225bcc;color:white;font:inherit;font-weight:700;cursor:pointer}button:focus-visible{outline:3px solid #132645;outline-offset:3px}
  </style></head><body><main><small>AXI CLEAN</small><h1>${title}</h1><p>${message}</p>${showForm ? '<form method="post"><button type="submit">Confirm I read it</button></form>' : ''}</main></body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      ...(status === 405 ? { Allow: 'GET, POST' } : {}),
    },
  });
}

export async function emailReadReceipt(request: Request, url: URL) {
  const code = /^\/api\/email-read\/([\w-]{43})$/.exec(url.pathname)?.[1];
  const unavailable = () => page('Confirmation unavailable', 'This confirmation link is invalid, expired, or no longer active.', 404);
  if (!code) return unavailable();
  if (request.method === 'GET') return page('Confirm you read the email', 'Select the button below to let the sender know you read their email. Closing this page sends no confirmation.', 200, true);
  if (request.method !== 'POST') return page('Confirmation unavailable', 'Open the confirmation link from your email to continue.', 405);
  if (request.headers.get('origin') !== url.origin) return page('Confirmation not recorded', 'Open the original link and try again from the confirmation page.', 403);
  try {
    const [saved] = await db.update(tasks).set({ readConfirmedAt: sql`coalesce(${tasks.readConfirmedAt}, now())` })
      .where(and(eq(tasks.readReceiptHash, receiptHash(code)), gt(tasks.readReceiptExpiresAt, new Date())))
      .returning({ id: tasks.id });
    return saved ? page('Read confirmed', 'The sender can now see that the email was confirmed as read. You can close this page.', 200) : unavailable();
  } catch {
    console.error('CRM: Email read confirmation could not be recorded.');
    return page('Confirmation not recorded', 'There was a temporary problem. Open the link and try again.', 503);
  }
}
