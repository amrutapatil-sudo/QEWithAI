<!-- agent: architect | version: 2026-12-11 | step: 2 | trace: run-travel-booking-20261211 -->
# Architecture: Travel Booking App

**Version:** 1.2.0  
**Traces to:** docs/requirements.md (v1.3.0)

---

## Architecture Summary

Three-tier web app: React SPA, Express REST API, in-memory seed data (flights, hotels) plus an in-memory user store. The API is stateless (JWT). All validation, filtering and sorting of search results happen in the API; the SPA renders results and sends sort/filter parameters. Scope is FR-1 to FR-5 (register/login, flight search, hotel search, result details, sort/filter). Booking, payment and My Trips are out of scope (requirements, Out of Scope).

### Key decisions

| # | Decision | Rationale | Rejected alternative |
|---|----------|-----------|----------------------|
| D-1 | In-memory seed data behind a small data-access function | Requirements assume seeded sample data (Assumptions); no DB setup; 20-50 records meets NFR-1 | PostgreSQL + Prisma now: setup cost not justified for MVP (kept as a later upgrade, API surface unchanged) |
| D-2 | Stateless JWT + bcrypt | Satisfies NFR-2 and FR-1; no session store | Server sessions: needs a store; contradicts NFR-2 "JWT for session management" |
| D-3 | Search, filter and sort done server-side in the route layer | One tested place for FR-2/3/5 rules (incl. FR-2 empty-result fix, OQ-5) | Client-side filtering only: duplicates rules, hides API validation errors (FR-3 HTTP 400) |
| D-4 | Shared validation helper used by all routes | One implementation of server-side validation (NFR-2, FR-1, FR-3) | Per-route ad-hoc checks: inconsistent, harder to test |
| D-5 | Shared response helper maps nullish fields to `Not Found` and builds empty-result responses | Closes baseline gap where NFR-6 was "by convention" only (Risk R-4) | Convention only: untestable |
| D-6 | Single global error handler returns a generic body, logs detail without secrets | NFR-4, NFR-5 | Per-route error formatting: risks leaking stack traces |
| D-7 | Login failure always returns one generic 401 message | FR-1 acceptance: must not reveal which field was wrong | Distinct "unknown email" / "wrong password" messages: enables account enumeration |
| D-8 | TanStack Query + React Router with URL-driven search params | Loading/error states, shareable URLs | Redux: more boilerplate than needed |
| D-9 | Vitest only for MVP | OQ-3 assumption (unit tests only) | Playwright E2E: not confirmed in scope |

---

## Component Diagram

```mermaid
graph TD
    subgraph Browser["Frontend (src/frontend)"]
        Pages["Pages: Home, FlightResults, HotelResults, Auth"]
        UI["Components: Header, FlightCard, HotelCard, SortFilter, LoadingSpinner"]
        Client["api/index.ts (HTTP client)"]
        Pages --> UI
        Pages --> Client
    end
    subgraph API["Backend (src/backend)"]
        Boot["index.ts (bootstrap + global error handler)"]
        AuthMw["middleware/auth.ts (JWT verify, optional)"]
        RAuth["routes/auth.ts"]
        RFl["routes/flights.ts"]
        RHo["routes/hotels.ts"]
        Val["lib/validate.ts (input validation)"]
        Resp["lib/respond.ts (Not Found + empty-result helper)"]
        Seed["data/seed.ts (flights, hotels)"]
        Users["In-memory user store"]
        Boot --> AuthMw
        Boot --> RAuth
        Boot --> RFl
        Boot --> RHo
        RAuth --> Val
        RFl --> Val
        RHo --> Val
        RAuth --> Users
        RFl --> Seed
        RHo --> Seed
        RAuth --> Resp
        RFl --> Resp
        RHo --> Resp
    end
    Client -->|"REST /api/*"| Boot
    Client -.->|"token in localStorage"| Pages
```

### Component table

