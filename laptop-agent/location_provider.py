"""Location providers. Return a dict or None. Never fabricate coordinates."""
import json
import subprocess
import sys
import urllib.request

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
        return None
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", PS_SCRIPT],
                             capture_output=True, text=True, timeout=20)
        if out.returncode != 0 or not out.stdout.strip():
            return None
        d = json.loads(out.stdout)
        lat, lon = float(d["latitude"]), float(d["longitude"])
        if lat != lat or lon != lon:  # NaN check
            return None
        acc = d.get("accuracy_m")
        return {"latitude": lat, "longitude": lon,
                "accuracy_m": float(acc) if acc not in (None, "NaN") and acc == acc else None,
                "source": "windows-location"}
    except Exception:
        return None


def ip_location():
    """Approximate city-level location from the public IP. NOT GPS. Opt-in via --allow-ip-fallback."""
    try:
        with urllib.request.urlopen("https://ipapi.co/json/", timeout=10) as r:
            d = json.load(r)
        return {"latitude": float(d["latitude"]), "longitude": float(d["longitude"]), "accuracy_m": 5000.0, "source": "ip"}
    except Exception:
        return None


def get_location(allow_ip=False):
    return windows_location() or (ip_location() if allow_ip else None)
