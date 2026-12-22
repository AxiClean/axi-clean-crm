import { buildingAddressParts, propertyHeadingMatches, sourceMatchesAddress } from '../../src/property-address.js';
import type { PropertyResearchContact } from '../../db/schema.js';

const roles = {
  management: /\b(?:property|building|on[ -]site) management\b|\b(?:property|building) manager\b|\bmanaged by\b|\bmanagement (?:company|office|team)\b|\bmanages (?:this|the) (?:building|property)\b/i,
  manager: /\b(?:property|building|site) manager\b|\bmanager,? (?:property|building)\b/i,
  engineering: /\b(?:chief|building|property|site|stationary|lead|operating) engineer\b|\b(?:director|manager) of (?:facilities|engineering)\b|\bfacilit(?:y|ies) (?:manager|director)\b/i,
};

const clean = (value: unknown, limit: number) => typeof value === 'string' ? value.replace(/\[([^\]]*)\]\(https?:\/\/[^\s)]+\)/g, '$1').trim().replace(/\s+/g, ' ').slice(0, limit) : '';
const words = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const appears = (value: string, quote: string) => Boolean(words(value)) && ` ${words(quote)} `.includes(` ${words(value)} `);
const digits = (value: string) => {
  const [number, extension = ''] = value.split(/\s*(?:x|ext\.?)\s*/i);
  return `${number.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')}:${extension}`;
};

function sourceUrl(value: unknown, keepFragment = false) {
  if (typeof value !== 'string' || value.length > 1800) return '';
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname.includes('.')) return '';
    if (!keepFragment) url.hash = '';
    return url.href.replace(/\/$/, '');
  } catch { return ''; }
}

export function checkResearchEvidence(rows: unknown, address: string, citations: unknown[]): PropertyResearchContact[] {
  if (!Array.isArray(rows)) throw new Error('Invalid research result');
  const parts = buildingAddressParts(address);
  if (!parts) return [];
  const sources = new Set(citations.map((citation) => sourceUrl(citation)).filter(Boolean));
  const found = new Map<string, PropertyResearchContact>();
  for (const item of rows.slice(0, 12)) {
    if (!item || typeof item !== 'object' || !Object.hasOwn(roles, item.role)) continue;
    const role = item.role as PropertyResearchContact['role'];
    const url = sourceUrl(item.sourceUrl);
    const addressUrl = item.addressSourceUrl ? sourceUrl(item.addressSourceUrl) : url;
    const addressQuote = clean(item.addressQuote, 300);
    const roleQuote = clean(item.roleQuote, 460);
    const contactQuote = clean(item.contactQuote, 280);
    if (!sources.has(url) || !sources.has(addressUrl) || !sourceMatchesAddress(parts, addressQuote)) continue;
    if (url !== addressUrl) {
      const hostname = new URL(url).hostname.replace(/^www\./, '');
      if (hostname !== new URL(addressUrl).hostname.replace(/^www\./, '') || !propertyHeadingMatches(parts, clean(item.propertyHeading, 200), hostname)) continue;
    }
    const assignedRole = roles[role].test(roleQuote) || (role === 'manager' && /\bgeneral manager\b/i.test(roleQuote) && roles.management.test(roleQuote));
    if (!assignedRole) continue;
    const candidate = clean(item.name, 140);
    const name = role !== 'management' && !roles[role].test(candidate) && appears(candidate, roleQuote) ? candidate : '';
    const company = appears(clean(item.company, 140), roleQuote) ? clean(item.company, 140) : '';
    const email = clean(item.email, 254);
    const phone = clean(item.phone, 48);
    const attributed = name ? appears(name, contactQuote) : appears(company, contactQuote) || roles.management.test(contactQuote);
    const mailbox = attributed && /^[a-z0-9.!$'*+/=^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
      && contactQuote.toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi)?.includes(email.toLowerCase()) ? email : '';
    const phoneNumbers = contactQuote.match(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?:\s*(?:x|ext\.?)\s*\d{1,6})?/gi) ?? [];
    const number = attributed && /^(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?:\s*(?:x|ext\.?)\s*\d{1,6})?$/i.test(phone)
      && phoneNumbers.some((published) => digits(published) === digits(phone)) ? phone : '';
    if (role === 'management' ? !company && !number && !mailbox : !name) continue;
    const key = `${role}:${words(name || company || number || mailbox)}`;
    const previous = found.get(key);
    if (!previous || Number(Boolean(mailbox)) + Number(Boolean(number)) > Number(Boolean(previous.email)) + Number(Boolean(previous.phone))) {
      found.set(key, { role, name, company, email: mailbox, phone: number, sourceUrl: sourceUrl(item.sourceUrl, true),
        addressSourceUrl: addressUrl !== url ? sourceUrl(item.addressSourceUrl, true) : '', addressQuote, roleQuote, contactQuote: mailbox || number ? contactQuote : '' });
    }
  }
  return [...found.values()].sort((first, second) => Object.keys(roles).indexOf(first.role) - Object.keys(roles).indexOf(second.role)).slice(0, 8);
}
