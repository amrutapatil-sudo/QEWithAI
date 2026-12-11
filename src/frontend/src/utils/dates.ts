const MS_PER_DAY = 86400000;

/** ISO calendar date (YYYY-MM-DD, UTC) `days` from now. */
export function isoDateFromToday(days = 0): string {
  return new Date(Date.now() + days * MS_PER_DAY).toISOString().split('T')[0];
}

/** ISO date (YYYY-MM-DD) `days` after the given ISO date. Returns '' for invalid input. */
export function isoDateAfter(iso: string, days: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? '' : new Date(t + days * MS_PER_DAY).toISOString().split('T')[0];
}
