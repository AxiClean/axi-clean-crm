import { calculateBid } from './bid-calculator.js';

export const proposalStatuses = ['Draft', 'Sent', 'Viewed', 'Accepted', 'Declined'];
export const openProposalStatuses = ['Sent', 'Viewed'];
export const floorTypes = ['Carpet', 'Tile', 'Vinyl / VCT', 'Sealed concrete', 'Hardwood / Laminate', 'Rubber', 'Mixed (Carpet + Tile)', 'Other'];
export const maxAreas = 25;
export const maxTasksPerArea = 30;
export const maxPhotosPerArea = 4;
export const maxPhotosPerProposal = 30;
export const defaultProductionRate = 3000;

const area = (name, floor, tasks) => ({ name, floor, tasks });

export const propertyTemplates = {
  office: { label: 'Office building', areas: [
    area('Main lobby & entry', 'Tile', ['Vacuum entry mats', 'Wipe down reception desk and signage', 'Clean glass doors and partitions', 'Dust lobby furniture and end tables', 'Empty trash and replace liners', 'Spot-clean elevator buttons and panels']),
    area('Open office floor', 'Carpet', ['Vacuum all carpeted areas', 'Empty desk-side trash bins', 'Wipe down common surfaces', 'Spot-clean glass and partitions', 'Dust window sills and ledges']),
    area('Break room & kitchen', 'Vinyl / VCT', ['Clean countertops and sinks', 'Wipe appliance exteriors and microwave interior', 'Wipe tables and chairs', 'Restock paper towels and soap', 'Sweep and damp-mop floors']),
    area('Restrooms', 'Tile', ['Disinfect toilets, urinals, and sinks', 'Clean mirrors and chrome fixtures', 'Restock all dispensers', 'Empty trash and replace liners', 'Mop floors with disinfectant']),
  ] },
  medical: { label: 'Medical / healthcare', areas: [
    area('Reception & waiting area', 'Mixed (Carpet + Tile)', ['Vacuum carpeted seating areas', 'Disinfect chairs and armrests', 'Clean glass entry doors', 'Wipe down reception counter', 'Sanitize touch screens and kiosks', 'Empty trash and replace liners']),
    area('Exam rooms', 'Vinyl / VCT', ['Wipe exam tables with hospital-grade disinfectant', 'Disinfect door handles and light switches', 'Clean sinks and counters', 'Mop floors with approved solution', 'Restock gloves and paper supplies if requested']),
    area('Restrooms', 'Tile', ['Scrub and disinfect toilets and seats', 'Clean sinks and mirrors', 'Restock soap, paper towels, and toilet paper', 'Wipe all high-touch surfaces', 'Mop floors with disinfectant']),
    area('Staff areas & offices', 'Carpet', ['Vacuum carpeted areas', 'Empty trash and recycling', 'Wipe break room counters and sinks', 'Dust horizontal surfaces']),
  ] },
  restaurant: { label: 'Restaurant', areas: [
    area('Dining room', 'Tile', ['Wipe and sanitize tables and chairs', 'Clean booth seating', 'Sweep and mop floors', 'Clean entry glass', 'Dust décor, ledges, and light fixtures']),
    area('Front of house & bar', 'Tile', ['Wipe bar top and rail', 'Clean host stand', 'Empty trash and replace liners', 'Sweep and mop behind the bar']),
    area('Restrooms', 'Tile', ['Disinfect toilets, urinals, and sinks', 'Clean mirrors and fixtures', 'Restock dispensers', 'Mop floors with disinfectant']),
    area('Back of house', 'Sealed concrete', ['Degrease floors and floor drains', 'Wipe stainless steel exteriors', 'Clean walk-in door handles and gaskets', 'Empty trash and sanitize bins']),
  ] },
  gym: { label: 'Gym / fitness', areas: [
    area('Workout floor', 'Rubber', ['Disinfect equipment touchpoints', 'Vacuum or dust-mop rubber flooring', 'Clean mirrors', 'Empty trash and replace liners', 'Wipe benches and racks']),
    area('Locker rooms & showers', 'Tile', ['Scrub and disinfect showers', 'Clean benches and lockers', 'Disinfect toilets and sinks', 'Restock dispensers', 'Mop floors with disinfectant']),
    area('Front desk & lounge', 'Carpet', ['Vacuum carpeted areas', 'Wipe front desk and kiosks', 'Clean entry glass', 'Dust furniture']),
  ] },
  retail: { label: 'Retail store', areas: [
    area('Sales floor', 'Vinyl / VCT', ['Dust-mop and damp-mop floors', 'Dust fixtures and shelving', 'Spot-clean glass displays', 'Empty trash']),
    area('Entry & checkout', 'Tile', ['Clean entry doors and glass', 'Vacuum entry mats', 'Wipe checkout counters', 'Sanitize card terminals']),
    area('Fitting rooms & restrooms', 'Tile', ['Clean mirrors', 'Disinfect toilets and sinks', 'Restock dispensers', 'Mop floors']),
    area('Stockroom & office', 'Sealed concrete', ['Sweep floors', 'Empty trash and recycling', 'Wipe break area surfaces']),
  ] },
  dealership: { label: 'Auto dealership', areas: [
    area('Showroom', 'Tile', ['Dust-mop and damp-mop showroom floor', 'Clean showroom glass', 'Dust displays and furniture', 'Empty trash']),
    area('Sales offices', 'Carpet', ['Vacuum offices', 'Wipe desks and surfaces', 'Empty trash and recycling']),
    area('Customer lounge', 'Mixed (Carpet + Tile)', ['Wipe tables and coffee station', 'Vacuum seating areas', 'Restock coffee supplies if provided']),
    area('Service write-up & restrooms', 'Tile', ['Wipe service counters', 'Disinfect restrooms', 'Restock dispensers', 'Mop floors']),
  ] },
  school: { label: 'School / daycare', areas: [
    area('Classrooms', 'Vinyl / VCT', ['Disinfect desks and tables', 'Sweep and mop floors', 'Empty trash and recycling', 'Clean whiteboards if requested', 'Disinfect door handles and light switches']),
    area('Hallways & entry', 'Vinyl / VCT', ['Dust-mop hallways', 'Clean entry glass', 'Wipe drinking fountains']),
    area('Restrooms', 'Tile', ['Disinfect toilets and sinks', 'Restock dispensers', 'Mop floors with disinfectant']),
    area('Cafeteria', 'Vinyl / VCT', ['Wipe and sanitize tables', 'Sweep and mop floors', 'Empty trash']),
  ] },
  warehouse: { label: 'Warehouse / industrial', areas: [
    area('Offices', 'Carpet', ['Vacuum offices', 'Empty trash', 'Wipe desks and surfaces']),
    area('Break room', 'Vinyl / VCT', ['Clean counters, sinks, and tables', 'Wipe appliance exteriors', 'Mop floors']),
    area('Restrooms & locker area', 'Tile', ['Disinfect toilets and sinks', 'Restock dispensers', 'Mop floors']),
    area('Warehouse floor', 'Sealed concrete', ['Sweep walkways', 'Empty trash stations']),
  ] },
  custom: { label: 'Other / custom', areas: [area('Main area', 'Other', [])] },
};

