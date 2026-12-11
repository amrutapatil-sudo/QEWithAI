/** Literal emitted for any field whose value cannot be determined (NFR-6, R-11). */
export const NOT_FOUND = 'Not Found';

/** True for values that carry no data: null, undefined, empty or whitespace-only string, NaN. */
function isMissing(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  return typeof value === 'number' && Number.isNaN(value);
}

/**
 * Returns `value` unchanged when present, otherwise the literal `Not Found`.
 * 0, false and [] are real values and are kept.
 */
export function orNotFound<T>(value: T | null | undefined): T | typeof NOT_FOUND {
  return isMissing(value) ? NOT_FOUND : (value as T);
}

/**
 * Shallow copy of `record` with every missing field replaced by `Not Found`.
 * Never invents data. Nested objects are left untouched (the seed records are flat).
 */
export function mapNotFound<T extends object>(record: T): { [K in keyof T]: T[K] | typeof NOT_FOUND } {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) out[key] = orNotFound(value);
  return out as { [K in keyof T]: T[K] | typeof NOT_FOUND };
}

export interface ListEnvelopeOptions {
  /** Guidance shown when `items` is empty (e.g. "try different dates"). Falls back to a generic message. */
  emptyMessage?: string;
  /** Extra top-level fields to keep, e.g. `{ nights }` for hotels. */
  extra?: Record<string, unknown>;
}

export const DEFAULT_EMPTY_MESSAGE = 'No results found. Try changing your search.';

/** Builds the guidance message for an empty result; blank input falls back to the default. */
export function emptyResultMessage(message?: string): string {
  return typeof message === 'string' && message.trim() !== '' ? message : DEFAULT_EMPTY_MESSAGE;
}

/**
 * Builds the list result envelope under `key` (e.g. 'flights'), matching today's API shape:
 *   non-empty -> { [key]: items, total, ...extra }
 *   empty     -> { [key]: [],    message, ...extra }
 * Items are mapped through `mapNotFound`. A non-array `items` is treated as empty (NFR-5).
 */
export function listEnvelope<T extends object>(
  key: string,
  items: readonly T[] | null | undefined,
  options: ListEnvelopeOptions = {}
): Record<string, unknown> {
  const list = Array.isArray(items) ? items.map(mapNotFound) : [];
  const extra = options.extra ?? {};
  return list.length === 0
    ? { [key]: [], message: emptyResultMessage(options.emptyMessage), ...extra }
    : { [key]: list, total: list.length, ...extra };
}
