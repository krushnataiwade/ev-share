# EV Share — Project Context

> **Read this file and TASKS.md at the start of every session.** It is the single source of truth for product scope, architecture and decisions. Documentation describes intent; always verify actual code state before assuming something works.

**Current phase:** Phase 2 — Authentication (next). Phase 1 completed 2026-12-17.
**Code status:** Phases 1–2 built and tested: monorepo, shared package, API (health, authentication with rotating refresh tokens, profile, vehicles), web app (landing page, sign-in/registration, account page with profile, vehicles and password), CI workflow. Phase 3 built and tested: host profiles, charger listings with private-detail gating and an approximate public location, weekly schedules, publish rules, charger photos (re-encoded, metadata stripped); hosting dashboard, 4-step charger form with a map pin picker, schedule editor, photo manager. Phase 4 built and tested: charging estimator (shared pure function and public endpoint), charger search, cached geocode proxy; "Find a charger" page with place search, filters, map and list; public charger page with the cost calculator and an approximate area map. Phase 5 built and tested: free slots, closed times, bookings (exclusion constraint, charger lock, idempotent create, INSTANT/REQUEST, accept/decline, cancel with attribution), lazy settling plus a 60 s sweeper, no-show restriction, in-app notifications; booking card on the charger page, booking page, My bookings, host booking requests, notification bell. Phase 6 built and tested: check-in pass (QR link and 6-digit code), check-in, check-out, access failure, simulated charging sessions. Phase 6b built and tested: ChargeMate chat assistant (ADR-22). PWA basics built 2026-12-20 (manifest, icons, offline page, install button). Online since 2026-12-20 at https://ev-share-phi.vercel.app (ADR-23).
**Last updated:** 2026-12-17

---

## 1. Product summary

EV Share is a web platform where owners of private EV chargers (homes, housing societies, small businesses) list their chargers, and EV drivers discover, compare, book and use them. Initial market: India (INR, Asia/Kolkata, Indian connector standards), designed to be region-adaptable.

**What EV Share is:** an honest, trust-focused booking marketplace for private chargers, with transparent decision tools.
**What EV Share is not (yet):** a hardware network, a payments platform, or an AI product. ChargeMate, the chat assistant (Phase 6b), is only a different way in: it uses the same features as the signed-in user and never books without their Confirm. Every simulated, estimated or host-reported value is labelled as such.

### 1.1 Competitive reality (honest assessment)

Peer-to-peer charger sharing is **not a new idea**. Existing players include EVmatch (US), Co Charger (UK), ChargePool and Bolt.Earth's P2P mode in India, plus discovery apps such as ElectricPe and EVJoints. Some (e.g. Bolt.Earth) sell their own connected hardware, which gives them real metering and live status that we cannot match.

So "list a charger and book it" is **table stakes, not a differentiator**. EV Share's defensible angle is the **trust and decision layer** on top of a correct booking engine: honest availability signals, a reliability score that refuses to overstate thin data, cost comparison that works across pricing models, and explainable recommendations.

---

## 2. Critical evaluation of the five differentiators