| Component | Single responsibility | New / existing |
|-----------|----------------------|----------------|
| `index.ts` | Express bootstrap: middleware registration, port binding, seed-load guard, global error handler | Existing (extended) |
| `types.ts` (backend and frontend) | Shared interfaces: User, Flight, Hotel, SearchQuery | Existing |
| `data/seed.ts` | Static flight and hotel fixtures; no logic | Existing |
| `lib/validate.ts` | Server-side validation of registration, login, flight and hotel query inputs (incl. date validity); returns field errors | New |
| `lib/respond.ts` | Build result envelope; map nullish fields to `Not Found`; build empty-result guidance message | New |
| `routes/auth.ts` | Register and login; bcrypt hashing; JWT issuance; generic 401; never returns `password_hash` | Existing (extended) |
| `middleware/auth.ts` | Verify JWT when present; pass through when absent (logged-out search) | Existing |
| `routes/flights.ts` | Flight search: match on origin, destination, date, passengers; sort and filter; return empty result (no fallback to all flights) | Existing (bug fix OQ-5) |
| `routes/hotels.ts` | Hotel search: city, dates, guests; sort and filter; empty city returns 200 + empty list + guidance; invalid dates return 400 | Existing (extended) |
| `api/index.ts` | HTTP client; typed requests; attaches Authorization header | Existing |
| `Home.tsx` | Search form (flights/hotels tabs); client-side date hint for check-out after check-in (OQ-6, proposed) | Existing |
| `FlightResults.tsx` / `HotelResults.tsx` | Results list, empty and error states, hosts sort/filter | Existing |
| `FlightCard.tsx` / `HotelCard.tsx` | Render one result with FR-4 fields | Existing |
| `SortFilter.tsx` | Shared sort/filter controls | Existing |
| `Auth.tsx` | Login/register forms; shows server validation and generic 401 messages; stores token | Existing |
| `Header.tsx` | Navigation; authenticated/unauthenticated state | Existing |
| `LoadingSpinner.tsx` | Loading indicator | Existing |

---

## Data Flow

Mapping of the generic scan -> extract -> render pipeline to this app: source = seed arrays and user store; scan = match by query; extract = validate, filter, sort; render = JSON envelope and UI.

```mermaid
flowchart LR
    A[Seed data / user store] -->|scan: match by query| B[routes: flights, hotels]
    B -->|extract: validate, filter, sort| C[lib/validate + lib/respond]
    C -->|render: JSON envelope, Not Found mapping| D[HTTP response]
    D --> E[Frontend: Results pages + Cards]
    E --> F[Output: result list, empty-state or error message]
    B -.->|invalid input| G[400 with field errors]
    B -.->|unexpected error| H[Global error handler: generic 500]
    G --> E
    H --> E
```

Request sequence:

```mermaid
sequenceDiagram
    participant Browser
    participant API as Express API
    participant MW as JWT middleware
    participant V as validate.ts
    participant S as Seed data
    Browser->>API: GET /api/flights/search or /api/hotels/search
    API->>MW: Verify JWT if present (optional for search)
    MW-->>API: User or pass-through
    API->>V: Validate query (400 on invalid dates or missing params)
    V-->>API: OK or field errors
    API->>S: Match, filter, sort
    S-->>API: Records (possibly empty)
    API-->>Browser: 200 {results, message?} or 400 or generic 500
```

---

## Technology Choices

| Layer | Choice | Justification |
|-------|--------|---------------|
| Frontend | React 18 + Vite + TypeScript | Component model fits search/results UI |
| Styling | Tailwind CSS v3 | Utility-first; no extra component library (OQ-2 assumption) |
| Data fetching | TanStack Query v5 | Loading/error/cache handling |
| Routing | React Router v6 | URL-driven search params |
| Backend | Node.js + Express + TypeScript | Simple REST; one language across the stack |
| Auth | JWT + bcrypt | NFR-2, FR-1 |
| Data | In-memory arrays | D-1 |
| Testing | Vitest (backend and frontend) | Matches CLAUDE.md `npm test` |
| Lint | ESLint 9 flat config | Matches CLAUDE.md |
| CI/CD | Not Found in requirements | Not specified; GitHub Actions was only a baseline suggestion |

### Commands (for CLAUDE.md)

| Action | Command |
|--------|---------|
| Install | `npm run install:all` |
| Test | `npm test` |
| Build | `npm run build` |
| Lint | `npm run lint` |
| Run | `npm run dev` (API :3001, web :5173, `/api` proxied) |

---

## API Contract

| Method | Path | Auth | Behaviour |
|--------|------|------|-----------|
| POST | /api/auth/register | None | Validates input (400 + field errors on invalid); creates user; returns JWT |
| POST | /api/auth/login | None | 200 + JWT on success; 401 generic message on any failure |
| GET | /api/flights/search | Optional | Query: origin, destination, departure_date, passengers, sort, filters; empty match returns 200 `{results: [], message}` |
| GET | /api/hotels/search | Optional | Query: city, checkin, checkout, guests, sort, filters; empty city returns 200 empty list + guidance; invalid dates return 400 |
| GET | /api/health | None | Liveness |

## Data Model

| Entity | Key fields | Storage |
|--------|-----------|---------|
| User | id, name, email, password_hash, role, created_at | In-memory Map keyed by email |
| Flight | id, origin, destination, departure_at, arrival_at, price, seats_available, airline, stops, duration_minutes | Seed array |
| Hotel | id, name, city, star_rating, price_per_night, amenities[], free_cancellation, rating | Seed array |
| SearchQuery | id, user_id?, type, params_json, created_at | Not persisted in MVP |

---

## Error Handling