export const defaultTerms = [
  '1. Service begins on a start date agreed by both parties after this proposal is accepted.',
  '2. Pricing covers the scope of work listed in this proposal. Additional work is quoted separately before it is performed.',
  '3. Invoices are issued monthly and are due within 15 days.',
  '4. Either party may end recurring service with 30 days’ written notice.',
  '5. The client provides access to the facility, water, and electricity during scheduled service times.',
].join('\n');

export const defaultProposalSettings = {
  company: '', email: '', phone: '', tagline: '', website: '', address: '', brandColor: '', accentColor: '', logoId: null,
  terms: defaultTerms, rate: 1800, payrollTax: 20, overhead: 10000, margin: 40,
};

// Branding: an optional logo plus two colors. Empty colors fall back to the workspace navy and blue.
export const defaultBrandColors = { brandColor: '#17243b', accentColor: '#245baa' };
export const brandColorPresets = [
  ['Navy & blue', '#17243b', '#245baa'], ['Forest', '#173d2c', '#2f7d4f'], ['Teal', '#123c45', '#0f7c86'], ['Charcoal & orange', '#262a31', '#c2510c'],
  ['Plum', '#35163f', '#7b3a99'], ['Crimson', '#3a1219', '#b3263a'], ['Slate & gold', '#1f2a36', '#9a6b00'], ['Black', '#111111', '#4a4a4a'],
];
export const hexColorPattern = /^#[0-9a-f]{6}$/i;
export const maxLogoBytes = 1024 * 1024;