| # | Feature | Real user value | Cost to build | Verdict |
|---|---|---|---|---|
| 4 | **Booking lifecycle & no-show protection** | Very high: correctness (no double bookings, clear states) is what makes the product usable at all | Medium-high | **Core.** Build first and test hardest. Without payments, "protection" means reputation and booking limits, not money. Say so in the UI. |
| 5 | **Availability Confidence** | High: the biggest real failure in P2P charging is arriving at a charger that isn't usable. Freshness signals address that directly | Low | **Strongest true differentiator per unit of effort.** Keep. |
| 2 | **Reliability Score** | Medium-high once data exists; misleading if done naively | Medium (cheap if built on the booking event log) | **Keep**, with strict sample-size rules and attribution (users' no-shows must never hurt hosts). |
| 3 | **Cost & time estimator** | Medium. A standalone calculator is a commodity, but it makes per-hour and per-kWh listings comparable | Low (pure functions) | **Keep.** It is mainly infrastructure for the match engine. |
| 1 | **Smart Charger Match Engine** | Low-to-medium early on. With few chargers in an area, hard filters plus "sort by estimated cost" do most of the work. Value grows with supply | Medium | **Keep but scope down.** Present it as an *explainable ranking*, not as AI or a "flagship engine". Presets in MVP; custom weight sliders in V2. It's a strong portfolio piece because it's pure and testable. |

**Overlap to manage:** Reliability and Availability Confidence both use cancellations and fault reports. Boundary:
- **Reliability** = long-term track record (180-day window, counts and rates).
- **Availability Confidence** = short-term freshness (hours or days, "when was this last confirmed or used?").
In the UI, show them together in one **Trust panel** with two clearly labelled lines, not as two competing badges.

**Charging simulation** is mainly a demo/portfolio feature. A real non-smart home charger has no software control, so the realistic flow is just *check-in → plug in → check-out*. We'll build the core flow as check-in/check-out and add the simulation as a clearly labelled overlay on top.

**Per-kWh pricing caveat:** without a smart meter or hardware, energy delivered by a private charger **cannot be verified**. Time-based (per-hour) pricing is the honest default for unmetered chargers. We support both, but per-kWh amounts are always labelled "estimated/simulated".

### 2.1 Unnecessary complexity: explicitly NOT in MVP

| Item | Why deferred |
|---|---|
| PostGIS | Prisma has no native geography type; bounding-box + Haversine is fast enough for thousands of chargers. Migrate in V2. |
| WebSockets / real-time push | Polling every 3–5 s is fine for simulated sessions and notifications. |
| `ChargingSessionEvent` table | The simulation is deterministic from its parameters, so there are no events worth storing. Add it with hardware (meter values). |
| Payment / PaymentTransaction tables | No payments in MVP. Adding empty tables invites fake "paid" states. Added in V2 with Razorpay test mode. |
| KYC/ID document uploads | Sensitive personal data (DPDP Act 2023 obligations). Verification in MVP = admin review of listing + host attestation. |
| Separate `UserProfile` table | 1:1 with User and adds nothing. Merged into User. |
| Redis, queues, microservices | One Express process plus an in-process job is enough at this scale. |
| Host responsiveness metric | Only meaningful for request-mode bookings with enough volume. V2. |
| AI listing descriptions, AR discovery, dynamic pricing | Low value relative to cost, or need data we don't have. |
| Email/password-reset-by-email | Needs an email provider and domain. V2 (MVP has admin-assisted reset + change password). |

---

## 3. Scope: MVP, Version 2, Future

### 3.1 MVP (Phases 1–10)
- **Auth:** register, login, logout, refresh tokens, roles (USER / HOST / ADMIN), profile, change password, vehicles.
- **Host:** become host, create/edit/deactivate listings, images (local storage behind an interface), connectors, power, pricing (per-hour / per-kWh), amenities, access and safety instructions, weekly availability rules and blocks, instant-book vs request-to-book, approve/reject requests, "confirm availability" button.
- **Discovery:** map (Leaflet + OSM) and list, address search (server-side geocoding proxy), filters (connector, power, price, distance, rating, reliability, available-in-window), sorting, charger detail page with a Trust panel.
- **Bookings:** availability validation, DB-level conflict prevention, full state machine, cancellation with attribution, no-show detection, booking event log, idempotent creation.
- **Check-in & sessions:** booking-specific QR pass with a single-use token, check-in window, check-out, labelled charging simulation, session summary.
- **Intelligence:** charging estimator (pure, also usable client-side), reliability score, availability confidence, match engine with presets and explanations.
- **Trust:** reviews (completed bookings only, one per booking), host reply, favorites, reports (fault, not-accessible-on-arrival, safety, inaccurate listing, inappropriate review).
- **Notifications:** in-app, generated by booking lifecycle events.
- **Dashboards:** host (bookings, completion/cancellation, estimated earnings, utilization, ratings, popular hours) and admin (stats, users, listings, verification, reports, reviews, bookings, platform config, audit log).
- **Demo data:** seed script, every seeded record flagged `isDemo = true` and labelled in the UI.

### 3.2 Version 2
- Razorpay **test mode**: server-side verification, webhooks, idempotency, refunds; **booking deposits** (the real teeth of no-show protection).
- Email notifications + password reset by email.
- Cloudinary (or S3-compatible) image storage, required before production deploy.
- PostGIS migration and geo indexes.
- Custom weight sliders for matching; host responsiveness metric; host-level reliability aggregate.
- Charger-site QR stickers (static, rotatable) for proof of presence at unattended chargers.
- Multi-port chargers (several bookable units per listing).
- Richer analytics charts, downloadable receipts, route/destination-based discovery. (PWA moved into the MVP, Phase 10, by ADR-21.)

### 3.3 Future (only with users, data or partners)
OCPP / smart-charger integrations (would unlock real metering and live status), host payouts and settlement, dynamic pricing, fleet/corporate accounts, premium host subscription, featured listings, vehicle telematics integrations, push notifications, data-driven (learned) ranking. Only once there is enough real data, and only labelled as ML if it really is. **Not planned:** AR discovery.

---

## 4. Architecture

### 4.1 Shape: modular monolith in a monorepo

```
React SPA (Vite)  ──HTTPS/JSON──▶  Express API (one process)  ──Prisma──▶  PostgreSQL
     │                                  │
     └──── imports ────▶ packages/shared ◀──── imports ─┘
              (Zod schemas, types, pure domain engines)
```

**Why a monolith?** One developer, one deployable, one database. Microservices would add network failures, deployment overhead and distributed transactions with no benefit at this scale. "Modular" means each feature lives in its own folder with a clear boundary, so it could be extracted later.

**Why a shared package?** The calculator, match engine, reliability score, availability confidence and booking state machine are **pure functions** (input → output, no DB, no HTTP). Keeping them in `packages/shared`:
1. makes them trivially unit-testable,
2. lets the frontend run the calculator instantly without a server call,
3. guarantees the frontend and backend use the **same Zod validation schemas**.

### 4.2 Backend layering (per module)
`routes` (URL → middleware chain) → `controller` (parse request, call service, shape response) → `service` (business rules, transactions, ownership checks) → Prisma.
Validation: controllers call `schema.parse(req.body)` with the shared Zod schemas (the web forms use the same schemas); the error handler turns a `ZodError` into 400 `VALIDATION_ERROR` with `details: [{ path, message }]`. This replaces a generic `validate()` middleware: the parsed, typed value stays in the controller instead of being written back onto `req`.
We deliberately **skip a separate repository layer**: Prisma already is a typed data-access layer, and wrapping it doubles the boilerplate for little gain at this size.

### 4.3 Key technical decisions (ADR log)

| ID | Decision | Rationale |
|---|---|---|
| ADR-01 | npm workspaces monorepo (`apps/web`, `apps/api`, `packages/shared`) | Shared types/schemas without publishing packages. No extra tool (Turborepo/Nx) needed yet. |
| ADR-02 | Express 5 + TypeScript, REST, `/api/v1` prefix | Matches stack; Express 5 forwards async errors to the error handler natively. |
| ADR-03 | Prisma + PostgreSQL; raw SQL migration for booking exclusion constraint | Prisma can't express exclusion constraints; we add them in a hand-edited migration. |
| ADR-04 | **Double-booking prevented by a PostgreSQL exclusion constraint** | The only fully race-proof option: the DB itself rejects overlapping active bookings, even under concurrent requests. |
| ADR-05 | Lat/lng as `Decimal(9,6)` + bounding box + Haversine; PostGIS in V2 | Avoids Prisma `Unsupported` types early; adequate performance. |
| ADR-06 | JWT access token (15 min, in memory) + rotating refresh token (httpOnly cookie, hashed in DB) | Short-lived access tokens limit damage; httpOnly cookies can't be read by injected JS; DB-stored refresh tokens make logout and revocation real. |
| ADR-07 | Password hashing with `bcryptjs`, cost 12 | Industry standard; pure JS avoids native build problems on student machines. |
| ADR-08 | Money stored as **integer paise**; times as `timestamptz` (UTC); charger has `timezone` | Floats can't represent money exactly; UTC storage avoids DST/offset bugs; availability rules are interpreted in the charger's local timezone. |
| ADR-09 | Booking state machine as a pure module + conditional `UPDATE ... WHERE status = expected` | Prevents races (e.g., sweeper marks NO_SHOW while user checks in). |
| ADR-10 | Time-based transitions via **lazy evaluation on read + 1-minute in-process sweeper** | Free hosting tiers sleep; lazy evaluation keeps states correct even if the sweeper didn't run. |
| ADR-11 | Charging via a `ChargingProvider` interface; only `SimulatedChargingProvider` exists | Hardware (OCPP) can be added later without touching booking logic. `mode` is stored on every session. |
| ADR-12 | **Public listings show approximate location** (random point 100–300 m away, drawn once and stored; redrawn only when the exact location changes, so it can be neither averaged out nor derived from the public id); exact address + access instructions only to users with a CONFIRMED booking | These are people's homes. Same approach as Airbnb. |
| ADR-13 | Geocoding through a server-side proxy to Nominatim with caching and rate limiting | Complies with Nominatim usage policy (≤1 req/s, identifying User-Agent); hides provider from client. |
| ADR-14 | Every numeric value that isn't measured carries a provenance label: `SIMULATED`, `ESTIMATED`, `HOST_REPORTED`, `DEMO` | Enforces the "no fake data" rule at the data-model level. |
| ADR-15 | Images via `StorageService` interface; local disk in dev, Cloudinary before deploy. Every upload is re-encoded to WebP (max 1600 px, all metadata stripped) with `sharp` | Avoid external account dependency early; deploy hosts have ephemeral disks. Phone photos carry GPS in EXIF, which would reveal a home charger's exact location (ADR-12); re-encoding also means only pixels we produced are served. |
| ADR-16 | Frontend state: TanStack Query for server state, Zustand only for auth/session UI state | Most "state" is server data; TanStack Query handles caching, refetching and polling. **One added dependency vs brief, justified.** |
| ADR-17 | Consistent response envelope and error codes (see §7.1) | Predictable client handling; internal errors never leak. |
| ADR-18 | Configurable business rules in `PlatformConfig` (DB, JSON values, validated by Zod, cached) | Commission, grace periods, weights, thresholds changeable without redeploys; changes audited. |
| ADR-19 | Pin exact dependency versions (no `^`), checked against the npm registry; upgrade deliberately, one package group at a time | Reproducible installs; version churn can't break the build silently. |
| ADR-20 | Local dev database = **native PostgreSQL 18 Windows service** instead of Docker Compose; CI uses the official `postgres:18` service container | Docker Desktop failed to install on the dev laptop (Windows build 26300: the legacy WSL optional feature cannot be enabled, DISM `0x80070032`). Native Postgres is signed (passes Smart App Control), lighter on RAM and just as real for the exclusion-constraint tests. |
| ADR-21 | **Phone first: one responsive web app, installable as a PWA** (decided 2026-12-19); no native app in the MVP | Users will use EV Share on phones. A PWA installs from the browser to the home screen, opens full screen, and still has location and the camera (QR check-in) over HTTPS, with one codebase and no app-store review inside the one-week deadline. It can be wrapped for the Play Store later (e.g. Capacitor) if needed. |
| ADR-23 | **Hosting: one Vercel project (Build Output API, region sin1) + Neon PostgreSQL + Vercel Blob** (decided 2026-12-20; replaces Cloudinary in ADR-15) | Web and API on one address make the refresh cookie first-party (Safari blocks third-party cookies) and remove CORS. Bundling the API ourselves (esbuild + nft) avoids depending on Vercel compiling a TypeScript monorepo. Serverless instances come and go, so ChargeMate proposals live in the database, rate limits trust one proxy hop, and due booking changes rely on lazy settling (ADR-10). The owner already had a Vercel account; Neon and Blob are added from the Vercel Marketplace with no new accounts. |
| ADR-24 | **Reliability, availability confidence and match scores are computed when asked, not stored in ChargerMetrics** (decided 2026-12-21) | Five grouped queries per page of chargers are cheap at this size, always current, and remove the recompute-on-every-event code that could drift. Search with "Best match" scores every candidate in the radius before paging. Rules and weights are exactly §10–12; a charger with an open SAFETY report is left out of search. If listings grow large, the same pure functions can feed a stored table. |
| ADR-25 | **Meter-photo billing: AI reads, a person confirms** (decided 2026-12-23) | Gemini vision reads the kWh on a meter photo with a JSON-only answer (one number or null). The number is a suggestion: energy and amount are computed only when both readings are confirmed by the driver or host (`readBy = PERSON`), and readings lower than the start or above what the charger can give in the booked time raise a warning and no amount. Photos are re-encoded without EXIF. Without a Gemini key the user types the number. |
| ADR-26 | **Society gate pass = HMAC-signed public link, nothing stored** (decided 2026-12-23) | The signature is HMAC-SHA256 of the booking id with the server secret (22 base64url characters, compared in constant time). The guard needs no account; the pass shows only first name, vehicle, vehicle number, host name and time, and its status follows the booking (cancelled → Not valid). Rotating the secret invalidates every pass. |
| ADR-22 | **ChargeMate: Google Gemini (free tier, Flash-Lite) behind one provider file; tools call the existing services as the signed-in user; the model can only *propose* a booking** (decided 2026-12-19) | Free and fast enough for short chats. All Gemini code sits in `modules/assistant/provider.ts` behind a neutral `ChatModel` interface, so switching provider touches one file and tests use a scripted fake model (no real calls in CI). Tools reuse search, free slots, booking checks and My bookings, so the assistant can never see or do more than the user can. `createBooking` only stores a 10-minute proposal; the booking is made by `POST /assistant/confirm` when the user presses Confirm, through the normal booking code with the proposal id as Idempotency-Key. The browser keeps the conversation (≤ 20 messages); the server accepts only user and assistant texts, never tool calls, so a client cannot feed the model invented data. Only the first name and role are sent; free-tier content may be used by Google, which the UI and README say. |

### 4.4 Pinned versions (verified against the npm registry and nodejs.org on 2026-12-17)

**Runtime:** Node.js **24 LTS** ("Krypton", maintained until April 2028; installed 24.19.0, latest 24.24.0). Node 26 became LTS on 2026-12-17; we stay on 24 until the ecosystem settles. npm 11.

| Area | Package | Version |
|---|---|---|
| Language | typescript | **6.0.3** (see note 1) |
| Frontend | react, react-dom | 19.3.1 |
| | @types/react / @types/react-dom | 19.3.4 / 19.3.0 |
| | vite / @vitejs/plugin-react | 8.4.4 / 6.3.1 |
| | tailwindcss / @tailwindcss/vite | 4.3.5 / 4.3.5 |
| | shadcn (CLI) | 4.24.1 |
| | react-router | 8.5.5 |
| | @tanstack/react-query | 5.108.8 |
| | zustand | 5.1.0 |
| | react-hook-form / @hookform/resolvers | 7.93.0 / 7.0.22 |
| | leaflet / react-leaflet / @types/leaflet | 1.9.4 / 5.0.0 / 1.9.23 |
| | recharts | 3.11.3 |
| | lucide-react | 1.94.0 |
| | radix-ui (shadcn primitives) / cn (shadcn class merger) / class-variance-authority | 1.9.0 / 0.5.2 / 0.7.1 |
| | tw-animate-css / @fontsource-variable/inter | 1.5.0 / 5.3.2 |
| Shared | zod | 4.6.7 |
| Backend | express / @types/express | 5.3.0 / 5.0.6 |
| | prisma / @prisma/client / @prisma/adapter-pg | **7.10.1** (see note 2) |
| | pg / @types/pg | 8.23.1 / 8.23.1 |
| | pino / pino-http / pino-pretty | 10.4.0 / 11.0.0 / 13.2.0 |
| | helmet / cors / express-rate-limit / cookie-parser | 9.0.0 / 2.8.6 / 8.7.6 / 1.4.7 |
| | bcryptjs / jsonwebtoken / @types/jsonwebtoken | 3.0.3 / 9.0.3 / 9.0.10 |
| | multer / @types/multer / sharp | 2.5.0 / 2.3.0 / 0.35.6 |
| | @types/cookie-parser | 1.4.10 |
| | tsx (dev runner) | 4.23.16 |
| Testing | vitest / @vitest/coverage-v8 | 5.1.2 / 5.1.2 |
| | supertest | 7.3.2 |
| | @testing-library/react / jest-dom / user-event | 16.3.3 / 8.0.0 / 14.6.15 |
| | jsdom / @testing-library/dom | 31.3.0 / 10.4.2 |
| | @playwright/test | 1.66.0 |
| Tooling | eslint / @eslint/js / typescript-eslint | 10.17.0 / 10.0.1 / 8.76.0 |
| | eslint-plugin-react-hooks / eslint-plugin-react-refresh / globals / eslint-config-prettier | 7.1.1 / 0.5.8 / 17.15.0 / 10.2.0 |
| | @types/node (Node 24 types) | 24.19.5 |
| | prettier | 3.10.3 |
| | concurrently | 10.1.0 |

Notes:
1. **TypeScript 7.0 (the native Go port) is the npm "latest", but `typescript-eslint` 8.76 supports only TypeScript < 6.1.** We pin 6.0.3, the last JS-based release, and revisit when typescript-eslint supports 7.
2. **Prisma's npm "latest" tag points to `8.0.0-rc.43`, a release candidate.** We pin the stable 7.10.1. Prisma 7 needs a `prisma.config.ts`, the `prisma-client` generator with an explicit output path, and a driver adapter (`@prisma/adapter-pg`).
3. Any packages not listed here are pinned when they are introduced, and this table is updated.
4. **Security override:** `prisma` 7.10.1's CLI config loader pins `effect@3.20.0` (GHSA-7589-6fvf-x4pw, ReDoS, high). Root `package.json` `overrides` forces the patched `effect@3.22.6` (same major). `npm audit` is clean; `npm ls effect` reports it as "invalid" only because Prisma asks for exactly 3.20.0. Remove the override once Prisma ships a fixed version.
5. **shadcn/ui now imports `cn` from the `cn` npm package** (maintained by shadcn; compiled replacement for `clsx` + `tailwind-merge`), so the web app has no `lib/utils.ts`.
6. **npm 11 install-script approval:** dependency install scripts (`prisma` preinstall, `@prisma/engines` postinstall, `esbuild` postinstall) are deliberately left unapproved: a clean `npm ci` plus every CI step (incl. migrations) passes without them. Approve with `npm approve-scripts <pkg>` only if something breaks.
7. CI: GitHub Actions `actions/checkout@v7`, `actions/setup-node@v7` (Node from `.nvmrc`), service image `postgres:18.7-alpine`.

---

## 5. Folder structure

```
ev-share/
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/            # includes hand-written exclusion constraint SQL
│   │   │   └── seed.ts                # demo data, isDemo = true
│   │   ├── src/
│   │   │   ├── app.ts                 # express app (no listen) – imported by tests
│   │   │   ├── server.ts              # listen + start jobs
│   │   │   ├── config/env.ts          # Zod-validated environment variables
│   │   │   ├── lib/                   # prisma client, logger (pino), errors, clock, crypto helpers,
│   │   │   │                          # images.ts (check + re-encode), storage/ (StorageService, LocalStorage; Cloudinary later)
│   │   │   ├── middleware/            # auth, requireRole, validate, rateLimit, errorHandler, requestId
│   │   │   ├── modules/
│   │   │   │   ├── auth/              # auth.routes.ts, auth.controller.ts, auth.service.ts, auth.test.ts
│   │   │   │   ├── users/  hosts/  chargers/  availability/  search/  geocode/
│   │   │   │   ├── bookings/  sessions/  estimates/  recommendations/
│   │   │   │   ├── reliability/  reviews/  favorites/  notifications/  reports/
│   │   │   │   ├── analytics/  admin/  config/
│   │   │   ├── providers/
│   │   │   │   └── charging/          # ChargingProvider.ts, SimulatedChargingProvider.ts
│   │   │   └── jobs/bookingSweeper.ts
│   │   └── tests/                     # integration test setup, factories, helpers
│   └── web/
│       └── src/
│           ├── app/                   # router, providers, layouts, route guards
│           ├── components/ui/         # shadcn/ui generated components
│           ├── components/            # shared app components (TrustPanel, MapView, StatusBadge…)
│           ├── features/              # auth, discovery, chargers, bookings, sessions, host, admin, …
│           │   └── <feature>/{api.ts, hooks.ts, components/, pages/}
│           ├── lib/                   # api client, formatters (₹, dates), utils
│           └── stores/                # zustand (auth)
├── packages/
│   └── shared/
│       └── src/
│           ├── schemas/               # Zod request/response schemas (shared by web + api)
│           ├── constants/             # enums, connector metadata, labels
│           └── domain/
│               ├── estimator/         # charging energy/time/cost
│               ├── matching/          # match engine
│               ├── reliability/       # reliability score
│               ├── availability/      # availability confidence + slot computation
│               ├── booking/           # state machine + policy calculations
│               └── simulation/        # simulated session progress
├── e2e/                               # Playwright tests
├── docs/                              # optional deep-dive docs (API.md, DATABASE.md) as they grow
├── docker-compose.yml                 # postgres (dev) + postgres (test)
├── .env.example
├── .github/workflows/ci.yml
├── PROJECT_CONTEXT.md  TASKS.md  README.md
```

---

## 6. Database schema (planned, Prisma-style)

Conventions: `id` = UUID (`@default(uuid())`), `createdAt @default(now())`, `updatedAt @updatedAt` on mutable tables. Money in paise (`Int`). All timestamps `timestamptz`. Soft delete via status where history matters (chargers, users), never hard-delete bookings.

### 6.1 Enums
```
Role                 USER | HOST | ADMIN
UserStatus           ACTIVE | SUSPENDED
ChargerType          AC | DC
ConnectorType        TYPE_2 | CCS2 | CHADEMO | GB_T | BHARAT_AC001 | BHARAT_DC001
                     | IEC_60309 | DOMESTIC_15A_SOCKET   # 15A 3-pin: common for 2W/3W portable chargers in India
PricingModel         PER_HOUR | PER_KWH
BookingMode          INSTANT | REQUEST
ChargerStatus        DRAFT | ACTIVE | INACTIVE | SUSPENDED
VerificationStatus   UNVERIFIED | PENDING | VERIFIED | REJECTED
BookingStatus        PENDING | CONFIRMED | CHECKED_IN | COMPLETED
                     | CANCELLED | REJECTED | EXPIRED | NO_SHOW
ActorType            USER | HOST | ADMIN | SYSTEM
CancellationReason   USER_CANCELLED | HOST_CANCELLED | ACCESS_FAILURE | ADMIN_ACTION | CHARGER_SUSPENDED
SessionMode          SIMULATED | HARDWARE          # HARDWARE reserved; rejected by API today
SessionStatus        ACTIVE | COMPLETED
SessionEndReason     USER_STOPPED | TARGET_REACHED | BOOKING_ENDED | ADMIN_STOPPED
ReviewStatus         PUBLISHED | HIDDEN
ReportCategory       CHARGER_FAULT | NOT_ACCESSIBLE_ON_ARRIVAL | SAFETY | LISTING_INACCURATE
                     | INAPPROPRIATE_REVIEW | OTHER
ReportStatus         OPEN | UNDER_REVIEW | RESOLVED | DISMISSED
NotificationType     BOOKING_REQUESTED | BOOKING_CONFIRMED | BOOKING_REJECTED | BOOKING_CANCELLED
                     | BOOKING_EXPIRED | BOOKING_REMINDER | NO_SHOW | BOOKING_COMPLETED
                     | REVIEW_REMINDER | REPORT_UPDATE | LISTING_STATUS
```

### 6.2 Entities

**User**: id, email (unique, stored lowercase), passwordHash, name, phone?, roles `Role[]` (default `[USER]`), status, lastLoginAt?, isDemo, timestamps.
Index: unique(email). *passwordHash is never selected in API responses (explicit `select`).*

**RefreshToken**: id, userId → User (cascade), tokenHash `Char(64)` (unique, SHA-256 of the token; the token itself is never stored), familyId (uuid shared by every token rotated from one login), expiresAt, revokedAt?, replacedById?, userAgent?, createdAt.
Index: userId, familyId. Reuse of a revoked token ⇒ revoke the whole family (stolen-token detection). Rotation is a conditional update (`revokedAt IS NULL`) inside a transaction, so two parallel refreshes cannot both succeed.

**Vehicle**: id, userId → User, nickname, make?, model?, batteryCapacityKwh `Decimal(5,1)`, maxAcKw `Decimal(5,2)` (0.2–50 kW; two decimals since 2026-12-19 so scooter chargers fit, e.g. 580 W = 0.58), maxDcKw? `Decimal(5,1)`, connectorTypes `ConnectorType[]`, isDefault, timestamps.
Checks (hand-written SQL in migration `auth_and_vehicles`): batteryCapacityKwh 1–250, maxAcKw 0.5–50, maxDcKw 1–400 or null, at least one connector. Partial unique index `vehicle_one_default_per_user` on (userId) WHERE isDefault. Rule: a user with vehicles always has exactly one default (the first vehicle is the default; `isDefault: false` on update is ignored; deleting the default promotes the oldest remaining vehicle).

**HostProfile**: userId (PK, → User), displayName, bio?, verificationStatus, verificationNote?, verifiedAt?, timestamps.

**Charger**: id, hostId → User, title (5–80), description, addressLine, locality, city, state, postalCode, latitude/longitude `Decimal(9,6)` (exact, private), approxLatitude/approxLongitude (public), timezone (default `Asia/Kolkata`), chargerType, powerKw `Decimal(5,1)`, connectorTypes `ConnectorType[]`, pricingModel, priceAmount (paise per hour or per kWh), currency (`INR`), bookingMode, minBookingMinutes (default 30), maxBookingMinutes (default 480), amenities `String[]`, accessInstructions (private), safetyInstructions, status, verificationStatus, hostConfirmedAvailableAt?, isDemo, timestamps.
Indexes: (status), (status, approxLatitude, approxLongitude) for search (replaced the exact-point index in Phase 4: search never reads the exact point), (hostId), GIN(connectorTypes).
Built in migration `hosts_and_chargers` (2026-12-18). Hand-written checks: coordinate ranges (exact and approximate), powerKw > 0, priceAmount ≥ 0, 0 < minBookingMinutes ≤ maxBookingMinutes, at least one connector, 3-letter currency code. API rules on top (shared `createChargerSchema`): connectors must suit the charger type (GB/T fits both), AC ≤ 50 kW, booking lengths 30–480 min on the 30-min grid, 6-digit PIN code, price ≤ ₹1,000 in whole paise. Updates are merged into the stored charger and re-validated as a whole. Hosts cannot set status, verification, approximate location, owner or isDemo.

**ChargerImage**: id, chargerId → Charger (cascade), url, storageKey, sortOrder, createdAt. Max 8 per charger (service rule).

**AvailabilityRule** (weekly recurring, charger-local time): id, chargerId → Charger (cascade), dayOfWeek 0–6, startMinute 0–1439, endMinute 1–1440. Check start < end. Index (chargerId, dayOfWeek). Overnight windows are stored as two rules. Day 0 = Sunday; times on the 30-min grid (API). Exclusion constraint `availability_rule_no_overlap` (GiST with `btree_gist`): windows of one charger on the same day never overlap; touching is allowed.

**AvailabilityBlock**: id, chargerId → Charger, startAt, endAt, reason?, createdAt. Check start < end. Index (chargerId, startAt).

**Booking**: id, chargerId → Charger, userId → User, vehicleId? → Vehicle, startAt, endAt, status, idempotencyKey?,
price snapshot: pricingModelSnapshot, unitPriceSnapshot, estimatedAmount (paise), commissionPctSnapshot,
policy snapshot: policySnapshot `Json` (grace minutes, windows in force when booked),
lifecycle: hostRespondBy?, respondedAt?, checkInTokenHash?, checkedInAt?, completedAt?, cancelledAt?, cancelledBy `ActorType?`, cancellationReason?, cancellationNote?, isLateCancellation, isDemo, timestamps.
Indexes: (userId, startAt), (chargerId, startAt), (status, startAt), unique(userId, idempotencyKey).
Checks: startAt < endAt.
**Exclusion constraint (raw SQL migration):**
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Booking" ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (
    "chargerId" WITH =,
    tstzrange("startAt", "endAt", '[)') WITH &&
  ) WHERE (status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN'));
```
In plain words: *"For the same charger, no two active bookings may have overlapping time ranges."* `[)` means a booking ending at 10:00 doesn't clash with one starting at 10:00. A violation raises Postgres error `23P01`, which the API maps to `409 SLOT_UNAVAILABLE`.

**BookingEvent** (append-only lifecycle log, also feeds reliability and analytics): id, bookingId → Booking, fromStatus?, toStatus, actorType, actorId?, note?, createdAt. Index (bookingId, createdAt).

**ChargingSession**: id, bookingId (unique) → Booking, mode, status, startedAt, endedAt?, endReason?, assumedPowerKw, efficiency `Decimal(3,2)`, batteryCapacityKwh?, startSocPct?, targetSocPct?, simulationSpeed (1 | 10 | 60; demo only), finalEnergyToBatteryKwh?, finalEnergyFromGridKwh?, finalAmount? (paise), dataSource (`SIMULATED`), timestamps. *Built in Phase 6:* checks keep battery levels together (0–100 %, target above start), speed in 1/10/60, and an ended session complete (end time, reason, frozen results). Booking gained `checkInTokenHash`, `checkInCodeHash` (SHA-256) and `checkInAttempts`.

**Review**: id, bookingId (unique, enforces one review per booking), chargerId, authorId, rating 1–5, comment? (≤1000), hostReply?, hostRepliedAt?, status, timestamps. Index (chargerId, status, createdAt).

**Favorite**: userId + chargerId (composite PK), createdAt.

**Notification**: id, userId, type, title, body, bookingId? → Booking (set null on delete), readAt?, createdAt. Index (userId, readAt, createdAt). *Built in Phase 5 with a typed `bookingId` column instead of `data Json`, since every notification so far is about a booking.*

**Report**: id, reporterId, chargerId?, bookingId?, reviewId?, category, description, status, resolvedById?, resolutionNote?, resolvedAt?, timestamps. Index (status, createdAt), (chargerId, category, createdAt).

**ChargerMetrics** (cached aggregates, recomputed on relevant events): chargerId (PK), completedCount, hostCancelCount, hostLateCancelCount, accessFailureCount, expiredRequestCount, userNoShowCount, ratingSum, ratingCount, openFaultReports, lastCompletedAt?, reliabilityScore?, reliabilitySampleSize, reliabilityBreakdown `Json`, computedAt.

**PlatformConfig**: key (PK), value `Json` (Zod-validated per key), updatedById?, updatedAt.

**AdminAuditLog**: id, adminId, action, entityType, entityId, before `Json?`, after `Json?`, ip?, createdAt. Index (entityType, entityId), (adminId, createdAt).

V2 adds: Payment, PaymentTransaction, (optionally) ChargingSessionEvent, BookableUnit, VerificationDocument.

---

## 7. API design

### 7.1 Conventions
- Base: `/api/v1`. JSON only. Auth header `Authorization: Bearer <accessToken>`; refresh token in httpOnly cookie `evs_rt` (path `/api/v1/auth`).
- Success: `{ "success": true, "data": …, "meta"?: { page, limit, total } }`
- Error: `{ "success": false, "error": { "code": "SLOT_UNAVAILABLE", "message": "…", "details"?: [...] } }`
- Status codes: 200, 201, 204, 400 `VALIDATION_ERROR`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `CONFLICT` / `SLOT_UNAVAILABLE` / `INVALID_STATE_TRANSITION`, 422 `BUSINESS_RULE_VIOLATION`, 429 `RATE_LIMITED`, 500 `INTERNAL_ERROR` (generic message; details only in server logs with requestId).
- Validation: Zod schema per endpoint (body, query, params) via `validate()` middleware.
- Pagination: `?page=1&limit=20` (max 50).
- Ownership is checked in services, not only routes: "You may edit a charger only if `charger.hostId === req.user.id` or you are ADMIN."

### 7.2 Endpoints by module (Auth: P = public, U = logged in, H = host, A = admin, O = resource owner)

**Auth**
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /auth/register | P | {email, password(≥10 chars), name}. Rate-limited. 201 + tokens |
| POST | /auth/login | P | Rate-limited (5/min/IP+email). Same error for wrong email or password |
| POST | /auth/refresh | cookie | Rotates refresh token; Origin must be an allowed web origin |
| POST | /auth/logout | cookie | Revokes the token family, clears cookie; Origin checked. 204 |
| GET | /auth/me | U | Current user + roles |
| POST | /auth/password | U + cookie | {currentPassword, newPassword}. Revokes all other sessions, keeps this one. 204. *Lives under /auth (not /users/me/password as first planned) because the refresh cookie is scoped to `Path=/api/v1/auth`, and the server needs it to know which session to keep.* |

Refresh cookie `evs_rt`: httpOnly, `Path=/api/v1/auth`, SameSite from `COOKIE_SAME_SITE` (default lax), Secure in production or with SameSite=none, 30 days. Access token: HS256 JWT, 15 minutes, held only in memory by the web app.

**Users & vehicles**: `PATCH /users/me` (U; only name and phone, other fields ignored), `GET|POST /users/me/vehicles`, `PATCH|DELETE /users/me/vehicles/:id` (O; another user's vehicle answers 404).

**Hosts**: `POST /hosts/me` (U → adds HOST role, creates the profile; 201, 409 if already a host. The current access token keeps the old roles until the client refreshes its session, which re-reads them), `GET|PATCH /hosts/me` (H), `GET /hosts/:id` (P, public profile + aggregate stats), `GET /hosts/me/chargers` (H), `GET /hosts/me/bookings` (H, filter by status/date), `GET /hosts/me/analytics?from&to` (H).

**Chargers**
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /chargers | H | Creates DRAFT |
| GET | /chargers/:id | P | Public fields + approx location + Trust panel; exact address/access only for O, A or user with CONFIRMED/CHECKED_IN booking (booking part built in Phase 5). Response has `privateDetails: null` for everyone else. Unpublished chargers answer 404 to all but O/A. An invalid Bearer token answers 401 (no silent downgrade to the public view) |
| PATCH | /chargers/:id | O/A | Price changes don't affect existing bookings (snapshots). Another host's live charger: 403; another host's unpublished charger: 404 |
| POST | /chargers/:id/publish · /deactivate | O | DRAFT/INACTIVE → ACTIVE requires ≥1 availability rule (422 otherwise; SUSPENDED: 422; already ACTIVE: 409) and sets hostConfirmedAvailableAt. ACTIVE → INACTIVE; upcoming bookings stand and the host cancels them one by one (Phase 5) |
| POST | /chargers/:id/images · DELETE /chargers/:id/images/:imageId | O | multipart field `images` (up to 8 per request), jpeg/png/webp ≤ 5 MB each, max 8 per charger (422; checked under a row lock); upload: host only, delete: host or admin; both return the charger; files served at `/api/v1/files/…` in development |
| POST | /chargers/:id/confirm-availability | O | Sets hostConfirmedAvailableAt = now |

**Availability**: `GET /chargers/:id/availability?from&to` (P, computed free slots, max 14 days), `PUT /chargers/:id/availability-rules` (O, replace weekly set; built in Phase 3 because publishing needs it; an ACTIVE charger must keep ≥ 1 window), `POST /chargers/:id/blocks` (O, rejected if overlapping an active booking), `DELETE /chargers/:id/blocks/:blockId` (O).

**Search & geocoding**: `GET /chargers/search?lat&lng&radiusKm(≤50)&connector&minPowerKw&maxPrice&minRating&minReliability&from&to&sort=distance|price|rating|reliability&page&limit` (P), `GET /geocode?q=` (P, proxied, cached, rate-limited).
- *Built in Phase 4:* `lat`, `lng`, `radiusKm` (default 10), `connector`, `chargerType`, `minPowerKw`, `maxPrice` (paise; needs `pricingModel`, since per-hour and per-kWh prices are different units), `sort=distance|price`, `page`, `limit` (default 20). Blank query values count as missing. A bounding box on the **approximate** point narrows candidates (max 2,000, a warning is logged at the cap), then Haversine distance to the approximate point filters and sorts, so distances never reveal the exact location (ADR-12). Only ACTIVE chargers of ACTIVE hosts. `sort=price` uses `estimatedHourlyCostPaise` (per-hour price, or per-kWh price × power) so both pricing models compare. Rating, reliability and `from`/`to` filters arrive with Phases 7, 8 and 5.
- *Geocode:* Nominatim (`GEOCODER_URL`) limited to India, with an identifying `GEOCODER_USER_AGENT` (production refuses the development default); `q` 3–120 characters; 24 h in-memory cache (500 entries), identical concurrent lookups share one upstream call, upstream calls at least 1.1 s apart (Nominatim allows 1/s), 5 s timeout; labels shortened (administrative suffixes, PIN codes, "India" and repeats removed) and de-duplicated; any upstream failure → 503 `SERVICE_UNAVAILABLE` and is not cached.

**Estimates**: `POST /estimates/charging` (P). Same pure function the frontend uses.

**Recommendations**: `POST /recommendations` (P/U): {lat, lng, from, to, vehicleId? or {connectorTypes, batteryCapacityKwh, maxAcKw, startSocPct, targetSocPct}, maxDistanceKm, budget?, preset: BALANCED|CHEAPEST|FASTEST|CLOSEST|MOST_RELIABLE} → ranked list with score breakdown + explanation.

**Bookings**
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /bookings | U | Header `Idempotency-Key`. Validates rules, blocks, lead time, duration; INSTANT → CONFIRMED, REQUEST → PENDING. Cannot book own charger |
| GET | /bookings/me | U | upcoming / past filters |
| GET | /bookings/:id | O(user) / charger host / A | |
| POST | /bookings/:id/approve · /reject | charger host | PENDING only |
| POST | /bookings/:id/cancel | user or host | Attribution + late flag computed by policy |
| POST | /bookings/:id/pass | O(user) | New pass (token + 6-digit code) only inside the check-in window; replaces any earlier pass. POST because it changes state (planned as GET) |
| POST | /bookings/:id/check-in | O(user) or host | {token} or {code}; single use; window enforced; 5 wrong codes stop the pass |
| POST | /bookings/:id/check-out | O(user) | CHECKED_IN → COMPLETED (ends session if active) |
| POST | /bookings/:id/report-access-failure | O(user) | Within check-in window; creates report, cancels with ACCESS_FAILURE |
| GET | /hosts/me/bookings | HOST | `scope` = requests, upcoming or past; paged; bookings on the host's own chargers |

- *Built in Phase 5:* create, `GET /bookings/me?scope=upcoming|past`, `GET /hosts/me/bookings`, `GET /bookings/:id`, approve, reject and cancel (pass, check-in, check-out and access failure arrive in Phase 6). Booking and closed-time creation lock the charger row (`SELECT … FOR UPDATE`) and check overlaps inside the lock; the exclusion constraint is the last guard (409 `SLOT_UNAVAILABLE`). The same `Idempotency-Key` from the same user returns the original booking with 200, also for parallel retries. Status changes are conditional updates (`where status = from`) written with their BookingEvent and notifications in one transaction. Due changes (EXPIRED, NO_SHOW, COMPLETED) are applied before every read and by a 60 s sweeper. Policy defaults live in shared `DEFAULT_BOOKING_POLICY`; PlatformConfig key `booking.policy` may override them, and each booking stores the values in force. Hosts see the driver's name only.
- *Availability built in Phase 5:* free slots are the weekly rules expanded in the charger's time zone (a night across midnight joins up) minus closed times and active bookings, from now + 30 min rounded up to the grid, at most 14 days and never past the booking horizon. `GET /chargers/:id/blocks` (O) lists closed times. Hiding a charger keeps its bookings; the host cancels them one by one.

**Sessions (simulated)**: `POST /bookings/:id/session` (O, must be CHECKED_IN; body: vehicle/SoC, simulationSpeed), `GET /sessions/:id` (O/host; server computes progress at "now"), `POST /sessions/:id/stop` (O), `GET /sessions/me` (U).
- *Built in Phase 6, simpler:* a session belongs to one booking, so it lives under it: `POST /bookings/:id/session` (driver; SoC needs the booking's vehicle) and `POST /bookings/:id/session/stop` (driver). Progress at "now" is part of every booking response (`session`), and the booking page polls `GET /bookings/:id` every 3 s while charging. `GET /sessions/:id` and `GET /sessions/me` were not needed.

**Field features (Phase 12)**: `PUT /chargers/:id/load-guard` (O, `{loadGuard | null}`; the guard shows in `ChargerDto.loadGuard` only to the owner and admins), `GET /gate-passes/:id/:signature` (P, signed link, `Cache-Control: no-store`; `BookingDto.gatePassPath` gives the driver and host the web path while CONFIRMED/CHECKED_IN), `POST /bookings/:id/meter-readings` (driver or host while CHECKED_IN; multipart `kind` + `photo`, 5 MB; END needs START; a new photo replaces the old), `PATCH /bookings/:id/meter-readings/:kind` (`{valueKwh}`, marks it confirmed by a person). `BookingDto.meter` carries both readings, energy, amount and a warning.

**Assistant (ChargeMate, built in Phase 6b)**: `POST /assistant/chat` (U; body `{messages}` ending with the user's; reply `{reply, proposal}`; 20 messages per user per minute; at most 5 tool calls per message; 503 when no key is set or Gemini is busy) and `POST /assistant/confirm` (U; body `{proposalId}`; 201 with the booking, 200 for a repeat, 404 when the proposal expired or belongs to someone else).

**Reviews**: `POST /bookings/:id/review` (O, booking COMPLETED, within 14 days, one per booking), `GET /chargers/:id/reviews` (P), `POST /reviews/:id/reply` (charger host, once).

**Reliability**: `GET /chargers/:id/reliability` (P, full breakdown).

**Favorites**: `GET /favorites`, `PUT /favorites/:chargerId`, `DELETE /favorites/:chargerId` (U).

**Notifications**: `GET /notifications?unread=true`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all` (U). Built in Phase 5; the web bell polls the count every 60 s.

**Reports**: `POST /reports` (U), `GET /reports/me` (U).

**Admin** (A, every mutation writes AdminAuditLog): `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id/status`, `GET /admin/chargers`, `PATCH /admin/chargers/:id/status`, `PATCH /admin/chargers/:id/verification`, `GET /admin/bookings`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `PATCH /admin/reviews/:id/status`, `GET /admin/config`, `PUT /admin/config/:key`, `GET /admin/audit-logs`.

**Health**: `GET /health` (P) → `{status, db: "up"|"down", version}`.

---

## 8. Booking lifecycle

### 8.1 State machine
```
                 ┌──(host rejects)──────────▶ REJECTED
                 ├──(no host reply by deadline)▶ EXPIRED
   create ─▶ PENDING ──(host approves)──┐
   (REQUEST)     └──(user/host cancels)─┼──▶ CANCELLED
                                        ▼
   create ─────────────────────────▶ CONFIRMED ──(cancel)──────────▶ CANCELLED
   (INSTANT)                            │  ├──(access failure report)─▶ CANCELLED (ACCESS_FAILURE)
                                        │  └──(no check-in by start+grace)▶ NO_SHOW
                                        ▼
                                   CHECKED_IN ──(check-out / session end / endAt passes)──▶ COMPLETED
```
Terminal states: COMPLETED, CANCELLED, REJECTED, EXPIRED, NO_SHOW. Only PENDING, CONFIRMED and CHECKED_IN hold the slot (exclusion constraint `WHERE`).
We deliberately split **REJECTED** (host declined a request, which is normal) from **CANCELLED** (a commitment was broken), and record **who** cancelled, because reliability depends on attribution.

### 8.2 Default policy (all values in PlatformConfig, snapshotted on each booking)
| Rule | Default |
|---|---|
| Slot granularity / min / max duration | 30 min / 30 min / 8 h (charger may tighten) |
| Lead time / max advance | ≥ 30 min ahead / ≤ 30 days ahead |
| Host must respond to request | within min(12 h, startAt − 30 min) → else EXPIRED |
| Check-in window | startAt − 15 min … startAt + 15 min |
| No-show | CONFIRMED and now > startAt + 15 min → NO_SHOW |
| Late cancellation | user or host cancels < 2 h before start → `isLateCancellation = true` |
| Auto-complete | CHECKED_IN and now ≥ endAt → COMPLETED (session auto-stopped with BOOKING_ENDED) |
| User no-show protection | ≥ 2 user no-shows in 30 days → max 1 active booking and INSTANT disabled (request-only) for 14 days |
| Commission (display only) | 10%. Shown in host earnings estimate; no money moves |

**Without payments, no-show protection is reputational and access-based only.** The UI says this plainly. Deposits arrive in V2.

### 8.3 Concurrency & correctness rules
1. Overlap prevention = exclusion constraint (DB) + pre-check for a friendly error (UX only; never trusted alone).
2. Every transition = `UPDATE Booking SET status = :to WHERE id = :id AND status = :from` → 0 rows updated ⇒ `409 INVALID_STATE_TRANSITION`. Transition + BookingEvent + Notification written in one transaction.
3. Allowed transitions are defined once in `packages/shared/domain/booking/stateMachine.ts`.
4. Time-based transitions run in the sweeper **and** lazily when a booking is read.
5. `Clock` is injected (`now()`), so tests can time-travel.
6. Idempotency: `unique(userId, idempotencyKey)`; a retry with the same key returns the original booking.

### 8.4 QR check-in
- Inside the check-in window, `GET /bookings/:id/pass` issues a random 128-bit token (only its SHA-256 hash is stored) and returns a QR encoding `evshare://check-in?b=<bookingId>&t=<token>` (plus a short manual code).
- *Built in Phase 6 (phone first):* `POST /bookings/:id/pass`. The QR is an ordinary link, `https://<site>/bookings/<id>?pass=<token>`, so the host scans it with any phone camera and, signed in, confirms the check-in (signing in on the way keeps the link). The 6-digit code can be read out instead, like a ride OTP; it is hashed with the booking id, and 5 wrong codes stop the pass until the driver opens a new one. The driver may also check in alone (host away). Access failure (driver only, inside the window, note required) cancels with ACCESS_FAILURE and notifies the host.
- `POST /check-in` requires **authentication** (booking user or charger host) **and** a valid unused token **and** the time window **and** status CONFIRMED. The token is consumed on use.
- Honest limitation: a QR shown on the user's own phone proves little by itself. Real security comes from auth + ownership + time window. In the demo, "Simulate scan" is labelled. V2 adds charger-site QR stickers, scanned by the user at the charger, as weak proof of presence.

---

## 9. Charging cost & time estimator (pure function)

Inputs: batteryCapacityKwh (C), startSocPct (s), targetSocPct (t), chargerPowerKw (Pc), vehicleMaxKw (Pv, optional), chargerType, pricingModel, unitPrice, efficiency η (default 0.90 AC / 0.93 DC), taperEnabled (default true).

```
Effective power      P   = min(Pc, Pv ?? Pc)
Energy into battery  Eb  = C × (t − s) / 100
Energy from grid     Eg  = Eb / η                      (losses: onboard charger, heat)
Time (with taper):   up to 80% SoC at P; above 80% at 0.5 × P   (simplified two-segment model)
   E1 = C × (min(t,80) − s)/100 (if s < 80) ; E2 = C × (t − max(s,80))/100 (if t > 80)
   hours = (E1/η)/P + (E2/η)/(0.5 × P)
Cost:  PER_KWH → Eg × unitPrice        PER_HOUR → bookedHours × unitPrice
```
Validation: 0 ≤ s < t ≤ 100, C ∈ [1, 250], P > 0, η ∈ [0.5, 1].
Output includes all assumptions and a fixed disclaimer: real time varies with the vehicle's charging curve, onboard charger limit, battery temperature, grid voltage and charger behaviour.
Worked example (unit test): 30 kWh, 20%→80%, 7.4 kW charger, car max 7.2 kW, η 0.90, ₹15/kWh → Eb = 18 kWh, Eg = 20.0 kWh, time = 20.0/7.2 = 2.78 h (2 h 47 min), cost = ₹300.
Suggested booking (built in Phase 4): charging time rounded **up** to whole 30-minute slots, kept within the charger's min/max booking length (worked example → 3 h); PER_HOUR cost uses this booked time. Money is returned in paise.

---

## 10. Smart Charger Match Engine (transparent, rule-based)

**Stage 1: hard filters** (excluded chargers are never scored): ACTIVE and not suspended · connector compatible with vehicle · free for the whole requested window (rules, blocks, bookings) · distance ≤ maxDistanceKm · estimated cost ≤ budget (if given) · no open SAFETY report.

**Stage 2: factor scores (each 0–1)**
| Factor | Formula |
|---|---|
| Distance | 1 − d / maxDistanceKm |
| Cost | estimated session cost via the estimator (makes per-hour and per-kWh comparable); min–max normalised across candidates, cheaper = higher; if all equal → 1 |
| Power suitability | min(1, effectivePower / desiredPower), where effectivePower is capped by the vehicle's limit (no reward for power the car can't use). Desired defaults to vehicle max |
| Reliability | score / 100; if insufficient data → neutral prior 0.6 and flagged |
| Availability confidence | HOST_CONFIRMED 1.0 · RECENTLY_USED 0.85 · SCHEDULED_ONLY 0.6 · NOT_RECENTLY_CONFIRMED 0.35 |

