"""Hardware / network diagnostics for the LaptopGuard agent (stdlib only).

Honesty rule: a check that cannot run is reported as UNKNOWN / NOT_TESTED (or None / False for
booleans) together with the reason. Nothing here ever assumes success.

The parse_* / combine_* functions are pure (raw command output in, dict out) so they can be unit
tested without the hardware. The collect_* functions run the real commands.
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CONFIG_DIR = Path(os.environ.get("APPDATA") or Path.home() / ".config") / "LaptopGuard"
STATE_FILE = CONFIG_DIR / "state.json"
INTERNET_URL = "https://www.gstatic.com/generate_204"
HTTP_TIMEOUT = 5
CMD_TIMEOUT = 15

IS_WINDOWS = sys.platform == "win32"


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def hash_ssid(ssid):
    """sha256 hex of the SSID. The plain SSID is never sent anywhere."""
    if not ssid:
        return None
    return hashlib.sha256(ssid.encode("utf-8")).hexdigest()


# --------------------------------------------------------------------------- command running
def _run(args, timeout=CMD_TIMEOUT):
    """Run a command. Returns {"rc", "out", "err", "missing", "timeout"}. Never raises."""
    if shutil.which(args[0]) is None:
        return {"rc": None, "out": "", "err": f"{args[0]} not found", "missing": True, "timeout": False}
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=timeout,
                           encoding="utf-8", errors="replace")
        return {"rc": p.returncode, "out": p.stdout or "", "err": p.stderr or "", "missing": False, "timeout": False}
    except subprocess.TimeoutExpired:
        return {"rc": None, "out": "", "err": f"{args[0]} timed out", "missing": False, "timeout": True}
    except Exception as e:
        return {"rc": None, "out": "", "err": str(e), "missing": False, "timeout": False}


def _ps(script):
    return _run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script])


_DENIED_RE = re.compile(r"access is denied|unauthorizedaccess|permissiondenied|not authorized|permission denied|operation not permitted", re.I)


def _is_denied(*texts):
    return any(_DENIED_RE.search(t or "") for t in texts)


# --------------------------------------------------------------------------- Bluetooth
BT_PS = ("Get-PnpDevice -Class Bluetooth | ForEach-Object "
         "{ '{0}|{1}|{2}' -f $_.Status,$_.FriendlyName,$_.InstanceId }")
BT_SVC_PS = "(Get-Service bthserv).Status"

_PNP_STATUSES = ("OK", "Error", "Degraded", "Unknown", "Disabled")
_TABLE_ROW = re.compile(r"^(OK|Error|Degraded|Unknown|Disabled)\s+(\S+)\s+(.*?)\s*$", re.I)
# Class Bluetooth also holds enumerators, protocol drivers and every paired device. Only radios count.
_NOT_ADAPTER_NAME = re.compile(r"enumerator|rfcomm|protocol|avrcp|transport|service discovery|\bgatt\b|device identification|a2dp|handsfree|hands-free", re.I)


def parse_pnp_bluetooth(stdout, stderr=""):
    """Parse `Get-PnpDevice -Class Bluetooth` output.

    Preferred line format (BT_PS): `Status|FriendlyName|InstanceId`. The default table format
    (`Status Class FriendlyName InstanceId`) is accepted too.
    Returns {"error": None|"PERMISSION_DENIED"|"FAILED", "devices": [{"status","name","instance_id","is_adapter"}], "message": str}
    """
    devices = []
    for raw in (stdout or "").splitlines():
        line = raw.strip()
        if not line or line.lower().startswith(("status", "---")):
            continue
        if "|" in line:
            parts = [x.strip() for x in line.split("|", 2)] + ["", ""]
            status, name, iid = parts[0], parts[1], parts[2]
        else:
            m = _TABLE_ROW.match(line)
            if not m:
                continue
            status, name, iid = m.group(1), m.group(3), ""
        if status.lower() not in [s.lower() for s in _PNP_STATUSES]:
            continue
        status = next(s for s in _PNP_STATUSES if s.lower() == status.lower())
        devices.append({"status": status, "name": name, "instance_id": iid, "is_adapter": _is_adapter(name, iid)})
    if devices:
        return {"error": None, "devices": devices, "message": ""}
    err = (stderr or "").strip()
    if _is_denied(stdout, err):
        return {"error": "PERMISSION_DENIED", "devices": [], "message": err[:200] or "access denied"}
    if re.search(r"no matching", err, re.I):          # Get-PnpDevice: nothing in this class
        return {"error": None, "devices": [], "message": "no Bluetooth class devices"}
    if err:
        return {"error": "FAILED", "devices": [], "message": err[:200]}
    return {"error": None, "devices": [], "message": "no Bluetooth class devices"}


def _is_adapter(name, instance_id):
    iid = (instance_id or "").upper()
    if iid:  # radios sit on USB/PCI/ACPI/SD buses; paired devices are BTHENUM/BTHLE/BTH\
        if iid.startswith(("BTHENUM", "BTHLE", "BTH\\", "BTHPORT", "SWD\\", "ROOT\\")):
            return False
        if iid.startswith(("USB\\", "PCI\\", "ACPI\\", "SDIO\\", "UART\\", "HID\\")):
            return not _NOT_ADAPTER_NAME.search(name or "")
    return not _NOT_ADAPTER_NAME.search(name or "") and bool(name)


def parse_service_status(stdout, stderr=""):
    """Parse `(Get-Service bthserv).Status`. Returns "Running"/"Stopped"/... or None if unreadable."""
    for line in (stdout or "").splitlines():
        s = line.strip()
        if s:
            return s if re.fullmatch(r"[A-Za-z]+", s) else None
    return None


def combine_windows_bluetooth(pnp, service_status, service_error=""):
    adapters = [d for d in pnp["devices"] if d["is_adapter"]]
    method = "powershell Get-PnpDevice -Class Bluetooth + Get-Service bthserv"
    if pnp["error"] == "PERMISSION_DENIED" or _is_denied(service_error):
        return _bt("PERMISSION_DENIED", None, "access denied while querying Bluetooth", method)
    if pnp["error"] == "FAILED":
        return _bt("UNKNOWN", None, f"Get-PnpDevice failed: {pnp['message']}", method)
    if not adapters:
        return _bt("NOT_SUPPORTED", None, "no Bluetooth adapter found (only enumerator/protocol entries or nothing)", method)
    good = [a for a in adapters if a["status"] == "OK"]
    if not good:
        a = adapters[0]
        return _bt("DISABLED", a["name"], f"adapter present but status is {a['status']}", method)
    a = good[0]
    if service_status is None:
        return _bt("AVAILABLE", a["name"], "adapter status OK; bthserv state could not be read", method)
    if service_status.lower() == "running":
        return _bt("ENABLED", a["name"], "adapter status OK and bthserv Running", method)
    return _bt("DISABLED", a["name"], f"adapter status OK but bthserv is {service_status}", method)


def _bt(state, name, detail, method):
    return {"state": state, "adapter_name": name, "detail": detail, "method": method}


def parse_rfkill(text):
    """Parse `rfkill list bluetooth`. Returns {"present": bool, "adapter": str|None, "soft": bool|None, "hard": bool|None}."""
    present, name, soft, hard = False, None, None, None
    for line in (text or "").splitlines():
        m = re.match(r"^\s*\d+:\s*([^:]+):\s*(.*)$", line)
        if m and "bluetooth" in m.group(2).lower():
            if present:
                break                       # first adapter only
            present, name = True, m.group(1).strip()
            continue
        if present:
            m = re.match(r"^\s*(Soft|Hard) blocked:\s*(yes|no)", line, re.I)
            if m:
                val = m.group(2).lower() == "yes"
                if m.group(1).lower() == "soft": soft = val
                else: hard = val
    return {"present": present, "adapter": name, "soft": soft, "hard": hard}


def parse_bluetoothctl_show(text):
    """Parse `bluetoothctl show`. Returns {"present": bool, "powered": bool|None, "name": str|None}."""
    if not re.search(r"^\s*Controller\s+[0-9A-Fa-f:]{17}", text or "", re.M):
        return {"present": False, "powered": None, "name": None}
    powered = None
    m = re.search(r"^\s*Powered:\s*(yes|no)", text, re.I | re.M)
    if m:
        powered = m.group(1).lower() == "yes"
    n = re.search(r"^\s*(?:Alias|Name):\s*(.+)$", text, re.M)
    return {"present": True, "powered": powered, "name": n.group(1).strip() if n else None}


def combine_linux_bluetooth(rfkill, btctl, rfkill_run=None, btctl_run=None, sysfs_adapters=None, sysfs_readable=False):
    """rfkill / btctl are parse results or None when that tool could not be used."""
    methods = ", ".join(m for m, v in (("rfkill list bluetooth", rfkill), ("bluetoothctl show", btctl)) if v is not None) or "sysfs /sys/class/bluetooth"
    denied = _is_denied(*(r["err"] + r["out"] for r in (rfkill_run, btctl_run) if r)) if (rfkill_run or btctl_run) else False
    present = (rfkill and rfkill["present"]) or (btctl and btctl["present"])
    name = (btctl and btctl["name"]) or (rfkill and rfkill["adapter"]) or None
    if present:
        blocked = rfkill and rfkill["present"] and (rfkill["soft"] or rfkill["hard"])
        if blocked:
            kind = "hard" if rfkill["hard"] else "soft"
            return _bt("DISABLED", name, f"rfkill reports Bluetooth {kind}-blocked", methods)
        if btctl and btctl["present"] and btctl["powered"] is not None:
            return _bt("ENABLED" if btctl["powered"] else "DISABLED", name,
                       f"bluetoothctl Powered: {'yes' if btctl['powered'] else 'no'}", methods)
        return _bt("AVAILABLE", name, "adapter present and not rfkill-blocked, but power state could not be read", methods)
    if denied:
        return _bt("PERMISSION_DENIED", None, "access denied while querying Bluetooth", methods)
    if rfkill is not None or btctl is not None:
        return _bt("NOT_SUPPORTED", None, "tools ran but report no Bluetooth adapter/controller", methods)
    if sysfs_adapters:
        return _bt("AVAILABLE", None, f"kernel lists {', '.join(sysfs_adapters)}, but rfkill/bluetoothctl are unavailable so power state is unknown", methods)
    if sysfs_readable:
        return _bt("NOT_SUPPORTED", None, "rfkill/bluetoothctl unavailable and no /sys/class/bluetooth/hci* adapter registered", methods)
    return _bt("UNKNOWN", None, "rfkill and bluetoothctl are not available and sysfs could not be read", methods)


def collect_bluetooth():
    try:
        if IS_WINDOWS:
            p = _ps(BT_PS); s = _ps(BT_SVC_PS)
            if p["missing"]:
                return _bt("UNKNOWN", None, "powershell not found", "powershell")
            pnp = parse_pnp_bluetooth(p["out"], p["err"])
            if p["timeout"] and not pnp["devices"]:
                pnp = {"error": "FAILED", "devices": [], "message": "timed out"}
            return combine_windows_bluetooth(pnp, parse_service_status(s["out"], s["err"]), s["err"])
        rk = _run(["rfkill", "list", "bluetooth"]); bc = _run(["bluetoothctl", "show"])
        rfkill = parse_rfkill(rk["out"]) if rk["rc"] == 0 else None
        btctl = parse_bluetoothctl_show(bc["out"]) if bc["rc"] == 0 or bc["out"] else None
        if btctl is None and not bc["missing"] and "no default controller" in (bc["err"] + bc["out"]).lower():
            btctl = {"present": False, "powered": None, "name": None}
        sysfs = sorted(os.path.basename(p) for p in glob.glob("/sys/class/bluetooth/hci*"))
        return combine_linux_bluetooth(rfkill, btctl, rk, bc, [x for x in sysfs if ":" not in x], os.path.isdir("/sys/class/net"))
    except Exception as e:
        return _bt("UNKNOWN", None, f"diagnostic raised {type(e).__name__}: {e}", "exception")


# --------------------------------------------------------------------------- Wi-Fi
def _wifi(adapter, state, ssid, detail, method):
    return {"adapter": adapter, "state": state, "ssid_hash": hash_ssid(ssid), "detail": detail, "method": method}


def parse_netsh_wlan(text, method="netsh wlan show interfaces"):
    """Parse `netsh wlan show interfaces` (English Windows). Localized output yields UNKNOWN."""
    t = text or ""
    if not t.strip():
        return _wifi("UNKNOWN", "UNKNOWN", None, "netsh returned no output", method)
    if re.search(r"no wireless interface", t, re.I):
        return _wifi("ABSENT", "UNKNOWN", None, "no wireless interface on the system", method)
    if re.search(r"wlansvc|wireless autoconfig service.*not running", t, re.I):
        return _wifi("UNKNOWN", "UNKNOWN", None, "WLAN AutoConfig service (wlansvc) is not running", method)
    blocks = re.split(r"(?m)^(?=\s*Name\s*:)", t)
    blocks = [b for b in blocks if re.search(r"^\s*Name\s*:", b, re.M)]
    if not blocks:
        return _wifi("UNKNOWN", "UNKNOWN", None, "could not parse netsh output (non-English Windows?)", method)
    parsed = []
    for b in blocks:
        sm = re.search(r"^\s*State\s*:\s*(.+?)\s*$", b, re.M | re.I)
        ss = re.search(r"^\s*SSID\s*:\s*(.*?)\s*$", b, re.M)
        radio_off = re.search(r"\b(Software|Hardware)\s+Off\b", b, re.I)
        parsed.append((sm.group(1) if sm else None, ss.group(1) if ss else None, radio_off.group(0) if radio_off else None))
    parsed.sort(key=lambda p: 0 if (p[0] or "").lower() == "connected" else 1)
    raw, ssid, radio_off = parsed[0]
    low = (raw or "").lower()
    if raw is None:
        return _wifi("PRESENT", "UNKNOWN", None, "interface found but no State line", method)
    if low == "connected":
        return _wifi("PRESENT", "CONNECTED", ssid or None, "connected", method)
    if radio_off or low == "disabled":
        return _wifi("PRESENT", "DISABLED", None, f"radio off ({radio_off or 'State: disabled'})", method)
    if low in ("disconnected", "disconnecting"):
        return _wifi("PRESENT", "DISCONNECTED", None, raw, method)
    return _wifi("PRESENT", "UNKNOWN", None, f"transitional/unrecognized state: {raw}", method)


def _split_nmcli(line):
    return [p.replace("\\:", ":") for p in re.split(r"(?<!\\):", line)]


def parse_nmcli_devices(text):
    """Parse `nmcli -t -f DEVICE,TYPE,STATE dev` into [{"device","type","state"}]."""
    out = []
    for line in (text or "").splitlines():
        parts = _split_nmcli(line.strip())
        if len(parts) >= 3 and parts[0]:
            out.append({"device": parts[0], "type": parts[1], "state": parts[2]})
    return out


def parse_nmcli_active_ssid(text):
    """Parse `nmcli -t -f ACTIVE,SSID dev wifi`; returns the SSID of the active network or None."""
    for line in (text or "").splitlines():
        parts = _split_nmcli(line.strip())
        if len(parts) >= 2 and parts[0] == "yes" and parts[1]:
            return ":".join(parts[1:])
    return None


def wifi_from_nmcli(devices, ssid=None, method="nmcli -t -f DEVICE,TYPE,STATE dev"):
    wifi = [d for d in devices if d["type"] == "wifi"]
    if not wifi:
        return _wifi("ABSENT", "UNKNOWN", None, "nmcli lists no Wi-Fi device", method)
    wifi.sort(key=lambda d: 0 if d["state"].startswith("connected") else 1)
    d = wifi[0]; st = d["state"].lower()
    if st.startswith("connected"):
        return _wifi("PRESENT", "CONNECTED", ssid, f"{d['device']} connected", method)
    if st == "disconnected":
        return _wifi("PRESENT", "DISCONNECTED", None, f"{d['device']} disconnected", method)
    if st == "unavailable":
        return _wifi("PRESENT", "DISABLED", None, f"{d['device']} unavailable (radio off or rfkill-blocked)", method)
    return _wifi("PRESENT", "UNKNOWN", None, f"{d['device']} state '{d['state']}'", method)


def collect_wifi():
    try:
        if IS_WINDOWS:
            r = _run(["netsh", "wlan", "show", "interfaces"])
            if r["missing"] or r["timeout"] or (r["rc"] not in (0, None) and not r["out"]):
                return _wifi("UNKNOWN", "UNKNOWN", None, f"netsh failed: {r['err'] or 'rc=' + str(r['rc'])}"[:200], "netsh wlan show interfaces")
            return parse_netsh_wlan(r["out"])
        n = _run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE", "dev"])
        if n["rc"] == 0 and n["out"].strip():
            devs = parse_nmcli_devices(n["out"])
            ssid = None
            if any(d["type"] == "wifi" and d["state"].startswith("connected") for d in devs):
                s = _run(["nmcli", "-t", "-f", "ACTIVE,SSID", "dev", "wifi"])
                ssid = parse_nmcli_active_ssid(s["out"]) if s["rc"] == 0 else None
                if not ssid:
                    w = _run(["iwgetid", "-r"])
                    ssid = w["out"].strip() or None if w["rc"] == 0 else None
            return wifi_from_nmcli(devs, ssid)
        if not os.path.isdir("/sys/class/net"):
            return _wifi("UNKNOWN", "UNKNOWN", None, "nmcli unavailable and /sys/class/net unreadable", "none")
        ifs = [os.path.basename(os.path.dirname(p)) for p in glob.glob("/sys/class/net/*/wireless")]
        if not ifs:
            return _wifi("ABSENT", "UNKNOWN", None, "no /sys/class/net/*/wireless interface (nmcli unavailable)", "/sys/class/net/*/wireless")
        try:
            oper = Path(f"/sys/class/net/{ifs[0]}/operstate").read_text().strip()
        except OSError:
            oper = ""
        state = {"up": "CONNECTED", "down": "DISCONNECTED"}.get(oper, "UNKNOWN")
        ssid = None
        if state == "CONNECTED":
            w = _run(["iwgetid", "-r"]); ssid = w["out"].strip() or None if w["rc"] == 0 else None
        return _wifi("PRESENT", state, ssid, f"{ifs[0]} operstate={oper or '?'}", "/sys/class/net/*/wireless")
    except Exception as e:
        return _wifi("UNKNOWN", "UNKNOWN", None, f"diagnostic raised {type(e).__name__}: {e}", "exception")


# --------------------------------------------------------------------------- Network
def _http_get(url, timeout=HTTP_TIMEOUT):
    """Returns (status_code|None, error|None). Never raises."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method="GET"), timeout=timeout) as r:
            return r.status, None
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        return None, f"{type(e).__name__}: {e}"[:150]


