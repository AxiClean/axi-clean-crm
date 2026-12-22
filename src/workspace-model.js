export const permissionSections = {
  contacts: 'Contacts & businesses', activities: 'Activity & notes', bids: 'Bid pipeline',
  tasks: 'Follow-ups', clients: 'Clients & financials', inventory: 'Inventory & orders',
  buildings: 'Building checklists, calendar & reports', imports: 'Spreadsheet imports',
};

export const resourceSections = {
  contacts: 'contacts', stages: 'contacts', activities: 'activities', bids: 'bids', proposals: 'bids', tasks: 'tasks',
  clients: 'clients', clientMonths: 'clients', inventoryItems: 'inventory', inventoryOrders: 'inventory',
};

export function allowed(access, section, edit = false) {
  if (!access || access.moderator) return true;
  const level = access.permissions[section];
  return level === 'edit' || (!edit && level === 'view');
}

export const frequencies = { once: 'One time', daily: 'Every day', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly' };

export function scheduledOn(schedule, day) {
  if (day < schedule.startsOn || (schedule.endsOn && day > schedule.endsOn)) return false;
  if (schedule.repeats === 'once') return day === schedule.startsOn;
  const date = new Date(`${day}T00:00:00Z`);
  if (schedule.repeats === 'daily') return true;
  if (schedule.repeats === 'weekdays') return date.getUTCDay() > 0 && date.getUTCDay() < 6;
  if (schedule.repeats === 'weekly') return new Date(`${schedule.startsOn}T00:00:00Z`).getUTCDay() === date.getUTCDay();
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return schedule.repeats === 'monthly' && date.getUTCDate() === Math.min(Number(schedule.startsOn.slice(-2)), lastDay);
}
