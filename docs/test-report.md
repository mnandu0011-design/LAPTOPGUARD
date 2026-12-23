# LaptopGuard test report

Environment: Linux cloud sandbox, Node 22, Python 3.12, headless Chromium (Playwright). **No Windows laptop, Android phone, microphone, Google key or manufacturer credentials were available**, so every hardware item is listed as *pending* in section 3. Nothing below is simulated unless it says so.

Re-run: `npm test` (backend + voice parser + RLS), `npm run test:agent`, `npm run test:e2e`.

## 1. Automated tests passed (last run 2026-12-23)
| Suite | Result | Notes |
|---|---|---|
| Backend API/service tests (`backend`, node:test) | **38 / 38** | auth, ownership (404 for other users), unauthorised requests, device registration, duplicate serial, invalid serial, model/brand mismatch, Dell API test-double: MATCH / MISMATCH / NOT_FOUND / timeout → UNAVAILABLE (never VERIFIED), manual review, admin approve/reject rules, document checks, location ingest, offline/LAST SEEN, diagnostics (Bluetooth/Wi-Fi), BLE detector auth, invalid/replayed detections, sound command flow, dashboard counts, Phase-2 → Phase-3 table migration |
| Voice intent parser (`frontend/tests`) | **12 / 12** | all seven required phrases plus unknown speech |
| Row Level Security (`supabase/tests`, PGlite) | **14 / 14** | **not** run on real Supabase |
| Python agent unit tests | **41 / 41** | parsers fed *sample text*, not real Windows output |
| Browser E2E (Playwright, `e2e/run.mjs`) | **51 / 51** | full list in `docs/e2e-results.json`; includes all 19 routes without console errors, 11 routes without horizontal overflow at 375 px, admin approval with reason, non-admin refused, voice flow, no-key and stubbed Maps |
| Frontend production build | pass | |
| Local production-mode start | pass | health 200, SPA fallback, weak secret refused |

Known simulated parts of the E2E run (labelled in the script): a **stub** of the Google Maps script (records what our code asks it to draw), a **stub** SpeechRecognition, and the laptop agent played by HTTP calls in the voice test.

## 2. Automated tests failed
None in the last run. Failures found earlier during development are in `debugging-report.md`.

## 3. Manual hardware tests
**Completed: none.**
**Pending** (steps in `manual-hardware-checklist.md`): Windows agent on real laptop; Windows Location Services; Wi-Fi/Bluetooth diagnostics output on Windows (parsers assume English `netsh`/PnP output); BLE advertising from Windows (`winsdk`, untested); Android app build and BLE scan; real Google Maps rendering; real microphone/speech engine; sound through real speakers; sleep/hibernate behaviour; real Dell TechDirect response; Render deployment; Supabase project.

## 4. Not covered by any test
Real manufacturer responses for any brand, email delivery (not implemented), horizontal scaling, long-term SQLite growth, Windows non-English locales.
