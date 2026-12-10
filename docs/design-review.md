<!-- agent: design-reviewer | version: 2026-12-10 | step: 3 | trace: run-travel-booking-20261207 -->
# Design Review: Travel Booking App

**Version:** 1.1.0
**Reviewer:** design-reviewer
**Traces to:** docs/architecture.md, docs/requirements.md

---

## Findings

| ID | Severity | Area | Finding | Recommendation |
|----|----------|------|---------|----------------|
| DRV-01 | Low | Security | JWT secret falls back to a hardcoded dev string if `JWT_SECRET` env var is absent | Acceptable for MVP; add startup guard that exits if `JWT_SECRET` unset in production |
| DRV-02 | Low | Data | In-memory user store (Map) resets on server restart | Acceptable for MVP; document clearly; Prisma/PostgreSQL upgrade path noted in architecture.md |
| DRV-03 | Low | Performance | Flight search is an O(n) scan of the seed array | Acceptable for 20-50 seed records; index by origin+destination if data grows |
| DRV-04 | Info | Accessibility | Tailwind defaults may not meet WCAG 2.1 AA colour contrast on some components | Verify with an a11y linter (axe-core) before demo; use `text-gray-900` on light backgrounds |
| DRV-05 | Info | Routing | Search params held in URL enables shareable result links — good UX decision | No action needed; already implemented via React Router `useSearchParams` |
| DRV-06 | Medium | Security | JWT token stored in localStorage is accessible to any JavaScript on the page, making it vulnerable to XSS exfiltration. architecture.md diagram explicitly shows this design (`A -->|stores token| E[localStorage]`). | Switch to HttpOnly cookies for the JWT, or use in-memory token storage with a refresh token in a cookie. For the MVP, add a comment in the codebase marking this as a known risk and add it to the Risks section of architecture.md. |

---

## Decisions

### Finding Dispositions

| Finding | Decision | Reason |
|---------|----------|--------|
| DRV-01 | Deferred | Hardcoded JWT fallback is acceptable for the MVP demo environment. A startup guard that exits the process when `JWT_SECRET` is unset will be added before the first production deployment. |
| DRV-02 | Deferred | In-memory user store is intentional for the MVP to eliminate DB setup overhead. The PostgreSQL + Prisma upgrade path is documented in architecture.md Technology Decisions. |
| DRV-03 | Deferred | O(n) scan over 20-50 seed records is well within the NFR-1 2 s target. Indexed PostgreSQL queries via Prisma will replace seed arrays in the next iteration. |
| DRV-04 | Deferred | axe-core audit is required before the first production release. Tailwind utility classes can be patched to meet WCAG 2.1 AA contrast with targeted changes; documented in architecture.md Risks (R-2). |
| DRV-05 | Accepted — no action | URL-driven search params are a deliberate good-UX decision; no architecture or code change required. |
| DRV-06 | Deferred | localStorage JWT storage is a known XSS risk present in the architecture diagram. For MVP it is acceptable; the risk is documented in architecture.md Risks (R-3). A production hardening pass will migrate to HttpOnly cookies. |

### Architectural Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| AD-01 | Use in-memory data, not PostgreSQL, for MVP | Eliminates DB setup friction; seed data is realistic enough for demo |
| AD-02 | Vite dev-proxy for API calls | No CORS headers needed in dev; frontend and backend run on separate ports |
| AD-03 | Optional auth on search routes | Logged-out search is explicitly supported per PRD §3; auth required only for future booking |
| AD-04 | One-way flights only for MVP | Open question in requirements.md resolved: round-trip deferred to avoid additional UI complexity |
| AD-05 | TanStack Query for data fetching | Handles loading/error states, deduplication, and background refresh without boilerplate |

---

## Requirement Coverage Check

### Functional and Non-Functional Requirements

| Req ID | Description | Architecture Component(s) | Covered? |
|--------|-------------|--------------------------|----------|
| FR-1 | Register and log in with email and password | `routes/auth.ts`, `middleware/auth.ts`, `Auth.tsx`, JWT + bcrypt | Yes |
| FR-2 | Search flights by origin, destination, dates and passenger count | `routes/flights.ts`, `Home.tsx`, `FlightResults.tsx`, `data/seed.ts` | Yes |
| FR-3 | Search hotels by city, check-in/out dates and guests | `routes/hotels.ts`, `Home.tsx`, `HotelResults.tsx`, `data/seed.ts` | Yes |
| FR-4 | Results list shows price, times/rating and key details | `FlightCard.tsx`, `HotelCard.tsx`, `FlightResults.tsx`, `HotelResults.tsx` | Yes |
| FR-5 | Sort by price/duration/rating; filter by price range, stops, amenities | `SortFilter.tsx`, `FlightResults.tsx`, `HotelResults.tsx`, `routes/flights.ts`, `routes/hotels.ts` | Yes |
| NFR-1 | Search results under 2 s; pages load under 3 s | `data/seed.ts` (O(n) scan acceptable for MVP); `api/index.ts` (TanStack Query caching); no dedicated performance monitor | Partial — no perf monitoring component; risk tracked as DRV-03 and architecture.md R-1 |
| NFR-2 | Passwords hashed (bcrypt); HTTPS only; inputs validated server-side; JWT for sessions | `routes/auth.ts` (bcrypt), `middleware/auth.ts` (JWT), `index.ts` (server-side validation middleware) | Yes |
| NFR-3 | WCAG 2.1 AA; keyboard navigation; screen-reader labels | Not Found — no dedicated a11y component; addressed via semantic HTML in all page/component files and planned axe-core audit | Partial — axe-core audit required before production; risk tracked as DRV-04 and architecture.md R-2 |
| NFR-4 | Secrets excluded from API responses, UI output, logs and commits | Not Found — no dedicated secrets-filter component; addressed via explicit field omission in route handlers and `block-secrets.ps1` / `scan-written-secrets.ps1` pipeline hooks | Partial — no middleware enforces this uniformly across all routes |
| NFR-5 | API failures and empty results handled gracefully; no crash or stack trace exposed | `index.ts` (global error handler), all route handlers (try/catch with empty-array fallback) | Yes |
| NFR-6 | Missing data emitted as literal `Not Found`, never invented | Not Found — no dedicated component; enforced by convention across route handlers | Partial — no shared response-serialisation helper; risk tracked as architecture.md R-4 |

