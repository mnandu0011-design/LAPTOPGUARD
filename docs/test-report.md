# LaptopGuard test report (development environment: Linux sandbox, Node 22.24, Python 3.12; database layer: built-in node:sqlite)

## Automated and scripted tests that were run
| Area | Method | Result |
|---|---|---|
| Registration validation, duplicate email, bcrypt hash stored, login, /me | backend API test | PASS |
| Protected routes, invalid token, logout revokes token | backend API test | PASS |
| Device CRUD, duplicate serial, validation | backend API test | PASS |
| Ownership isolation (second account gets 404 on devices, history, agents, sound) | backend API test | PASS |
| Agent consent, location ingest, 0,0 / out-of-range / future / demo-source rejection | backend API test | PASS |
| LIVE vs LAST SEEN labelling, approximate (IP) flag, pause, revoke | backend API test | PASS |
| Lost / recovered workflow, alert on report from lost laptop | backend API test | PASS |
| DEMO laptop labelled and excluded from real stats | backend API test | PASS |
| Sound: AGENT NOT CONNECTED, DEVICE OFFLINE, SENT->ACK->PLAYING->STOPPED, cancel, expiry, no redelivery, cross-account | backend API test | PASS |
| BLE: consent, rotating identifier, invalid + replayed detections, owner-only visibility, no owner leak | backend API test | PASS |
| Hardware tests: validation, owner-only, verdict needs >=5 trials and >=80% | backend API test | PASS |
| Password reset (single use), change password, delete account cascade | backend API test | PASS |
| Dashboard from real DB, unknown route 404, malformed JSON 400 | backend API test | PASS |
| Data persists after server restart | real server run | PASS |
| Real Python agent against real server (pair, heartbeat, poll, ack) | scripted run | PASS |
| Sound with no audio device: agent reports FAILED, never PLAYING | scripted run (found and fixed a bug) | PASS |
| Agent with no location provider sends nothing; device stays NO LOCATION | scripted run | PASS |
| Frontend production build, clean `npm install` | build | PASS |
| All 21 pages render with seeded data, no console errors | jsdom smoke test | PASS |

## NOT tested (need your laptop / browser / phone)
- Visual appearance, layout and mobile responsiveness in a real browser (no browser was available here).
- 3D scenes (need WebGL), map tiles (need internet), animations, reduced-motion behaviour.
- Windows Location Services provider and the real laptop speaker beep (code written, untested on Windows).
- Voice recognition and microphone permission flow.
- Real BLE advertising and detection, Sleep / Hibernate / Shutdown behaviour.
- Performance of 3D on low-end devices.

## Not implemented
- Laptop-side BLE advertising and the Android detector app (server API is ready, see detector-api.md).
- Email delivery (password reset code is printed in the backend console).
- Admin role and abuse reports.