function luminance(hex) {
  const channel = (offset) => { const value = parseInt(hex.slice(offset, offset + 2), 16) / 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
// Contrast ratio of a color against white paper.
export const contrastOnWhite = (hex) => hexColorPattern.test(hex ?? '') ? 1.05 / (luminance(hex) + 0.05) : 21;

function tint(hex, amount) {
  const mix = (offset) => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount) + 255 * amount).toString(16).padStart(2, '0');
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

// Colors used on the proposal page and PDF. A color too light to read on white is only used for fills and rules, never for text.
export function brandPalette(sender = {}) {
  const brand = hexColorPattern.test(sender.brandColor ?? '') ? sender.brandColor.toLowerCase() : defaultBrandColors.brandColor;
  const accent = hexColorPattern.test(sender.accentColor ?? '') ? sender.accentColor.toLowerCase() : defaultBrandColors.accentColor;
  const heading = contrastOnWhite(brand) >= 4.5 ? brand : defaultBrandColors.brandColor;
  return { brand, accent, heading, accentText: contrastOnWhite(accent) >= 4.5 ? accent : heading, pale: tint(accent, 0.9), rule: brand };
}

// The company details and branding copied onto a proposal when it is saved or sent.
export function senderFrom(settings) {
  const values = { ...defaultProposalSettings, ...(settings ?? {}) };
  return {
    company: values.company, email: values.email, phone: values.phone, tagline: values.tagline, website: values.website, address: values.address,
    brandColor: values.brandColor, accentColor: values.accentColor, logo: values.logoId ?? null,
  };
}

export const coverLetter = ({ clientName, propertyName }) => `Hi${clientName ? ` ${clientName.split(/\s+/)[0]}` : ''},\n\nThank you for the opportunity to walk ${propertyName || 'your facility'}. Based on what we saw, here is our proposal for recurring cleaning service. The scope of work below is organized area by area, the same way we walked the building.\n\nChoose the service option that fits your needs, and we will confirm a start date.`;

const numeric = (value, fallback = 0) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; };

export const roundUpToFive = (dollars) => Math.max(0, Math.ceil(dollars / 5) * 5);

// Visits per week for an option; biweekly service is stored as 0.
export const visitsLabel = (visits) => visits === 0 ? 'Every other week' : `${visits}× per week`;

export function optionQuote(pricing, option) {
  const biweekly = option.visits === 0;
  const result = calculateBid({
    frequency: biweekly ? 'biweekly' : 'weekly', cleaningsPerWeek: biweekly ? 1 : option.visits,
    crew: pricing.crew, hoursPerCleaner: numeric(pricing.hoursPerCleaner) + numeric(option.extraHours),
    rate: numeric(pricing.rate) / 100, payrollTax: pricing.payrollTax, overhead: numeric(pricing.overhead) / 100, margin: pricing.margin,
  });
  const price = roundUpToFive(result.recommended);
  return { ...result, price, amount: Math.round(price * 100), estimatedProfit: Math.round((price - result.totalCost) * 100) };
}

export const pricedOptions = (proposal) => (proposal.options ?? []).map((option) => ({ ...option, quote: optionQuote(proposal.pricing, option) }));

export const scopeCount = (areas = []) => areas.reduce((total, item) => total + item.tasks.filter((task) => task.included).length, 0);

export function suggestedHours(squareFeet, productionRate = defaultProductionRate, crew = 1) {
  if (!squareFeet || !productionRate) return null;
  return Math.max(0.25, Math.round((squareFeet / productionRate / Math.max(1, crew)) * 4) / 4);
}

const localId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 36);

export function templateAreas(type) {
  return (propertyTemplates[type] ?? propertyTemplates.custom).areas.map(({ name, floor, tasks }) => ({
    id: localId(), name, floor, notes: '', photos: [], tasks: tasks.map((label) => ({ label, included: true })),
  }));
}

export const newArea = (name = '') => ({ id: localId(), name, floor: 'Other', notes: '', photos: [], tasks: [] });

export function defaultOptions(visits = 5) {
  const base = Math.min(Math.max(visits, 0), 7);
  return [
    { id: localId(), name: 'Essential', visits: base, extraHours: 0, extras: '', recommended: false },
    { id: localId(), name: 'Enhanced', visits: base, extraHours: 0.5, extras: 'Monthly high dusting and vent cleaning\nQuarterly carpet spot extraction', recommended: true },
    { id: localId(), name: 'Premium', visits: base === 0 ? 1 : Math.min(base + 1, 7), extraHours: 1, extras: 'Everything in Enhanced\nQuarterly hard-floor scrub and recoat\nInterior window and partition glass each month', recommended: false },
  ];
}

