/** Date helpers in user's IANA timezone (docs/infrastructure.md). */

export function dateStrInTz(d: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function todayInTz(timezone: string): string {
  return dateStrInTz(new Date(), timezone);
}

/** UTC range [start, end) covering "today" in timezone. */
export function dayRangeInTz(timezone: string, now = new Date()): { start: Date; end: Date } {
  const today = dateStrInTz(now, timezone);
  const [y, m, d] = today.split('-').map(Number);
  // Find UTC instant whose local date is `today` starting at 00:00.
  const start = zonedMidnight(y, m, d, timezone);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function tzOffsetMs(date: Date, timezone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

function zonedMidnight(y: number, m: number, d: number, timezone: string): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  const offset = tzOffsetMs(guess, timezone);
  return new Date(guess.getTime() - offset);
}

/** UTC instant for local date + hour in timezone. */
export function utcAtLocal(dateStr: string, hour: number, timezone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(zonedMidnight(y, m, d, timezone).getTime() + hour * 60 * 60 * 1000);
}

export function hourInTz(d: Date, timezone: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', hour: '2-digit' }).format(d));
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function toDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function fromDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}
