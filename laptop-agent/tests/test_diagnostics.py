"""Unit tests for diagnostics parsers/collectors using recorded sample outputs.
Run from laptop-agent/:  python3 -m unittest discover -s tests   (also works with -I)
"""
import hashlib
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # needed under -I
import diagnostics as d  # noqa: E402

NETSH_CONNECTED = """
There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 11111111-2222-3333-4444-555555555555
    Physical address       : aa:bb:cc:dd:ee:ff
    State                  : connected
    SSID                   : HomeNetwork
    BSSID                  : 11:22:33:44:55:66
    Network type           : Infrastructure
    Radio type             : 802.11ax
    Signal                 : 91%
"""
NETSH_DISCONNECTED = """
    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    State                  : disconnected
    Radio status           : Hardware On
                             Software On
"""
NETSH_RADIO_OFF = """
    Name                   : Wi-Fi
    State                  : disconnected
    Radio status           : Hardware On
                             Software Off
"""
NETSH_NONE = "There is no wireless interface on the system.\n"

PNP_OK = ("OK|Intel(R) Wireless Bluetooth(R)|USB\\VID_8087&PID_0026\\5&1A2B\n"
          "OK|Microsoft Bluetooth Enumerator|ROOT\\BTHENUM\\0000\n"
          "OK|Galaxy Buds|BTHENUM\\DEV_AABBCC\n")
PNP_ERR = "Error|Intel(R) Wireless Bluetooth(R)|USB\\VID_8087&PID_0026\\5&1A2B\n"
PNP_TABLE = """
Status     Class           FriendlyName                       InstanceId
------     -----           ------------                       ----------
OK         Bluetooth       Intel(R) Wireless Bluetooth(R)     USB\\VID_8087&PID_0026\\5&1A2B
"""
PNP_ONLY_ENUM = "OK|Microsoft Bluetooth Enumerator|ROOT\\BTHENUM\\0000\nOK|Bluetooth Device (RFCOMM Protocol TDI)|BTH\\MS_RFCOMM\\1\n"

RFKILL_UNBLOCKED = "0: hci0: Bluetooth\n\tSoft blocked: no\n\tHard blocked: no\n"
RFKILL_BLOCKED = "0: hci0: Bluetooth\n\tSoft blocked: yes\n\tHard blocked: no\n"
BTCTL_ON = "Controller 00:11:22:33:44:55 (public)\n\tName: laptop\n\tAlias: laptop\n\tPowered: yes\n\tDiscoverable: no\n"
BTCTL_OFF = BTCTL_ON.replace("Powered: yes", "Powered: no")
BTCTL_NONE = "No default controller available\n"

NMCLI_DEV = "wlp2s0:wifi:connected\nenp3s0:ethernet:unavailable\nlo:loopback:unmanaged\np2p-dev-wlp2s0:wifi-p2p:disconnected\n"
NMCLI_DEV_OFF = "wlp2s0:wifi:unavailable\nlo:loopback:unmanaged\n"
NMCLI_NO_WIFI = "enp3s0:ethernet:connected\nlo:loopback:unmanaged\n"


