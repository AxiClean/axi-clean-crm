import { money } from './model';
import { brandPalette, visitsLabel } from './proposal-model';

const muted = '#4e6179';
const ink = '#243851';

// Logos keep their transparency, so they are drawn as PNG rather than flattened onto white.
async function pdfLogo(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

async function pdfImage(blob, maxSize) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}

const longDate = (value) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('en-US', { dateStyle: 'long' });

export function proposalDocument(view, images, issuedOn = new Date().toISOString(), logo = null) {
  const { sender } = view;
  const company = sender.company || 'Commercial cleaning proposal';
  const contactLine = [sender.email, sender.phone, sender.website].filter(Boolean).join('  ·  ');
  const { brand, heading: navy, accentText: blue, accent, pale } = brandPalette(sender);
  const facts = [['Property type', view.propertyType], ['Address', view.address], ['Square footage', view.squareFeet ? `${view.squareFeet.toLocaleString('en-US')} sq ft` : ''], ['Primary floor', view.floorType]]
    .filter(([, value]) => value);
  const taskCount = view.areas.reduce((total, area) => total + area.tasks.length, 0);
  // First-page letterhead: logo and company on the left, contact details on the right, over a brand-colored rule.
  const identity = [
    ...(logo ? [{ image: logo, fit: [170, 64], margin: [0, 0, 0, 6] }] : []),
    ...(!logo || sender.company ? [{ text: company, bold: true, color: navy, fontSize: logo ? 11 : 16 }] : []),
    ...(sender.tagline ? [{ text: sender.tagline, color: muted, fontSize: 9, margin: [0, 2, 0, 0] }] : []),
  ];
  const details = [sender.address, sender.email, sender.phone, sender.website].filter(Boolean).map((text) => ({ text, alignment: 'right', color: muted, fontSize: 8.5, margin: [0, 0, 0, 1] }));
  const content = [
    { columns: [{ width: '*', stack: identity }, { width: 190, stack: details }], columnGap: 16 },
    { canvas: [{ type: 'rect', x: 0, y: 0, w: 520, h: 3, color: brand }, { type: 'rect', x: 0, y: 3, w: 120, h: 3, color: accent }], margin: [0, 12, 0, 16] },
    { text: 'CLEANING PROPOSAL', style: 'eyebrow', margin: [0, 6, 0, 4] },
    { text: view.propertyName, style: 'title' },
    { text: [view.clientName ? `Prepared for ${view.clientName}` : 'Prepared for the property team', `  ·  ${longDate(view.sentAt || issuedOn)}`, view.validUntil ? `  ·  Valid until ${longDate(view.validUntil)}` : ''], color: muted, margin: [0, 4, 0, 14] },
  ];
  if (view.coverLetter) content.push({ text: view.coverLetter, margin: [0, 0, 0, 14] });
  if (facts.length) content.push({ table: { widths: [110, '*'], body: facts.map(([label, value]) => [{ text: label, color: muted, bold: true, fontSize: 9 }, { text: value }]) }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 16] });
  content.push({ text: 'Scope of work', style: 'heading', headlineLevel: 1 }, { text: `${taskCount} tasks across ${view.areas.length} ${view.areas.length === 1 ? 'area' : 'areas'}`, color: muted, margin: [0, 0, 0, 8] });
  for (const area of view.areas) {
    content.push({ text: [{ text: area.name, bold: true, color: navy, fontSize: 12 }, area.floor ? { text: `   ${area.floor}`, color: muted, fontSize: 9 } : ''], margin: [0, 8, 0, 4], headlineLevel: 1 });
    content.push(area.tasks.length ? { ul: area.tasks, margin: [6, 0, 0, 4] } : { text: 'Scope to be confirmed for this area.', color: muted, margin: [6, 0, 0, 4] });
    const photos = area.photos.filter((id) => images.has(id));
    for (let index = 0; index < photos.length; index += 2) {
      const columns = photos.slice(index, index + 2).map((id) => ({ width: '*', image: images.get(id), fit: [230, 140] }));
      if (columns.length === 1) columns.push({ width: '*', text: '' });
      content.push({ columns, columnGap: 12, margin: [6, 4, 0, 6], unbreakable: true });
    }
  }
  content.push({ text: 'Service options', style: 'heading', margin: [0, 18, 0, 8], headlineLevel: 1 });
  content.push({ table: { headerRows: 1, widths: [100, 95, '*', 80], body: [
    ['Option', 'Frequency', 'Includes', 'Monthly price'].map((text) => ({ text, bold: true, color: blue, fontSize: 9, fillColor: pale })),
    ...view.options.map((option) => [
      { text: [option.name, option.recommended ? { text: '\nRecommended', color: blue, fontSize: 8 } : ''], bold: true },
      visitsLabel(option.visits),
      { text: ['Full scope of work above', ...option.extras.split('\n').map((line) => line.trim()).filter(Boolean)].join('\n'), fontSize: 9 },
      { text: `${money(option.amount)}/mo`, bold: true, alignment: 'right' },
    ]),
  ] }, layout: 'lightHorizontalLines', unbreakable: true });
  if (view.terms) content.push({ text: 'Terms & conditions', style: 'heading', margin: [0, 18, 0, 6], headlineLevel: 1 }, { text: view.terms, fontSize: 9 });
  const accepted = view.status === 'Accepted' && view.acceptedOption;
  content.push({ text: 'Acceptance', style: 'heading', margin: [0, 18, 0, 6], headlineLevel: 1 });
  content.push(accepted ? { stack: [
    { text: `Accepted option: ${view.acceptedOption.name} · ${visitsLabel(view.acceptedOption.visits)} · ${money(view.acceptedOption.amount)}/mo`, bold: true },
    { text: `Accepted online by ${view.signerName}${view.signerTitle ? `, ${view.signerTitle}` : ''} on ${longDate(view.respondedAt)}.`, margin: [0, 3, 0, 0] },
  ] } : { unbreakable: true, columns: [
    { width: '*', stack: [{ text: 'Option selected: ______________________', margin: [0, 6, 0, 18] }, { text: 'Client signature: ______________________', margin: [0, 0, 0, 18] }, { text: 'Name & title: ______________________' }] },
    { width: '*', stack: [{ text: 'Date: ______________', margin: [0, 6, 0, 18] }, { text: `For ${company}: ______________________` }] },
  ] });
  return {
    info: { title: `Cleaning proposal – ${view.propertyName}` }, pageSize: 'LETTER', pageMargins: [46, 64, 46, 50],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: ink, lineHeight: 1.2 },
    // Later pages carry a small running letterhead; the first page has the full one in its content.
    header: (page) => page === 1 ? null : { margin: [46, 22, 46, 0], columns: [
      logo ? { width: 'auto', image: logo, fit: [90, 26] } : { width: 'auto', text: company, bold: true, color: navy, fontSize: 11 },
      ...(logo && sender.company ? [{ width: 'auto', text: sender.company, bold: true, color: navy, fontSize: 10, margin: [8, 6, 0, 0] }] : []),
      { width: '*', text: contactLine, alignment: 'right', color: muted, fontSize: 8, margin: [0, 6, 0, 0] },
    ] },
    footer: (page, pages) => ({ margin: [46, 14, 46, 0], columns: [{ text: [sender.company ? `${sender.company}  ·  ` : '', `Proposal for ${view.propertyName}`], color: muted, fontSize: 8 }, { text: `${page} / ${pages}`, alignment: 'right', color: muted, fontSize: 8 }] }),
    pageBreakBefore: (node, page) => node.headlineLevel === 1 && page.getFollowingNodesOnPage().length === 0,
    styles: { eyebrow: { fontSize: 9, bold: true, color: blue }, title: { fontSize: 26, bold: true, color: navy }, heading: { fontSize: 15, bold: true, color: navy } },
    content,
  };
}

export async function downloadProposalPdf({ view, photoUrl, logoUrl, signal }) {
  const ids = view.areas.flatMap(({ photos }) => photos);
  const [engine, fonts] = await Promise.all([import('pdfmake/build/pdfmake.js'), import('pdfmake/build/vfs_fonts.js')]);
  const images = new Map();
  let logo = null;
  if (logoUrl) {
    const response = await fetch(logoUrl, { signal });
    if (!response.ok) throw new Error('Your logo couldn’t be loaded. No PDF was downloaded.');
    logo = await pdfLogo(await response.blob());
  }
  await Promise.all(ids.map(async (id) => {
    const response = await fetch(photoUrl(id), { signal });
    if (!response.ok) throw new Error('A proposal photo couldn’t be loaded. No PDF was downloaded.');
    images.set(id, await pdfImage(await response.blob(), 900));
  }));
  signal?.throwIfAborted();
  const pdf = engine.default;
  pdf.addVirtualFileSystem(fonts.default);
  const name = view.propertyName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70) || 'cleaning';
  await pdf.createPdf(proposalDocument(view, images, undefined, logo)).download(`${name}-cleaning-proposal.pdf`);
}