// Suggested shots for each area's photo slots on the walkthrough.
export const photoSlotHints = ['Wide shot of the area', 'Floors', 'Fixtures and surfaces', 'Problem spots'];

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Carries the Bidding page calculator into a new proposal's pricing and visits.
export function proposalSeedFromBid(result, inputs, label = '') {
  return {
    label: label.trim().slice(0, 140), visits: result.biweekly ? 0 : clamp(Math.round(result.cleaningsPerWeek), 1, 7), recommended: result.recommended,
    pricing: {
      crew: clamp(Math.round(numeric(inputs.crew, 1)) || 1, 1, 50), hoursPerCleaner: clamp(Math.round(numeric(inputs.hoursPerCleaner) * 100) / 100, 0, 24),
      rate: clamp(Math.round(result.rate * 100), 0, 100000), payrollTax: clamp(Math.round(result.payrollTax), 0, 100),
      overhead: clamp(Math.round(result.overhead * 100), 0, 100000000), margin: clamp(Math.round(result.margin), 20, 60),
    },
  };
}

export function newProposal(type, settings, contact, seed) {
  const preferences = { ...defaultProposalSettings, ...(settings ?? {}) };
  const clientName = contact?.person || '';
  const propertyName = contact?.company || seed?.label || '';
  return {
    contactId: contact?.id ?? null, propertyType: type, propertyName, address: contact?.address?.replace(/\n/g, ', ') || '', squareFeet: null,
    floorType: 'Mixed (Carpet + Tile)', clientName, clientEmail: contact?.email || '', areas: templateAreas(type),
    pricing: seed?.pricing ?? { crew: 1, hoursPerCleaner: 2.5, rate: preferences.rate, payrollTax: preferences.payrollTax, overhead: preferences.overhead, margin: preferences.margin },
    // A proposal started from a bid recommends the option that matches the bid's own numbers.
    options: seed ? defaultOptions(seed.visits).map((option, index) => ({ ...option, recommended: index === 0 })) : defaultOptions(5), coverLetter: coverLetter({ clientName, propertyName }), terms: preferences.terms || defaultTerms,
    validUntil: null, status: 'Draft',
  };
}

export const proposalTitle = (proposal) => proposal.propertyName || 'Untitled proposal';

export function proposalTotals(proposals = []) {
  const totals = { open: 0, openValue: 0, accepted: 0, acceptedValue: 0, decided: 0, drafts: 0 };
  for (const proposal of proposals) {
    if (proposal.status === 'Draft') totals.drafts++;
    if (openProposalStatuses.includes(proposal.status)) {
      totals.open++;
      const quotes = pricedOptions(proposal);
      const recommended = quotes.find((option) => option.recommended) ?? quotes[0];
      totals.openValue += recommended?.quote.amount ?? 0;
    }
    if (proposal.status === 'Accepted') { totals.accepted++; totals.acceptedValue += proposal.acceptedOption?.amount ?? 0; }
    if (['Accepted', 'Declined'].includes(proposal.status)) totals.decided++;
  }
  totals.closeRate = totals.decided ? Math.round((totals.accepted / totals.decided) * 100) : null;
  return totals;
}

export const propertyLabel = (type) => propertyTemplates[type]?.label ?? 'Commercial property';
export const isExpired = (validUntil, today = new Date().toISOString().slice(0, 10)) => Boolean(validUntil && validUntil < today);

// The client-facing shape of a proposal: no labor rates, margins, profit, or internal walkthrough notes.
export function clientProposalView(proposal, today) {
  return {
    propertyType: propertyLabel(proposal.propertyType), propertyName: proposal.propertyName, address: proposal.address,
    squareFeet: proposal.squareFeet, floorType: proposal.floorType, clientName: proposal.clientName,
    sender: { ...senderFrom(null), ...(proposal.sender ?? {}) }, coverLetter: proposal.coverLetter, terms: proposal.terms,
    validUntil: proposal.validUntil, expired: isExpired(proposal.validUntil, today), status: proposal.status === 'Viewed' ? 'Sent' : proposal.status,
    sentAt: proposal.sentAt ?? null, respondedAt: proposal.respondedAt ?? null, acceptedOption: proposal.acceptedOption ?? null,
    signerName: proposal.signerName ?? null, signerTitle: proposal.signerTitle ?? null,
    areas: proposal.areas.map(({ id, name, floor, tasks, photos }) => ({ id, name, floor, photos, tasks: tasks.filter(({ included }) => included).map(({ label }) => label) })),
    options: proposal.options.map((option) => ({ id: option.id, name: option.name, visits: option.visits, extras: option.extras, recommended: option.recommended, amount: optionQuote(proposal.pricing, option).amount })),
  };
}
