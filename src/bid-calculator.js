export const weeksPerMonth = 4.33;
export const marginTargets = [20, 30, 40, 50, 60];
export const defaultBidInputs = { frequency: 'weekly', cleaningsPerWeek: '5', crew: '1', hoursPerCleaner: '2.5', rate: '18', payrollTax: '20', overhead: '100', margin: 40 };

const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function manHoursPerClean(inputs) {
  const crew = Math.max(1, number(inputs.crew || 1, 1));
  const hours = Math.max(0, number(inputs.hoursPerCleaner));
  return Number((crew * hours).toFixed(2));
}

export const priceAtMargin = (totalCost, marginPct) => marginPct >= 100 ? 0 : totalCost / (1 - marginPct / 100);

export function calculateBid(inputs) {
  const manHours = manHoursPerClean(inputs);
  const rate = number(inputs.rate);
  const overhead = number(inputs.overhead);
  const payrollTax = number(inputs.payrollTax);
  const margin = Math.min(Math.max(number(inputs.margin, 40), 20), 60);
  const biweekly = inputs.frequency === 'biweekly';
  const cleaningsPerWeek = Math.min(Math.max(number(inputs.cleaningsPerWeek || 1, 1), 1), 7);
  const cleansPerMonth = biweekly ? weeksPerMonth / 2 : cleaningsPerWeek * weeksPerMonth;
  const monthlyHours = cleansPerMonth * manHours;
  const laborBeforeTax = monthlyHours * rate;
  const totalLabor = laborBeforeTax + laborBeforeTax * (payrollTax / 100);
  const totalCost = totalLabor + overhead;
  const recommended = priceAtMargin(totalCost, margin);
  return {
    biweekly, cleaningsPerWeek, cleansPerMonth, manHours, rate, payrollTax, overhead, margin,
    monthlyHours, totalLabor, totalCost, recommended, expectedProfit: recommended - totalCost,
    references: marginTargets.map((target) => ({ target, price: priceAtMargin(totalCost, target) })),
  };
}

export const frequencyLabel = (result) => result.biweekly ? 'Biweekly (every other week)' : 'Weekly';

export const wholeDollars = (value) => Number.isFinite(value)
  ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : '$0';

export function bidSummary(result, label = '') {
  return [
    label ? `Bid Summary: ${label}` : 'Bid Summary',
    `Frequency: ${frequencyLabel(result)}${result.biweekly ? '' : ` (${result.cleaningsPerWeek} per week)`}`,
    `Cleans per month: ${result.cleansPerMonth.toFixed(2)}`,
    `Total man hours per clean: ${result.manHours}`,
    `Max hourly rate: $${result.rate}`,
    `Payroll tax: ${result.payrollTax}%`,
    `Overhead per month: $${result.overhead}`,
    `Target margin: ${result.margin}%`,
    '',
    `Recommended Bid: ${wholeDollars(result.recommended)} / month`,
    `Expected Profit: ${wholeDollars(result.expectedProfit)} / month`,
    `Total Labor (incl tax): ${wholeDollars(result.totalLabor)}`,
    `Hours per month: ${result.monthlyHours.toFixed(2)}`,
  ].join('\n');
}

const csvText = (value) => `"${String(value).replaceAll('"', '""')}"`;

export function scenariosCsv(rows) {
  const headers = ['Label', 'Frequency', 'Rate', 'Target %', 'Profit', 'Hours/mo', 'Labor', 'Overhead', 'Recommended'];
  return [headers.join(','), ...rows.map((row) => [
    csvText(row.label), csvText(row.frequency), row.rate, row.margin, Math.round(row.profit),
    row.hours.toFixed(2), Math.round(row.labor), Math.round(row.overhead), Math.round(row.recommended),
  ].join(','))].join('\n');
}

export function marginTone(target) {
  if (target >= 60) return 'tone-60';
  if (target >= 50) return 'tone-50';
  if (target >= 40) return 'tone-40';
  if (target >= 30) return 'tone-30';
  return 'tone-20';
}