class BluetoothTests(unittest.TestCase):
    def win(self, out, err="", svc="Running", svc_err=""):
        return d.combine_windows_bluetooth(d.parse_pnp_bluetooth(out, err), d.parse_service_status(svc, svc_err), svc_err)

    def test_windows_ok_and_running_is_enabled(self):
        r = self.win(PNP_OK)
        self.assertEqual(r["state"], "ENABLED"); self.assertIn("Intel", r["adapter_name"])

    def test_windows_table_format(self):
        self.assertEqual(self.win(PNP_TABLE)["state"], "ENABLED")

    def test_windows_service_stopped_is_disabled(self):
        self.assertEqual(self.win(PNP_OK, svc="Stopped")["state"], "DISABLED")

    def test_windows_service_unreadable_is_available_not_enabled(self):
        self.assertEqual(self.win(PNP_OK, svc="")["state"], "AVAILABLE")

    def test_windows_adapter_error_is_disabled(self):
        self.assertEqual(self.win(PNP_ERR)["state"], "DISABLED")

    def test_windows_empty_is_not_supported(self):
        self.assertEqual(self.win("", err="Get-PnpDevice : No matching Win32_PnPEntity objects found")["state"], "NOT_SUPPORTED")
        self.assertEqual(self.win("")["state"], "NOT_SUPPORTED")

    def test_windows_only_enumerators_is_not_supported(self):
        self.assertEqual(self.win(PNP_ONLY_ENUM)["state"], "NOT_SUPPORTED")

    def test_windows_access_denied(self):
        self.assertEqual(self.win("", err="Access is denied.")["state"], "PERMISSION_DENIED")

    def test_windows_unknown_failure_is_unknown(self):
        self.assertEqual(self.win("", err="The term 'Get-PnpDevice' is not recognized")["state"], "UNKNOWN")

    def test_rfkill_parse(self):
        self.assertEqual(d.parse_rfkill(RFKILL_UNBLOCKED), {"present": True, "adapter": "hci0", "soft": False, "hard": False})
        self.assertTrue(d.parse_rfkill(RFKILL_BLOCKED)["soft"])
        self.assertFalse(d.parse_rfkill("")["present"])

    def test_bluetoothctl_parse(self):
        self.assertTrue(d.parse_bluetoothctl_show(BTCTL_ON)["powered"])
        self.assertFalse(d.parse_bluetoothctl_show(BTCTL_OFF)["powered"])
        self.assertFalse(d.parse_bluetoothctl_show(BTCTL_NONE)["present"])

    def test_linux_states(self):
        c = d.combine_linux_bluetooth
        self.assertEqual(c(d.parse_rfkill(RFKILL_UNBLOCKED), d.parse_bluetoothctl_show(BTCTL_ON))["state"], "ENABLED")
        self.assertEqual(c(d.parse_rfkill(RFKILL_UNBLOCKED), d.parse_bluetoothctl_show(BTCTL_OFF))["state"], "DISABLED")
        self.assertEqual(c(d.parse_rfkill(RFKILL_BLOCKED), None)["state"], "DISABLED")
        self.assertEqual(c(d.parse_rfkill(RFKILL_UNBLOCKED), None)["state"], "AVAILABLE")   # power unreadable
        self.assertEqual(c(d.parse_rfkill(""), d.parse_bluetoothctl_show(BTCTL_NONE))["state"], "NOT_SUPPORTED")
        self.assertEqual(c(None, None)["state"], "UNKNOWN")                                  # nothing could run

    def test_linux_permission_denied(self):
        run = {"out": "", "err": "Operation not permitted", "rc": 1, "missing": False, "timeout": False}
        self.assertEqual(d.combine_linux_bluetooth(None, None, run, None)["state"], "PERMISSION_DENIED")


class WifiTests(unittest.TestCase):
    def test_netsh_connected_and_hashed(self):
        r = d.parse_netsh_wlan(NETSH_CONNECTED)
        self.assertEqual((r["adapter"], r["state"]), ("PRESENT", "CONNECTED"))
        self.assertEqual(r["ssid_hash"], hashlib.sha256(b"HomeNetwork").hexdigest())
        self.assertNotIn("HomeNetwork", str(r))          # plain SSID is never in the output

    def test_netsh_disconnected(self):
        r = d.parse_netsh_wlan(NETSH_DISCONNECTED)
        self.assertEqual((r["state"], r["ssid_hash"]), ("DISCONNECTED", None))

    def test_netsh_radio_off_is_disabled(self):
        self.assertEqual(d.parse_netsh_wlan(NETSH_RADIO_OFF)["state"], "DISABLED")

    def test_netsh_no_interface(self):
        r = d.parse_netsh_wlan(NETSH_NONE)
        self.assertEqual(r["adapter"], "ABSENT"); self.assertNotEqual(r["state"], "CONNECTED")

    def test_netsh_garbage_or_empty_is_unknown(self):
        for t in ("", "Verbindungsstatus: irgendwas"):
            r = d.parse_netsh_wlan(t); self.assertEqual((r["adapter"], r["state"]), ("UNKNOWN", "UNKNOWN"))

    def test_nmcli(self):
        devs = d.parse_nmcli_devices(NMCLI_DEV)
        r = d.wifi_from_nmcli(devs, "Cafe:Guest")
        self.assertEqual((r["adapter"], r["state"]), ("PRESENT", "CONNECTED"))
        self.assertEqual(r["ssid_hash"], hashlib.sha256(b"Cafe:Guest").hexdigest())
        self.assertEqual(d.wifi_from_nmcli(d.parse_nmcli_devices(NMCLI_DEV_OFF))["state"], "DISABLED")
        self.assertEqual(d.wifi_from_nmcli(d.parse_nmcli_devices(NMCLI_NO_WIFI))["adapter"], "ABSENT")

    def test_nmcli_active_ssid(self):
        self.assertEqual(d.parse_nmcli_active_ssid("no:Other\nyes:Cafe\\:Guest\n"), "Cafe:Guest")
        self.assertIsNone(d.parse_nmcli_active_ssid("no:Other\n"))

    def test_hash_none(self):
        self.assertIsNone(d.hash_ssid(None)); self.assertIsNone(d.hash_ssid(""))


