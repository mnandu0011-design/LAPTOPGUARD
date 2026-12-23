# Debugging report

## Found and fixed (all re-tested; see test-report.md)
| # | Problem | Fix |
|---|---|---|
| 1 | Verification could accept a laptop on format alone; only 4 statuses | 6-status state machine; failures/timeouts → UNAVAILABLE; manual-only brands → MANUAL REVIEW; risk flags (rejected before, document reuse, purchase before ship date) block automatic VERIFIED |
| 2 | Old devices table CHECK blocked new statuses | transactional table rebuild in `db/migrate.js`, tested against a real Phase-2 table |
| 3 | Admin could not see evidence / give reasons | new Admin page + `verification.review()` with audit log; admin cannot review own laptop |
| 4 | Voice never sent a command | Voice page sends real commands, success only on SOUND PLAYING/STOPPED |
| 5 | Bluetooth/Wi-Fi shown without hardware evidence | status derived only from agent diagnostics / detections / detector registration, otherwise NOT TESTED |
| 6 | `/api/health` ignored the database | real DB check, 503 if degraded |
| 7 | No `trust proxy` | configurable, 1 in production |
| 8 | Reset code logged in production | suppressed; message no longer claims a terminal code in production |
| 9 | `rateLimit` import mismatch | named import |
| 10 | `/admin` for non-admins had no heading (E2E found) | PageHeader added |
| 11 | Leaflet/OSM | replaced with Google Maps loader + component; Leaflet removed |

## Test-harness issues fixed along the way
Wrong selectors (password hint text, duplicate nav links, "Review" vs "Manual review" tab), shared browser context between admin and user, `window.confirm` needing a dialog handler, wrong laptop selected in the voice test.

## Open issues / limits (not fixed)
* Android app **never compiled**; Gradle wrapper jar missing (`gradle wrapper --gradle-version 8.7`); logout does not revoke the detector server-side; `BLUETOOTH_SCAN` lacks `neverForLocation`.
* Windows agent parsers rely on assumed English output of `netsh`/PnP; `winsdk` BLE advertising untested.
* Backend still SQLite; Supabase migration exists but is unapplied.
* No email provider: password reset unusable in production.
* Serial/model rules in `shared/laptopRules.js` are conventions, not a manufacturer registry; a genuine odd serial can be refused (edit the rules).
* A manufacturer match shows the tag exists, not who owns the laptop.
