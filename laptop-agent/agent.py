#!/usr/bin/env python3
"""LaptopGuard agent. Runs only with the owner's explicit consent.

  python agent.py setup --server http://localhost:4000 --token lga_xxx
  python agent.py run [--interval 60] [--allow-ip-fallback]
  python agent.py status
  python agent.py forget          (delete the saved token)

Reports a location only if a permitted provider returns one. It never invents coordinates.
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from api_client import ApiError, Client
from location_provider import get_location
from sound_alert import SoundAlert

VERSION = "1.0.0"
CONFIG_DIR = Path(os.environ.get("APPDATA") or Path.home() / ".config") / "LaptopGuard"
CONFIG_FILE = CONFIG_DIR / "agent.json"


def log(msg): print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)
def now_iso(): return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def load():
    if not CONFIG_FILE.exists():
        sys.exit("Agent is not set up. Run: python agent.py setup --server URL --token TOKEN")
    return json.loads(CONFIG_FILE.read_text())


def cmd_setup(a):
    if not a.token.startswith("lga_"):
        sys.exit("That does not look like an agent token (it should start with lga_).")
    print("LaptopGuard will report this laptop's location to your account while the agent is running.")
    print("You can pause or revoke access at any time on the website.")
    if not a.yes and input("Do you own this laptop and consent? (yes/no): ").strip().lower() != "yes":
        sys.exit("Consent not given. Nothing was saved.")
    try:
        Client(a.server, a.token).heartbeat(VERSION)
    except ApiError as e:
        sys.exit(f"Server rejected the token: {e}")
    except Exception as e:
        sys.exit(f"Cannot reach the server: {e}")
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(json.dumps({"server": a.server, "token": a.token}))
    try: os.chmod(CONFIG_FILE, 0o600)
    except OSError: pass
    print(f"Saved to {CONFIG_FILE}. Now run: python agent.py run")


def cmd_status(_):
    c = load(); print(f"Server: {c['server']}")
    try: Client(c["server"], c["token"]).heartbeat(VERSION); print("Connection: OK, token accepted")
    except ApiError as e: print(f"Token problem: {e}")
    except Exception as e: print(f"Cannot reach server: {e}")


def cmd_forget(_):
    if CONFIG_FILE.exists(): CONFIG_FILE.unlink(); print("Saved token deleted.")


def cmd_run(a):
    c = load(); client = Client(c["server"], c["token"]); sound = SoundAlert()
    log(f"LaptopGuard agent {VERSION} running. Press Ctrl+C to stop.")
    last_report = 0.0; paused_noted = False
    try:
        while True:
            try:
                resp = client.commands()
                for cmd in resp["commands"]:
                    cid, kind = cmd["id"], cmd["command"]
                    try:
                        client.command_status(cid, "received")
                        if kind == "play":
                            if sound.start(): client.command_status(cid, "playing"); log("Sound alert PLAYING (confirmed)")
                            else: client.command_status(cid, "failed", sound.error or "Audio did not start"); log(f"Sound failed: {sound.error}")
                        else:
                            sound.stop(); client.command_status(cid, "stopped"); log("Sound stopped")
                    except ApiError as e: log(f"Command rejected: {e}")
                paused = resp.get("tracking_paused")
                if paused and not paused_noted: log("Tracking is paused by the owner. Not reporting location."); paused_noted = True
                if not paused: paused_noted = False
                if not paused and time.time() - last_report >= a.interval:
                    loc = get_location(a.allow_ip_fallback)
                    if loc:
                        client.send_location(loc, now_iso(), VERSION); log(f"Location sent ({loc['source']}, ±{loc['accuracy_m'] or '?'} m)")
                    else:
                        log("No location available from a permitted provider. Nothing sent.")
                    last_report = time.time()
            except ApiError as e:
                if e.code in ("AGENT_REVOKED", "AGENT_UNAUTHENTICATED"):
                    log(f"Access revoked by owner: {e}. Stopping."); break
                log(f"Server said: {e}")
            except Exception as e:
                log(f"Server unreachable ({e}). Will retry.")
            time.sleep(3)
    except KeyboardInterrupt:
        pass
    finally:
        sound.stop(); log("Agent stopped.")


def main():
    p = argparse.ArgumentParser(description="LaptopGuard agent"); sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("setup"); s.add_argument("--server", default="http://localhost:4000"); s.add_argument("--token", required=True); s.add_argument("--yes", action="store_true", help="skip the consent prompt (you still consent by using it)"); s.set_defaults(fn=cmd_setup)
    r = sub.add_parser("run"); r.add_argument("--interval", type=int, default=60, help="seconds between location reports"); r.add_argument("--allow-ip-fallback", action="store_true", help="allow approximate IP location when no better provider exists"); r.set_defaults(fn=cmd_run)
    sub.add_parser("status").set_defaults(fn=cmd_status); sub.add_parser("forget").set_defaults(fn=cmd_forget)
    a = p.parse_args(); a.fn(a)


if __name__ == "__main__":
    main()
