import { getLocale, translate } from '@/i18n/language';

export function labelize(value: string) {
  return translate(
    value
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
      .replace(/\bUpi\b/g, 'UPI'),
  );
}
export function currency(value: unknown, code = 'INR') {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));
}
export function displayDate(value: unknown) {
  if (typeof value !== 'string' || !value) return '—';
  const date = new Date(
    value.length === 10
      ? value + 'T00:00:00Z'
      : value.length === 16
        ? value + 'Z'
        : value,
  );
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat(getLocale(), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
        ...(value.length === 16 ? { hour: 'numeric', minute: '2-digit' } : {}),
      }).format(date);
}
export function nextDay(day: string, offset = 1) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
/** '2026-12' as "December 2026". */
/** "December 2026", or the dates when the bill does not run from the 1st. */
export function rentalPeriod(
  month: string,
  bill: { period_start?: string | null; period_end?: string | null },
) {
  const { period_start: start, period_end: end } = bill;
  if (!start || !end) return monthLabel(month);
  const next = new Date(end + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  return start.endsWith('-01') &&
    next.getUTCDate() === 1 &&
    start.slice(0, 7) === end.slice(0, 7)
    ? monthLabel(month)
    : `${displayDate(start)} – ${displayDate(end)}`;
}

export function monthLabel(month: string) {
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month + '-01T00:00:00Z'));
}
