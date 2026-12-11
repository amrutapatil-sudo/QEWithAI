import { describe, it, expect } from 'vitest';
import {
  NOT_FOUND, DEFAULT_EMPTY_MESSAGE, orNotFound, mapNotFound, emptyResultMessage, listEnvelope,
} from '../src/lib/respond';

// NFR-6 / DRV-07 / R-11 (QWAC: Not Found for NFR-6; FR-2 = QWAC-2, FR-3 = QWAC-3)
describe('orNotFound (NFR-6)', () => {
  it('exposes the exact literal', () => expect(NOT_FOUND).toBe('Not Found'));

  it.each([null, undefined, '', '   ', NaN])('maps %p to Not Found', (v) => {
    expect(orNotFound(v as unknown)).toBe('Not Found');
  });

  it('keeps real values, including 0, false and empty arrays', () => {
    expect(orNotFound('Delta')).toBe('Delta');
    expect(orNotFound(0)).toBe(0);
    expect(orNotFound(false)).toBe(false);
    expect(orNotFound([])).toEqual([]);
  });
});

describe('mapNotFound (NFR-6)', () => {
  it('replaces only missing fields and does not mutate the input', () => {
    const input = { airline: undefined, price: 0, stops: null, id: 'F1' };
    const out = mapNotFound(input);
    expect(out).toEqual({ airline: 'Not Found', price: 0, stops: 'Not Found', id: 'F1' });
    expect(input.airline).toBeUndefined();
  });

  it('returns an empty object for an empty record', () => {
    expect(mapNotFound({})).toEqual({});
  });
});

describe('emptyResultMessage (NFR-5)', () => {
  it('uses the supplied message', () => expect(emptyResultMessage('Try other dates')).toBe('Try other dates'));
  it.each([undefined, '', '  '])('falls back to default for %p', (m) => {
    expect(emptyResultMessage(m)).toBe(DEFAULT_EMPTY_MESSAGE);
  });
});

describe('listEnvelope (FR-2 / QWAC-2, FR-3 / QWAC-3, NFR-5)', () => {
  it('non-empty: returns items and total, no message', () => {
    const env = listEnvelope('flights', [{ id: 'F1', airline: 'A' }, { id: 'F2', airline: undefined }]);
    expect(env).toEqual({
      flights: [{ id: 'F1', airline: 'A' }, { id: 'F2', airline: 'Not Found' }],
      total: 2,
    });
    expect(env).not.toHaveProperty('message');
  });

  it('empty: returns [] and the guidance message, no total', () => {
    const env = listEnvelope('flights', [], { emptyMessage: 'No flights found. Try different dates.' });
    expect(env).toEqual({ flights: [], message: 'No flights found. Try different dates.' });
    expect(env).not.toHaveProperty('total');
  });

  it('empty without a message uses the default guidance', () => {
    expect(listEnvelope('hotels', [])).toEqual({ hotels: [], message: DEFAULT_EMPTY_MESSAGE });
  });

  it('keeps extra fields such as nights in both branches', () => {
    expect(listEnvelope('hotels', [], { extra: { nights: 3 } })).toMatchObject({ hotels: [], nights: 3 });
    expect(listEnvelope('hotels', [{ id: 'H1' }], { extra: { nights: 3 } })).toEqual({
      hotels: [{ id: 'H1' }], total: 1, nights: 3,
    });
  });

  it.each([null, undefined, 'oops'])('treats invalid items %p as empty, not a crash', (bad) => {
    const env = listEnvelope('flights', bad as unknown as readonly object[]);
    expect(env).toMatchObject({ flights: [], message: DEFAULT_EMPTY_MESSAGE });
  });
});
