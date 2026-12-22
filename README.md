# EV Share

**Private EV Charger Sharing & Smart Charging Assistance Platform**

EV Share connects owners of private EV chargers (homes, housing societies, small businesses) with EV drivers who need charging access. Drivers discover, compare, book and check in to chargers. Hosts manage listings, availability and bookings. Designed first for India (INR, Indian connector standards) and adaptable to other regions.

> **Live: https://ev-share-phi.vercel.app** (installable on phones). **Status: MVP complete (Phases 1–10 essentials and 6b), online since 2026-12-20.** Working today: accounts (register, sign in, sessions that survive a reload, sign out, change password), profile, a vehicle garage, hosting (become a host, add and edit a charger with a map pin, weekly schedule, photos, publish or hide it) and finding chargers (search a place or use your location, filter and sort on a map and list, open a charger's page and estimate the time and cost of a charge) and booking (pick a free time, instant booking or a request the host accepts or declines, cancel, My bookings, the host's booking requests, closed times, in-app notifications; the address is shown only once a booking is confirmed). Check-in and charging also work: the driver shows a QR code (the host scans it with any phone camera) or reads out a 6-digit code, then starts a **simulated** charging session (live battery level, energy and amount, clearly labelled as a simulation), and checks out; "could not get to the charger" cancels and informs the host. Signed-in users can also ask **ChargeMate**, a chat assistant that finds chargers, checks free times and suggests a booking; nothing is booked until they press Confirm. After a completed booking the rider can rate the charger with 1–5 stars and a comment (the host may reply once); ratings show in search and on the charger page. Signed-in users can save chargers and report a problem to the EV Share team. Search can rank by **best match** (distance, cost, power, reliability and availability, with a choice of what to favour); every score shows its reasons and a "How is this calculated?" breakdown. These are fixed rules, not AI. Hosts see their simulated earnings (after commission) by month and by charger. Admins get a panel with platform numbers, problem reports, user and charger suspension and an audit log (make an account admin with `npm run make-admin -w @ev-share/api -- <email>`). Hosts tick a safety checklist before publishing; anyone can delete their account; terms and privacy are linked in the footer. Everything below marked _planned_ is a design, not a working feature. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the full blueprint and [TASKS.md](TASKS.md) for progress.

## Honesty principles

- **No hardware integration.** EV Share does not control or measure chargers. Charging sessions are **simulated** and labelled as such.
- **No live availability.** Availability is based on host schedules and recent platform activity, shown as _Availability Confidence_ levels.
- **No real payments.** Amounts are estimates or simulated; payment test mode is planned for V2.
- **No fake AI.** Recommendations come from a transparent, rule-based weighted ranking with visible explanations.
- **Demo data is flagged** (`isDemo`) and labelled in the UI.
- **Chat messages go to Google.** ChargeMate sends what you type, with your first name and role (never your email, phone or payment details), to the Google Gemini API; on its free tier Google may use them to improve its products, so don't type private details.
- **Meter photos go to Google, and a person has the last word.** Meter-photo billing sends only the photo to Gemini to read the kWh number; the driver or host confirms or corrects it, and only confirmed numbers are used for the energy and amount.

## Features (planned, MVP)

- Charger listings with connectors, power, per-hour or per-kWh pricing, amenities, access/safety instructions, images
- Map + list discovery (Leaflet/OpenStreetMap) with filters and sorting; approximate public location for host privacy
- Booking engine with database-level double-booking prevention and a full lifecycle (pending → confirmed → checked-in → completed, plus cancelled/rejected/expired/no-show)
- No-show handling and cancellation attribution
- Booking-specific QR check-in
- Simulated charging sessions with live progress and summary
- Charging cost & time estimator
- Transparent Reliability Score (sample-size aware)
- Availability Confidence indicators
- Explainable Smart Charger Match (rule-based ranking)
- Reviews (completed bookings only), favorites, reports, in-app notifications
- Host analytics dashboard and admin panel with audit log
- Directions: approximate area before booking, exact spot with one-tap Google Maps / Apple Maps navigation after confirmation
- Society gate pass: a signed link (QR, WhatsApp) the guard opens without an account
- Load Guard: the host's sanctioned load and busy hours close those hours for bookings when the charger would overload the home
- Meter-photo billing: start and end meter photos read by AI, confirmed by a person, billed by real kWh

## Tech stack (planned)

| Layer    | Tech                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Frontend | React, Vite, TypeScript, Tailwind CSS, shadcn/ui, React Router, React Hook Form, Zod, TanStack Query, Zustand, Recharts, Leaflet |
| Backend  | Node.js, Express 5, TypeScript, Zod, JWT, bcryptjs, pino                                                                         |
| Database | PostgreSQL, Prisma (PostGIS in V2)                                                                                               |
| Testing  | Vitest, Supertest, React Testing Library, Playwright                                                                             |
| Tooling  | npm workspaces, Docker Compose (Postgres), GitHub Actions                                                                        |

## Repository layout (planned)

```
apps/web        React frontend
apps/api        Express API + Prisma
packages/shared Zod schemas, types, pure domain logic (estimator, matching, reliability, booking state machine)
e2e/            Playwright tests
```

## Setup