### Jira Story Coverage

| Jira Key | Story | Requirement(s) | Architecture Component(s) | Covered? |
|----------|-------|----------------|--------------------------|----------|
| QWAC-1 | Register an account with email and password | FR-1, NFR-2 | `routes/auth.ts`, `middleware/auth.ts`, `Auth.tsx` | Yes |
| QWAC-2 | Search flights by origin, destination, dates and passengers | FR-2, NFR-1 | `routes/flights.ts`, `Home.tsx`, `FlightResults.tsx`, `data/seed.ts` | Yes |
| QWAC-3 | Search hotels by city, dates and guests | FR-3 | `routes/hotels.ts`, `Home.tsx`, `HotelResults.tsx`, `data/seed.ts` | Yes |
| QWAC-4 | View key details in flight results | FR-4 | `FlightCard.tsx`, `FlightResults.tsx` | Yes |
| QWAC-5 | View key details in hotel results | FR-4 | `HotelCard.tsx`, `HotelResults.tsx` | Yes |
| QWAC-6 | Sort and filter flight results | FR-5 | `SortFilter.tsx`, `routes/flights.ts`, `FlightResults.tsx` | Yes |
| QWAC-7 | Sort and filter hotel results | FR-5 | `SortFilter.tsx`, `routes/hotels.ts`, `HotelResults.tsx` | Yes |
| QWAC-8 | Make search, results and login accessible (WCAG 2.1 AA) | NFR-3 | Not Found — no dedicated a11y component; semantic HTML + axe-core audit required | Partial — no dedicated accessibility component; gap tracked as DRV-04 |

No Created story is entirely without a covering architecture component. QWAC-8 (NFR-3) is partially covered via convention and semantic HTML; the gap is tracked as DRV-04.

---

## Residual Risks

The following risks are explicitly noted per the design-reviewer rule that no approval is silent.

1. **Testability:** The in-memory seed data makes unit testing straightforward — no database setup is required and fixtures are deterministic. Integration testing requires a running Express instance. The in-memory user Map must be reset between test runs to prevent state leakage; this is not enforced by any test helper at present.

2. **Component coupling:** `middleware/auth.ts` is shared across all protected routes via a single Express middleware chain. A regression in JWT verification breaks every authenticated endpoint simultaneously. There is no per-route fallback or circuit-breaker; a faulty middleware deploy is a full-service outage.

3. **Failure modes:** `data/seed.ts` is imported (and executed) at process startup in `index.ts`, before the global error handler is registered. If the seed module throws — for example due to a corrupted file or a syntax error introduced during a future schema change — Node.js emits an unhandled rejection and the process exits with no graceful degradation message to the caller.

4. **CORS:** In development the Vite dev-proxy forwards frontend requests to Express so no CORS headers are needed. The Express app does not configure a CORS policy. If the same build is deployed to a production host (e.g. Railway) with the frontend on a different origin (e.g. Vercel), the browser will block cross-origin requests entirely or, if a permissive CORS library is added without origin restriction, accept requests from any origin. Production deployment must set `Access-Control-Allow-Origin` to the specific deployed frontend origin.

---

## Revision History

| Finding | Decision | Architecture change |
|---------|----------|-------------------|
| DRV-01 (JWT hardcoded fallback) | Deferred to post-MVP | No structural change to architecture.md. Mitigation is implied by the startup-guard recommendation in this review; no Risks entry added since the concern is operational, not architectural. |
| DRV-02 (In-memory user store) | Deferred to post-MVP | No change to architecture.md. The PostgreSQL/Prisma upgrade path was already documented in the Technology Decisions section before this review. |
| DRV-03 (O(n) flight scan) | Deferred | Risk documented in architecture.md Risks section as R-1 (added in prior architecture revision 1.1.0). |
| DRV-04 (Tailwind WCAG contrast) | Deferred | Risk documented in architecture.md Risks section as R-2 (added in prior architecture revision 1.1.0). |
| DRV-05 (URL search params) | Accepted — no action | No architecture change required. |
| DRV-06 (localStorage JWT XSS) | New finding — deferred to production hardening pass | Risk is documented in architecture.md Risks section as R-3 (added in prior architecture revision 1.1.0). No structural architecture change is made for MVP. A `## Revision History` section is being added to architecture.md in this review pass to satisfy the design-reviewer traceability requirement. |

---

## Architecture Approval

Architecture is approved for implementation. No blocking issues were identified. The following must be addressed before production deployment:

- **DRV-01** — add a startup guard that exits when `JWT_SECRET` is not set in a non-dev environment.
- **DRV-02** — replace the in-memory user Map with PostgreSQL + Prisma.
- **DRV-06** — migrate JWT token storage from localStorage to HttpOnly cookies and add a Content Security Policy header.

The following must be completed before the first public release:

- **DRV-04 / QWAC-8** — run an axe-core accessibility audit and patch any WCAG 2.1 AA failures.

Residual risks listed above are accepted for the MVP phase.