**Stage 3: weighted sum** `match = 100 × Σ wᵢ·fᵢ` with weights normalised to sum 1.
| Preset | distance | cost | power | reliability | availability |
|---|---|---|---|---|---|
| BALANCED (default) | 0.25 | 0.25 | 0.15 | 0.20 | 0.15 |
| CHEAPEST | 0.15 | 0.50 | 0.10 | 0.15 | 0.10 |
| FASTEST | 0.15 | 0.10 | 0.50 | 0.15 | 0.10 |
| CLOSEST | 0.50 | 0.15 | 0.10 | 0.15 | 0.10 |
| MOST_RELIABLE | 0.15 | 0.15 | 0.10 | 0.40 | 0.20 |

**Explanation generation:** templates fill in real numbers from the two strongest factors plus any caveats, e.g. *"Ranked #1: 1.8 km away, estimated ₹220 for your session (lowest of 6 options), host confirmed availability 3 h ago. Note: reliability is based on limited data (4 bookings)."* Tie-break: higher reliability sample size, then distance.
Output per charger: matchScore, per-factor score × weight, explanation, caveats. Labelled in UI as **"Ranked by transparent rules. See how this score is calculated"**, never "AI".

---

## 11. Reliability Score (per charger in MVP)

Window: last 180 days. Only **host-attributable** events count against the host (a user's no-show or a user cancellation never lowers the host's score).

