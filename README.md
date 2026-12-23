# LaptopGuard

Consent-based laptop tracking, verification and recovery. React + Vite website, Node/Express API, SQLite, Python Windows agent, Android detector app (source only).

> **Honesty rules built into the product.** A location is shown only if a laptop agent really sent it. Old reports are LAST SEEN, samples are DEMO, Bluetooth sightings are labelled as the *detector's* position, Bluetooth/Wi-Fi status comes only from real diagnostics or detections (otherwise NOT TESTED), a voice command succeeds only after the laptop acknowledges it, and a laptop is VERIFIED only by a real manufacturer API match or an administrator's documented decision. A shut-down laptop cannot report anything.

## What needs things I could not provide here
| Feature | Needs |
|---|---|
| Real map | Google Cloud project + billing + browser key (`docs/google-maps.md`) |
| Android app | Android Studio / SDK, a phone, an Android Maps key |
| Dell verification | Dell TechDirect API credentials |
| Wi-Fi / Bluetooth / audio / location diagnostics, BLE advertising | a Windows laptop running the agent |
| Voice | Chrome/Edge with a microphone |
| Render | Render account; persistent disk needs a paid plan |
| Supabase | a Supabase project (optional, not wired) |

## Requirements
Node.js **22.13+** (built-in SQLite), Python 3.9+ for the agent.

## Run locally
```powershell
npm run install:all
npm run setup          # creates backend\.env with a random JWT_SECRET
copy frontend\.env.example frontend\.env.local   # then add VITE_GOOGLE_MAPS_API_KEY (optional)
npm run dev            # API :4000, website :5173
```
Admin: register, then `npm run make-admin -- you@example.com`, sign in again. Use a **different** account for the laptop you want reviewed (admins cannot review their own).

## Laptop agent
See `laptop-agent/README.md`. Short version: pair on the device page, then
`python agent.py setup --server http://localhost:4000 --token lga_...` and `python agent.py run` (`diagnose` prints the hardware checks; `--ble-advertise` is experimental).

## Verification in one paragraph
Dell + credentials → official API (MATCH → VERIFIED, mismatch/not found → FAILED, timeout/error/no credentials → UNAVAILABLE). Every other brand → upload invoice + label photo → MANUAL REVIEW → an administrator Approves / Rejects / Requests info, each with a reason (≥10 chars) written to an audit log. Previously rejected serials, reused documents and purchase-before-ship dates are flagged. Each status shows its reason and method.

## Tests
```powershell
npm test            # backend (38) + voice parser (12) + RLS on PGlite (14)
npm run test:agent  # Python agent unit tests (41)
npm run test:e2e    # Playwright browser suite (51); needs Chromium
npm run build
```
Results and what is *not* covered: `docs/test-report.md`. Hardware steps: `docs/manual-hardware-checklist.md`.

## Docs
`docs/audit-report.md` · `docs/debugging-report.md` · `docs/google-maps.md` · `docs/supabase.md` · `docs/deployment.md` · `docs/detector-api.md` · `android/README.md`

## Layout
```
backend/ routes -> services -> repositories -> SQLite     frontend/ React pages + Google Maps component
shared/ status + manufacturer rules                        laptop-agent/ Python agent
android/ Kotlin app (never compiled)                       supabase/ Postgres migration + RLS tests
database/schema.sql  e2e/  docs/  render.yaml  scripts/
```

## Configuration
`backend/.env.example` (server), `frontend/.env.example` (website key), `android/local.properties` (Android key), `.env.example` (overview). **Never commit real keys.** `NODE_ENV=production` refuses a missing/short `JWT_SECRET`.

## Known limits
Shutdown / empty battery cannot be tracked; sleep/hibernate must be tested per model (Sleep Research page). Manufacturer match proves the serial exists, not ownership. Passwords cannot be reset by email (none configured). SQLite = one instance. Android and Windows-specific code are untested on hardware.