def collect_network(server_url):
    st, err = _http_get(INTERNET_URL)
    internet = st == 204
    via = [f"GET {INTERNET_URL} -> " + (str(st) if st is not None else f"failed ({err})") + ("" if internet else " (expected 204)")]
    if server_url:
        url = server_url.rstrip("/") + "/api/health"
        st2, err2 = _http_get(url)
        server = st2 is not None and 200 <= st2 < 300
        via.append(f"GET {url} -> " + (str(st2) if st2 is not None else f"failed ({err2})"))
    else:
        server = False
        via.append("server not checked (no server configured)")
    return {"internet": internet, "server_reachable": server, "checked_via": "; ".join(via)}


# --------------------------------------------------------------------------- Audio
AUDIO_PS = "Get-CimInstance Win32_SoundDevice | ForEach-Object { '{0}|{1}' -f $_.Status,$_.Name }"


def parse_win_sound(stdout, stderr=""):
    """Parse Win32_SoundDevice `Status|Name` lines. Returns {"available": bool|None, "detail": str}."""
    devs = []
    for line in (stdout or "").splitlines():
        if "|" in line:
            s, n = line.split("|", 1)
            if s.strip() or n.strip():
                devs.append((s.strip(), n.strip()))
    if devs:
        ok = [n for s, n in devs if s.upper() == "OK"]
        if ok:
            return {"available": True, "detail": f"sound device OK: {ok[0]}"}
        return {"available": False, "detail": f"sound device(s) present but status is {devs[0][0] or 'unknown'}: {devs[0][1]}"}
    if _is_denied(stdout, stderr):
        return {"available": None, "detail": "access denied querying Win32_SoundDevice"}
    if (stderr or "").strip():
        return {"available": None, "detail": f"query failed: {stderr.strip()[:150]}"}
    return {"available": False, "detail": "no sound devices reported by Win32_SoundDevice"}


