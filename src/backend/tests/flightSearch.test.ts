import { describe, it, expect } from 'vitest';
import { searchFlights } from '../src/services/flightSearch';
import { Flight } from '../src/types';

const make = (id: string, departure_at: string, price: number): Flight => ({
  id,
  origin: 'New York (JFK)',
  destination: 'Los Angeles (LAX)',
  departure_at,
  arrival_at: departure_at,
  price,
  seats_available: 5,
  airline: 'Test Air',
  stops: 0,
  duration_minutes: 300,
  cabin_class: 'economy',
});

const data = [make('a', '2027-02-15T07:00:00Z', 300), make('b', '2027-02-16T07:00:00Z', 200)];
const base = { origin: 'JFK', destination: 'LAX', passengers: 1 };

describe('searchFlights date handling', () => {
  // FR-2 / QWAC-2 / DRV-22 / OQ-5 / R-6
  it('returns only flights departing on the requested day', () => {
    const res = searchFlights(data, { ...base, departureDate: '2027-02-15' });
    expect(res.map((f) => f.id)).toEqual(['a']);
  });

  // FR-2 / QWAC-2 / DRV-22 / OQ-5 / R-6: regression for the removed fallback
  it('returns an empty list when no flight departs on the requested day', () => {
    expect(searchFlights(data, { ...base, departureDate: '2000-01-01' })).toEqual([]);
  });

  // FR-2 / QWAC-2
  it('keeps all dates when no departure date is given', () => {
    expect(searchFlights(data, base).map((f) => f.id)).toEqual(['b', 'a']);
    expect(searchFlights(data, { ...base, departureDate: '' })).toHaveLength(2);
  });

  // FR-2 / QWAC-2: empty input list
  it('returns an empty list for an empty flight list', () => {
    expect(searchFlights([], { ...base, departureDate: '2027-02-15' })).toEqual([]);
  });
});
