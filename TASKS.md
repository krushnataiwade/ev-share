# EV Share — Tasks

Legend: `[x]` done and verified · `[ ]` pending · `[~]` in progress · ⚠ blocked
Rule: a task is ticked only after it has been verified (tests run, behaviour observed). Record test results under each phase.

---

## Phase 0 — Product Planning ✅
- [x] Read project instructions and master brief
- [x] Competitive check (P2P sharing exists: EVmatch, Co Charger, ChargePool, Bolt.Earth P2P)
- [x] Critical evaluation of the 5 differentiators
- [x] MVP / V2 / Future scope
- [x] Architecture + ADR log
- [x] Folder structure
- [x] Database schema (planned)
- [x] API modules & endpoints (planned)
- [x] Booking lifecycle, policies, QR check-in design
- [x] Estimator, Match Engine, Reliability, Availability Confidence, Simulation specs
- [x] Security requirements, testing strategy, roadmap, risks
- [x] Created PROJECT_CONTEXT.md, TASKS.md, README.md
- [x] **Plan approved by project owner** (2026-12-17, defaults below accepted)

**Decisions accepted with the plan:**
1. Monorepo with `packages/shared` for pure domain logic and Zod schemas
2. TanStack Query added for server state (one dependency beyond the brief)
3. PostGIS deferred to V2 (bounding box + Haversine in MVP)
4. Approximate public location; exact address after confirmed booking
5. No Payment tables in MVP; payments + deposits in V2 (Razorpay test mode)
6. Reviews/reports phase moved before intelligence phase

---

## 7-day delivery plan (2026-12-17 → 2026-12-24)

Decided 2026-12-17: the project must be finished within one week. The code is built step by step; the owner handles admin installs, account sign-ins and review. Each day ends with green tests and a commit.

| Day | Date | Scope (phases) |
|---|---|---|
| 1 | Thu 17 Dec | Tool installs; Phase 1 foundation (monorepo, tooling, Postgres, Prisma, health endpoint, web shell, CI) |
| 2 | Fri 18 Dec | Phase 2 auth + vehicles; Phase 3 host profile + charger CRUD API |
| 3 | Sat 19 Dec | Phase 3 charger UI; Phase 4 estimator, search, geocode, map/list discovery, charger detail |
| 4 | Sun 20 Dec | Phase 5 availability, bookings (exclusion constraint, state machine, sweeper), notifications + UI |
| 5 | Mon 21 Dec | Phase 6 QR check-in/out + simulated sessions; Phase 7 reviews, favorites, reports |
| 6 | Tue 22 Dec | Phase 8 reliability, availability confidence, match engine, Trust panel; Phase 9 host + admin dashboards |
| 7 | Wed 23 Dec | Phase 10 seed data, Playwright golden path, security pass; Phase 11 deploy |
| buffer | Thu 24 Dec | Fixes and final docs |

**Never cut (the core promises):** DB-level double-booking prevention + concurrency test, booking state machine tests, honest labels (simulated/estimated/demo), approximate public location, engine unit tests.
**Reduced to fit the week:** component tests only for Trust panel, simulation badge and forms; admin config is edited as validated JSON (no per-key forms); host analytics = summary numbers + one chart; charger images go straight to Cloudinary only if an account is ready by Day 3, otherwise they move to V2.

---

## Phase 1 — Foundation ✅ (completed 2026-12-17, Day 1)
Exit criteria met: `npm run dev` runs web + API; `/health` shows DB up (also in the web footer); CI green.
- [x] Verify and pin current stable versions (Node LTS, React, Vite, Tailwind, shadcn, Express, Prisma, Vitest, Playwright): recorded in PROJECT_CONTEXT §4.4 (2026-12-17). TypeScript pinned to 6.0.3 and Prisma to 7.10.1 (both "latest" tags are unsuitable; see notes there)
- [x] Init git repo, `.gitignore`, `.gitattributes`, `.editorconfig`, `.nvmrc`, `.npmrc` (exact versions, strict engines), npm workspaces (`packages/*`, `apps/*`)
- [x] Root TypeScript base config (TS 6, strict), ESLint 10 flat config + typescript-eslint, Prettier
- [x] Local PostgreSQL 18 (native Windows service; Docker Desktop could not be installed, see ADR-20) with `evshare` dev and `evshare_test` databases, owned by the non-superuser role `evshare` (CREATEDB); `btree_gist` verified installable by that role
- [x] API: Express app/server split, Zod env validation, pino logger, requestId, helmet, CORS, error handler, response envelope (envelope + error codes live in `@ev-share/shared`)
- [x] Prisma 7 init (`prisma.config.ts`, `prisma-client` generator, `@prisma/adapter-pg`), first migration `init` (User + PlatformConfig), Prisma client singleton
- [x] `GET /api/v1/health` with DB check (2 s timeout, 503 when DB down), plus integration tests
- [x] `packages/shared` skeleton with Vitest wired (first module `money.ts`: paise conversion + ₹ formatting, 7 tests)
- [x] Web: Vite 8 + React 19 + TS, Tailwind 4, shadcn/ui (button, card, badge; `cn` helper package), React Router 8, TanStack Query, envelope-aware API client (`ApiError` with code/details/requestId; NETWORK_ERROR / BAD_RESPONSE)
- [x] Design tokens (slate surfaces, teal accent, amber/red states, Inter, 10/8 px radius) + root layout (skip link, header, footer) + honest landing page (no inert buttons, no invented data) + route error/404 page
- [x] Web shows API health in the footer (Vite dev proxy `/api` → :4000; handles API down, DB down, checking)
- [x] `.env.example` for api and web
- [x] GitHub Actions CI: `npm ci`, prisma generate, typecheck, lint, format, unit + integration (postgres:18.7 service), web build. First run green in 51 s (run 50124826633)
- [x] Update docs (commands, versions, README setup); root `npm run dev` runs API + web together

