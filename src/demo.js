import { dateKey, defaultStages, reportingMonth, shiftDate } from './model.js';
import { newProposal, optionQuote } from './proposal-model.js';

export function createDemo(now = new Date()) {
  const contacts = [
    ['Northline Medical Center', 'Elena Park', 4], ['Summit Business Park', 'Marcus Bell', 4],
    ['Cedar Ridge Offices', 'Nina Flores', 4], ['Westbrook Office Plaza', 'Jonah Reed', 3],
    ['Lakeside Dental Group', 'Priya Shah', 2], ['Oakwood Commerce Center', 'Tessa Moore', 3],
    ['Pioneer Logistics', 'Rafael Ortega', 1], ['Briarwood Fitness', 'Maya Bennett', 0],
  ].map(([company, person, stage], index) => ({ id: `contact-${index}`, company, person, stage, email: '', phone: '', priority: index === 3, businessId: index === 0 ? 'business-northline' : null }));
  contacts.push({ id: 'business-northline', company: 'Northline Medical Center', person: '', stage: 4, email: '', phone: '', address: '1420 Juniper Way\nSuite 200', priority: true });
  const distribution = [3, 5, 4, 8, 6, 4, 3];
  const activities = distribution.flatMap((total, index) => Array.from({ length: total }, (_, number) => {
    const occurredAt = shiftDate(now, index - 6);
    occurredAt.setMinutes(occurredAt.getMinutes() - number - 3);
    if (dateKey(occurredAt) !== dateKey(shiftDate(now, index - 6))) occurredAt.setHours(23, 59, 0, 0);
    if (occurredAt > now) occurredAt.setTime(now.getTime());
    return { id: `drop-${index}-${number}`, kind: 'Drop-in', occurredAt: occurredAt.toISOString(), contactId: contacts[(number + index) % 4].id, notes: number === 0 ? 'Stopped in to check in and confirm the next point of contact.' : '' };
  }));
  activities.push({ id: 'sample-call', kind: 'Phone call', contactId: contacts[3].id, notes: 'Reviewed after-hours access and agreed to send a revised scope.', occurredAt: shiftDate(now, -2).toISOString() });
  [48, 72, 34].forEach((days, index) => activities.push({ id: `sample-email-${index}`, kind: 'Email', contactId: contacts[index + 4].id, notes: 'Checked in about their office cleaning needs.', occurredAt: shiftDate(now, -days).toISOString() }));
  const year = `${now.getFullYear()}-01-01`;
  const sender = { company: 'Axi Clean Commercial Services', email: '', phone: '' };
  const proposals = [
    [contacts[4], 'medical', 'Viewed', 6200, 5, { sentAt: shiftDate(now, -3), viewedAt: shiftDate(now, -2) }],
    [contacts[2], 'office', 'Accepted', 14500, 3, { sentAt: shiftDate(now, -12), viewedAt: shiftDate(now, -11), respondedAt: shiftDate(now, -9), signerName: 'Nina Flores', signerTitle: 'Office Manager' }],
    [contacts[7], 'gym', 'Draft', 9800, 6, {}],
  ].map(([contact, type, status, squareFeet, visits, extra], index) => {
    const proposal = newProposal(type, { company: sender.company }, contact);
    proposal.options = proposal.options.map((option, position) => ({ ...option, id: `demo-option-${index}-${position}`, visits: position === 2 ? Math.min(visits + 1, 7) : visits }));
    proposal.pricing = { ...proposal.pricing, hoursPerCleaner: [3, 4, 3.5][index] };
    const accepted = status === 'Accepted' ? proposal.options[1] : null;
    const dates = Object.fromEntries(Object.entries(extra).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]));
    return { ...proposal, ...dates, id: `proposal-${index}`, status, squareFeet, sender, address: ['418 Lakeside Ave, Suite 3', '77 Cedar Ridge Pkwy', '2150 Briarwood Rd'][index],
      createdAt: shiftDate(now, -14 + index).toISOString(), updatedAt: shiftDate(now, -index - 1).toISOString(), shareToken: null,
      acceptedOption: accepted && { id: accepted.id, name: accepted.name, visits: accepted.visits, extras: accepted.extras, ...(({ amount, estimatedProfit }) => ({ amount, estimatedProfit }))(optionQuote(proposal.pricing, accepted)) } };
  });
  const clients = [
    [0, 'Medical office cleaning', [{ name: 'Main clinic', revenue: 320000, profit: 110000 }, { name: 'West clinic', revenue: 160000, profit: 57500 }]],
    [1, 'Multi-tenant office cleaning', [{ name: 'Main office', revenue: 360000, profit: 123000 }]],
    [2, 'Office cleaning', [{ name: 'Main office', revenue: 232500, profit: 85000 }]],
  ].map(([contact, service, locations], index) => ({ id: `client-${index}`, contactId: contacts[contact].id, service, locations }));
  return {
    stages: [...defaultStages], contacts, activities, proposals, proposalSettings: null,
    bids: [
      ['Westbrook office cleaning', 3, 155000, 'Sent', 'monthly', null, [{ name: 'Westbrook East', amount: 95000 }, { name: 'Westbrook West', amount: 60000 }]],
      ['Lakeside dental facilities', 4, 1235000, 'Negotiating', 'annual'], ['Oakwood common areas', 5, 70000, 'Draft', 'monthly'],
      ['Pioneer warehouse offices', 6, 960000, 'Sent', 'annual'], ['Northline annual agreement', 0, 5760000, 'Won', 'annual', year],
      ['Summit office cleaning', 1, 360000, 'Won', 'monthly', year], ['Cedar Ridge annual agreement', 2, 2785000, 'Won', 'annual', year],
    ].map(([title, contact, amount, status, billingPeriod, wonOn, locations], index) => ({ id: `bid-${index}`, title, contactId: contacts[contact].id, amount, estimatedProfit: [48200, 426000, 21300, 312000, 2010000, 123000, 1020000][index], status, billingPeriod, wonOn, locations })),
    clients,
    inventoryItems: [
      ['Mop', 'Main clinic', 3, null, null], ['Floor solution', 'Main clinic', 1, 1, 4], ['Surface cleaner', 'West clinic', 0, 1, 3],
    ].map(([name, location, quantity, reorderAt, targetStock], index) => ({ id: `inventory-${index}`, clientId: clients[0].id, name, location, quantity, reorderAt, targetStock })),
    clientMonths: [reportingMonth(now), reportingMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1))].flatMap((month) => clients.map((client) => ({ id: `${client.id}-${month}`, clientId: client.id, month, locations: client.locations }))),
    tasks: [
      [3, 'Follow up on proposal', 0], [4, 'Send updated cleaning scope', 1], [6, 'Schedule a site walkthrough', 3],
    ].map(([contact, title, days], index) => ({ id: `task-${index}`, contactId: contacts[contact].id, title, due: dateKey(shiftDate(now, days)), completedAt: null })),
  };
}