| Condition | Response |
|-----------|----------|
| Missing or invalid input (incl. invalid hotel dates, invalid registration) | 400 with field-level errors (no internals) |
| Invalid credentials | 401, one generic message for all causes |
| Invalid or expired JWT on a protected route | 401 generic; search routes ignore a missing token |
| No results (FR-2, FR-3) | 200 `{results: [], message: "No results found - try adjusting your search criteria"}`; flights message suggests changing dates |
| Unexpected failure | 500 generic body; detail logged to stderr with secrets omitted; no stack trace to client |
| Seed load failure | Caught at startup; empty dataset; warning logged; server stays up (NFR-5) |
| Undeterminable field | Literal `Not Found` via `lib/respond.ts` (NFR-6) |

The frontend shows the server message for 400/401/empty results and a generic error banner for 500 or network failure.

## Security

- **Secret redaction (NFR-4):** `password_hash` is never serialised (explicit allow-list of user fields in `routes/auth.ts`); JWT secret read from environment only, never logged or returned; error logs exclude request bodies for auth routes; repo hooks `block-secrets.ps1` and `scan-written-secrets.ps1` guard `.env` and committed secrets.
- **Input validation (NFR-2):** all inputs validated server-side in `lib/validate.ts` (types, lengths, email format, date format and ordering, numeric bounds). Client validation is a usability aid only.
- **Passwords:** bcrypt hash; generic 401.
- **Transport:** HTTPS only in production (enforced at deployment/TLS termination; mechanism Not Found in requirements).
- **Token storage:** localStorage in MVP; XSS risk tracked as R-3.

## Testing Strategy

- Vitest unit tests, backend in `src/backend/tests`, frontend beside sources; pipeline-level checks in `tests/`.
- Backend: validators (valid/invalid cases); auth (register, login, generic 401, no hash in response); flights (match, empty result with no fallback, sort, stops and price filters); hotels (empty city 200, invalid dates 400, amenity-all-match filter, sorts); respond helper (`Not Found` mapping); global error handler (no stack trace); seed-load failure.
- Frontend: cards show all FR-4 fields; empty and error states; SortFilter behaviour; Auth error display; labels and keyboard operability via testing-library queries (NFR-3).
- NFR-1: timing assertion on search handler against seed data (95% under 2 s); page-load target has no automated test (manual check).
- NFR-3: axe-core audit before release (manual or scripted).
- Each test names the FR/NFR it covers. E2E is out unless OQ-3 is confirmed.

---

## Traceability

Every FR and NFR maps to at least one component. Jira keys are from requirements; draft stories (S-2, S-9, S-10) have no key.

| Requirement | Description | Jira | Component(s) |
|-------------|-------------|------|--------------|
| FR-1 | Register and log in; server-side validation of registration; JWT on login; generic 401; logged-out search | QWAC-1 (registration); Not Found (login: S-2 Draft) | `routes/auth.ts`, `lib/validate.ts`, `middleware/auth.ts`, `Auth.tsx`, `api/index.ts`, `Header.tsx` |
| FR-2 | Flight search; results within 2 s; empty result shows no-results message and date suggestion (OQ-5 fix) | QWAC-2 | `routes/flights.ts`, `lib/validate.ts`, `lib/respond.ts`, `data/seed.ts`, `Home.tsx`, `FlightResults.tsx` |
| FR-3 | Hotel search by city; empty city returns 200 + empty list + guidance; invalid dates return 400 | QWAC-3 | `routes/hotels.ts`, `lib/validate.ts`, `lib/respond.ts`, `data/seed.ts`, `Home.tsx`, `HotelResults.tsx` |
| FR-4 | Result cards show required flight and hotel fields | QWAC-4, QWAC-5 | `FlightCard.tsx`, `HotelCard.tsx`, `FlightResults.tsx`, `HotelResults.tsx`, `types.ts` |
| FR-5 | Sort and filter (flights: price asc/desc, duration, stops, price range; hotels: price, stars, max price, free cancellation, all-selected amenities) | QWAC-6, QWAC-7 | `SortFilter.tsx`, `FlightResults.tsx`, `HotelResults.tsx`, `routes/flights.ts`, `routes/hotels.ts` |
| NFR-1 | Search under 2 s (95%); pages under 3 s | QWAC-2 (S-9 Draft) | `routes/flights.ts`, `routes/hotels.ts`, `data/seed.ts` (small in-memory scan), `api/index.ts` (TanStack Query cache), Vite build |
| NFR-2 | bcrypt; HTTPS only; server-side validation; JWT | QWAC-1 (S-2, S-10 Draft) | `routes/auth.ts`, `middleware/auth.ts`, `lib/validate.ts`, `index.ts` (HTTPS config deployment-level) |
| NFR-3 | WCAG 2.1 AA; keyboard; screen-reader labels | QWAC-8 | `Home.tsx`, `Auth.tsx`, `FlightResults.tsx`, `HotelResults.tsx`, `FlightCard.tsx`, `HotelCard.tsx`, `SortFilter.tsx`, `Header.tsx` (semantic HTML, labels, focus styles); axe-core audit |
| NFR-4 | Secrets excluded from responses, UI, logs, commits | Not Found | `routes/auth.ts` (field allow-list), `index.ts` (error handler, safe logging), `lib/respond.ts`; hooks `block-secrets.ps1`, `scan-written-secrets.ps1` |
| NFR-5 | Graceful failures; no stack traces; clear messages | Not Found | `index.ts` (global error handler, seed guard), `lib/respond.ts`, all routes, `FlightResults.tsx`, `HotelResults.tsx`, `Auth.tsx` (error states) |
| NFR-6 | Missing data emitted as `Not Found` | Not Found | `lib/respond.ts`, `routes/flights.ts`, `routes/hotels.ts`, `routes/auth.ts`, `FlightCard.tsx`, `HotelCard.tsx` (render value as-is) |

