import { describe, it, expect, vi, afterEach } from 'vitest';
import { isoDateFromToday, isoDateAfter } from './dates';

describe('isoDateAfter (FR-3 / QWAC-3, OQ-6)', () => {
  it('adds whole days, rolling over month and year', () => {
    expect(isoDateAfter('2027-03-01', 1)).toBe('2027-03-02');
    expect(isoDateAfter('2027-01-31', 1)).toBe('2027-02-01');
    expect(isoDateAfter('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('returns an empty string for invalid input', () => {
    expect(isoDateAfter('', 1)).toBe('');
    expect(isoDateAfter('abc', 1)).toBe('');
  });
});

describe('isoDateFromToday', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns today as YYYY-MM-DD by default and offsets by whole days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-03-01T10:00:00Z'));
    expect(isoDateFromToday()).toBe('2027-03-01');
    expect(isoDateFromToday(7)).toBe('2027-03-08');
    expect(isoDateFromToday(14)).toBe('2027-03-15');
  });
});