**Components**
| Component | Observed value | Weight |
|---|---|---|
| Fulfilment | completed / (completed + hostCancels + 1.5 × hostLateCancels + 2 × accessFailures + 0.5 × expiredRequests) | 0.50 |
| Rating | (Bayesian avg rating − 1) / 4 | 0.30 |
| Fault-free | max(0, 1 − 0.25 × valid fault reports in 90 days) (DISMISSED reports excluded) | 0.20 |

**Shrinkage toward a prior (handles thin data):** for fulfilment, `adj = (n·observed + k·prior) / (n + k)` with n = relevant bookings, k = 5, prior = 0.8. Ratings use a Bayesian average with prior 3.5 and weight 3. Missing components are dropped and weights renormalised.

**Display rules (sample size = completed + host-attributable failures)**
| n | Display |
|---|---|
| 0–2 | No number. Badge "New: not enough data yet" |
| 3–9 | Score shown + "Limited data (n bookings)" |
| ≥ 10 | Score + band: ≥85 Excellent · 70–84 Good · 50–69 Fair · <50 Needs attention |

Always shown with: completed bookings count, sample size, each factor's contribution, and the formula (link "How is this calculated?").
Recomputed on: booking COMPLETED / CANCELLED / EXPIRED / access failure, review created/hidden, report resolved/dismissed. Stored in ChargerMetrics.
Known gaming risk: self-bookings from alternate accounts. Mitigations: reviews only after completed bookings, admin flags, V2 deposits.

