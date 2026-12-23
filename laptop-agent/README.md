# LaptopGuard laptop agent

Python 3.9+, standard library only (BLE advertising optionally needs `pip install winsdk`, Windows only).
The agent runs only with the owner's consent, never invents coordinates, and **never reports a hardware
check as successful when it could not run it**: unreadable state is `UNKNOWN` / `AVAILABLE` / `null`, with a reason.

## Commands

| Command | What it does |
|---|---|
| `python agent.py setup --server URL --token lga_xxx` | Consent prompt, validates the token, saves `agent.json` |
| `python agent.py run [--interval 60] [--allow-ip-fallback] [--diag-interval 120] [--ble-advertise]` | Main loop: commands, location, diagnostics, optional BLE |
| `python agent.py diagnose` | Prints the diagnostics JSON. No server needed (if a saved config exists its server is used for the reachability check) |
| `python agent.py status` / `forget` | Check the token / delete it |

Diagnostics are sent to `POST /agent/diagnostics` on startup, every `--diag-interval` seconds, and immediately
when the Wi-Fi state or SSID hash changes (Wi-Fi is polled every 15 s for this).
Config and `state.json` live in `%APPDATA%\LaptopGuard` (Windows) or `~/.config/LaptopGuard`.

## What each diagnostic really checks

**Bluetooth** `state`: ENABLED / DISABLED / NOT_SUPPORTED / PERMISSION_DENIED / AVAILABLE / UNKNOWN
- Windows: `Get-PnpDevice -Class Bluetooth` (only real radios count: enumerators, protocol drivers and paired devices are ignored) plus `Get-Service bthserv`.
  Adapter status OK + service Running = ENABLED; adapter not OK or service not running = DISABLED; no adapter = NOT_SUPPORTED; access error = PERMISSION_DENIED; service unreadable = AVAILABLE.
  **Limitation:** this detects a disabled adapter or stopped service, *not necessarily* the Settings "Bluetooth Off" radio toggle, and `bthserv` is a trigger-start service that can be stopped while Bluetooth is fine. Check both in the manual tests below.
- Linux: `rfkill list bluetooth` (blocked = DISABLED) and `bluetoothctl show` (`Powered: yes/no`). Adapter present but power unreadable = AVAILABLE. If neither tool exists, `/sys/class/bluetooth/hci*` decides between AVAILABLE and NOT_SUPPORTED; if even sysfs is unreadable, UNKNOWN.

**Wi-Fi** `adapter`: PRESENT / ABSENT / UNKNOWN, `state`: CONNECTED / DISCONNECTED / DISABLED / UNKNOWN
- Windows: `netsh wlan show interfaces`. English output only; other languages, a stopped WLAN service, or empty output give UNKNOWN. "Software/Hardware Off" = DISABLED.
- Linux: `nmcli -t -f DEVICE,TYPE,STATE dev`, falling back to `/sys/class/net/*/wireless` + `operstate`.

**Network** `internet`, `server_reachable`: real HTTPS GET of `https://www.gstatic.com/generate_204` (must return exactly 204, so captive portals count as offline) and `GET {server}/api/health` (2xx), 5 s timeout each. Any failure is `false`.

**Audio** `available`: `true` / `false` / `null` (unknown). Windows: `Get-CimInstance Win32_SoundDevice` (Status OK). Linux: `pactl list short sinks` and `aplay -l`.
Before a sound alert the agent checks this: `false` reports the command as `failed` with the reason; `null` still tries to play and reports what really happens.
A present device does not prove speakers are unmuted or plugged in.

**Location note**: which provider `get_location` actually used last time (`windows-location`, `ip`, `none`) and why. No coordinates.

**Also sent**: `network_changed`, `connection_failures` (consecutive failed server calls since last success), `last_internet_ok_at`, `ble_advertising`.

## Privacy

- The plain Wi-Fi SSID is never sent or stored; only `sha256(SSID)` is, so the server can see a *change* but not the name.
- No coordinates in diagnostics. Location is still sent only via the consent-based location flow.
- `state.json` holds only `connection_failures` and `last_internet_ok_at`.

## BLE advertising (optional, `--ble-advertise`)

`pip install winsdk` on Windows. Fetches the rotating 32-hex identifier from `GET /agent/ble-identifier`, advertises its 16 raw bytes as manufacturer data with company id `0xFFFF`, and rotates when `valid_until` passes.
The reported state comes only from the publisher's status events (Started/Stopped/Aborted); until `Started` arrives it is `NOT_RUNNING`. Without winsdk or off Windows: `UNSUPPORTED` with the reason. Server `403 BLE_DISABLED` (owner has not enabled discovery): `NOT_RUNNING`.
**UNTESTED on real Windows hardware.** The Android scanner filters company id `0xFFFF` with a 16-byte payload.

## Tests

```
python3 -m unittest discover -s tests        # also works with python3 -I
```
Uses recorded command outputs (netsh, Get-PnpDevice, rfkill, bluetoothctl, nmcli) and a fake winsdk. This proves the parsers and the honesty rules, **not** that the commands behave identically on real Windows laptops.

## MANUAL HARDWARE TEST (real Windows laptop, not yet done)

Run `python agent.py diagnose` after each step and compare with reality.
1. Bluetooth on -> expect ENABLED. Turn it off in Settings -> note whether state changes (expected limitation, see above). Disable the adapter in Device Manager -> DISABLED. Stop `bthserv` (admin) -> DISABLED.
2. Laptop without Bluetooth (or adapter uninstalled) -> NOT_SUPPORTED.
3. Wi-Fi connected -> CONNECTED + `ssid_hash` equal to `sha256` of your SSID; disconnect -> DISCONNECTED, `network_changed` true and a diagnostics post arrives within ~15 s; airplane mode / Wi-Fi off -> DISABLED; switch to another network -> hash changes.
4. Unplug Ethernet/Wi-Fi: `internet` and `server_reachable` false, `connection_failures` grows, `last_internet_ok_at` stops advancing. Stop the server only: `internet` true, `server_reachable` false.
5. Sound: with working speakers, a play command -> `playing` and audible. Mute and unplug speakers: note what Windows reports (device usually still OK, so the alert plays silently; this is a known limit). Disable the audio device in Device Manager -> `available: false` and the command is `failed`.
6. BLE: `pip install winsdk`, enable discovery as the owner, run with `--ble-advertise`; log shows `BLE publisher: STARTED`. In nRF Connect (phone) scan: manufacturer data, company `0xFFFF`, 16 bytes equal to the server identifier. After `valid_until` the bytes change. Disable discovery on the website -> state NOT_RUNNING / BLE_DISABLED. Try a PC with Bluetooth off to see ABORTED.
7. Location privacy off in Windows -> location note shows `none` with the reason.
