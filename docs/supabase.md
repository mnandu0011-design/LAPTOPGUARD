# Supabase status and migration

## What I found
No Supabase project, URL or key is configured anywhere in the project. The running system is **SQLite + the Node backend's own JWT auth**. Nothing was "verified against Supabase" because there is nothing to connect to.

## What was added
`supabase/migrations/20261223000000_laptopguard.sql`: PostgreSQL port of every table that matters (including the Phase 3 verification, diagnostics and document tables) with Row Level Security.

| Rule | How |
|---|---|
| Users see only their devices, locations, diagnostics, sound commands, detections, documents | policies via `owns_device()` |
| Admin sees all devices, documents, raw manufacturer checks, audit log; **not** location data | `is_admin()` policies |
| Clients cannot set verification status, `is_admin`, locations, audit rows | column-level grants + no write policies |
| Token hashes (`device_agents`, `detectors`) and `ble_identifiers` unreadable by clients | column grants / no grant |
| Duplicate active serial across accounts | partial unique index |
| Admin decisions need ≥10-char reason, invoice + label on file, not own device; write history + audit atomically | `admin_review_device()` |

## Tests
`npm run test:rls` runs 14 tests on **PGlite** (an in-process PostgreSQL) with `auth.uid()` stubbed. I checked the tests can fail (loosening a policy made two of them fail). This is **not** a test on real Supabase: roles/grants there are similar but you must re-run the checks once on your project.

## What is NOT done
* The backend still uses SQLite (`backend/src/repositories`); switching to Postgres means re-implementing that file with a Postgres client.
* Supabase Auth is not wired. Today's `users` table has password hashes; Supabase would replace it with `auth.users`.
* Document bytes could move to a private Supabase Storage bucket.
* Data migration script.

## Applying it (when you are ready)
1. Create a project, open SQL editor, run the migration (or `supabase db push`).
2. Promote an admin: `update public.profiles set is_admin = true where user_id = '<uuid>';` (service role / SQL editor only).
3. Keep `SUPABASE_SERVICE_ROLE_KEY` only in the backend environment. Never in `frontend/` or any `VITE_*` variable.