---

## 12. Availability Confidence

Never says "online", "live" or "available now". Evaluated in priority order; the first match wins:

| Level | Condition | Label shown |
|---|---|---|
| ISSUE_REPORTED | open CHARGER_FAULT or NOT_ACCESSIBLE report in last 14 days | "Issue reported recently" |
| HOST_CONFIRMED | hostConfirmedAvailableAt within 24 h | "Host confirmed availability 3 h ago" |
| RECENTLY_USED | a COMPLETED booking within 7 days, with no fault report after it | "Used successfully 2 days ago" |
| SCHEDULED_ONLY | listing/rules updated or confirmed within 30 days | "Scheduled availability (not recently confirmed)" |
| NOT_RECENTLY_CONFIRMED | otherwise | "Availability not confirmed in 30+ days" |

Footnote on every charger page: *"EV Share does not connect to this charger. Availability is based on the host's schedule and recent platform activity."*
Hosts get a reminder notification when their listing drops to NOT_RECENTLY_CONFIRMED.

---

## 13. Charging session simulation

- Created only for a CHECKED_IN booking; `mode = SIMULATED` (API rejects HARDWARE today).
- Server-authoritative and deterministic: progress at time *now* = f(startedAt, simulationSpeed, assumedPowerKw, η, capacity, startSoc, target) using the same estimator model (taper above 80%). The client polls `GET /sessions/:id` every 3 s; the server computes, the client only displays.
- Simulated elapsed time = (now − startedAt) × speed, capped at the booking end and at the target SoC. Speeds 1×, 10×, 60× are **demo only**, and the speed is shown on screen.
- Without vehicle details: shows energy and time only (no SoC).
- Stop: user stop, target reached, or booking end → final values frozen into the session; booking → COMPLETED on check-out.
- Final amount: PER_HOUR → booked duration × rate (known upfront); PER_KWH → simulated grid energy × rate. Shown as **"Simulated amount, no payment taken"**.
- Every screen: persistent badge **"SIMULATION: EV Share is not controlling or measuring this charger."**
- `ChargingProvider` interface: `start(params)`, `getProgress(session, now)`, `stop(session, now, reason)`. Future `OcppChargingProvider` would read real meter values.