def parse_aplay_l(text):
    """True if at least one 'card N:' line, False for 'no soundcards found', None otherwise."""
    if re.search(r"^card\s+\d+:", text or "", re.M):
        return True
    if re.search(r"no soundcards found", text or "", re.I):
        return False
    return None


def parse_pactl_sinks(text):
    """Number of sinks listed by `pactl list short sinks`."""
    return len([l for l in (text or "").splitlines() if l.strip()])


def collect_audio():
    try:
        if IS_WINDOWS:
            r = _ps(AUDIO_PS)
            if r["missing"] or r["timeout"]:
                return {"available": None, "detail": r["err"]}
            return parse_win_sound(r["out"], r["err"])
        notes = []
        a = _run(["aplay", "-l"]); p = _run(["pactl", "list", "short", "sinks"])
        ap = parse_aplay_l(a["out"] + a["err"]) if not a["missing"] else None
        if not p["missing"] and p["rc"] == 0 and parse_pactl_sinks(p["out"]) > 0:
            return {"available": True, "detail": f"pactl lists {parse_pactl_sinks(p['out'])} sink(s)"}
        if ap is True:
            return {"available": True, "detail": "aplay -l lists a sound card"}
        pa_empty = not p["missing"] and p["rc"] == 0
        if ap is False and (pa_empty or p["missing"]):
            return {"available": False, "detail": "aplay -l: no soundcards found" + ("; pactl lists no sinks" if pa_empty else "")}
        if pa_empty and a["missing"]:
            return {"available": False, "detail": "pactl lists no sinks (aplay not installed)"}
        if a["missing"]: notes.append("aplay not installed")
        if p["missing"]: notes.append("pactl not installed")
        elif p["rc"] != 0: notes.append("pactl could not reach a sound server")
        return {"available": None, "detail": "cannot determine: " + (", ".join(notes) or "no conclusive tool output")}
    except Exception as e:
        return {"available": None, "detail": f"diagnostic raised {type(e).__name__}: {e}"}


