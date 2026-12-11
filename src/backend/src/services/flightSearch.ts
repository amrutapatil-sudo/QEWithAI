import { Flight } from '../types';

export interface FlightQuery {
  origin: string;
  destination: string;
  departureDate?: string;
  passengers: number;
  sort?: FlightSort;
  stops?: StopsFilter;
  /** Inclusive lower bound on price. */
  minPrice?: number;
  /** Inclusive upper bound on price. */
  maxPrice?: number;
}

export const FLIGHT_SORTS = ['price_asc', 'price_desc', 'duration'] as const;
export type FlightSort = (typeof FLIGHT_SORTS)[number];

export const STOPS_FILTERS = ['any', 'direct', '1'] as const;
export type StopsFilter = (typeof STOPS_FILTERS)[number];

const COMPARATORS: Record<FlightSort, (a: Flight, b: Flight) => number> = {
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
  duration: (a, b) => a.duration_minutes - b.duration_minutes,
};

const matchesStops = (f: Flight, stops: StopsFilter): boolean =>
  stops === 'any' || f.stops === (stops === 'direct' ? 0 : 1);

const includesIgnoreCase = (haystack: string, needle: string): boolean =>
  haystack.toLowerCase().includes(needle.toLowerCase());

/**
 * Flights on the route with enough seats, ordered by `sort` (default cheapest first) and narrowed by `stops`.
 * When `departureDate` is given, only flights departing that day are returned; no match yields an empty list (FR-2, OQ-5).
 */
export function searchFlights(flights: Flight[], query: FlightQuery): Flight[] {
  const day = query.departureDate?.substring(0, 10);
  const results = flights.filter(
    (f) =>
      includesIgnoreCase(f.origin, query.origin) &&
      includesIgnoreCase(f.destination, query.destination) &&
      f.seats_available >= query.passengers &&
      matchesStops(f, query.stops ?? 'any') &&
      (query.minPrice === undefined || f.price >= query.minPrice) &&
      (query.maxPrice === undefined || f.price <= query.maxPrice) &&
      (!day || f.departure_at.startsWith(day))
  );
  return results.sort(COMPARATORS[query.sort ?? 'price_asc']);
}
