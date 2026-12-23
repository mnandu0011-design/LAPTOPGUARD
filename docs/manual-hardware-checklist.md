# Manual hardware test checklist
Tick only what you actually observed. Record laptop model, Windows build, adapter, date. Write results on the website's **Sleep Research** page where relevant.

## A. Windows laptop + agent
- [ ] `python agent.py setup ... && python agent.py run` pairs; website shows AGENT CONNECTED.
- [ ] `python agent.py diagnose` prints Bluetooth + Wi-Fi + internet + audio. Compare with Windows Settings. Note any field that is wrong (parsers are untested on real output).
- [ ] Turn Bluetooth off in Windows → dashboard shows DISABLED within a minute. Turn on → ENABLED.
- [ ] Turn Wi-Fi off → status DISCONNECTED/DISABLED; internet false; reconnect → last-internet time updates.
- [ ] Location: Windows Location ON → report source "windows-location" with accuracy; OFF → nothing is sent (or IP only with `--allow-ip-fallback`, labelled approximate).
- [ ] Stop the agent → LIVE → LOCATION UNAVAILABLE/OFFLINE → last known location kept, "sleep status unknown" shown.
## B. Sound Finder / Voice
- [ ] Find my laptop → COMMAND SENT → COMMAND RECEIVED → SOUND PLAYING and you hear it. Stop → SOUND STOPPED.
- [ ] Mute/unplug audio device → FAILED (not PLAYING).
- [ ] Agent closed → DEVICE OFFLINE.
- [ ] Chrome/Edge: allow microphone; say each phrase: "Where is my laptop", "Find my laptop", "Locate my device", "Make my laptop ring", "Stop laptop sound", "Show laptop location", "Check laptop status". Deny the microphone → clear message. Firefox → unsupported message + manual buttons.
## C. Bluetooth detection
- [ ] `python agent.py run --ble-advertise` (needs `pip install winsdk`): does the laptop adapter support advertising?
- [ ] Build the Android app (`android/README.md`), register detector with consent, scan: DETECTION RECEIVED appears with RSSI.
- [ ] Repeat awake / Wi-Fi off / sleep / hibernate / shutdown, ≥5 trials each. Do not generalise between models.
## D. Google Maps (needs your keys + billing)
- [ ] Website: marker at the reported spot, name label, accuracy circle, history line, map-type/zoom controls; detector marker distinct.
- [ ] Android: Maps SDK shows laptops and last locations.
## E. Verification
- [ ] Dell with real TechDirect credentials: genuine tag → VERIFIED; wrong model → FAILED; random tag → FAILED/NOT_FOUND; unplug network → UNAVAILABLE.
- [ ] HP/Lenovo/etc.: upload invoice + label → MANUAL REVIEW → second (admin) account approves with reason.
## F. Deployment
- [ ] Render deploy, `/api/health` 200, login works, data survives a redeploy (persistent disk).