def audio_available():
    """True / False / None (unknown). Used by sound_alert before playing."""
    return collect_audio()["available"]


# --------------------------------------------------------------------------- persisted state
_state = None
_prev_net = None   # (wifi state, ssid_hash) from the previous collect, in memory only


def _load_state():
    global _state
    if _state is None:
        try:
            d = json.loads(STATE_FILE.read_text())
            _state = {"connection_failures": int(d.get("connection_failures", 0)),
                      "last_internet_ok_at": d.get("last_internet_ok_at")}
        except Exception:
            _state = {"connection_failures": 0, "last_internet_ok_at": None}
    return _state


def _save_state():
    try:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(_state))
        os.replace(tmp, STATE_FILE)
    except OSError:
        pass  # state is a convenience; diagnostics still work


def record_server_result(ok):
    """Call after every server request. ok=False for network errors / 5xx, True for any real answer."""
    s = _load_state(); before = dict(s)
    s["connection_failures"] = 0 if ok else s["connection_failures"] + 1
    if s != before:
        _save_state()


def wifi_signature(wifi):
    return (wifi.get("state"), wifi.get("ssid_hash"))


def quick_network_changed():
    """Cheap Wi-Fi-only check: would collect() report network_changed right now? Does not update the baseline."""
    return _prev_net is not None and wifi_signature(collect_wifi()) != _prev_net


# --------------------------------------------------------------------------- location note
def location_note():
    try:
        import location_provider
        return dict(location_provider.LAST)
    except Exception as e:
        return {"provider": "none", "detail": f"unavailable: {e}"}


# --------------------------------------------------------------------------- collect
def collect(server_url, agent_version="unknown", ble_status=None):
    """Run every diagnostic and return the payload for POST /agent/diagnostics."""
    global _prev_net
    wifi = collect_wifi()
    network = collect_network(server_url)
    sig = wifi_signature(wifi)
    changed = _prev_net is not None and sig != _prev_net
    _prev_net = sig
    s = _load_state(); collected = now_iso()
    if network["internet"] and s["last_internet_ok_at"] != collected:
        s["last_internet_ok_at"] = collected
        _save_state()
    return {
        "agent_version": agent_version,
        "collected_at": collected,
        "bluetooth": collect_bluetooth(),
        "wifi": wifi,
        "network": network,
        "audio": collect_audio(),
        "location": location_note(),
        "network_changed": changed,
        "connection_failures": s["connection_failures"],
        "last_internet_ok_at": s["last_internet_ok_at"],
        "ble_advertising": ble_status or {"state": "NOT_RUNNING", "detail": "BLE advertising not started in this process"},
    }
