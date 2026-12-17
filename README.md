# EV Share

**Private EV Charger Sharing & Smart Charging Assistance Platform**

EV Share connects owners of private EV chargers (homes, housing societies, small businesses) with EV drivers who need charging access. Drivers discover, compare, book and check in to chargers. Hosts manage listings, availability and bookings. Designed first for India (INR, Indian connector standards) and adaptable to other regions.

> **Status: Phase 1 (foundation) in progress.** No application code exists yet. Everything below marked _planned_ is a design, not a working feature. See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the full blueprint and [TASKS.md](TASKS.md) for progress.

## Honesty principles

- **No hardware integration.** EV Share does not control or measure chargers. Charging sessions are **simulated** and labelled as such.
- **No live availability.** Availability is based on host schedules and recent platform activity, shown as _Availability Confidence_ levels.
- **No real payments.** Amounts are estimates or simulated; payment test mode is planned for V2.
- **No fake AI.** Recommendations come from a transparent, rule-based weighted ranking with visible explanations.
- **Demo data is flagged** (`isDemo`) and labelled in the UI.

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

## Setup (planned, finalised in Phase 1)

Prerequisites: Node.js 24 LTS, npm 11, Docker Desktop, Git. Exact package versions: [PROJECT_CONTEXT.md §4.4](PROJECT_CONTEXT.md#44-pinned-versions-verified-against-the-npm-registry-and-nodejsorg-on-2026-12-17).

```bash
git clone <repo-url> ev-share && cd ev-share
npm install
cp apps/api/.env.example apps/api/.env      # then fill in values
cp apps/web/.env.example apps/web/.env
docker compose up -d                        # starts PostgreSQL
npm run db:migrate                          # apply Prisma migrations
npm run db:seed                             # optional demo data (flagged as demo)
npm run dev                                 # runs web + api
```

## Environment variables (planned)

| Variable                                      | Where | Purpose                            |
| --------------------------------------------- | ----- | ---------------------------------- |
| `DATABASE_URL`                                | api   | PostgreSQL connection string       |
| `DATABASE_URL_TEST`                           | api   | Separate test database             |
| `JWT_ACCESS_SECRET`                           | api   | ≥ 32 random bytes                  |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL_DAYS` | api   | Token lifetimes (15m / 30)         |
| `WEB_ORIGIN`                                  | api   | CORS allowlist                     |
| `UPLOAD_DIR`                                  | api   | Local image storage (dev)          |
| `GEOCODER_USER_AGENT`                         | api   | Required by Nominatim usage policy |
| `VITE_API_URL`                                | web   | API base URL                       |
| `VITE_MAP_TILE_URL`                           | web   | Map tile server (OSM in dev)       |

Never commit `.env`. Only `.env.example` is committed.

## Testing (planned)

```bash
npm run test           # unit tests (shared domain + web components)
npm run test:api       # API integration tests against a real test Postgres
npm run test:e2e       # Playwright end-to-end
npm run typecheck && npm run lint
```

## Deployment (planned, Phase 11)

Static frontend host + Node API host + managed PostgreSQL + Cloudinary for images. Details are decided in Phase 11.

## Documentation

- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md): vision, architecture, schema, API, algorithms, decisions, status
- [TASKS.md](TASKS.md): phase checklists, bugs, test log, next step
