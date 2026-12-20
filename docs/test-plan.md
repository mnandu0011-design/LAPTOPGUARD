# Manual test plan (run in a browser at http://localhost:5173)

| Area | Steps | Expected |
|---|---|---|
| Register/login | Create account, log out, log in | Redirects work; wrong password shows error |
| Protected pages | Log out, open /dashboard | Redirects to /login |
| Devices | Add, edit, duplicate serial, delete | Saved; duplicate rejected; delete asks confirmation |
| Demo | My Devices -> Add DEMO laptop | Marker and badges say DEMO |
| Agent (Windows) | Pair, `agent.py run` | Device shows LIVE with source Windows Location |
| Freshness | Stop agent, wait 5+ min | LAST SEEN then OFFLINE; last location kept |
| Pause/revoke | Pause, then revoke | Agent stops reporting; revoked agent exits |
| Sound | Run agent, Find my laptop | SENT -> ACKNOWLEDGED -> PLAYING (laptop beeps); Stop works; offline shows DEVICE OFFLINE |
| Lost/recovered | Mark lost, send report, mark recovered | Alert created; status updates |
| Voice | Voice Finder, say "Where is my laptop" | Opens Live Tracking; permission denial shows message |
| BLE | Register detector, POST a detection with curl | Appears in history as NEARBY DETECTED |
| Hardware | Add test results | Verdict only after >=5 trials and >=80% |
| Responsive | Resize to 375px / use phone | Drawer menu, no horizontal scroll |
| Console | Open DevTools | No red errors |
