export const providers = { apollo: 'Apollo.io', zoominfo: 'ZoomInfo', seamless: 'Seamless.AI' } as const;
export type Provider = keyof typeof providers;
export type Credentials = { provider: Provider; key: string; clientId?: string };
export type Profile = { person: string; company: string; website: string };
export type Hit = { id: string; name: string; company: string; domain: string; title: string; location: string; linkedin?: string };
export type Details = { name?: string; title?: string; email?: string; phone?: string; restrictedPhone?: boolean; linkedin?: string };
export type Reveal = { details: Details; job?: string };
type Query = Record<string, string | number | boolean | string[] | undefined>;
type Data = Record<string, any>;

const pageSize = 20;
const decisionTitles = ['Facilities Manager', 'Director of Facilities', 'Operations Manager', 'Director of Operations', 'Property Manager', 'Property Director', 'Building Manager', 'Office Manager', 'Procurement Manager', 'Purchasing Manager', 'General Manager', 'Owner', 'President'];
const decisionWords = /facilit|operation|property|building|office manager|procur|purchas|general manager|owner|president/i;
const string = (value: unknown, max = 140) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const list = (value: unknown): Data[] => Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
const idOf = (value: unknown) => /^[\w-]{1,180}$/.test(String(value ?? '')) ? String(value) : '';
const nameOf = (first: unknown, last: unknown) => [string(first), string(last)].filter(Boolean).join(' ').slice(0, 140);
const locationOf = (...parts: unknown[]) => parts.map((part) => string(part)).filter(Boolean).join(', ');
const phoneOf = (value: unknown) => /^\+?[\d().\s-]{7,48}(?:\s*(?:x|ext\.?)\s*\d{1,6})?$/i.test(string(value, 50)) && string(value, 50).replace(/\D/g, '').length >= 7 ? string(value, 50) : undefined;
const emailOf = (value: unknown) => /^[^\s@:?&#%]+@[^\s@:?&#%]+\.[^\s@:?&#%]+$/.test(string(value, 254)) ? string(value, 254) : undefined;

export function domainOf(value: unknown) {
  const input = string(value, 254);
  if (!input || /[\s@]/.test(input)) return '';
  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) return '';
    const domain = url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    return /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{1,62}$/i.test(domain) ? domain : '';
  } catch { return ''; }
}

function linkedinOf(value: unknown) {
  try {
    const url = new URL(string(value, 500));
    if (url.protocol === 'https:' && !url.username && !url.password && /(^|\.)linkedin\.com$/i.test(url.hostname) && /^\/in\//.test(url.pathname)) return `${url.origin}${url.pathname}`;
  } catch {}
  return undefined;
}

export class LookupError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function endpoint(base: string, path: string, query: Query = {}) {
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach((item) => url.searchParams.append(key, item));
    else if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }
  return url;
}

async function request(url: URL, options: RequestInit, allowMissing = false): Promise<Data> {
  let response: Response;
  try { response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(7500) }); }
  catch { throw new LookupError('The provider didn’t respond. Try again in a moment.', 503); }
  if (response.status === 404 && allowMissing) return { notFound: true };
  if (response.status === 401 || response.status === 403) throw new LookupError('The provider rejected the connection or your plan doesn’t allow this lookup. Check the credentials and API permissions.', 422);
  if (response.status === 402) throw new LookupError('The provider has no credits available for this lookup.', 422);
  if (response.status === 429) throw new LookupError('The provider is limiting requests. Try again in a moment.', 429);
  if (!response.ok) throw new LookupError('The provider couldn’t complete this lookup. Check your plan or try again.', 502);
  const result = await response.json().catch(() => null);
  if (!result || typeof result !== 'object') throw new LookupError('The provider returned an unreadable result.', 502);
  return result;
}

