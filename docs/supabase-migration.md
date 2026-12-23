# Future Supabase migration notes (nothing is connected now)

| SQLite table | Supabase table | Notes |
|---|---|---|
| users | `auth.users` | Drop `password_hash`; Supabase Auth stores credentials. IDs are already UUID text. |
| profiles | `public.profiles` (id = auth.users.id) | Same columns. |
| devices, device_agents, location_reports | same names | `TEXT` dates -> `timestamptz`; 0/1 ints -> `boolean`; REAL -> `double precision`. |
| ble_identifiers, detectors, ble_detections | same names | Keep the UNIQUE replay constraint. |
| alerts, notifications, sound_commands, hardware_test_results, audit_logs | same names | |
| revoked_tokens, password_resets | not needed | Supabase Auth handles sessions and reset email. |

Steps: (1) create project and translate `database/schema.sql`; (2) add RLS: `owner_id = auth.uid()` on devices and policies joining through devices for agents/locations/commands; (3) re-implement `backend/src/repositories/index.js` with a Postgres client, keeping method names; (4) replace `services/auth.js` and `requireUser` with Supabase JWT verification; agent and detector tokens stay custom (hashed); (5) keep the service-role key on the server only; (6) migrate data with a one-off export script.
Frontend needs no SQL; only `src/services/api.js` / `AuthContext.jsx` change if sign-in moves to Supabase Auth.

> Superseded by `docs/supabase.md` and `supabase/migrations/`.
