export const MAX_NAME_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_PASSWORD_LENGTH = 72; // bcrypt only uses the first 72 bytes
export const MAX_PLACE_LENGTH = 100; // city, origin, destination

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export type Fields = Record<string, unknown>;

const isMissing = (value: unknown): boolean => value === undefined || value === null || value === '';

/** Returns an error message when a field is not a string or exceeds its limit, otherwise null. */
function checkText(label: string, value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return `${label} must be a string`;
  return value.length > maxLength ? `${label} must be at most ${maxLength} characters` : null;
}

/** Returns a single error message for an invalid registration body, or null when valid. */
export function validateRegistration({ name, email, password }: Fields): string | null {
  if (isMissing(name) || isMissing(email) || isMissing(password)) return 'name, email and password are required';
  const typeError =
    checkText('name', name, MAX_NAME_LENGTH) ??
    checkText('email', email, MAX_EMAIL_LENGTH) ??
    checkText('password', password, MAX_PASSWORD_LENGTH);
  if (typeError) return typeError;
  if (!(name as string).trim()) return 'name, email and password are required';
  if (!EMAIL_PATTERN.test(email as string)) return 'Invalid email address';
  if ((password as string).length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  return null;
}

/** Returns a single error message for an invalid login body, or null when valid. */
export function validateLogin({ email, password }: Fields): string | null {
  if (isMissing(email) || isMissing(password)) return 'email and password are required';
  return checkText('email', email, MAX_EMAIL_LENGTH) ?? checkText('password', password, MAX_PASSWORD_LENGTH);
}

/**
 * Validates an optional plain-string input (rejects arrays/objects). Returns the string, `undefined` when
 * missing, or `null` when it is not a string or is longer than `maxLength`.
 */
export function optionalString(raw: unknown, maxLength: number): string | undefined | null {
  if (raw === undefined) return undefined;
  return typeof raw === 'string' && raw.length <= maxLength ? raw : null;
}

/** True for a real calendar date in YYYY-MM-DD form (rejects 2027-02-30). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Like `optionalString` for a YYYY-MM-DD date: `''` counts as missing, a bad format gives `null`. */
export function optionalIsoDate(raw: unknown): string | undefined | null {
  const value = optionalString(raw, 10);
  if (value === null) return null;
  if (value === undefined || value === '') return undefined;
  return isIsoDate(value) ? value : null;
}
