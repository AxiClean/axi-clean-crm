const aliases = {
  avenue: 'ave', boulevard: 'blvd', circle: 'cir', court: 'ct', drive: 'dr', highway: 'hwy',
  lane: 'ln', parkway: 'pkwy', place: 'pl', plaza: 'plz', road: 'rd', square: 'sq',
  street: 'st', terrace: 'ter', trail: 'trl', way: 'way', north: 'n', south: 's', east: 'e', west: 'w',
};
const suffixes = new Set(Object.values(aliases).filter((value) => value.length > 1));
const regions = Object.fromEntries('AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming|AS:American Samoa|GU:Guam|MP:Northern Mariana Islands|PR:Puerto Rico|VI:Virgin Islands'.split('|').map((entry) => entry.split(':')));
const regionNames = Object.fromEntries(Object.entries(regions).map(([code, name]) => [name.toLowerCase(), code]));
const region = new RegExp(`\\b(${[...Object.values(regions).sort((first, second) => second.length - first.length), ...Object.keys(regions)].join('|')})\\b(?:\\s+(\\d{5})(?:-\\d{4})?)?(?:[\\s,]+(?:USA|United States))?\\s*$`, 'i');

function addressTokens(value) {
  return value.toLowerCase().replace(/\./g, '').match(/[a-z0-9]+(?:-[a-z0-9]+)*/g)?.map((word) => Object.hasOwn(aliases, word) ? aliases[word] : word) ?? [];
}

export function buildingAddressParts(address) {
  if (typeof address !== 'string') return null;
  const cleaned = address.trim();
  const match = region.exec(cleaned);
  if (!match) return null;
  const parts = cleaned.slice(0, match.index).split(/[,\n]+/).map(addressTokens).filter((part) => part.length);
  const words = parts[0] ?? [];
  const end = parts.length > 1 ? words.findIndex((word, index) => index >= 2 && /^(?:apt|ste|suite|unit|floor|fl)$/.test(word))
    : words.reduce((last, word, index) => index >= 2 && suffixes.has(word) ? index + 1 : last, 0);
  const streetEnd = parts.length > 1 ? end < 0 ? words.length : end : /^[nsew]$/.test(words[end] ?? '') && words.length > end + 1 ? end + 1 : end;
  const street = words.slice(0, streetEnd);
  const city = parts.length > 1 ? parts.at(-1) : words.slice(streetEnd).join(' ').replace(/^(?:apt|ste|suite|unit|floor|fl)\s+\S+\s+/, '').split(' ');
  if (!/^\d+[a-z]?(?:-\d+[a-z]?)?$/.test(street[0] ?? '') || street.length < 2 || !city.some((word) => /[a-z]/.test(word))) return null;
  const code = regionNames[match[1].toLowerCase()] ?? match[1].toUpperCase();
  return { street: street.join(' '), cityRegion: [...city, code.toLowerCase()].join(' '), cityRegionFull: [...city, ...addressTokens(regions[code])].join(' '), zip: match[2] ?? '' };
}

export function sourceMatchesAddress(parts, evidence) {
  const normalized = ` ${addressTokens(evidence).join(' ')} `;
  return normalized.includes(` ${parts.street} `) && (normalized.includes(` ${parts.cityRegion} `) || normalized.includes(` ${parts.cityRegionFull} `)
    || Boolean(parts.zip && normalized.includes(` ${parts.zip} `)));
}

export function propertyHeadingMatches(parts, heading, hostname) {
  const normalized = ` ${addressTokens(heading).join(' ')} `;
  if (normalized.includes(` ${parts.street} `)) return true;
  const words = parts.street.split(' ');
  const suffix = words.findLastIndex((word) => suffixes.has(word));
  const shortName = suffix > 1 && suffix === words.length - 1 ? words.slice(0, suffix) : [];
  return shortName.length > 1 && normalized.includes(` ${shortName.join(' ')} `) && hostname.split('.')[0].replace(/-/g, '') === shortName.join('');
}