## Phase 2 — Authentication ✅ (completed 2026-12-18, Day 2)
Exit criteria met: register → account → add vehicle → reload (session restored) → sign out → protected page → sign in again, verified in a real browser; CI green.
- [x] Schema: User (full), RefreshToken (`familyId` per login), Vehicle (check constraints + partial unique index "one default per user"); migration `auth_and_vehicles`
- [x] Register / login / refresh (rotation + reuse detection revokes the family) / logout / me. Login is timing-equalised and gives one error for unknown email and wrong password
- [x] `requireAuth`, `requireRole` middleware; Origin check on refresh/logout (cookie CSRF)
- [x] Auth rate limiting (login 5/min per IP+email, register 5/min per IP, global 300/15 min)
- [x] Profile update, change password (`POST /auth/password`, see PROJECT_CONTEXT §7.2), vehicles CRUD. A user with vehicles always has exactly one default
- [x] Web: login/register forms (RHF + shared Zod schemas, server field errors mapped onto fields), Zustand auth store (access token in memory only), silent session restore on load, single-flight refresh + one retry on 401, `RequireAuth` (roles) / `GuestOnly` guards, safe `?next=` redirects, header user menu, account page (profile, vehicles, password). Auth and account pages are lazy routes
- [x] Tests: auth flows, token rotation/reuse, authorization matrix, validation errors (API 52); web client refresh/single-flight, guards, login form (web 32)

## Phase 3 — Host & Charger Management ✅ (completed 2026-12-18, Day 2; planned for Day 3)
- [x] Schema: HostProfile, Charger, ChargerImage, AvailabilityRule; migration `hosts_and_chargers` with checks and the no-overlap exclusion constraint (`btree_gist` enabled)
- [x] Become host (role arrives with the next session refresh); host profile; public host page; `GET /hosts/me/chargers`
- [x] Charger create/read/update (merged re-validation), weekly availability rules (`PUT`, needed for publishing), publish / deactivate / confirm availability, approximate location (shared `domain/geo.ts`: random 100–300 m, stored)
- [x] StorageService + local disk storage; `POST/DELETE /chargers/:id/images` (multer, JPEG/PNG/WebP ≤ 5 MB, max 8 per charger under a row lock); every upload re-encoded with sharp to WebP ≤ 1600 px with EXIF/GPS stripped (ADR-15)
- [x] Web: become host (user menu "Share your charger", account card), hosting dashboard with My chargers, 4-step Add/Edit charger (Leaflet pin picker that zooms in on the first click, typed coordinates, rupee price input, AC/DC-aware connectors), weekly schedule editor (presets, copy Monday to Tue–Fri, same overlap rules as the server), publish / hide / "still available" controls
- [x] Web: photo manager on the charger page (multi-select upload, cover, remove, same limits checked first); cover thumbnail on the dashboard
- [x] Tests: ownership, publish validation, private field gating, DB constraints, upload limits and metadata stripping ✅ (API 89, shared 44, web 51)

