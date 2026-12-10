<!-- agent: impl-planner | version: 2026-12-07 | step: 4 | trace: run-travel-booking-20261207 -->
# Implementation Plan: Travel Booking App

**Version:** 1.0.0  
**Traces to:** docs/design-review.md, docs/architecture.md, docs/requirements.md

---

## Task List

| ID | Task | Traces to | Dependencies | Priority | Parallel Group |
|----|------|-----------|--------------|----------|----------------|
| T-01 | Backend: scaffold `src/backend/` with package.json, tsconfig.json | — | — | P0 | — |
| T-02 | Backend: shared types (User, Flight, Hotel, SearchQuery) | FR-1 to FR-5 | T-01 | P0 | — |
| T-03 | Backend: seed data — 20+ flights, 15+ hotels | FR-2, FR-3, FR-4 | T-02 | P0 | — |
| T-04 | Backend: JWT auth middleware | NFR-2 | T-02 | P0 | — |
| T-05 | Backend: auth routes (register, login) | FR-1 | T-04 | P0 | parallel-group-A |
| T-06 | Backend: flight search route with filter support | FR-2, FR-5 | T-03 | P0 | parallel-group-A |
| T-07 | Backend: hotel search route with filter support | FR-3, FR-5 | T-03 | P0 | parallel-group-A |
| T-08 | Backend: Express app entry point, CORS, health endpoint | NFR-1 | T-05, T-06, T-07 | P0 | — |
| T-09 | Frontend: scaffold `src/frontend/` with package.json, tsconfig, Vite + Tailwind config | — | — | P0 | parallel-group-B |
| T-10 | Frontend: shared types + Axios API client | FR-1 to FR-5 | T-09 | P0 | — |
| T-11 | Frontend: Header component (nav + auth state) | FR-1 | T-10 | P0 | — |
| T-12 | Frontend: Home page with search form (flights/hotels tabs) | FR-2, FR-3 | T-11 | P0 | — |
| T-13 | Frontend: FlightCard and HotelCard components | FR-4 | T-10 | P0 | parallel-group-C |
| T-14 | Frontend: SortFilter component | FR-5 | T-10 | P1 | parallel-group-C |
| T-15 | Frontend: FlightResults page | FR-2, FR-4, FR-5 | T-13, T-14 | P0 | parallel-group-D |
| T-16 | Frontend: HotelResults page | FR-3, FR-4, FR-5 | T-13, T-14 | P0 | parallel-group-D |
| T-17 | Frontend: Auth page (login/register tabs) | FR-1 | T-11 | P0 | parallel-group-D |
| T-18 | Frontend: App routing (React Router) | — | T-12, T-15, T-16, T-17 | P0 | — |
| T-19 | Tests: backend auth routes (register, login) | FR-1 | T-05, T-08 | P0 | parallel-group-E |
| T-20 | Tests: backend search routes (flights, hotels) | FR-2, FR-3 | T-06, T-07 | P0 | parallel-group-E |
| T-21 | Backend + Frontend: accessibility audit and jest-axe tests (NFR-3, QWAC-8) | NFR-3 | T-13, T-14, T-17 | P1 | parallel-group-F |
| T-22 | Backend: verify no credential fields in any API response (NFR-4) | NFR-4 | T-05, T-06, T-07 | P1 | parallel-group-F |
| T-23 | Backend: document error middleware and add edge-case tests for malformed JSON, oversized body (NFR-5) | NFR-5 | T-08 | P1 | parallel-group-F |
| T-24 | Backend + Frontend: Not Found sentinel tests for all empty-result paths (NFR-6) | NFR-6 | T-06, T-07 | P1 | parallel-group-F |

---

## Parallel Group Summary

| Group | Tasks | Can start when |
|-------|-------|----------------|
| parallel-group-A | T-05, T-06, T-07 | T-02 and T-03 complete |
| parallel-group-B | T-09 | Immediately (no backend dependency) |
| parallel-group-C | T-13, T-14 | T-10 complete |
| parallel-group-D | T-15, T-16, T-17 | T-13 and T-14 complete |
| parallel-group-E | T-19, T-20 | T-08 complete |
| parallel-group-F | T-21, T-22, T-23, T-24 | T-08 and T-18 complete (all backend routes and app routing done) |

---

## Blocked

None. All tasks can proceed after docs are approved.

---

## Critical Path

T-01 → T-02 → T-03 → T-06/T-07 → T-08 (backend ready)
T-09 → T-10 → T-12 → T-15/T-16 → T-18 (frontend ready)

---

## Definition of Done

- [ ] Backend starts with `npm run dev` in `src/backend/`; `GET /api/health` returns `{"status":"ok"}`
- [ ] `POST /api/auth/register` creates a user; `POST /api/auth/login` returns JWT
- [ ] `GET /api/flights/search?origin=JFK&destination=LAX` returns ≥1 flight
- [ ] `GET /api/hotels/search?city=New York` returns ≥1 hotel
- [ ] Frontend starts with `npm run dev` in `src/frontend/`; home page loads at `localhost:5173`
- [ ] Searching flights navigates to `/flights` and shows result cards
- [ ] Searching hotels navigates to `/hotels` and shows result cards
- [ ] Login/register flow works; JWT stored in localStorage; header updates
- [ ] All Vitest tests pass: `npm test` green in both `src/backend/` and `src/frontend/`
- [ ] No TypeScript errors: `npm run build` clean in both packages
- [ ] NFR-3: jest-axe passes on all search and results pages (accessibility audit)
- [ ] NFR-4: no test returns password hash, JWT secret, or internal credential fields in any API response
- [ ] NFR-5: malformed JSON returns 400, oversized body returns 413, unhandled errors return 500 without stack traces
- [ ] NFR-6: empty search results return `{ flights: [] }` or `{ hotels: [] }` (not 404); unknown routes return `{ error: 'Not Found' }` (not 500)
