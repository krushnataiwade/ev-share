# Overnight summary (2026-12-23)

**Result: everything passed, then it was pushed to `main` and deployed.**

- Live: https://ev-share-phi.vercel.app
- Commit: `4c33b6f`
- GitHub CI run 51187087968 passed.

## What was done

Four new features (Phase 12):

1. **Directions to the host's place.**
   - Before booking: a listing has "Directions to the area". It uses only the approximate point, so the home stays private.
   - After the booking is confirmed: the booking page has a map of the exact spot. It also has one-tap buttons for **Google Maps** and **Apple Maps** (Apple is shown first on iPhone).
2. **Society gate pass.** On a confirmed booking, the driver and host get a link with a QR code, a "Share on WhatsApp" button and a copy button.
   - The guard opens the link without an account.
   - The page shows a big status: **Valid now / Not yet valid / Expired / Not valid**.
   - It also shows the driver's first name, the vehicle and its number.
   - Vehicles now have an optional **vehicle number** field.
3. **Load Guard** (on the host's charger page).
   - The host enters three things: the sanctioned load from the electricity bill, the home's use in busy hours, and the busy hours.
   - If the charger plus the home would go over the sanctioned load, those hours close for bookings by themselves. This applies to free slots, bookings and ChargeMate.
   - The card explains the sum live as the host types.
4. **Meter-photo billing.** While the driver is checked in, the driver or host takes a photo of the energy meter at the start and at the end.
   - **Gemini reads the number.** A person then confirms or corrects it.
   - The energy used (kWh) and the amount (for per-kWh chargers) come only from confirmed numbers.
   - The app warns about readings that can't be right, such as an end reading below the start.

Also done:

- Deleting an account now clears the host's Load Guard figures.
- The privacy page says what the gate pass shows and that meter photos go to Gemini.
- README, TASKS.md and PROJECT_CONTEXT.md are updated (API list, ADR-25 and ADR-26).

## Checks

| Check                | Result              |
| -------------------- | ------------------- |
| typecheck            | ✅                  |
| lint                 | ✅                  |
| format               | ✅                  |
| shared tests         | ✅ 112/112          |
| api tests            | ✅ 181/181 (13 new) |
| web tests            | ✅ 112/112 (11 new) |
| build                | ✅                  |
| database drift check | ✅ empty            |
| GitHub CI            | ✅                  |

**Live check after deploy:**

- Health check answers OK and the database is up.
- The home page, the privacy page and the `/gate/...` page load.
- A made-up gate pass link answers 404 ("does not exist").
- The new Load Guard and meter routes answer 401 without sign-in.
- A query that reads the new Load Guard columns works in production, so the migrations ran.
- No rollback was needed.

**Real Gemini check:** I ran the meter reader once against the real Gemini model, using the key from the local `.env` (not printed). The test picture was a generated meter display showing `01234.5 kWh`. Gemini answered `1234.5 kWh` with the note "Smart energy meter display showing 1234.5 kWh".

## What failed (and was fixed)

1. A formatting check failed on the privacy page. Prettier fixed the line wrapping.
2. One privacy-page test failed because "Google's Gemini" now appears twice (ChargeMate and meter photos). I made the test **stricter**: it now checks each sentence, plus the gate pass sentence. No test was skipped, deleted or weakened.
3. One booking-page test used a pending booking that still had a gate pass link from the shared test data. The real API never sends a link for a pending booking, so I fixed the test data to match.

## Decisions I made

- **The AI never sets a price on its own.** It only suggests the meter number, and a person must confirm it. Without a Gemini key, the user types the number.
- **The gate pass is a signed link, and nothing extra is stored.**
  - Cancelling the booking makes the same link show "Not valid".
  - It shows only the driver's first name, vehicle, vehicle number, host name and time. No address, phone or email.
  - Admins don't get the link.
- **Load Guard is private.** Only the host and admins see the figures. Busy hours may run past midnight (e.g. 21:30 → 06:00).
- **Meter photos stay with the booking** when someone deletes their account. They are a billing record of a meter, not personal details. Photos are re-saved without GPS or camera details, like all other photos.
- **Per-hour chargers:** the meter shows the energy used, but the amount stays as booked.
- **I did not run `npm audit fix --force`.** The audit warns about `mysql2` (2 high).
  - It came in through other packages before this work, and this change added no packages.
  - The app uses PostgreSQL, not MySQL.
  - A forced upgrade at night could break the build.
- **The production migrations only add things:** new optional columns, a new table and a check. No data was changed or deleted.

## What to check first

1. **On your phone, open a confirmed booking.** Tap "Directions in Google Maps" and make sure it opens navigation to the right gate.
2. **Gate pass:** tap "Share on WhatsApp", then open the link while signed out (for example in a private tab). The status should match the booking time.
3. **Add your Vida's vehicle number** in Account → Vehicles. It then appears on the gate pass.
4. **Load Guard:** on your charger page, enter your sanctioned load and evening busy hours, then check the booking times on the listing.
5. **Meter photo:** during a checked-in booking, photograph your real meter and see what Gemini reads. It read a generated meter picture correctly, but a real photo (glare, angle, a 7-segment display) is the true test. Correct the number if it's wrong; only confirmed numbers count.

Still on your list from before: the phone test with the real Vida charger, and pinning the repositories on your GitHub profile.
