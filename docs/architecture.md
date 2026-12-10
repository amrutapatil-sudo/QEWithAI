<!-- agent: architect | version: 2026-12-10 | step: 2 | trace: run-travel-booking-20261207 -->
# Architecture: Travel Booking App

**Version:** 1.1.0  
**Traces to:** docs/requirements.md

---

## Overview

Three-tier web architecture: React SPA frontend, Express REST API backend, in-memory seed data (upgradeable to PostgreSQL + Prisma).

```mermaid
graph TD
    A[Browser – React 18 SPA] -->|REST /api/*| B[Express + TypeScript]
    B -->|reads| C[In-Memory Seed Data]
    B -->|signs/verifies| D[JWT + bcrypt auth]
    A -->|stores token| E[localStorage]
    B -->|future| F[(PostgreSQL via Prisma)]
```

---

## Technology Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Frontend framework | React 18 + Vite + TypeScript | Component model fits search/results UI; Vite gives sub-second hot reload |
| Styling | Tailwind CSS v3 | Utility-first; lean bundle; no extra component library for MVP |
| State & data fetching | TanStack Query v5 | Handles loading, caching, refetch of search results out of the box |
| Routing | React Router v6 | Declarative, nested routes; URL-driven search params |
| Backend | Node.js + Express + TypeScript | Straightforward REST endpoints; same language across the stack |
| Auth | Custom JWT (access tokens) + bcrypt | Stateless; satisfies NFR-2; email/password only for MVP (FR-1) |
| Data | In-memory seed arrays (MVP) | No DB setup required; realistic flight/hotel fixtures; upgradeable to PostgreSQL + Prisma |
| Testing | Vitest | Fast; works in both Node and browser environments |
| CI/CD | GitHub Actions (future) | Lint, type-check, test on push |

---

## Components

### Backend (`src/backend/`)

```
src/
  index.ts          Express app setup, middleware, port binding
  types.ts          Shared interfaces: User, Flight, Hotel, SearchQuery
  data/
    seed.ts         20+ flights, 15+ hotels — static fixture data
  routes/
    auth.ts         POST /api/auth/register, POST /api/auth/login
    flights.ts      GET /api/flights/search
    hotels.ts       GET /api/hotels/search
  middleware/
    auth.ts         JWT verification middleware (optional on search routes)
```

### Frontend (`src/frontend/`)

```
src/
  main.tsx          React root, QueryClientProvider, RouterProvider
  App.tsx           Route definitions
  types.ts          Shared TS interfaces (mirrors backend types)
  api/
    index.ts        Axios client, typed request functions
  pages/
    Home.tsx        Search form (flights / hotels tab)
    FlightResults.tsx  Results list with sort + filter (FR-4, FR-5)
    HotelResults.tsx   Results list with sort + filter (FR-4, FR-5)
    Auth.tsx        Login / Register tabs (FR-1)
  components/
    Header.tsx      Nav bar with auth state
    FlightCard.tsx  Single flight result card (FR-4)
    HotelCard.tsx   Single hotel result card (FR-4)
    SortFilter.tsx  Shared sort/filter controls (FR-5)
    LoadingSpinner.tsx
```

### Component Responsibility Table

| Component | Single Responsibility |
|-----------|----------------------|
| `index.ts` | Express app bootstrap: middleware registration, port binding, global error handler |
| `data/seed.ts` | Static fixture data for flights and hotels; no business logic |
| `routes/auth.ts` | Register and login endpoints; password hashing; JWT issuance (FR-1) |
| `routes/flights.ts` | Flight search endpoint; query filtering and sorting (FR-2, FR-5) |
| `routes/hotels.ts` | Hotel search endpoint; query filtering and sorting (FR-3, FR-5) |
| `middleware/auth.ts` | JWT verification; attaches decoded user to request context (NFR-2) |
| `Home.tsx` | Search form with flights/hotels tab; dispatches search queries (FR-2, FR-3) |
| `FlightResults.tsx` | Flight results list with sort and filter controls (FR-4, FR-5) |
| `HotelResults.tsx` | Hotel results list with sort and filter controls (FR-4, FR-5) |
| `Auth.tsx` | Login and register tabs; handles token storage (FR-1) |
| `FlightCard.tsx` | Renders a single flight result with key fields (FR-4) |
| `HotelCard.tsx` | Renders a single hotel result with key fields (FR-4) |
| `SortFilter.tsx` | Shared sort/filter UI controls reused by both results pages (FR-5) |
| `api/index.ts` | Axios HTTP client; typed request functions; attaches Authorization header |
| `Header.tsx` | Navigation bar; reflects authenticated/unauthenticated state |