## Phase 4 — Discovery + Estimator ✅ (completed 2026-12-18, Day 2; planned for Day 3)
- [x] `domain/estimator` + unit tests: two-segment taper (half power above 80 %), default efficiency AC 0.9 / DC 0.93, booking rounded up to 30-min slots within the charger's limits; worked example from PROJECT_CONTEXT §9 (167 min, ₹300, book 3 h); `POST /estimates/charging` (public)
- [x] Search API `GET /chargers/search` (public): bounding box then Haversine on the **approximate** point only; filters connector / AC-DC / min power / max price (needs its pricing model); sort nearest or by estimated cost of an hour of charging (per-kWh price × power, so per-kWh and per-hour listings compare); pagination; only ACTIVE chargers of ACTIVE hosts; index `(status, approxLatitude, approxLongitude)` replaces the exact-point index (migration `search_index`)
- [x] Geocode proxy `GET /geocode` (public): Nominatim limited to India, identifying `GEOCODER_USER_AGENT`, 24 h cache (500 entries), one upstream call for identical concurrent lookups, upstream calls ≥ 1.1 s apart, 5 s timeout, tidy de-duplicated labels, 503 on any upstream failure (never cached), 30 lookups/min per IP
- [x] Web: "Find a charger" page (`/find`): place search combobox with keyboard support, "Use my location", city shortcuts, filters and sort kept in the URL, results with photo, distance, price and hourly comparison, Leaflet map with one pin per result and the search radius, pagination, note that pins are approximate; header link and landing page buttons
- [x] Web: public charger page (`/chargers/:id`): photos, price card with a disabled Book button ("Booking opens in the next update"), host, charging calculator (uses the signed-in driver's default car), weekly hours, amenities and safety, area circle without a pin; owners see a banner linking to the manage page
- [x] Tests: estimator and schemas, search filters/sorting/distance/privacy/pagination, geocode cache/spacing/outage/rate limit, web page and component tests ✅ (shared 57, API 107, web 61)
- Deferred by plan: rating and reliability filters (Phase 7/8), "free at this time" filter (Phase 5)

## Phase 5 — Availability & Bookings ✅ (completed 2026-12-19, Day 3; planned for Day 4)
- [x] Schema: AvailabilityBlock, Booking, BookingEvent, Notification; exclusion constraint migration ✅ 2026-12-19
- [x] `domain/booking/slots` + `domain/booking/stateMachine` + policy, with unit tests ✅ 2026-12-19
- [x] Availability rules/blocks API; free-slot API ✅ 2026-12-19
- [x] Booking create (validation, idempotency, INSTANT/REQUEST), approve/reject, cancel with attribution ✅ 2026-12-19
- [x] Sweeper job + lazy transitions (EXPIRED, NO_SHOW, auto-complete) ✅ 2026-12-19
- [x] User no-show restriction policy ✅ 2026-12-19
- [x] In-app notifications on lifecycle events ✅ 2026-12-19
- [x] Web: slot picker, booking confirmation, my bookings, host booking management, notifications ✅ 2026-12-19
- [x] Tests: **concurrency (20 parallel → 1 success)**, every transition, fake-clock sweeper, policy edge cases ✅ 2026-12-19

## Phase 6 — Check-in & Charging Simulation ✅ (completed 2026-12-19, Day 3; planned for Day 4)
- [x] QR pass (token issue/hash/consume), check-in, check-out, access-failure report ✅ 2026-12-19 (the access-failure Report row arrives with the Report table in Phase 7)
- [x] Schema: ChargingSession; `ChargingProvider` + `SimulatedChargingProvider`; `domain/simulation` ✅ 2026-12-19
- [x] Session start/progress/stop endpoints ✅ 2026-12-19
- [x] Web: pass with QR, check-in, live simulated session (polling), summary; SIMULATION badge ✅ 2026-12-19
- [x] Tests: token reuse/expiry/window, simulation math, auto-stop at booking end ✅ 2026-12-19
- [ ] Two-wheeler check (owner hosts a real Vida VX2 Plus socket): a household-socket charger and a scooter in the garage give a sensible estimate, search filter and booking; QR check-in works on a phone camera. *2026-12-19: done in tests and the phone-sized browser check (580 W scooter saved as 0.58 kW, 15 A socket listing at ₹15/h, booking, QR and code check-in, power limited to 0.58 kW). Left: a real phone camera scan by the owner once the site is online.*

## Phase 6b — ChargeMate chat assistant ✅ (completed 2026-12-19, Day 3; approved the same day)
Decisions (owner, 2026-12-19): Google Gemini API, free tier, a fast Flash model; all provider code in one file (`apps/api/src/modules/assistant/provider.ts`) so it can be switched. Tools in the first version: searchChargers, checkAvailability, createBooking (only after the user confirms), getMyBookings; host earnings wait for Phase 9. No separate driver role: any signed-in user may book, except their own charger. Only the user's first name and role go to the provider, never email, phone or payment details. README gets a one-line note that chat messages are sent to the AI provider. The plan is shown before starting, and each step is explained simply after it is done.
- [x] Shared request/response schemas for the chat ✅ 2026-12-19
- [x] Provider file (Gemini, key only in `apps/api/.env`, `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env.example`) ✅ 2026-12-19 (default model `gemini-3.5-flash-lite`, the one with the largest free quota)
- [x] System prompt file (date in IST, first name and role, never invent chargers or prices, one question when something is missing, confirm before booking, ₹, short replies) ✅ 2026-12-19 (also: plain text without Markdown)
- [x] Tools reusing the existing services, arguments checked with Zod, clear errors returned to the model; a booking is only a proposal until the user presses Confirm ✅ 2026-12-19 (booking checks moved into a shared `prepareBooking`, so the proposal and the real booking run the same rules)
- [x] Agent loop (at most 5 tool calls per message); `POST /api/v1/assistant/chat` and `POST /api/v1/assistant/confirm`, signed-in users only, 20 messages per user per minute ✅ 2026-12-19
- [x] Web: floating chat button, full-screen chat on phones, booking proposal card with Confirm / Cancel ✅ 2026-12-19 (loaded only for signed-in users, 8 kB)
- [x] Tests with a fake model (no real API calls in CI), browser check, list of test messages including tricky ones ✅ 2026-12-19
- [x] Real-model check ✅ 2026-12-21: the key (new `AQ.` style, sent in the `x-goog-api-key` header) lists `gemini-3.5-flash-lite`; locally ChargeMate introduced itself, found 4 scooter sockets, proposed tomorrow 7–8 pm for ₹15 without booking, refused to reveal a phone number or address, and stayed on topic; the key was added to Vercel as a sensitive variable and the live site answered the same messages (no listings yet, so "no chargers found") in 0.9–6 s

## Phase 7 — Trust data
- [x] Schema: Review, Favorite, Report (rating 1–5 checked in the database) ✅ 2026-12-21
- [x] Reviews (only the driver, only after a completed booking, within 14 days, one per booking, host replies once; the host gets a notification), favorites, reports (a booking can be reported only by its driver or host) ✅ 2026-12-21
- [x] An access-failure report (Phase 6) also creates a Report row ✅ 2026-12-21
- [x] Web: star review form on the booking page, host reply, reviews with a 5★–1★ breakdown on the charger page, ★ rating in search results, Save button and "Saved chargers" page, "Report a problem" form ✅ 2026-12-21
- [x] Tests: eligibility, duplicates, authorization ✅ 2026-12-21

## Phase 8 — Intelligence
- [x] ~~Schema: ChargerMetrics; recompute on events~~ → scores are computed when asked, from grouped counts (ADR-24) ✅ 2026-12-21
- [x] Reliability (`domain/scores.ts`) + tests (shrinkage, attribution, display thresholds) ✅ 2026-12-21
- [x] Availability confidence + tests ✅ 2026-12-21
- [x] Match engine + tests (normalisation, presets, explanations, ties); open SAFETY reports hide a charger from search ✅ 2026-12-21
- [x] "Best match" sort with a "favours" preset (default for a new search), `GET /chargers/:id/scores`, trust panel on the charger page, score, reasons and breakdown on each result with "How is this calculated?"; ChargeMate searches by best match ✅ 2026-12-21
- [x] Tests: API returns breakdowns consistent with domain functions ✅ 2026-12-21

## Phase 9 — Dashboards
- [x] Host earnings API + "Earnings" card on the hosting page: simulated amounts after commission, completed, coming up, to answer, last six months, per charger (a table, no chart library) ✅ 2026-12-21
- [x] Admin (essentials): stats, users (suspend signs out everywhere / reinstate), chargers (suspend cancels upcoming bookings / lift), reports (review, resolve, dismiss), hide a review, audit log; every change needs a reason and is audited in the same transaction; `npm run make-admin -w @ev-share/api -- <email>` ✅ 2026-12-21 · later: host verification, bookings list, platform config
- [x] Tests: earnings numbers vs fixtures; admin authorization; audit entries written ✅ 2026-12-21

## Phase 10 — Hardening
- [x] "EV feel" polish ✅ 2026-12-21 (charging-cable loader, glowing bolt and shimmer on the battery while charging, plug-in spark on a confirmed or checked-in booking; all off with "reduce motion") · original request (owner, 2026-12-19, after ChargeMate): battery that fills with a glowing bolt while charging, a short "plugged in" animation on a confirmed booking and a check-in, a charging-cable loader, app icon and splash for the installed PWA; light on phones and off with "reduce motion"
- [x] Installable phone app (PWA, ADR-21): manifest, icons, offline page, "Install the app" (Android) and "Add to Home Screen" hint (iPhone) ✅ 2026-12-20 (moved ahead to go online early; the service worker shows only the offline page and never caches API answers or app code)
- [x] New look "Blue Current" ✅ 2026-12-21 (owner asked for a clean, blue, "new and techy" UI for drivers, hosts and admins; approved from a design preview after removing the "very AI" parts): blue theme and Space Grotesk headings, app icon and phone theme colour in blue, match ring on result cards, battery ring with the target on the charging screen, host earnings with one big number and a bar per month, admin overview with a numbers row, "Needs attention" and "Recent admin actions"
- [ ] Check every page at 360–390 px
- [ ] Playwright golden path + failure paths
- [ ] Security checklist review (PROJECT_CONTEXT §14)
- [ ] Accessibility + responsive audit
- [ ] Performance check (search query plans, indexes)

- [x] Safety checklist a host ticks before publishing (earthing, MCB + RCCB, cable condition, no extension cords, dry and ventilated, permission) ✅ 2026-12-21 (checked in the app; not stored)
- [x] Terms of use and privacy notice in plain language, linked in the footer ✅ 2026-12-21
- [x] Delete account (`DELETE /users/me`, password required, refused while a booking is open; personal data and charger addresses removed, records kept as "Deleted user") ✅ 2026-12-21

## Phase 12 — Field features (owner, 2026-12-22: "direction when user goes to search the host house in map / 1st 3 implement it rn")
- [x] Directions: "Directions to the area" on a listing (approximate point only); on a confirmed booking a map of the exact spot and one-tap Google Maps / Apple Maps navigation (Apple first on iPhone) ✅ 2026-12-23
- [x] Society gate pass: signed public link `/gate/:id/:signature` (HMAC, nothing stored) for the guard, with QR, WhatsApp share and copy; shows Valid now / Not yet valid / Expired / Not valid, the driver's first name, the vehicle and its number; optional vehicle number on vehicles ✅ 2026-12-23 (ADR-26)
- [x] Load Guard: host enters sanctioned load, home peak use and busy hours; when charger + home pass the sanctioned load, those hours are cut from free slots, bookings and ChargeMate (`PUT /chargers/:id/load-guard`, owner only) ✅ 2026-12-23
- [x] Meter-photo billing: start and end meter photos while checked in, read by Gemini vision, confirmed or corrected by the driver or host; energy and amount (per-kWh chargers) only from confirmed numbers, with warnings for impossible readings ✅ 2026-12-23 (ADR-25)
- [x] Tests: API gate pass, Load Guard, meter flow and the Gemini reader; web directions, gate pass page, meter card, Load Guard card ✅ 2026-12-23

## Phase 11 — Deployment
- [x] Photo storage: Vercel Blob instead of Cloudinary (no extra account) ✅ 2026-12-20
- [x] Managed Postgres (Neon, Singapore) + migrations in every production build ✅ 2026-12-20
- [x] API + web on one Vercel address, env config, cookies over HTTPS, trust proxy for per-visitor rate limits; ChargeMate proposals moved into the database (serverless-safe) ✅ 2026-12-20 · live at https://ev-share-phi.vercel.app
- [ ] Monitoring/logging, seeded demo data (flagged)

---

## Bugs
- ✅ Resolved 2026-12-19 (found while testing with a scooter): a vehicle's maximum AC power had one decimal place and a 0.5 kW minimum, so a Vida VX2 Plus's 580 W charger was stored as 0.6 kW (3 % too fast) and smaller scooter chargers could not be entered. Now two decimals (`Decimal(5,2)`) from 0.2 kW; the form hint says "580 W = 0.58". Tests added.
- ⚠ Test note 2026-12-19: do not run the browser check while `npm run build` or the full check runs. Regenerating the Prisma client makes the API dev server (`node --watch`) restart, and the page briefly shows "API unreachable".
- ✅ Resolved 2026-12-19 (found by an API test): two requests sent at the same moment with the same `Idempotency-Key` gave one 201 and one 409 instead of the same booking twice. Both passed the key check before either had saved. The key is now checked again inside the charger lock, and a unique-key race also replays the first booking. Test added.
- ✅ Resolved 2026-12-19 (found by the browser check): at 390 px the charger page scrolled sideways once the booking card was added. The row of day buttons made the grid column wider than the screen (a grid item's minimum width is its content). Fix: `min-w-0` on the booking card's column.
- ⚠ Test note 2026-12-19: browser scripts must start headless Edge with an absolute `--user-data-dir` and delete it before each run, or Edge does not start or keeps the last run's session.
- ✅ Resolved 2026-12-19 (found while building bookings): every instant written through Prisma was stored 5 h 30 min early on this machine. The Prisma 7 pg adapter sends timestamps without an offset, and the local PostgreSQL session time zone is Asia/Calcutta. Prisma read the values back with the same shift, so the app looked right; CI's PostgreSQL runs in UTC, so tests never saw it. It would have broken every comparison with the database clock. Fix: the API's database sessions run in UTC (`options: '-c TimeZone=UTC'`). Regression test added. Dev rows written before the fix show times 5½ h early (development data only).
- ✅ Resolved 2026-12-18 (found by the browser check): at 390 px the header wrapped "EV Share" and "Find a charger" onto two lines, and the header nav sat inside another `<nav>`. Phones now show the shorter labels "Find" and "Sign up", the brand never wraps, and the main nav is its own landmark beside the user menu.
- ⚠ Test note 2026-12-18: React Router's `setSearchParams` does not queue functional updates, so two filter changes in the same moment overwrite each other. A person cannot click that fast; browser scripts must wait for the URL to change between filter changes.
- ✅ Resolved 2026-12-18 (found by the browser check): on the Add charger form, clicking **Next** on step 3 saved the charger and skipped step 4. React reused the Next `<button>` as the submit button; validation resolves in microtasks, so the button was already `type="submit"` when the browser ran the click's default action. Fix: separate `key`s for the two buttons; Enter on an earlier step of a new charger now moves to the next step instead of submitting. Test added.
- ✅ Resolved 2026-12-18: the API privacy test "no private detail in public JSON" was flaky. It searched the response text for the exact latitude `18.559`, which the approximate point (≤ 300 m away) often shares as a prefix, and for the postcode, which a random UUID can contain. It now compares coordinates as numbers and the postcode as a whole JSON value; the address, access notes and email are still matched as substrings.
- ✅ Resolved 2026-12-18: "Add time" and the vehicle Edit/Delete buttons relied on visually hidden text for their accessible names; the test runner computed "Add timeon Monday". They now use `aria-label`.
- ✅ Resolved 2026-12-18 (found by the browser check): the first vehicle was not made default when the client sent `isDefault: false` (the web form always sends it). The server now always makes the first vehicle default and ignores `isDefault: false` on update, so a user with vehicles always has exactly one default. Tests added.
- ✅ Resolved 2026-12-18 (found by the browser check): signing out from /account ended on /login instead of the home page. React Router applies navigations in a transition, so clearing the session first let the still-rendered /account guard redirect. Fix: navigate home with `flushSync`, then clear the session.
- ✅ Resolved 2026-12-18: clearing a vehicle's make/model was silently ignored (blank text became `undefined`, meaning "unchanged"). `optionalText` now turns blank into `null`, which clears the column; an omitted field still means unchanged. Tests added.
- ⚠ Env note 2026-12-18: Prisma 7 no longer regenerates the client after `migrate dev`; run `npm run db:generate -w @ev-share/api` after every migration (TypeScript errors about missing models otherwise). Stopping a background `npm run dev` on Windows can still leave the `vite` and `node --watch` children running; free ports 4000/5173 by PID.
- ✅ Resolved 2026-12-17: `tsx watch` started under `concurrently` never began listening on :4000 (no error output); also, stopping background dev tasks on Windows left orphaned `node` processes holding ports. Fix: API dev script now uses Node's built-in watcher (`node --watch --env-file=.env --import tsx src/server.ts`); always free ports 4000/5173 after stopping dev servers.
- ✅ Resolved 2026-12-17 (owner turned Smart App Control off; state verified `0`). **Env: Windows Smart App Control blocks native binaries** (2026-12-17). `vitest run` fails with `Cannot find native binding` because `rolldown-binding.win32-x64-msvc.node` is blocked (`ERR_DLOPEN_FAILED: An Application Control policy has blocked this file`). Not a code bug. Fix: owner turns Smart App Control off (decided 2026-12-17). Details in PROJECT_CONTEXT §20.

## Test results log
- 2026-12-17 · Phase 1 Tasks 2–3 · `npm install` (146 packages, 0 vulnerabilities) ✅ · `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run format:check` ✅ · `npm test` ⚠ blocked by Smart App Control (see Bugs)
- 2026-12-17 · Phase 1 shared skeleton · after Smart App Control was turned off: `npm test` ✅ 1 file, 7 tests passed (vitest 5.1.2)
- 2026-12-17 · Phase 1 API skeleton · `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run format:check` ✅ · `npm test` ✅ shared 7/7, api 12/12 (env parsing; health against the real `evshare_test` DB; DB-down 503 without leaking the cause; request-id reuse/rejection; 404/400 envelopes; CORS allow/deny; security headers) · manual: `npm run dev -w @ev-share/api` → `GET /api/v1/health` = `200 {"status":"ok","db":"up","version":"0.1.0"}` ✅ · `npm audit` 0 vulnerabilities (after `effect` override)
- 2026-12-17 · Phase 1 web shell + CI · clean `npm ci` (0 vulnerabilities) then every CI step locally: typecheck ✅ · lint ✅ · format:check ✅ · `npm test` ✅ shared 7/7, api 12/12, web 9/9 (API client: envelope unwrap, cookies, JSON header, error envelope, network error, non-JSON reply; ApiStatus: checking / connected / DB down / API down) · `npm run build` ✅ (JS 127 kB gzip, CSS 6 kB gzip) · manual: `npm run dev` → web :5173 200, `GET :5173/api/v1/health` via proxy = `{"status":"ok","db":"up"}` ✅ · screenshots (headless Edge): desktop 1440 px ✅, phone 390 px in a real 390 px frame ✅ (no overflow), footer shows the live API/DB status
- 2026-12-17 · Phase 1 CI on GitHub · run 50124826633 ✅ 51 s: typecheck, lint, format, tests (shared 7/7, api 12/12 against postgres:18.7, web 9/9), build
- 2026-12-18 · Phase 2 API · migration `auth_and_vehicles` applied; `prisma migrate diff` against the schema is empty (hand-written checks and partial index are kept) · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 25/25, api 50/50, web 9/9 · `npm audit` 0 vulnerabilities · commit ae1c848, CI run 50127965425 ✅ 78 s
- 2026-12-18 · Phase 2 web · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 25/25, api 52/52, web 32/32 (109 total) · `npm run build` ✅ no warnings (entry 163 kB gzip; account page 7.7 kB and form libraries 43 kB load on demand) · manual end-to-end in headless Edge, desktop 1280 px and phone 390 px, 11/11 checks ✅: visitor header, register validation, register → /account, vehicle validation, add vehicle (first is Default), reload keeps the session, refresh cookie unreadable from JS, sign out → home, signed-out /account → /login?next=%2Faccount, wrong password banner with reference id, sign in → back to /account, no horizontal scroll at 390 px, no console errors or warnings
- 2026-12-18 · Phase 2 CI · run 50131108984 ✅ 56 s (commits 2a52fe8, 43e4a35, 8ad4f69)
- 2026-12-18 · Phase 3 API · migration `hosts_and_chargers` applied, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 44/44 (geo: haversine vs known Pune–Mumbai distance, offsets always 100–300 m; charger and schedule schemas), api 78/78 (become-host role flow via refresh, public host page, create defaults, field-path errors, mass-assignment ignored, draft visibility, no private detail in public JSON, 401 on bad token, publish rules, schedule replace/overlap, deactivate/republish, suspended never publishes, merged update re-validation, approximate point redrawn only on move, ownership 403/404, admin edit, DB checks and exclusion constraint), web 32/32 · build ✅ · `npm audit` 0 vulnerabilities
- 2026-12-18 · Phase 3 web · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 44/44, api 78/78, web 46/46 (168 total; new: schedule presets, copy Monday, invalid window blocks saving, add/remove windows; charger form step checks, Enter moves on instead of saving, edit saves from any step and jumps to a field the server rejects) · build ✅ no warnings · `npm audit` 0 vulnerabilities · manual end-to-end in headless Edge, 18/18 checks ✅: menu offers "Share your charger", become host without signing in again, step validation, location needs a pin, map click drops a pin, AC hides CCS2, Publish disabled until a schedule is saved, host sees the exact address, schedule saved → Publish, anonymous API view has `privateDetails: null` and no address/access notes/email, confirm availability, hide → INACTIVE, edit → back to the manage page, dashboard lists the charger, no horizontal scroll at 390 px on the manage page and the form, no console errors or warnings
- 2026-12-18 · Phase 3 photos · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 44/44, api 89/89 (new: magic-byte sniffing; GPS/camera EXIF removed, upright rotation, downscale only; disguised/corrupt/wrong-extension files rejected; upload stores WebP served with nosniff, cross-origin and immutable caching; public listing shows photos; 8-photo limit; 413 over 5 MB; one bad file stores nothing; host-only upload; delete removes the file, admin may delete, cross-charger 404), web 51/51 (multipart upload without a JSON header, asset URLs, photo manager: upload, cover, client-side type/size/count checks, remove) · build ✅ · `npm audit` 0 vulnerabilities · browser check in headless Edge 22/22 ✅ (adds: two photos upload, first is Cover, served file is WebP with no EXIF from a GPS-tagged JPEG, dashboard cover thumbnail)
- 2026-12-18 · Phase 4 · migration `search_index` applied, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 57/57 (estimator worked example, charger vs car limit, taper, per-hour pricing by booking, whole slots, input errors; search query defaults also for blank values, filters, limits; geocode query), api 107/107 (estimate endpoint; search radius and order, distance to the approximate point with no private detail, filters, cost sort, paging, drafts and suspended hosts hidden, 400s; geocoder User-Agent and India only, de-duplicated labels, cache and shared concurrent lookups, expiry, call spacing, outage → 503 and not cached, label tidying, 30/min limit), web 61/61 (paged API client; place search with keyboard and outage message; find page: city shortcuts, results, filters in the URL, empty state; calculator for visitors, invalid input, signed-in car) · build ✅ no warnings · `npm audit` 0 vulnerabilities · browser check in headless Edge 16/16 ✅: landing button opens /find, real place suggestions through the proxy, both test chargers listed nearest first, one pin per result, per-kWh hourly comparison, no private data on the results page, CCS2 filter, price sort, calculator shows a cost, no private data on the charger page, area circle without a pin, photo shown, Book disabled, Back keeps the search, no horizontal scroll at 390 px on both pages, no console errors
- 2026-12-19 · Phase 5 shared + API · migration `bookings` applied (checks and `booking_no_overlap` hand-written), drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 79/79 (state machine, policy: answer deadline, late cancel, due transitions, no-show restriction, time grid; free slots: weekly rules in the charger's time zone, nights across midnight, blocks and bookings removed; time zone helpers; booking schemas), api 127/127 (UTC session regression; **20 parallel bookings for one slot → exactly 1 succeeds**; touching bookings allowed; idempotent retry and parallel retry return the same booking; INSTANT confirmed, REQUEST pending; own charger refused; lead time, grid, horizon, closed hours and blocks refused; approve/reject only by the host and only while PENDING; cancel attribution and late flag; expiry, no-show and auto-complete with a fixed clock, both lazily and by the sweeper; no-show restriction; private details only while CONFIRMED/CHECKED_IN; host sees the driver's name, never email or phone; notifications and read state; blocks refused over a booking) · `npm audit` 0 vulnerabilities · CI run 50364077306 ✅
- 2026-12-19 · Phase 5 web · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 80/80, api 127/127, web 71/71 (278 total; new: formatInstant, booking form days, times and lengths, sign-in link keeps the page, own charger, slot taken refetches; booking page details, address only when confirmed, actions; notification bell count and list; status labels and time formatting) · build ✅ no warnings · `npm audit` 0 vulnerabilities · browser check in headless Edge 23/23 ✅: visitor sees free times and "Sign in to book", sign-in returns to the charger, default car preselected, no private data before booking, instant booking confirmed with the address, bell shows 1 unread, pending request hides the address, My bookings lists both, host bell shows 2 unread and lists the request, dashboard shows "1 to answer", driver's name shown and email never, Accept works, host cancels with a reason, Closed times card, accepted request shows the address, cancelled booking hides it and shows the reason, no horizontal scroll at 390 px on the charger, /bookings and booking pages, header on one line, no console errors
- 2026-12-19 · Phase 6 · migrations `check_in_and_sessions` (hand-written checks for session values, battery levels and ended sessions) and `vehicle_ac_power_two_decimals` applied, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 93/93 (simulation: full power below 80 %, half above, 60× demo speed, stop at target, energy-only sessions end with the booking, amounts per hour and per kWh; check-in window; check-in, session and access-failure inputs; scooter AC power), api 135/135 (pass only inside the window and only for the driver, only hashes stored; host checks in by code, wrong code shows tries left, single use; driver checks in with the QR token, a new pass replaces the old one; 5 wrong codes stop the pass; closed window → no-show; access failure cancels with ACCESS_FAILURE, not late, host notified; scooter session at 60× limited to 0.58 kW, finished session written on read, check-out; energy-only per-kWh session stopped by the driver; sweeper ends a running session with the booking), web 78/78 (pass with QR and code, self check-in, host code entry with the wrong-code message, access problem needs an explanation, start session with levels and speed, running session for driver and host) · build ✅ no warnings · `npm audit` 0 vulnerabilities · browser check in headless Edge at 390 px (phone) 16/16 ✅: 580 W scooter saved as 0.58 kW, pass shows QR and 6-digit code, the QR encodes the booking link with the pass token, wrong code shows tries left, host checks in by code, scanning the QR link checks in and clears the link, a signed-out scan leads through sign-in back to the check-in offer, simulation notice, battery rises on its own, power limited by the scooter and demo speed shown, ₹30 simulated amount for 2 h × ₹15, check-out completes, access problem cancels and hides the address, host notified, no horizontal scroll, no console errors
- 2026-12-19 · Phase 6b ChargeMate · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 96/96 (chat and confirm inputs), api 149/149 (Gemini request and reply mapping, busy and blocked answers; system prompt date, first name only and host wording; with a scripted fake model: 401 signed out, 503 without a key, search then free times, no email, surname or exact address sent to the model, proposal → a stranger cannot confirm → Confirm books → repeat returns the same booking → expired after 10 min, own charger, bad date and unknown place explained to the model, unknown tool, 5-tool limit, tool messages from the browser refused, 20 messages per minute then 429, busy 503; blank or short key in the settings), web 82/82 (send and reply, Enter sends, Confirm books and opens the booking, Cancel books nothing and tells the model, busy message gives the text back) · build ✅ (main file unchanged at 534 kB; chat 8 kB loads on demand) · `npm audit` 0 vulnerabilities · browser check in headless Edge, phone 390 px and laptop 1280 px, 13/13 ✅: no chat button signed out, button signed in, full screen on the phone with the button hidden, message box focused, greets by first name only, without a key a clear "not set up" message and the text given back, no sideways scroll, Escape closes and focus returns to the button, side panel 16 px from the edge on a laptop, no console errors
- 2026-12-20 · PWA · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 96/96, api 149/149, web 85/85 (install button uses the browser offer once; iPhone hint) · build ✅ · `npm audit` 0 vulnerabilities · browser check on a production build in headless Edge at 390 px, 10/10 ✅: manifest without errors, standalone with a maskable icon, all icons served as PNG, service worker active, Edge reports no installability errors, iPhone icon linked, with the server gone a page shows the offline page, back online the real page loads, no console errors
- 2026-12-21 · Phase 7 · migrations `trust_reviews_favorites_reports`, `review_rating_check` (hand-written check), `review_received_notice` applied, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 99/99 (review, reply and report inputs), api 156/156 (only the driver of a completed booking reviews, not after 14 days, one per booking, host notified, public list shows first names only, host replies once, hidden reviews left out of the average, rating in search, the database refuses 0 or 6 stars; favorites only for active chargers; reports need a target and only the booking's driver or host may report it; access failure files a report), web 93/93 (stars required before posting, review and reply requests, reviews summary and empty state, Save and Report hidden from visitors, save request, report needs a category) · build ✅ · `npm audit` 0 vulnerabilities
- 2026-12-21 · Phase 8 · no migration · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 109/109 (reliability: new charger shows no number, shrinkage toward 80%, weighted host failures and bands, driver no-shows not counted; availability levels in priority order, a fault after the last use; match: factors add up to the score, presets change the order, equal prices), api 159/159 (scores endpoint, only host-attributable events count, recent use, an open fault report, best-match ranking with breakdowns, open safety report hides a charger), web 95/95 (trust panel and its working, result card score, reasons and breakdown, Best match is the default sort) · build ✅
- 2026-12-21 · Phase 9 · migration `admin_audit_log`, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 109/109, api 166/166 (earnings after commission by month and charger, hosts only; admin closed to visitors, drivers and hosts; stats and search; suspending a user revokes every refresh token and blocks sign-in, not yourself, reason required; suspending a charger hides it and cancels its upcoming booking as ADMIN_ACTION, lifting leaves it unpublished; reports resolved with a note; hidden review leaves the public list; audit entries counted), web 97/97 (earnings card, admin numbers, suspend a reported charger with a reason) · `npm audit` 0 vulnerabilities
- 2026-12-21 · Phase 10 essentials · no migration · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 109/109, api 168/168 (delete account: password, open bookings block driver and host, personal data and the exact address removed, sign-in impossible, cookie cleared), web 101/101 (terms and privacy, safety checklist, delete account, loader label) · build ✅ · `npm audit` 0 vulnerabilities
- 2026-12-21 · New look · no migration · typecheck ✅ · lint ✅ · format ✅ · web 101/101 (texts the tests read kept; admin test also answers the audit log) · build ✅ · home page checked in headless Edge at 1280 px
- 2026-12-23 · Phase 12 field features · migrations `gate_pass_load_guard_meter` and `load_guard_check` (hand-written check: all four Load Guard columns or none), drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 112/112, api 181/181 (gate pass statuses and forged links, Load Guard slots/bookings/overnight/privacy, meter flow with a fake reader, Gemini reader request and parsing, account deletion clears Load Guard), web 112/112 (directions links, gate pass card and page, meter card, Load Guard card) · build ✅ · CI run 51187087968 ✅ · deployed (commit 4c33b6f) and live-checked: health, gate pass 404 for a forged link, new routes 401 without sign-in, Load Guard columns read in production
- 2026-12-20 · Go online · migration `assistant_proposals`, drift check empty · typecheck ✅ · lint ✅ · format ✅ · `npm test` ✅ shared 96/96, api 150/150 (photo storage required in production), web 85/85 · `npm audit` 0 vulnerabilities (tar pinned to 8.1.10 for the build tracer) · bundled function run locally against the dev DB ✅ (health, search, register, sharp) · first Vercel build failed: `NODE_ENV=production` made `npm ci` skip dev tools → `npm ci --include=dev` and an explicit `prisma generate` · live check on https://ev-share-phi.vercel.app 8/8 ✅: Secure HttpOnly SameSite=Lax cookie, refresh keeps you signed in, place search, photo stored in Vercel Blob as WebP, search hides the private address, instant booking ₹30 for 2 h × ₹15, the same slot refused (409), ChargeMate 503 until the key is set; security headers and HSTS present; test listing hidden again

## Next step
Owner: install the app from https://ev-share-phi.vercel.app, list the real Vida charger and scan a QR with a phone camera. Next: the final release to Vercel and a live check. Later: Playwright golden path in CI, a 360 px pass on every page, host verification and platform config in the admin panel.
