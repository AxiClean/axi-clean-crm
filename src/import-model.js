export const importTypes = {
  contacts: { label: 'Contacts', section: 'contacts', fields: ['person*', 'company', 'email', 'phone', 'address', 'business', 'stage', 'priority'] },
  businesses: { label: 'Businesses', section: 'contacts', fields: ['company*', 'email', 'phone', 'address', 'stage', 'priority'] },
  clients: { label: 'Clients and building lists', section: 'clients', fields: ['contact*', 'service', 'buildings*'] },
  buildings: { label: 'Buildings', section: 'buildings', fields: ['client*', 'building*', 'address'] },
  activities: { label: 'Activities and notes', section: 'activities', fields: ['kind*', 'occurredAt*', 'contact', 'notes'] },
  tasks: { label: 'Follow-ups', section: 'tasks', fields: ['contact*', 'title*', 'due*', 'completed'] },
  bids: { label: 'Bids', section: 'bids', fields: ['contact*', 'title*', 'amount*', 'estimatedProfit', 'billingPeriod', 'status', 'wonOn'] },
  inventory: { label: 'Inventory', section: 'inventory', fields: ['client*', 'building*', 'name*', 'quantity*', 'reorderAt', 'targetStock'] },
  monthly: { label: 'Monthly client figures', section: 'clients', fields: ['client*', 'month*', 'building*', 'revenue*', 'profit*'] },
};

export const headerAliases = {
  person: ['name', 'full name', 'contact name'], company: ['business name', 'company name', 'organization'],
  email: ['email address', 'e-mail'], phone: ['phone number', 'mobile', 'telephone'],
  contact: ['contact email', 'contact name', 'profile'], client: ['client name', 'client account'],
  building: ['location', 'location name', 'building name', 'site'], buildings: ['locations', 'building list', 'location list', 'building'],
  due: ['due date', 'date'], occurredAt: ['activity date', 'date', 'timestamp'],
  estimatedProfit: ['profit estimate', 'estimated profit'], billingPeriod: ['billing period', 'frequency'],
  wonOn: ['won on', 'closing date'], reorderAt: ['reorder at', 'reorder threshold'], targetStock: ['target stock', 'restock to'],
};

export const normalizeHeader = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

export function parseCsv(source) {
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  const input = source.replace(/^\uFEFF/, '');
  const finishCell = () => { row.push(cell); cell = ''; closed = false; };
  const finishRow = () => { finishCell(); rows.push(row); row = []; };
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[index + 1] === '"') { cell += '"'; index += 1; }
      else { quoted = false; closed = true; }
    } else if (char === ',') finishCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      finishRow();
    } else if (char === '"' && !cell && !closed) quoted = true;
    else if (closed || char === '"') throw new Error('The CSV has a misplaced quote. Save or export it again as CSV.');
    else cell += char;
  }
  if (quoted) throw new Error('The CSV has an unclosed quoted cell.');
  if (cell || row.length || closed) finishRow();
  return rows;
}
