"""Location providers. Return a dict or None. Never fabricate coordinates."""
import json
import subprocess
import sys
import urllib.request

# Which provider produced the last get_location() result (or why none did). Read by diagnostics.
LAST = {"provider": "none", "detail": "get_location has not run yet"}
_reason = ""


def _why(msg):
    global _reason
    _reason = msg


PS_SCRIPT = r"""
Add-Type -AssemblyName System.Device
$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High)
$null = $w.TryStart($false, [TimeSpan]::FromSeconds(8))
$l = $w.Position.Location
if ($l.IsUnknown) { exit 3 }
@{ latitude = $l.Latitude; longitude = $l.Longitude; accuracy_m = $l.HorizontalAccuracy } | ConvertTo-Json -Compress
"""


def windows_location():
    """Uses Windows Location Services (needs Settings > Privacy > Location turned on)."""
    if sys.platform != "win32":
        _why("Windows Location Services only exist on Windows")
        return None
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT],
                             capture_output=True, text=True, timeout=20)
        if out.returncode != 0 or not out.stdout.strip():
            _why(f"Windows Location Services gave no position (exit {out.returncode}; location privacy off or no fix)")
            return None
        d = json.loads(out.stdout)
        lat, lon = float(d["latitude"]), float(d["longitude"])
        if lat != lat or lon != lon:  # NaN check
            _why("Windows Location Services returned NaN coordinates")
            return None
        acc = d.get("accuracy_m")
        return {"latitude": lat, "longitude": lon,
                "accuracy_m": float(acc) if acc not in (None, "NaN") and acc == acc else None,
                "source": "windows-location"}
    except Exception as e:
        _why(f"Windows location failed: {type(e).__name__}")
        return None


def ip_location():
    """Approximate city-level location from the public IP. NOT GPS. Opt-in via --allow-ip-fallback."""
    try:
        with urllib.request.urlopen("https://ipapi.co/json/", timeout=10) as r:
            d = json.load(r)
        return {"latitude": float(d["latitude"]), "longitude": float(d["longitude"]), "accuracy_m": 5000.0, "source": "ip"}
    except Exception as e:
        _why(f"IP lookup failed: {type(e).__name__}")
        return None


def get_location(allow_ip=False):
    """Return a location dict or None (contract unchanged). Also records LAST for diagnostics."""
    global LAST
    _why("")
    loc = windows_location()
    if loc:
        LAST = {"provider": "windows-location", "detail": "position from Windows Location Services"}
        return loc
    win_reason = _reason
    if not allow_ip:
        LAST = {"provider": "none", "detail": f"{win_reason}; IP fallback not enabled (--allow-ip-fallback)"}
        return None
    _why("")
    loc = ip_location()
    if loc:
        LAST = {"provider": "ip", "detail": f"approximate IP location (~5 km); {win_reason}"}
        return loc
    LAST = {"provider": "none", "detail": f"{win_reason}; {_reason}"}
    return None