---

## Data Flow

```mermaid
sequenceDiagram
    participant Browser
    participant ExpressAPI as Express API
    participant JWTMiddleware as JWT Middleware
    participant SeedData as In-Memory Seed Data

    Browser->>ExpressAPI: REST request (e.g. GET /api/flights/search)
    ExpressAPI->>JWTMiddleware: Validate JWT (required for protected routes; optional for search)
    JWTMiddleware-->>ExpressAPI: Decoded user payload / pass-through
    ExpressAPI->>SeedData: Query in-memory arrays with filter parameters
    SeedData-->>ExpressAPI: Matching records (empty array if none found)
    ExpressAPI-->>Browser: JSON response (200 OK with results or empty-array + message)
```

---

## Data Model

| Entity | Key Fields | Storage |
|--------|-----------|---------|
| User | id, name, email, password_hash, role, created_at | In-memory Map (keyed by email) |
| Flight | id, origin, destination, departure_at, arrival_at, price, seats_available, airline, stops, duration_minutes | Seed array |
| Hotel | id, name, city, star_rating, price_per_night, amenities[], free_cancellation, rating | Seed array |
| SearchQuery | id, user_id?, type, params_json, created_at | Not persisted in MVP |

---

## API Contract

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/auth/register | None | Create account; returns JWT |
| POST | /api/auth/login | None | Authenticate; returns JWT |
| GET | /api/flights/search | Optional | Query: origin, destination, departure_date, passengers |
| GET | /api/hotels/search | Optional | Query: city, checkin, checkout, guests |
| GET | /api/health | None | Liveness check |

---

## Error Handling

- 400 Bad Request: missing required query params
- 401 Unauthorized: invalid/expired JWT
- 404 Not Found: no results (returns empty array + message, not 404)
- 500 Internal Server Error: unexpected failures, logged to stderr

**NFR-5 (Reliability):** All route handlers wrap data access in try/catch blocks. Seed data loading failures are caught in `index.ts` and logged to stderr; the server continues with an empty dataset and returns HTTP 200 with an empty array plus a guidance message rather than crashing. Stack traces are never forwarded to the client.

**NFR-6 (Not Found sentinel):** Routes that return no results emit HTTP 200 with `{ results: [], message: "No results found — try adjusting your search criteria" }`. The literal string `Not Found` is emitted for any data field that cannot be determined. This is enforced by convention across all route handlers; there is no dedicated middleware for it.

---

## Technology Decisions

- **No live API dependency**: seed data makes the MVP immediately runnable and demos reliable.
- **JWT over sessions**: stateless; works across frontend (Vercel) and backend (Railway) deploys.
- **In-memory data for MVP**: eliminates PostgreSQL setup overhead; Prisma ORM added in next iteration.
- **Vite proxy in dev**: frontend `/api/*` proxied to `localhost:3001`; zero CORS config needed in development.
- **NFR-1 (Performance)**: in-memory O(n) linear scan over seed arrays is acceptable for the MVP dataset size (20–50 records). For production scale, indexed PostgreSQL queries via Prisma replace the seed arrays without changing the API surface.
- **NFR-3 (Accessibility)**: Tailwind CSS utility classes are applied to semantic HTML elements (`<nav>`, `<main>`, `<button>`, `<label>`). ARIA attributes and keyboard-navigation support are added to interactive components (search form, results list, modals). An axe-core audit is required before shipping to verify WCAG 2.1 AA compliance.
- **NFR-4 (Secrets exclusion)**: `password_hash` is excluded from all API responses by explicit field omission in route handlers. Environment variables and `.env` files are never read into response payloads, logs, or committed files. The `block-secrets.ps1` and `scan-written-secrets.ps1` hooks enforce this at the pipeline level.

---

## Traceability

