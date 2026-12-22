import { refreshSession } from '@netlify/identity';

const sessionLifetime = 30 * 24 * 60 * 60;
let pendingRefresh;

function identityCookies() {
  return document.cookie.split(/;\s*/).filter((entry) => entry.startsWith('nf_jwt=') || entry.startsWith('nf_refresh='));
}

export function rememberSession() {
  for (const cookie of identityCookies()) {
    document.cookie = `${cookie}; Path=/; Secure; SameSite=Lax; Max-Age=${sessionLifetime}`;
  }
}

export async function refreshRememberedSession() {
  if (!identityCookies().some((entry) => entry.startsWith('nf_jwt='))) return null;
  if (!pendingRefresh) pendingRefresh = refreshSession().finally(() => { pendingRefresh = undefined; });
  return pendingRefresh;
}
