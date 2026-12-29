import crypto from 'node:crypto';

export function safeTokenEqual(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function validateDateRange(startDate, endDate, maxDays = 93) {
  if (typeof startDate !== 'string' || typeof endDate !== 'string') {
    throw new Error('Both startDate and endDate are required.');
  }
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  if (!valid(startDate) || !valid(endDate)) {
    throw new Error('Dates must be valid calendar dates in YYYY-MM-DD format.');
  }
  const start = Date.parse(startDate + 'T00:00:00Z');
  const end = Date.parse(endDate + 'T00:00:00Z');
  if (end <= start || (end - start) / 86400000 > maxDays) {
    throw new Error(`Invalid date range. endDate must be after startDate and the range must not exceed ${maxDays} days.`);
  }
}