---

## 14. Security requirements

- **Passwords:** bcryptjs cost 12; minimum 10 characters; block the most common passwords (small list); hashes never returned (explicit Prisma `select`).
- **Tokens:** access JWT 15 min (HS256, secret ≥ 32 bytes from env), claims `{sub, roles}` only; refresh token random 256-bit, stored hashed, rotated on every use, family revoked on reuse; cookie `httpOnly; Secure (prod); SameSite=Lax; Path=/api/v1/auth`.
- **CSRF:** access token sent via header (not cookie) ⇒ normal endpoints are CSRF-safe; the refresh endpoint relies on SameSite plus an `Origin` check.
- **Authorization:** `requireAuth`, `requireRole(...)` middleware + ownership checks in services; roles re-read from DB on refresh (suspension takes effect within 15 min; suspended users are rejected at refresh).
- **Validation:** Zod on every body/query/param; unknown keys stripped; numeric bounds; string length limits.
- **Rate limiting:** express-rate-limit. Auth 5/min per IP+email, geocode 30/min/IP, global 300/15 min/IP.
- **Headers/CORS:** helmet; CORS allowlist from env (`WEB_ORIGIN`), credentials true.
- **Uploads:** MIME sniffing + extension allowlist, 5 MB limit (413), 40-megapixel decode limit, re-encoded to WebP with all metadata (EXIF/GPS, XMP, ICC) removed, randomised filenames, stored outside the code directory (`UPLOAD_DIR`), served with `Content-Type` set, `X-Content-Type-Options: nosniff` and long-term immutable caching.
- **Data exposure:** exact address/access instructions gated (ADR-12); phone numbers never public; errors never leak stack traces or Prisma messages.
- **Injection:** Prisma parameterisation; `$queryRaw` only with tagged templates (never `$queryRawUnsafe`).
- **Audit:** all admin mutations → AdminAuditLog with before/after.
- **Secrets:** `.env` git-ignored; `.env.example` committed; env validated at boot (app refuses to start if invalid).
- **Privacy (India DPDP Act 2023 awareness):** collect the minimum; no ID documents in MVP; account deletion = anonymise personal fields, keep booking records.
- **Payments (V2):** server-side signature verification, webhook verification, idempotency keys, never trust client "success".

