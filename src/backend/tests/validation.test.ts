import { describe, expect, it } from 'vitest';
import { validateLogin, validateRegistration } from '../src/utils/validation';

describe('auth validators (FR-1 / NFR-2 / QWAC-1, DRV-08, D-4, R-12)', () => {
  const ok = { name: 'Ada', email: 'a@b.co', password: 'password1' };

  describe('validateRegistration', () => {
    it('accepts a valid body', () => expect(validateRegistration(ok)).toBeNull());

    it('accepts a password at exactly 8 and exactly 72 chars', () => {
      expect(validateRegistration({ ...ok, password: 'p'.repeat(8) })).toBeNull();
      expect(validateRegistration({ ...ok, password: 'p'.repeat(72) })).toBeNull();
    });

    it.each([
      [{}],
      [{ ...ok, name: undefined }],
      [{ ...ok, email: null }],
      [{ ...ok, password: '' }],
      [{ ...ok, name: '   ' }],
    ])('rejects missing/blank field %j', (body) => {
      expect(validateRegistration(body)).toBe('name, email and password are required');
    });

    it.each(['name', 'email', 'password'])('rejects non-string %s', (field) => {
      expect(validateRegistration({ ...ok, [field]: ['x'] })).toBe(`${field} must be a string`);
    });

    it('rejects over-long fields', () => {
      expect(validateRegistration({ ...ok, name: 'n'.repeat(101) })).toBe('name must be at most 100 characters');
      expect(validateRegistration({ ...ok, email: 'e'.repeat(255) })).toBe('email must be at most 254 characters');
      expect(validateRegistration({ ...ok, password: 'p'.repeat(73) })).toBe('password must be at most 72 characters');
    });

    it.each(['plain', 'a@b', 'a b@c.co', '@b.co'])('rejects invalid email %s', (email) => {
      expect(validateRegistration({ ...ok, email })).toBe('Invalid email address');
    });

    it('rejects a short password', () => {
      expect(validateRegistration({ ...ok, password: 'short' })).toBe('Password must be at least 8 characters');
    });
  });

  describe('validateLogin', () => {
    it('accepts a valid body', () => expect(validateLogin({ email: 'a@b.co', password: 'x' })).toBeNull());

    it('rejects missing fields', () => {
      expect(validateLogin({})).toBe('email and password are required');
      expect(validateLogin({ email: 'a@b.co', password: '' })).toBe('email and password are required');
    });

    it('rejects non-string and over-long values', () => {
      expect(validateLogin({ email: {}, password: 'x' })).toBe('email must be a string');
      expect(validateLogin({ email: 'a@b.co', password: 'p'.repeat(73) })).toBe('password must be at most 72 characters');
    });

    it('does not enforce email format or minimum length on login (unchanged behaviour)', () => {
      expect(validateLogin({ email: 'not-an-email', password: 'x' })).toBeNull();
    });
  });
});