Prerequisites: Node.js 24 LTS, npm 11, PostgreSQL 18 (a local service or any reachable instance), Git. Exact package versions: [PROJECT_CONTEXT.md §4.4](PROJECT_CONTEXT.md#44-pinned-versions-verified-against-the-npm-registry-and-nodejsorg-on-2026-12-17).

```bash
git clone https://github.com/krushnataiwade/ev-share.git && cd ev-share
npm install

# Once: an app role plus dev and test databases (run as the postgres superuser)
psql -U postgres -c "CREATE ROLE evshare LOGIN CREATEDB PASSWORD 'choose-a-password'" \
  -c "CREATE DATABASE evshare OWNER evshare" -c "CREATE DATABASE evshare_test OWNER evshare"

cp apps/api/.env.example apps/api/.env     # put the password into both database URLs and set JWT_ACCESS_SECRET
npm run db:migrate -w @ev-share/api         # apply Prisma migrations to the dev database
npm run db:generate -w @ev-share/api        # regenerate the Prisma client (Prisma 7 does not do it after migrate)
npm run dev                                 # API on :4000, web on http://localhost:5173
```

The web app needs no `.env` in development (Vite proxies `/api` to the API). Demo seed data arrives in a later phase.

## Environment variables

In use now: everything in `apps/api/.env.example` (`NODE_ENV`, `PORT`, `LOG_LEVEL`, the two database URLs, `WEB_ORIGIN`, the token, bcrypt, cookie and rate-limit settings) and `VITE_API_URL` (web). `VITE_MAP_TILE_URL` (web, optional) is in use for the maps, `UPLOAD_DIR` (api, default `uploads`) for charger photos in development, and `GEOCODER_USER_AGENT` / `GEOCODER_URL` (api, optional in development) for place search. `GEMINI_API_KEY` (api, optional) turns ChargeMate on; without it the chat answers "not set up on this server yet". Production must set its own `GEOCODER_USER_AGENT` that identifies the deployment. The API refuses to start with an invalid configuration, and in production it also refuses a bcrypt cost below 12 or disabled rate limiting.

| Variable                                              | Where | Purpose                                                                           |
| ----------------------------------------------------- | ----- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`                                        | api   | PostgreSQL connection string                                                      |
| `DATABASE_URL_TEST`                                   | api   | Separate test database                                                            |
| `JWT_ACCESS_SECRET`                                   | api   | ≥ 32 random bytes                                                                 |
| `ACCESS_TOKEN_TTL_MINUTES` / `REFRESH_TOKEN_TTL_DAYS` | api   | Token lifetimes (15 / 30)                                                         |
| `BCRYPT_COST`                                         | api   | Password hashing work factor (12)                                                 |
| `COOKIE_SAME_SITE`                                    | api   | Refresh-cookie SameSite: `lax`, or `none` when web and API are on different sites |
| `RATE_LIMIT_ENABLED`                                  | api   | `true` by default; tests turn it off                                              |
| `TRUST_PROXY`                                         | api   | Proxy hops to trust for the client address (0 locally, 1 on Vercel)               |
| `BLOB_READ_WRITE_TOKEN`                               | api   | Vercel Blob photo storage; required in production                                 |
| `WEB_ORIGIN`                                          | api   | CORS allowlist                                                                    |
| `UPLOAD_DIR`                                          | api   | Local image storage (dev)                                                         |
| `GEOCODER_USER_AGENT`                                 | api   | Identifies the app to Nominatim (its usage policy requires it)                    |
| `GEOCODER_URL`                                        | api   | Nominatim server (public OpenStreetMap instance by default)                       |
| `GEMINI_API_KEY`                                      | api   | ChargeMate: Google AI Studio key; only in `apps/api/.env`, never committed        |
| `GEMINI_MODEL`                                        | api   | Gemini model id (default `gemini-3.5-flash-lite`)                                 |
| `VITE_API_URL`                                        | web   | API base URL                                                                      |
| `VITE_MAP_TILE_URL`                                   | web   | Map tile server (OSM in dev)                                                      |

Never commit `.env`. Only `.env.example` is committed.

## Testing

```bash
npm test               # all tests: shared unit tests, API integration tests (real test Postgres, auto-migrated), web component tests
npm run typecheck && npm run lint && npm run format:check
```

GitHub Actions runs all of the above plus a production build on every push and pull request to `main`. Playwright end-to-end tests arrive in Phase 10.

## Deployment

One Vercel project (region `sin1`) serves the web app and the API from the same address, so the sign-in cookie is first-party (also on iPhones) and no CORS is needed. `scripts/vercel-build.mjs` builds in Vercel's Build Output format: the web app as static files, the API bundled by esbuild into one function (sharp's native files traced with `@vercel/nft`), and routes (`/api/*` to the function, everything else to the app). Each production build applies database migrations first. Database: Neon PostgreSQL (free plan, Singapore) from the Vercel Marketplace; photos: Vercel Blob. Production settings live in Vercel: `NODE_ENV=production`, `TRUST_PROXY=1`, `WEB_ORIGIN`, `GEOCODER_USER_AGENT` and a random `JWT_ACCESS_SECRET`; `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `BLOB_READ_WRITE_TOKEN` are set by the integrations. Deploy with `npx vercel deploy --prod`. Free plans are for the pilot; a commercial launch needs paid plans.

## Documentation

- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md): vision, architecture, schema, API, algorithms, decisions, status
- [TASKS.md](TASKS.md): phase checklists, bugs, test log, next step
