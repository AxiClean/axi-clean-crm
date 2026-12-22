export function campaignPhone(value) {
  const digits = typeof value === 'string' ? value.replace(/[\s().-]/g, '') : '';
  if (/^\d{10}$/.test(digits)) return `+1${digits}`;
  if (/^1\d{10}$/.test(digits)) return `+${digits}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : '';
}

export function campaignTime(value, leadMinutes, now = Date.now()) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return null;
  const timestamp = Date.parse(value);
  return timestamp >= now + leadMinutes * 60_000 && timestamp <= now + 365 * 86_400_000 ? new Date(timestamp) : null;
}
