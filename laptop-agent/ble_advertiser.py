"""Optional BLE advertiser for LaptopGuard (Windows, `pip install winsdk`).

UNTESTED on real Windows hardware in the development sandbox. The Android scanner filters
manufacturer data with company id 0xFFFF and a 16-byte payload.

What it does: fetches the rotating 32-hex-char identifier from GET /agent/ble-identifier, advertises
its 16 raw bytes as manufacturer data (company id 0xFFFF) with BluetoothLEAdvertisementPublisher, and
re-advertises when the identifier window (`valid_until`) rolls over.

Honesty: the reported state comes ONLY from the publisher's StatusChanged events
(Started -> STARTED, Stopped -> STOPPED, Aborted -> ABORTED). Calling publisher.start() is never
treated as success; until the Started event arrives the state is NOT_RUNNING.
If winsdk is missing or the OS is not Windows the state is UNSUPPORTED with the reason.
A 403 BLE_DISABLED from the server (owner has not enabled discovery) gives NOT_RUNNING.
"""
import re
import sys
import threading
from datetime import datetime, timezone

from api_client import ApiError

COMPANY_ID = 0xFFFF
RETRY_SECONDS = 60       # after BLE_DISABLED or a fetch error
MAX_WAIT_SECONDS = 30    # loop wake-up so stop() is responsive
_HEX32 = re.compile(r"^[0-9a-fA-F]{32}$")


def parse_identifier(data):
    """Validate the /agent/ble-identifier response. Returns (16 raw bytes, valid_until datetime|None).
    Accepts the identifier under "identifier" / "ble_identifier" / "id". Raises ValueError if not 32 hex chars."""
    ident = None
    for k in ("identifier", "ble_identifier", "id"):
        if isinstance(data, dict) and data.get(k):
            ident = data[k]; break
    if not isinstance(ident, str) or not _HEX32.match(ident):
        raise ValueError("server did not return a 32-hex-char identifier")
    until = None
    vu = data.get("valid_until")
    if vu:
        try:
            until = datetime.fromisoformat(str(vu).replace("Z", "+00:00"))
            if until.tzinfo is None:
                until = until.replace(tzinfo=timezone.utc)
        except ValueError:
            until = None
    return bytes.fromhex(ident), until


def map_status(status_name, error_name=None):
    """Map a BluetoothLEAdvertisementPublisherStatus name to (state, detail) or None for transitional states."""
    n = (status_name or "").upper()
    if n == "STARTED": return "STARTED", "publisher reported Started"
    if n == "STOPPED": return "STOPPED", "publisher reported Stopped"
    if n == "ABORTED": return "ABORTED", f"publisher reported Aborted ({error_name or 'unknown error'})"
    return None


def _load_winsdk():
    """Returns (modules dict, None) or (None, reason)."""
    if sys.platform != "win32":
        return None, f"BLE advertising via winsdk needs Windows (this is {sys.platform})"
    try:
        from winsdk.windows.devices.bluetooth.advertisement import (
            BluetoothLEAdvertisementPublisher, BluetoothLEManufacturerData)
        from winsdk.windows.storage.streams import DataWriter
        return {"Publisher": BluetoothLEAdvertisementPublisher, "ManufacturerData": BluetoothLEManufacturerData,
                "DataWriter": DataWriter}, None
    except Exception as e:
        return None, f"winsdk not available ({type(e).__name__}: {e}). Install with: pip install winsdk"


class BleAdvertiser:
    def __init__(self, client, log=print, winsdk_loader=_load_winsdk):
        self.client, self.log = client, log
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        self._pub = None
        self._sdk = None
        self._state, self._detail = "NOT_RUNNING", "not started"
        self._winsdk_loader = winsdk_loader

    def status(self):
        with self._lock:
            return {"state": self._state, "detail": self._detail}

    def _set(self, state, detail):
        with self._lock:
            self._state, self._detail = state, detail

    def start(self):
        self._sdk, reason = self._winsdk_loader()
        if self._sdk is None:
            self._set("UNSUPPORTED", reason); self.log(f"BLE advertising unsupported: {reason}")
            return False
        self._set("NOT_RUNNING", "waiting for first identifier from server")
        self._thread = threading.Thread(target=self._loop, daemon=True); self._thread.start()
        return True

    def stop(self):
        self._stop.set()
        self._stop_publisher()
        if self._thread:
            self._thread.join(timeout=4)

    # ---- internals
    def _stop_publisher(self):
        pub, self._pub = self._pub, None
        if pub is not None:
            try: pub.stop()
            except Exception: pass

    def _on_status(self, pub_ref):
        def handler(sender, args):
            if sender is not None and pub_ref and sender is not pub_ref[0]:
                return  # event from an old, rotated-out publisher
            name = getattr(args.status, "name", str(args.status))
            err = getattr(args, "error", None)
            mapped = map_status(name, getattr(err, "name", str(err)) if err is not None else None)
            if mapped:
                self._set(*mapped); self.log(f"BLE publisher: {mapped[0]}")
        return handler

    def _advertise(self, raw16):
        """Create+start a publisher. State stays NOT_RUNNING until the Started event."""
        self._stop_publisher()
        sdk = self._sdk
        pub = sdk["Publisher"]()
        md = sdk["ManufacturerData"]()
        md.company_id = COMPANY_ID
        w = sdk["DataWriter"](); w.write_bytes(list(raw16)); md.data = w.detach_buffer()
        pub.advertisement.manufacturer_data.append(md)
        ref = [pub]
        pub.add_status_changed(self._on_status(ref))
        self._pub = pub
        self._set("NOT_RUNNING", "start requested, waiting for publisher Started event")
        pub.start()

    def _loop(self):
        current, until = None, None
        while not self._stop.is_set():
            wait = MAX_WAIT_SECONDS
            now = datetime.now(timezone.utc)
            if current is None or (until is not None and now >= until):
                try:
                    raw, new_until = parse_identifier(self.client.ble_identifier())
                    if raw != current:
                        self._advertise(raw); self.log("BLE identifier rotated; advertising updated")
                    current, until = raw, new_until
                except ApiError as e:
                    self._stop_publisher(); current = None
                    if e.status == 403 and e.code == "BLE_DISABLED":
                        self._set("NOT_RUNNING", "BLE_DISABLED: owner has not enabled BLE discovery")
                    else:
                        self._set("NOT_RUNNING", f"identifier request rejected: {e.code}: {e}"[:200])
                    wait = RETRY_SECONDS
                except Exception as e:
                    self._stop_publisher(); current = None
                    self._set("NOT_RUNNING", f"could not obtain identifier: {type(e).__name__}: {e}"[:200]); wait = RETRY_SECONDS
            if until is not None:
                wait = min(wait, max(1.0, (until - datetime.now(timezone.utc)).total_seconds()))
            self._stop.wait(wait)