---

## 15. Testing strategy

| Layer | Tool | What | When |
|---|---|---|---|
| Unit (domain) | Vitest | estimator, match engine, reliability, availability confidence, slot computation, booking state machine & policy | Written alongside each engine; target ≥ 90% coverage on `packages/shared/domain` |
| Integration (API) | Vitest + Supertest + **real Postgres test DB** (Docker) | auth flows, authorization matrix (who can do what), charger CRUD + ownership, booking creation/validation, **concurrency test (20 parallel requests for one slot → exactly 1 succeeds)**, transitions & sweeper with fake clock, reviews eligibility, sessions, admin + audit log | Every phase from Phase 2 |
| Frontend component | Vitest + React Testing Library | forms (validation messages), route guards, Trust panel labelling, simulation badge presence | Phases 3+ |
| E2E | Playwright | Golden path: host registers → creates & publishes listing → user registers → searches → books → checks in → simulated session → check-out → reviews → host dashboard reflects it. Plus: double-booking UI, cancellation, no-show | Phase 10 (skeleton earlier) |
| Static | tsc --noEmit, ESLint, Prettier | type safety and style | Every commit (CI) |

Why a real DB instead of mocks: the most important guarantee (no double bookings) lives in a Postgres constraint, and a mock can't test it.
Test DB is reset (truncate) between test files; factories create users, chargers and bookings.
Rule: a task is only marked done in TASKS.md after its tests pass and results are recorded.

---

## 16. Development roadmap

Estimates assume ~15–20 h/week of student time and are rough.

