import { scheduledOn } from './workspace-model.js';

export const occurrenceKey = ({ checklistId, due, item }) => `${checklistId}/${due}/${item}`;
export const reportDay = (day) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
export const evidenceTime = (instant) => new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
}).format(new Date(instant));
export const evidenceUrl = (id, workspace) => `/api/checklist-evidence/${id}${workspace ? `?workspace=${encodeURIComponent(workspace)}` : ''}`;

export const statusLabels = { documented: 'Photo documented', noted: 'Note only', missing: 'No evidence logged', upcoming: 'Upcoming' };

function totals() {
  return { occurrences: 0, items: 0, documented: 0, noted: 0, missing: 0, upcoming: 0, photos: 0 };
}

function* occurrenceDays(schedule, from, to) {
  const start = schedule.startsOn > from ? schedule.startsOn : from;
  const end = schedule.endsOn && schedule.endsOn < to ? schedule.endsOn : to;
  if (start > end) return;
  if (schedule.repeats === 'once') {
    if (schedule.startsOn === start) yield start;
    return;
  }
  const cursor = new Date(`${start}T12:00:00Z`);
  const endTime = +new Date(`${end}T12:00:00Z`);
  if (schedule.repeats === 'monthly') {
    const day = Number(schedule.startsOn.slice(-2));
    cursor.setUTCDate(1);
    while (+cursor <= endTime) {
      const last = new Date(cursor);
      last.setUTCMonth(last.getUTCMonth() + 1, 0);
      const candidate = new Date(cursor);
      candidate.setUTCDate(Math.min(day, last.getUTCDate()));
      if (candidate.toISOString().slice(0, 10) >= start && +candidate <= endTime) yield candidate.toISOString().slice(0, 10);
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return;
  }
  const weekly = schedule.repeats === 'weekly';
  if (weekly) {
    const firstWeekday = new Date(`${schedule.startsOn}T12:00:00Z`).getUTCDay();
    cursor.setUTCDate(cursor.getUTCDate() + (firstWeekday - cursor.getUTCDay() + 7) % 7);
  }
  while (+cursor <= endTime) {
    const key = cursor.toISOString().slice(0, 10);
    if (scheduledOn(schedule, key)) yield key;
    cursor.setUTCDate(cursor.getUTCDate() + (weekly ? 7 : 1));
  }
}

export function summarizeReport(report, today) {
  const photosByItem = new Map();
  for (const photo of report.photos) {
    const key = occurrenceKey(photo);
    if (!photosByItem.has(key)) photosByItem.set(key, []);
    photosByItem.get(key).push(photo);
  }
  const notesByItem = new Map(report.notes.map((note) => [occurrenceKey(note), note]));
  const buildings = new Map(report.buildings.map((building) => [building.id, { ...building, ...totals() }]));
  const people = new Map();
  const summary = totals();
  const history = [];
  function credit(person, instant, item, kind, building) {
    if (!people.has(person)) people.set(person, { person, last: instant, photos: 0, notes: 0, items: new Set(), buildings: new Set() });
    const record = people.get(person);
    record[kind] += 1;
    record.items.add(item);
    record.buildings.add(building);
    if (instant > record.last) record.last = instant;
  }
  for (const schedule of report.schedules) {
    const building = buildings.get(schedule.buildingId);
    if (!building) continue;
    for (const due of occurrenceDays(schedule, report.from, report.to)) {
      const items = schedule.items.map((label, item) => {
        const key = occurrenceKey({ checklistId: schedule.id, due, item });
        const photos = photosByItem.get(key) ?? [];
        const note = notesByItem.get(key);
        const status = photos.length ? 'documented' : note ? 'noted' : due > today ? 'upcoming' : 'missing';
        for (const photo of photos) credit(photo.uploadedBy, photo.uploadedAt, key, 'photos', building.id);
        if (note) credit(note.updatedBy, note.updatedAt, key, 'notes', building.id);
        for (const count of [summary, building]) { count[status] += 1; count.items += 1; count.photos += photos.length; }
        return { key, label, index: item, photos, note, status };
      });
      summary.occurrences += 1;
      building.occurrences += 1;
      history.push({ due, schedule, building, items });
    }
  }
  history.sort((first, second) => second.due.localeCompare(first.due) || first.building.name.localeCompare(second.building.name) || first.schedule.title.localeCompare(second.schedule.title) || first.schedule.id.localeCompare(second.schedule.id));
  const staff = [...people.values()].sort((first, second) => second.last.localeCompare(first.last) || first.person.localeCompare(second.person));
  return { summary, buildings: [...buildings.values()], staff, history };
}
