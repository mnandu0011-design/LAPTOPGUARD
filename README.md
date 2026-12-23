# LaptopGuard.

Consent-based laptop tracking and recovery. **Local build**: React + Vite frontend, Node.js + Express API, SQLite database, Python laptop agent.
No GitHub, Supabase, Firebase or paid service is required or connected.

> **Honesty rules built into the product.** A location is shown only if the laptop agent really sent it. Old reports are labelled LAST SEEN, sample data is labelled DEMO, Bluetooth sightings are labelled as the *detector's* position, and Sleep-Mode support is shown only for models with repeatable test results. A laptop that is shut down or out of battery cannot report anything.

## Requirements (Windows)
- **Node.js 22.13 or newer** (https://nodejs.org, choose the LTS). Check with `node -v`. The database uses Node's built-in SQLite, so there is nothing to compile.
- **Python 3.9+** only for the laptop agent (https://python.org). Tick "Add python.exe to PATH".

## Install and run
Open **PowerShell** in the project folder:

```powershell
cd LaptopGuard
npm run install:all
npm run setup
npm run dev
```

- `install:all` installs root, backend and frontend packages.
- `setup` creates `backend\.env` with a random secret.
- `dev` starts the API at http://localhost:4000 and the website at **http://localhost:5173**.

Open http://localhost:5173, create an account and add a laptop.
If you see `Cannot find module 'node:sqlite'`, your Node is too old: install the current LTS.

## Run the laptop agent (on the laptop you want to track)
1. On the website open **My Devices -> your laptop -> Pair laptop agent**, tick consent, copy the token.
2. In a second PowerShell window:
```powershell
cd LaptopGuard\laptop-agent
python agent.py setup --server http://localhost:4000 --token lga_PASTE_TOKEN_HERE
python agent.py run
```
3. The agent reports every 60 s using **Windows Location Services** (turn on *Settings -> Privacy & security -> Location*). If no permitted provider returns a position it sends nothing. Add `--allow-ip-fallback` to allow an approximate, clearly labelled IP location. The agent also polls for **Sound Finder** commands.
4. Stop with `Ctrl+C`. Pause or revoke any time from the website. `python agent.py forget` deletes the saved token.

To test across devices, set `--server http://YOUR_PC_IP:4000` and add that origin to `CORS_ORIGIN`.

## Tests
```powershell
npm test                      # 12 backend API tests (auth, ownership, tracking, sound, BLE, hardware...)
npm run build                 # production build of the frontend (compile check)
```
Manual checklist: `docs/test-plan.md`. Results report: `docs/test-report.md`.

## Folder structure
```
backend/       Express API  (routes -> services -> repositories -> SQLite)
frontend/      React + Vite website (21 pages)
laptop-agent/  Python agent (location + sound)
database/      schema.sql
docs/          test plan, report, detector API, BLE log, Supabase migration notes
```
Data lives in `backend/data/laptopguard.sqlite` and survives restarts. Delete that folder to reset.

## Configuration (`backend/.env`, see `.env.example`)
| Variable | Meaning |
|---|---|
| `JWT_SECRET` | Signs login tokens. Keep private. |
| `LIVE_FRESHNESS_SECONDS` | Report age that still counts as LIVE (default 300) |
| `AGENT_ONLINE_SECONDS` | Agent silence before OFFLINE (default 90) |
| `SOUND_COMMAND_TTL_SECONDS` | Sound command expiry (default 60) |
| `LOCATION_RETENTION_DAYS` | Auto-delete older location reports (default 90) |
| `DEV_SHOW_RESET_TOKEN` | Local dev only: return reset code in API |

Forgot password: no email is sent in the local build. The reset code is printed in the **backend terminal**.

## Security summary
bcrypt password hashes, JWT with server-side logout (token revocation), zod validation, ownership checks on every device route (other users get 404), rate limits, helmet, agent/detector tokens stored only as SHA-256 hashes, consent required to pair, pause and revoke, expiring sound commands with an acknowledgement state machine, rotating BLE identifiers, replay protection. Secrets live only in `backend/.env` (git-ignored).

## Later: GitHub and Supabase
Not done yet, by design. See `docs/supabase-migration.md` for the table mapping and the steps. All SQL lives in `backend/src/repositories`, authentication in `backend/src/services/auth.js`, and every response uses `{ ok, data | error }`.
Before your first commit, check `git status` shows no `.env` or `.sqlite` files.

## Known limits
Shutdown and empty-battery tracking is impossible with software. Sleep/hibernate BLE needs specific hardware and must be tested. The Android detector app is not included (see `docs/detector-api.md`). Maps need internet for OpenStreetMap tiles; the 3D scenes need WebGL and fall back to a static icon.