| Requirement | Description | Jira | Component(s) |
|-------------|-------------|------|--------------|
| FR-1 | Register and log in with email and password | QWAC-1 | `routes/auth.ts`, `middleware/auth.ts`, `Auth.tsx`, JWT + bcrypt |
| FR-2 | Search flights by origin, destination, dates and passenger count | QWAC-2 | `routes/flights.ts`, `Home.tsx`, `FlightResults.tsx`, `data/seed.ts` |
| FR-3 | Search hotels by city, check-in/out dates and guests | QWAC-3 | `routes/hotels.ts`, `Home.tsx`, `HotelResults.tsx`, `data/seed.ts` |
| FR-4 | Results list shows price, times/rating and key details | QWAC-4, QWAC-5 | `FlightCard.tsx`, `HotelCard.tsx`, `FlightResults.tsx`, `HotelResults.tsx` |
| FR-5 | Sort by price/duration/rating; filter by price range, stops, amenities | QWAC-6, QWAC-7 | `SortFilter.tsx`, `FlightResults.tsx`, `HotelResults.tsx`, `routes/flights.ts`, `routes/hotels.ts` |
| NFR-1 | Search results under 2 s; pages load under 3 s | QWAC-2 | `data/seed.ts` (O(n) scan acceptable for MVP); `api/index.ts` (TanStack Query caching); upgradeable to indexed PostgreSQL |
| NFR-2 | Passwords hashed (bcrypt); HTTPS only; inputs validated server-side; JWT for sessions | QWAC-1 | `routes/auth.ts` (bcrypt), `middleware/auth.ts` (JWT), `index.ts` (server-side validation middleware) |
| NFR-3 | WCAG 2.1 AA; keyboard navigation; screen-reader labels | QWAC-8 | Not Found — no dedicated component; addressed via semantic HTML in all page/component files and Tailwind utility classes; axe-core audit required |
| NFR-4 | Secrets excluded from API responses, UI output, logs and commits | Not Found | Not Found — no dedicated component; addressed via explicit field omission in route handlers and `block-secrets.ps1` / `scan-written-secrets.ps1` hooks |
| NFR-5 | API failures and empty results handled gracefully; no crash or stack trace exposed | Not Found | `index.ts` (global error handler), all route handlers (try/catch with empty-array fallback) |
| NFR-6 | Missing data emitted as literal `Not Found`, never invented | Not Found | Not Found — no dedicated component; enforced by convention in all route handlers returning empty arrays with guidance messages |

---

## Risks

| # | Risk | Requirement | Severity | Mitigation |
|---|------|-------------|----------|------------|
| R-1 | In-memory O(n) linear scan over seed arrays may exceed the 2 s response-time target if the dataset grows beyond MVP size | NFR-1 | Low (MVP dataset 20–50 records) | Replace seed arrays with indexed PostgreSQL queries via Prisma in the next iteration; add response-time monitoring |
| R-2 | Tailwind CSS utility defaults may not satisfy WCAG 2.1 AA colour contrast and focus-ring requirements | NFR-3 | Medium | Run axe-core accessibility audit before first production release; patch failing components; add `focus-visible` ring utilities |
| R-3 | JWT token stored in `localStorage` is readable by any JavaScript on the page, making it vulnerable to XSS attacks | NFR-4 | Medium | Migrate to `httpOnly` cookie storage in a production hardening pass; add Content Security Policy headers; sanitise all user-supplied search inputs |
| R-4 | No middleware enforces the `Not Found` sentinel convention; individual route handlers may return `null`, `undefined`, or invented defaults instead of the literal string | NFR-6 | Low | Add a shared response-serialisation helper that maps nullish values to `"Not Found"`; cover with unit tests |
| R-5 | Seed data is loaded at process startup; a corrupted or missing `seed.ts` file crashes the server before the global error handler is registered | NFR-5 | Low | Wrap seed import in a try/catch in `index.ts`; fall back to empty arrays and log a startup warning |

---

## Revision History

| Date | Version | Change | Triggered by |
|------|---------|--------|--------------|
| 2026-12-07 | 1.0.0 | Initial architecture document: Overview, Technology Stack, Components, Data Model, API Contract, Error Handling, Technology Decisions | Step 2 architect agent |
| 2026-12-10 | 1.1.0 | Added Data Flow sequence diagram; added Traceability table mapping FR/NFR requirements and Jira story keys to architecture components; added Risks section (R-1 through R-5) covering performance scan, accessibility, localStorage XSS, Not Found sentinel, and seed startup failure | Step 3 design-reviewer: DRV-03 (R-1), DRV-04 (R-2), DRV-06 (R-3), NFR-6 gap (R-4), NFR-5 failure mode (R-5) |