class AudioTests(unittest.TestCase):
    def test_windows(self):
        self.assertTrue(d.parse_win_sound("OK|Realtek Audio\n")["available"] is True)
        self.assertFalse(d.parse_win_sound("Error|Realtek Audio\n")["available"])
        self.assertFalse(d.parse_win_sound("")["available"])
        self.assertIsNone(d.parse_win_sound("", "Access is denied")["available"])

    def test_linux_parsers(self):
        self.assertTrue(d.parse_aplay_l("**** List ****\ncard 0: PCH [HDA Intel PCH], device 0: ALC\n"))
        self.assertIs(d.parse_aplay_l("aplay: device_list:274: no soundcards found..."), False)
        self.assertIsNone(d.parse_aplay_l(""))
        self.assertEqual(d.parse_pactl_sinks("0\talsa_output\tmodule\n"), 1)
        self.assertEqual(d.parse_pactl_sinks(""), 0)

    def _run_factory(self, table):
        def fake(args, timeout=0):
            return table.get(args[0], {"rc": None, "out": "", "err": "missing", "missing": True, "timeout": False})
        return fake

    def test_collect_audio_nothing_installed_is_unknown(self):
        with mock.patch.object(d, "IS_WINDOWS", False), mock.patch.object(d, "_run", self._run_factory({})):
            self.assertIsNone(d.collect_audio()["available"])
            self.assertIsNone(d.audio_available())

    def test_collect_audio_no_cards_is_false(self):
        ok = lambda out, rc=0: {"rc": rc, "out": out, "err": "", "missing": False, "timeout": False}
        with mock.patch.object(d, "IS_WINDOWS", False), mock.patch.object(d, "_run", self._run_factory({"aplay": ok("aplay: no soundcards found...", 1)})):
            self.assertIs(d.collect_audio()["available"], False)

    def test_collect_audio_pactl_sink_is_true(self):
        ok = {"rc": 0, "out": "0\tsink\n", "err": "", "missing": False, "timeout": False}
        with mock.patch.object(d, "IS_WINDOWS", False), mock.patch.object(d, "_run", self._run_factory({"pactl": ok})):
            self.assertIs(d.audio_available(), True)


class NetworkAndStateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patches = [mock.patch.object(d, "STATE_FILE", Path(self.tmp.name) / "state.json"),
                        mock.patch.object(d, "_state", None), mock.patch.object(d, "_prev_net", None)]
        for p in self.patches: p.start()

    def tearDown(self):
        for p in self.patches: p.stop()
        self.tmp.cleanup()

    def test_failures_are_false_not_true(self):
        with mock.patch.object(d, "_http_get", return_value=(None, "URLError: boom")):
            n = d.collect_network("http://srv:4000")
        self.assertFalse(n["internet"]); self.assertFalse(n["server_reachable"])

    def test_captive_portal_200_is_not_internet(self):
        with mock.patch.object(d, "_http_get", side_effect=[(200, None), (200, None)]):
            n = d.collect_network("http://srv:4000")
        self.assertFalse(n["internet"]); self.assertTrue(n["server_reachable"])

    def test_success(self):
        calls = []
        def fake(url, timeout=5): calls.append(url); return (204, None) if "gstatic" in url else (200, None)
        with mock.patch.object(d, "_http_get", fake):
            n = d.collect_network("http://srv:4000/")
        self.assertTrue(n["internet"] and n["server_reachable"])
        self.assertIn("http://srv:4000/api/health", calls)

    def test_no_server_configured_is_false(self):
        with mock.patch.object(d, "_http_get", return_value=(204, None)):
            self.assertFalse(d.collect_network(None)["server_reachable"])

    def _collect(self, wifi, internet=True):
        net = {"internet": internet, "server_reachable": internet, "checked_via": "x"}
        with mock.patch.object(d, "collect_wifi", return_value=wifi), mock.patch.object(d, "collect_network", return_value=net), \
             mock.patch.object(d, "collect_bluetooth", return_value={"state": "UNKNOWN"}), mock.patch.object(d, "collect_audio", return_value={"available": None, "detail": ""}):
            return d.collect("http://x", "9.9")

    def test_network_change_and_persistence(self):
        a = {"adapter": "PRESENT", "state": "CONNECTED", "ssid_hash": "aa"}
        b = {"adapter": "PRESENT", "state": "CONNECTED", "ssid_hash": "bb"}
        self.assertFalse(self._collect(a)["network_changed"])      # no baseline yet
        self.assertFalse(self._collect(a)["network_changed"])
        with mock.patch.object(d, "collect_wifi", return_value=b):
            self.assertTrue(d.quick_network_changed())
        r = self._collect(b); self.assertTrue(r["network_changed"])
        self.assertFalse(self._collect(b)["network_changed"])
        self.assertTrue(r["last_internet_ok_at"].endswith("Z"))
        self.assertTrue(d.STATE_FILE.exists())

    def test_last_internet_ok_only_updates_when_true(self):
        a = {"adapter": "PRESENT", "state": "CONNECTED", "ssid_hash": "aa"}
        first = self._collect(a)["last_internet_ok_at"]
        later = self._collect(a, internet=False)
        self.assertEqual(later["last_internet_ok_at"], first)
        self.assertFalse(later["network"]["internet"])

    def test_connection_failures_count_and_reset(self):
        for _ in range(3): d.record_server_result(False)
        self.assertEqual(d._load_state()["connection_failures"], 3)
        with mock.patch.object(d, "_state", None):            # reload from disk
            self.assertEqual(d._load_state()["connection_failures"], 3)
        d.record_server_result(True)
        self.assertEqual(d._load_state()["connection_failures"], 0)

    def test_payload_shape(self):
        r = self._collect({"adapter": "ABSENT", "state": "UNKNOWN", "ssid_hash": None})
        for k in ("agent_version", "collected_at", "bluetooth", "wifi", "network", "audio", "location",
                  "network_changed", "connection_failures", "last_internet_ok_at", "ble_advertising"):
            self.assertIn(k, r)
        self.assertEqual(r["ble_advertising"]["state"], "NOT_RUNNING")


class LocationNoteTests(unittest.TestCase):
    def test_provider_recorded(self):
        import location_provider as lp
        with mock.patch.object(lp, "windows_location", return_value=None), mock.patch.object(lp, "ip_location", return_value=None):
            self.assertIsNone(lp.get_location(False))
            self.assertEqual(lp.LAST["provider"], "none"); self.assertIn("not enabled", lp.LAST["detail"])
            self.assertIsNone(lp.get_location(True)); self.assertEqual(lp.LAST["provider"], "none")
        ip = {"latitude": 1.0, "longitude": 2.0, "accuracy_m": 5000.0, "source": "ip"}
        with mock.patch.object(lp, "windows_location", return_value=None), mock.patch.object(lp, "ip_location", return_value=ip):
            self.assertEqual(lp.get_location(True), ip); self.assertEqual(lp.LAST["provider"], "ip")
            self.assertIsNone(lp.get_location(False))


if __name__ == "__main__":
    unittest.main()
