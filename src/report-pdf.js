import { evidenceTime, evidenceUrl, reportDay, statusLabels } from './report-model';

const navy = '#17243b';
const blue = '#245baa';
const muted = '#4e6179';
const ink = '#243851';
const pale = '#edf4ff';

async function pdfImage(blob, maxSize) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('An image in this report couldn’t be read.');
    const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally { URL.revokeObjectURL(url); }
}

export function reportDocument({ model, from, to, client, logo, images }) {
  const period = from === to ? reportDay(from) : `${reportDay(from)} – ${reportDay(to)}`;
  const dateTag = { text: period, color: muted, fontSize: 9 };
  const content = [
    { text: 'Facility service report', style: 'title', margin: [0, 7, 0, 5] },
    { text: client, style: 'client', margin: [0, 0, 0, 4] },
    { ...dateTag },
    { text: 'BUILDINGS IN THIS REPORT', style: 'eyebrow', margin: [0, 18, 0, 5] },
    ...model.buildings.map((building) => ({ text: building.address ? `${building.name} · ${building.address}` : building.name, color: ink, margin: [0, 0, 0, 2] })),
    { text: `Documentation summary: ${model.summary.occurrences} checklists · ${model.summary.items} scheduled items · ${model.summary.documented} with photos · ${model.summary.noted} with a note only · ${model.summary.missing} without evidence · ${model.summary.upcoming} upcoming`, style: 'summary', margin: [0, 11, 0, 6] },
    { text: 'Photo timestamps show when the CRM received the image. “No evidence logged” does not establish whether work was performed.', color: muted, fontSize: 8, margin: [0, 0, 0, 9] },
  ];
  const byBuilding = new Map();
  for (const row of model.history) {
    if (!byBuilding.has(row.building.id)) byBuilding.set(row.building.id, []);
    byBuilding.get(row.building.id).push(row);
  }
  for (const building of model.buildings) {
    content.push({ text: building.name, style: 'building', headlineLevel: 1, margin: [0, 16, 0, 2] });
    if (building.address) content.push({ text: building.address, color: muted, margin: [0, 0, 0, 4], headlineLevel: 1 });
    const services = byBuilding.get(building.id) ?? [];
    if (!services.length) content.push({ text: 'No checklist occurrences in this period.', color: muted, margin: [0, 6, 0, 0] });
    for (const { due, schedule, items } of services) {
      content.push({ text: `${reportDay(due)}   |   ${schedule.title}`, style: 'schedule', headlineLevel: 1, margin: [0, 11, 0, 5], background: pale });
      for (const item of items) {
        content.push({ text: [{ text: `${item.index + 1}. ${item.label}`, bold: true }, { text: `   —   ${statusLabels[item.status]}`, color: muted }], margin: [0, 5, 0, 2], headlineLevel: item.note || item.photos.length ? 1 : 0 });
        if (item.note) content.push({ text: [{ text: 'Work note: ', bold: true }, item.note.body], margin: [13, 0, 0, 3] });
        for (let index = 0; index < item.photos.length; index += 2) {
          const columns = item.photos.slice(index, index + 2).map((photo) => ({ width: '*', stack: [
            { image: images.get(photo.id), fit: [225, 128], margin: [0, 0, 0, 3] },
            { text: `Photo ${item.photos.indexOf(photo) + 1} · Uploaded ${evidenceTime(photo.uploadedAt)}`, color: muted, fontSize: 8 },
          ] }));
          if (columns.length === 1) columns.push({ width: '*', stack: [] });
          content.push({ columns, columnGap: 12, unbreakable: true, margin: [13, 3, 0, 5] });
        }
      }
    }
  }
  return {
    info: { title: `Facility service report – ${client}`, subject: period }, pageSize: 'LETTER', pageMargins: [42, 68, 42, 50],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: ink, lineHeight: 1.16 },
    header: { margin: [42, 22, 42, 0], columns: [{ width: 118, image: logo, fit: [112, 33] },
      { width: '*', alignment: 'right', margin: [0, 5, 0, 0], stack: [{ text: 'SERVICE DOCUMENTATION', color: blue, fontSize: 9, bold: true }, { ...dateTag }] }] },
    footer: (page, pages) => ({ margin: [42, 12, 42, 0], columns: [{ text: 'FACILITY SERVICE REPORT', color: muted, fontSize: 8 }, { text: `${page} / ${pages}`, alignment: 'right', color: muted, fontSize: 8 }] }),
    pageBreakBefore: (node, page) => node.headlineLevel === 1 && page.getFollowingNodesOnPage().length === 0,
    styles: { title: { fontSize: 29, bold: true, color: navy }, client: { fontSize: 16, bold: true, color: blue },
      eyebrow: { fontSize: 9, bold: true, color: blue }, summary: { bold: true, color: navy },
      building: { fontSize: 18, color: navy, bold: true }, schedule: { fontSize: 12, color: blue, bold: true } },
    content,
  };
}

export async function downloadReport({ model, from, to, client, logoFile, workspace, signal, onProgress }) {
  const photos = [...new Map(model.history.flatMap(({ items }) => items.flatMap(({ photos }) => photos.map((photo) => [photo.id, photo])))).values()];
  const images = new Map();
  const [engine, fonts, logo] = await Promise.all([
    import('pdfmake/build/pdfmake.js'), import('pdfmake/build/vfs_fonts.js'),
    logoFile ? pdfImage(logoFile, 640) : fetch('/axi.svg', { signal }).then((response) => {
      if (!response.ok) throw new Error('The report logo couldn’t be loaded.');
      return response.blob();
    }).then((blob) => pdfImage(blob, 200)),
  ]);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, photos.length) }, async () => {
    while (next < photos.length) {
      signal.throwIfAborted();
      const photo = photos[next++];
      const response = await fetch(evidenceUrl(photo.id, workspace), { signal });
      if (!response.ok) throw new Error('A report photo couldn’t be loaded. Your access may have changed, or the photo may be unavailable. No PDF was downloaded.');
      images.set(photo.id, await pdfImage(await response.blob(), 640));
      onProgress(images.size, photos.length);
    }
  }));
  signal.throwIfAborted();
  onProgress(photos.length, photos.length);
  const pdf = engine.default;
  pdf.addVirtualFileSystem(fonts.default);
  const document = reportDocument({ model, from, to, client, images, logo });
  const name = client.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70) || 'client';
  await pdf.createPdf(document).download(`${name}-service-report-${from}-to-${to}.pdf`);
}