| Phase | Content | Exit criteria | Est. |
|---|---|---|---|
| 0 | Planning (this document) | Plan approved | done (approved 2026-12-17) |
| 1 | Foundation: monorepo, TS, lint, Vite+Tailwind+shadcn, design tokens, Express skeleton, env validation, Docker Postgres, Prisma init, health endpoint, error envelope, CI, landing page shell | `npm run dev` runs web+api; `/health` shows db up; CI green | 1 wk |
| 2 | Auth: register/login/refresh/logout/me, roles, guards, profile, vehicles | Auth integration tests pass incl. authorization matrix | 1–1.5 wk |
| 3 | Host & chargers: host profile, CRUD, images, publish rules, approx location | Ownership tests pass; host can publish a listing in UI | 1.5 wk |
| 4 | Discovery + estimator: search API, geocode proxy, map/list UI, filters, detail page, calculator UI | Search by location works with filters; estimator unit tests pass | 1.5 wk |
| 5 | Availability & bookings: rules/blocks, slot computation, booking API with exclusion constraint, state machine, cancel/approve/reject, sweeper, booking event log, basic notifications | Concurrency test passes; all transitions tested with fake clock | 2 wk |
| 6 | Check-in & simulation: QR pass, check-in/out, access-failure report, simulated sessions, summary | Session progress tested; "SIMULATION" badge on all session screens | 1–1.5 wk |
| 7 | Trust data: reviews, host reply, favorites, reports | Review eligibility/duplicate tests pass | 1 wk |
| 8 | Intelligence: ChargerMetrics, reliability, availability confidence, match engine + Trust panel + recommendations UI | Engine unit tests pass; explanations show real numbers | 1.5 wk |
| 9 | Dashboards: host analytics, admin panel, config, audit log | Stats match DB queries in tests; no fake numbers | 1.5 wk |
| 10 | Hardening: E2E suite, security review, accessibility & UI audit, performance | Golden-path E2E green; security checklist done | 1 wk |
| 11 | Deployment: Cloudinary, managed Postgres, API + web hosting, monitoring | Public demo URL with seeded, labelled demo data | 0.5–1 wk |

Change from brief: the estimator moves into Phase 4 (pure and needed early), and reviews/reports (Phase 7) come **before** intelligence (Phase 8), because reliability needs that data.

---

## 17. Risks & realistic limitations

| Risk | Impact | Mitigation |
|---|---|---|
| **Cold start** (no hosts ↔ no users) | Marketplace value near zero in a real launch; scores have no data | Honest "new listing" states; seeded demo data clearly flagged; focus portfolio value on correctness and transparency |
| **No hardware** | Can't verify energy, live status, or that charging happened | Provenance labels everywhere; prefer per-hour pricing; OCPP in future |
| **Legal/regulatory** (resale of electricity, DISCOM tariffs, housing society rules, liability) | Real-world launch risk | Indian MoP guidelines treat EV charging as a service rather than a licensed electricity sale, but tariff category and society rules vary. **Verify current rules before any real launch; not legal advice** |
| **Safety & personal security** (strangers at private homes) | Serious | Host-controlled request mode, verified-host badge, access instructions only after confirmation, safety report category, admin suspension |
| **Home location privacy** | Serious | Approximate public coordinates (ADR-12) |
| **Double booking / race conditions** | Core trust failure | Exclusion constraint + conditional updates + concurrency test |
| **Time zones / DST** | Wrong slots | UTC storage, charger timezone, tests with local-time rules |
| **OSM tile & Nominatim usage policies** | Blocking in production | Server-side geocode cache + rate limit; for production switch tiles to a provider with a free tier (e.g. MapTiler/Stadia) behind a config value |
| **Free hosting sleeps** | Sweeper doesn't run | Lazy evaluation on read (ADR-10) |
| **Ephemeral disks** | Lost images | Cloudinary before deploy (ADR-15) |
| **Score gaming** | Misleading trust signals | Attribution rules, completed-booking-only reviews, admin moderation, deposits in V2 |
| **Scope creep / solo-dev time** | Unfinished project | Strict MVP; V2 list is a parking lot, not a promise |
| **Library version churn** (e.g., Prisma 7 config changes, Tailwind v4, Express 5) | Setup friction | Pin exact versions in Phase 1 after checking official docs; record them here |

---

## 18. UI/UX direction (brief, finalised in Phase 1)
- Feel: calm, precise "EV tech" product. "Blue Current" look (owner-approved 2026-12-21 from a design preview): ice-blue page (#F4F7FC), white cards, navy text (#0B1B33), one confident blue accent (#1D4ED8), amber for caution, red for errors; no glow, no neon, no decorative gradients, no fake terminals: the owner found those "very AI".
- Type: Space Grotesk for headings and big numbers, Inter for UI text, tabular numerals for prices/energy; 4-pt spacing scale; radius 12 px (cards use 16 px).
- Gauges: one shared `Ring` (match score on result cards, battery with the target marked while charging); always paired with the same value in text.
- Signature components: **Trust panel**, **Provenance badge** (Simulated / Estimated / Host-reported / Demo), **Booking status timeline**, **Match explanation card**.
- Every async view has loading, empty and error states; no inert buttons; mobile-first map/list toggle.

## 19. Development commands
Run from the repository root unless noted.

| Command | What it does |
|---|---|
| `npm install` | Install all workspaces (also runs `prisma generate` for the API) |
| `npm run dev` | API on http://localhost:4000 **and** web on http://localhost:5173 (Vite proxies `/api` to the API) |
| `npm run dev -w @ev-share/api` | API only, auto-reload via `node --watch` (reads `apps/api/.env`) |
| `npm run build` | Production build of the web app (`apps/web/dist`) |
| `npm run db:migrate -w @ev-share/api` | Create/apply a migration on the dev DB (`prisma migrate dev`). **Then run `npm run db:generate -w @ev-share/api`**: Prisma 7 no longer regenerates the client automatically |
| `npm run db:generate -w @ev-share/api` | Regenerate the Prisma client (`apps/api/src/generated/prisma`, git-ignored) |
| `npm run db:studio -w @ev-share/api` | Browse the dev DB in Prisma Studio |
| `npm run make-admin -w @ev-share/api -- <email>` | Give an existing account the ADMIN role (uses `DATABASE_URL` in `apps/api/.env`; there is no API for this) |
| `npm test` | All unit + integration tests; API tests migrate and use `evshare_test` automatically |
| `npm run typecheck` · `npm run lint` · `npm run format:check` | Static checks (CI runs all three) |

Local database: PostgreSQL 18 Windows service `postgresql-x64-18` (port 5432). Credentials live only in git-ignored `apps/api/.env`.
Stopping a dev server on Windows: check the ports are really free (`Get-NetTCPConnection -LocalPort 4000,5173 -State Listen`); child `node` processes can outlive the terminal task. `tsx watch` is not used: under `concurrently` it never started the server (Node's `--watch` is used instead).

## 20. Current status
- Phase 0 planning complete and approved (2026-12-17). Online since 2026-12-20. Next: final release (2026-12-21). Later: Playwright golden path in CI, host verification, platform config.
- Completed phases: Phase 1 Foundation (2026-12-17), Phase 2 Authentication (2026-12-18), Phase 3 Host & Charger Management (2026-12-18), Phase 4 Discovery + Estimator (2026-12-18), Phase 5 Availability & Bookings (2026-12-19), Phase 6 Check-in & Charging Simulation (2026-12-19), Phase 6b ChargeMate chat assistant (2026-12-19; the real Gemini model checked live on 2026-12-21), online on Vercel (2026-12-20), Phase 7 Trust data: reviews, favorites, reports (2026-12-21), Phase 8 Intelligence: reliability, availability confidence, best-match ranking with explanations (2026-12-21, ADR-24), Phase 9 Dashboards: host earnings and an admin panel with an audit log (2026-12-21; host verification, a bookings list and platform config wait), Phase 10 essentials: safety checklist, terms and privacy, delete account, "EV feel" animations (2026-12-21; Playwright in CI and a full 360 px audit wait), new "Blue Current" look across the app (2026-12-21, §18); CI green. Repository: https://github.com/krushnataiwade/ev-share (public since 2026-12-21; the history was checked for secrets first: no `.env` file, keys or real passwords).
- Phase 12 field features (2026-12-23): directions to the host's place, society gate pass (ADR-26), Load Guard, meter-photo billing with Gemini vision (ADR-25).
- Known bugs: none open (resolved ones are logged in TASKS.md).
- Development machine (checked 2026-12-17): Windows 11 (build 26300), Node 24.19.0, npm 11.17.0, git 2.54.0, GitHub CLI 2.108.0 (installed 2026-12-17), npm registry reachable. Docker Desktop **could not be installed**: its installer requires the legacy `Microsoft-Windows-Subsystem-Linux` feature, which DISM refuses on this build ("Parent features must be enabled"); WSL 3.0.5 itself is present. PostgreSQL 18.7 is installed natively instead (ADR-20): service `postgresql-x64-18`, port 5432, automatic start; superuser password in git-ignored `apps/api/.env`. Smart App Control turned off 2026-12-17 (verified).
- **Windows Smart App Control blocks unsigned native binaries** (`ERR_DLOPEN_FAILED: An Application Control policy has blocked this file`), e.g. Rolldown (Vite 8 / Vitest 5), Tailwind's oxide engine, esbuild (tsx), Prisma's schema engine. TypeScript and ESLint (pure JS) are unaffected. Owner decided on 2026-12-17 to turn Smart App Control off (Windows Security → App & browser control → Smart App Control settings → Off). Check: `HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy` value `VerifiedAndReputablePolicyState` must be `0`.
