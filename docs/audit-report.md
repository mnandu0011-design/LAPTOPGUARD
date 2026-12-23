# Stage 1 – Audit of the Phase 2 project (before this upgrade)

Method: read every folder, ran the original `npm test` (25/25 passed), built the frontend, ran the app and probed it.
Items are listed as they were **found**; section 2 of `debugging-report.md` says what was changed and re-tested.

## Working
Auth (bcrypt, JWT, logout revocation), device CRUD with ownership checks, agent pairing and tokens, location ingest and LIVE / LAST SEEN / OFFLINE logic,
sound-command state machine, detector registration and detection ingest with replay protection, notifications, alerts, lost/recovered flow,
hardware-test records, rate limiting, helmet, zod validation, 19 routes rendering.

## Partially working
| Area | Finding |
|---|---|
| Verification | Only Dell had a real API client; everything else stayed PENDING with no document evidence and no admin tool. Four statuses only. |
| Voice | Recognised speech and navigated, but never sent a command to the laptop. |
| Bluetooth | Detections stored, but no status vocabulary, no laptop adapter check; the laptop never advertised. |
| Admin | Basic list only: no evidence, raw response, reasons or audit trail. |
| Python agent | Location + sound only. |

## Missing
Google Maps (OpenStreetMap/Leaflet was used), Android app, Wi-Fi/network diagnostics, Bluetooth hardware status, document upload checks,
verification history, system/API health, Supabase migration + RLS, `render.yaml`, browser E2E tests.

## Bugs / defects
* Devices table CHECK allowed 4 verification states (no MANUAL_REVIEW / REJECTED).
* A registration could be accepted on format alone; no cross-account "previously rejected" memory.
* `/api/health` returned OK without touching the database.
* Express `trust proxy` not set: behind Render every client shared one rate-limit bucket.
* Password-reset code was logged in every environment.
* `rateLimit` default-import mismatch with express-rate-limit v8.

## Security findings
* No production guard for a weak `JWT_SECRET`.
* No CSP suited to a third-party map script.
* Reset codes in logs (above).
* Documents stored without type/structure checks.
Positive: tokens stored hashed, ownership returns 404 for other users, input validated.

## Database
SQLite only; no Supabase config anywhere (only `docs/supabase-migration.md` notes). No RLS exists because no Postgres exists.

## API
Missing: diagnostics ingest/read, admin overview, document upload for verification, voice-sourced sound commands.

## Deployment
No `render.yaml`; SQLite needs a persistent disk; no documented production variables.
