export const defaultStages = ['Initial contact', 'Building rapport', 'Needs assessment', 'Proposal sent', 'Relationship established'];
export const activityKinds = ['Drop-in', 'Phone call', 'Email', 'Meeting', 'Note'];
export const bidStatuses = ['Draft', 'Sent', 'Negotiating', 'Won', 'Lost'];
export const bidPeriods = ['monthly', 'annual'];
export const maxClientLocations = 50;
export const maxBidLocations = 50;
export const maxMoneyCents = 2147483647;
export const maxStock = 999999;

export function bidTotals(bids) {
  const totals = { annual: 0, monthly: 0, annualProfit: 0, profitPriced: 0, priced: 0, unspecified: 0, unspecifiedAmount: 0 };
  for (const { amount, billingPeriod, estimatedProfit } of bids) {
    if (billingPeriod === 'monthly' || billingPeriod === 'annual') {
      totals.annual += billingPeriod === 'monthly' ? amount * 12 : amount;
      totals.priced += 1;
      if (Number.isInteger(estimatedProfit)) {
        totals.annualProfit += billingPeriod === 'monthly' ? estimatedProfit * 12 : estimatedProfit;
        totals.profitPriced += 1;
      }
    } else {
      totals.unspecified += 1;
      totals.unspecifiedAmount += amount;
    }
  }
  totals.monthly = Math.round(totals.annual / 12);
  return totals;
}

export function clientLocations(client) {
  if (client.locations) return client.locations;
  if (client.revenue === undefined) return [];
  return [{ name: 'Main location', revenue: client.revenue, profit: client.revenue - client.cost }];
}

export function operationsLocations(client, months, expenses, inventory) {
  const sets = [clientLocations(client).map(({ name }) => name), ...months.filter((entry) => entry.clientId === client.id).map((entry) => entry.locations.map(({ name }) => name)),
    expenses.filter((entry) => entry.clientId === client.id).map(({ location }) => location), inventory.filter((entry) => entry.clientId === client.id).map(({ location }) => location)];
  return [...new Set(sets.flat())].sort((first, second) => first.localeCompare(second));
}

export const lowSupplies = (inventory = []) => inventory.filter(({ quantity, threshold }) => threshold != null && quantity <= threshold);

export function businessTotals(entries, start, end) {
  const result = { income: 0, expense: 0, profit: 0, reviewed: 0, unreviewed: 0 };
  for (const { date, kind, amount } of entries) {
    if (date < start || date > end) continue;
    if (kind === 'unreviewed') result.unreviewed++;
    if (kind === 'income' || kind === 'expense') {
      result[kind] += Math.abs(amount);
      result.reviewed++;
    }
  }
  result.profit = result.income - result.expense;
  return result;
}

export function clientLocationNames(client) {
  return [...new Set(client.locationNames ?? clientLocations(client).map(({ name }) => name))];
}

export function clientTotals(records) {
  const totals = { revenue: 0, profit: 0 };
  for (const record of records) {
    for (const location of record.locations) {
      totals.revenue += location.revenue;
      totals.profit += location.profit;
    }
  }
  return totals;
}

export function projectClientFinances(clients, records, currentMonth) {
  const active = new Set(clients.map(({ id }) => id));
  const latest = new Map();
  for (const record of records) {
    if (!active.has(record.clientId) || record.month > currentMonth) continue;
    const previous = latest.get(record.clientId);
    if (!previous || record.month > previous.month) latest.set(record.clientId, record);
  }
  const { revenue, profit } = clientTotals(latest.values());
  return { annual: revenue * 12, annualProfit: profit * 12, covered: latest.size, total: active.size };
}

export function reorderQuantity({ quantity, reorderAt, targetStock }) {
  return reorderAt != null && targetStock != null && quantity <= reorderAt ? Math.max(0, targetStock - quantity) : 0;
}

export const reportingMonth = (date) => `${dateKey(date).slice(0, 7)}-01`;
export function previousReportingMonth(month) {
  const [year, number] = month.split('-');
  if (number !== '01') return `${year}-${String(Number(number) - 1).padStart(2, '0')}-01`;
  return year === '0001' ? null : `${String(Number(year) - 1).padStart(4, '0')}-12-01`;
}
export const monthLabel = (month) => new Date(`${month}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
export const yearToDateMonths = (records, month) => records.filter((record) => record.month >= `${month.slice(0, 4)}-01-01` && record.month <= month);

export function dateKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function shiftDate(date, amount) {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + amount);
  return shifted;
}

export function dateInput(date = new Date()) {
  return `${dateKey(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export const money = (cents, exact = false) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: exact || cents % 100 !== 0 ? 2 : 0, maximumFractionDigits: 2,
}).format(cents / 100);

export const companyName = (contact) => contact?.company || contact?.person || 'Unknown contact';
export const profileName = (contact) => contact?.person || companyName(contact);
export const profilePhoto = (contact) => contact?.photo ? `/api/contact-photo/${contact.id}/${contact.photo}${contact.workspace ? `?workspace=${encodeURIComponent(contact.workspace)}` : ''}` : undefined;

export const dashboardWidgets = {
  sales: 'Sales snapshot', metrics: 'Key metrics', stock: 'Low stock', dropIns: 'Drop-in activity', priorities: 'High priority',
  contacts: 'Contacts', pipeline: 'Bid pipeline', clients: 'Current clients', followups: 'Upcoming follow-ups',
  outreach: 'Outreach reminders',
};

export function dashboardLayout(preferences) {
  const keys = Object.keys(dashboardWidgets);
  const order = [...new Set([...(preferences?.widgetOrder || []).filter((key) => keys.includes(key)), ...keys])];
  return { widgetOrder: order, hiddenWidgets: (preferences?.hiddenWidgets || []).filter((key) => keys.includes(key)) };
}
export const initials = (label) => label.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
export const shortDate = (date) => new Date(date.length === 10 ? `${date}T12:00:00` : date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function elapsed(timestamp, now) {
  if (!timestamp) return 'No contact yet';
  const minutes = Math.max(0, Math.floor((now - new Date(timestamp)) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

export function lastTouches(activities) {
  const latest = new Map();
  for (const entry of activities) {
    if (!entry.contactId || entry.kind === 'Note') continue;
    if (!latest.has(entry.contactId) || new Date(entry.occurredAt) > new Date(latest.get(entry.contactId))) latest.set(entry.contactId, entry.occurredAt);
  }
  return latest;
}

export const outreachDueDays = 45;
export const daysSinceTouch = (timestamp, now) => timestamp ? Math.max(0, Math.floor((now - new Date(timestamp)) / 86400000)) : null;
export const touchBand = (days) => days === null ? 'never' : days <= 30 ? 'recent' : days < 60 ? 'aging' : 'stale';

export const emptyWorkspace = () => ({ contacts: [], activities: [], tasks: [], bids: [], clients: [], clientMonths: [], inventoryItems: [], stages: [...defaultStages] });