### Open questions and bug mapping

| Item | Topic | Component(s) affected | Status |
|------|-------|----------------------|--------|
| OQ-1 | Round-trip/multi-city | `routes/flights.ts`, `Home.tsx` | Assumed one-way only |
| OQ-2 | Design system | Tailwind only | Assumed |
| OQ-3 | Playwright E2E | Testing Strategy | Assumed out |
| OQ-5 | FR-2 fallback bug | `routes/flights.ts` | Fix designed (no fallback; empty result) |
| OQ-6 | Client-side check-out > check-in | `Home.tsx` (hint), `lib/validate.ts` (authoritative 400) | Proposed P2, not in FR; server 400 stays regardless |
| OQ-7 | Draft stories S-2, S-9, S-10 without Jira keys | Traceability Jira column | Leave `Not Found`; no architecture impact |
| OQ-8 | PRD PDF not verified | All | Re-verify architecture against PDF when available |

---

## Risks

| # | Risk | Requirement | Severity | Mitigation |
|---|------|-------------|----------|------------|
| R-1 | Linear scan could exceed 2 s if dataset grows | NFR-1 | Low | Move to indexed DB (Prisma) later; add timing test |
| R-2 | Tailwind defaults may fail WCAG contrast/focus | NFR-3 | Medium | axe-core audit; focus-visible rings |
| R-3 | JWT in localStorage exposed to XSS | NFR-4, NFR-2 | Medium | httpOnly cookie in hardening pass; CSP; sanitise inputs |
| R-4 | Nullish values or invented defaults bypass `Not Found` convention | NFR-6 | Low | `lib/respond.ts` used by all routes; unit tests |
| R-5 | Seed load failure crashes server before error handler is registered | NFR-5 | Low | Guard seed import in `index.ts`; empty dataset fallback; warning logged |
| R-6 | Flight fallback bug (OQ-5) returns all flights, violating FR-2 | FR-2 | Medium | Remove fallback; regression test for zero-result date search |
| R-7 | Hotel invalid-date requests reach API from the form (OQ-6) | FR-3 | Low | Server 400 is authoritative; optional client hint |
| R-8 | Login and NFR-1/NFR-2 stories are Draft; traceability to Jira incomplete (OQ-7) | FR-1, NFR-1, NFR-2 | Low | Human decision on creating stories |
| R-9 | Requirements not verified against PRD PDF (OQ-8) | All | Low | Re-verify when PDF can be rendered |
| R-10 | HTTPS enforcement mechanism and page-load measurement method are not specified | NFR-1, NFR-2 | Low | Not Found; decide at deployment design |

Open questions for the human: confirm OQ-6 default, OQ-7 default, and the HTTPS/deployment target (Not Found in requirements).

---

## Revision History

| Date | Version | Change | Triggered by |
|------|---------|--------|--------------|
| 2026-12-07 | 1.0.0 | Initial architecture document | Step 2 architect agent |
| 2026-12-10 | 1.1.0 | Added Data Flow, Traceability, Risks R-1 to R-5 | Step 3 design-reviewer: DRV-03, DRV-04, DRV-06, NFR-6 gap, NFR-5 failure mode |
| 2026-12-11 | 1.2.0 | Aligned to requirements v1.3.0: added key decisions with rejected alternatives, component diagram, scan/extract/render flow, security and testing sections, Install/Test/Lint/Run commands; added `lib/validate.ts` and `lib/respond.ts`; traceability now covers FR-1 to FR-5 and NFR-1 to NFR-6 with no `Not Found` component gaps (NFR-3, NFR-4, NFR-6 now mapped), plus OQ-1 to OQ-8 mapping; risks R-6 to R-10 added | Step 2 re-run; eval recall 0.59 vs 0.85 threshold |