async function client(credentials: Credentials) {
  const { provider, key, clientId } = credentials;
  if (provider === 'apollo') return (path: string, method = 'GET', query?: Query, _body?: Data, allowMissing = false) => request(endpoint('https://api.apollo.io/api/v1', path, query), {
    method, headers: { accept: 'application/json', 'x-api-key': key },
  }, allowMissing);
  if (provider === 'seamless') return (path: string, method = 'GET', query?: Query, body?: Data, allowMissing = false) => request(endpoint('https://api.seamless.ai/api/client/v1', path, query), {
    method, headers: { accept: 'application/json', Token: key, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  }, allowMissing);
  const auth = await request(endpoint('https://api.zoominfo.com/gtm', '/oauth/v1/token'), {
    method: 'POST', headers: { accept: 'application/json', authorization: `Basic ${Buffer.from(`${clientId}:${key}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials',
  });
  if (!auth.access_token) throw new LookupError('ZoomInfo did not accept the connection.', 422);
  return (path: string, method = 'POST', query?: Query, body?: Data, allowMissing = false) => request(endpoint('https://api.zoominfo.com/gtm/data/v1', path, query), {
    method, headers: { accept: 'application/vnd.api+json', authorization: `Bearer ${auth.access_token}`, 'content-type': 'application/vnd.api+json' }, body: body && JSON.stringify(body),
  }, allowMissing);
}

const zoomBody = (type: string, attributes: Data) => ({ data: { type, attributes } });

export async function checkConnection(credentials: Credentials) {
  const call = await client(credentials);
  if (credentials.provider === 'apollo') {
    const result = await call('/auth/health');
    if (!result.is_logged_in) throw new LookupError('Apollo did not accept this API key.', 422);
  } else if (credentials.provider === 'seamless') {
    await call('/search/locations', 'GET', { q: 'New York', limit: 1 });
  }
}

export async function searchCompanies(credentials: Credentials, company: string, page: number) {
  const call = await client(credentials);
  let rows: Hit[];
  let more: boolean;
  if (credentials.provider === 'apollo') {
    const result = await call('/mixed_companies/search', 'POST', { q_organization_name: company, page, per_page: pageSize });
    rows = [...list(result.organizations), ...list(result.accounts)].map((row) => ({ id: idOf(row.organization_id ?? row.id), name: string(row.name), company: '', title: '', domain: domainOf(row.primary_domain || row.domain || row.website_url), location: locationOf(row.city, row.state, row.country) }));
    more = Number(result.pagination?.total_pages) > page || rows.length === pageSize && !result.pagination?.total_pages;
  } else if (credentials.provider === 'seamless') {
    const result = await call('/search/companies', 'POST', undefined, { companyName: [company], limit: pageSize, page });
    rows = list(result.data).map((row) => ({ id: idOf(row.searchResultId), name: string(row.companyName || row.name), company: '', title: '', domain: domainOf(row.domain), location: locationOf(row.city, row.state, row.country) }));
    more = result.supplementalData?.isMore === true;
  } else {
    const result = await call('/companies/search', 'POST', { 'page[number]': page, 'page[size]': pageSize }, zoomBody('CompanySearch', { companyName: company }));
    rows = list(result.data).map(({ id, attributes: row = {} }) => ({ id: idOf(id), name: string(row.name), company: '', title: '', domain: domainOf(row.website), location: locationOf(row.city, row.state, row.country) }));
    more = Boolean(result.links?.next);
  }
  return { rows: rows.filter(({ id, name }) => id && name), more };
}

export async function searchPeople(credentials: Credentials, profile: Profile, company: Hit | undefined, title: string, page: number) {
  const call = await client(credentials);
  const domain = company?.domain || profile.website;
  const companyName = company?.name || profile.company;
  const titles = profile.person || title === 'all' ? [] : title ? [title] : decisionTitles;
  let rows: Hit[];
  let more: boolean;
  if (credentials.provider === 'apollo') {
    const result = await call('/mixed_people/api_search', 'POST', { q_person_name: profile.person, 'organization_ids[]': company ? [company.id] : undefined, 'q_organization_domains_list[]': domain && !company ? [domain] : undefined, 'person_titles[]': titles, include_similar_titles: Boolean(titles.length), page, per_page: pageSize });
    rows = list(result.people).map((row) => ({ id: idOf(row.id), name: string(row.name) || nameOf(row.first_name, row.last_name || row.last_name_obfuscated), company: string(row.organization?.name), title: string(row.title), domain, location: '' }));
    more = Number(result.total_entries) > page * pageSize;
  } else if (credentials.provider === 'seamless') {
    if (company && !domain) throw new LookupError('This match has no website. Add the business website to the CRM profile before searching for people at this company.');
    const result = await call('/search/contacts', 'POST', undefined, { ...(domain ? { companyDomain: [domain] } : companyName ? { companyName: [companyName], companyNameSearchType: 'exact' } : {}), ...(profile.person ? { fullName: [profile.person] } : {}), ...(titles.length ? { jobTitle: titles, titlesExactMatch: false } : {}), limit: pageSize, page });
    rows = list(result.data).map((row) => ({ id: idOf(row.searchResultId), name: string(row.fullName || row.fullname || row.name) || nameOf(row.firstName, row.lastName), company: string(row.companyName || row.company), title: string(row.jobTitle || row.title), domain: domainOf(row.domain) || domain, location: locationOf(row.city, row.state, row.country), linkedin: linkedinOf(row.liUrl) }));
    more = result.supplementalData?.isMore === true;
  } else {
    const result = await call('/contacts/search', 'POST', { 'page[number]': page, 'page[size]': pageSize }, zoomBody('ContactSearch', { ...(company ? { companyId: company.id } : domain ? { companyWebsite: domain } : {}), ...(profile.person ? { fullName: profile.person } : {}), ...(titles.length ? { jobTitle: titles.join(' OR ') } : {}) }));
    rows = list(result.data).map(({ id, attributes: row = {} }) => ({ id: idOf(id), name: string(row.fullName) || nameOf(row.firstName, row.lastName), company: string(row.company?.name), title: string(row.jobTitle), domain: domainOf(row.company?.website) || domain, location: '' }));
    more = Boolean(result.links?.next);
  }
  rows = rows.filter(({ id, name }) => id && name);
  if (!profile.person) rows.sort((first, second) => Number(decisionWords.test(second.title)) - Number(decisionWords.test(first.title)));
  return { rows, more };
}

export async function revealDetails(credentials: Credentials, hit: Hit, type: 'company' | 'person', options: { email: boolean; phone: boolean }): Promise<Reveal> {
  const call = await client(credentials);
  if (credentials.provider === 'apollo') {
    if (type === 'company') {
      if (!hit.domain) throw new LookupError('Apollo needs a website domain to look up a business number.');
      const result = await call('/organizations/enrich', 'GET', { domain: hit.domain }, undefined, true);
      const org = result.organization ?? {};
      return { details: { phone: phoneOf(org.sanitized_phone || org.primary_phone?.sanitized_number || org.phone || org.primary_phone?.number) } };
    }
    const result = await call('/people/match', 'POST', { id: hit.id, reveal_personal_emails: false, reveal_phone_number: options.phone, poll_only: options.phone }, undefined, true);
    const row = result.person ?? {};
    const job = options.phone && result.phone_enrichment?.status === 'pending' ? idOf(result.request_id_str) : '';
    return { details: { name: string(row.name) || undefined, title: string(row.title) || undefined, email: options.email && row.email_status !== 'unavailable' ? emailOf(row.email) : undefined, linkedin: linkedinOf(row.linkedin_url) }, job: job || undefined };
  }
  if (credentials.provider === 'seamless') {
    if (type === 'company') {
      const result = await call('/companies/research', 'POST', undefined, hit.id ? { searchResultIds: [hit.id] } : { companies: [{ domain: hit.domain }] });
      const job = idOf(result.requestIds?.[0]);
      if (!job) throw new LookupError('Seamless.AI didn’t start the company lookup.', 502);
      return { details: {}, job };
    }
    const result = await call('/contacts/research/single', 'POST', undefined, { searchResultId: hit.id, researchTypes: [options.email && 'email', options.phone && 'phone'].filter(Boolean) });
    const job = idOf(result.requestId);
    if (!job) throw new LookupError('Seamless.AI didn’t start the contact lookup.', 502);
    return { details: {}, job };
  }
  if (type === 'company') {
    const result = await call('/companies/enrich', 'POST', undefined, zoomBody('CompanyEnrich', { matchCompanyInput: [hit.id ? { companyId: hit.id } : { companyWebsite: hit.domain }], outputFields: ['phone'] }));
    return { details: { phone: phoneOf(result.data?.[0]?.attributes?.phone) } };
  }
  const result = await call('/contacts/enrich', 'POST', undefined, zoomBody('ContactEnrich', { matchPersonInput: [{ personId: hit.id }], outputFields: ['firstName', 'lastName', 'jobTitle', ...(options.email ? ['email'] : []), ...(options.phone ? ['phone', 'mobilePhone', 'directPhoneDoNotCall', 'mobilePhoneDoNotCall'] : [])] }));
  const row = result.data?.[0]?.attributes ?? {};
  return { details: { name: nameOf(row.firstName, row.lastName) || undefined, title: string(row.jobTitle) || undefined, email: emailOf(row.email), phone: (row.directPhoneDoNotCall === false && phoneOf(row.phone)) || (row.mobilePhoneDoNotCall === false && phoneOf(row.mobilePhone)) || undefined, restrictedPhone: Boolean(row.directPhoneDoNotCall || row.mobilePhoneDoNotCall) } };
}

export async function pollDetails(credentials: Credentials, job: string, type: 'company' | 'person'): Promise<Details | null> {
  const call = await client(credentials);
  if (credentials.provider === 'apollo') {
    const result = await call(`/webhook_result/${encodeURIComponent(job)}`, 'GET', undefined, undefined, true);
    if (result.notFound) return null;
    const row = result.webhook_result;
    if (row?.status === 'failed') return {};
    if (row?.status !== 'success') return null;
    const phones = list(list(row.people)[0]?.phone_numbers);
    return { phone: phones.filter((entry) => entry.dnc_status_cd === 'not_found').map((entry) => phoneOf(entry.sanitized_number || entry.raw_number)).find(Boolean), restrictedPhone: phones.some((entry) => entry.dnc_status_cd === 'found') };
  }
  if (credentials.provider !== 'seamless') return {};
  const result = await call(`/${type === 'company' ? 'companies' : 'contacts'}/research/poll`, 'GET', { requestIds: job });
  const entry = list(result.data).find((row) => row.requestId === job);
  if (!entry || ['queued', 'researching', 'missing'].includes(entry.status)) return null;
  if (entry.status === 'No license or credits available') throw new LookupError('Seamless.AI has no license or credits available for this lookup.', 422);
  if (type === 'company') return { phone: string(entry.company?.phones, 500).split(',').map(phoneOf).find(Boolean) };
  const row = entry.contact ?? {};
  const numbers = [1, 2, 3].map((position) => ({ phone: row[`contactPhone${position}`], dnc: row[`contactPhone${position}IsDnc`] }));
  return { name: string(row.fullName || row.name) || undefined, title: string(row.jobTitle || row.title) || undefined, email: emailOf(row.email || row.email1), phone: numbers.filter(({ dnc }) => dnc === false || dnc === 'false').map(({ phone }) => phoneOf(phone)).find(Boolean), restrictedPhone: numbers.some(({ dnc }) => dnc === true || dnc === 'true'), linkedin: linkedinOf(row.liUrl) };
}
