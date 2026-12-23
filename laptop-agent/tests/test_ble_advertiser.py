"""BLE advertiser logic that can be tested without Windows (fake winsdk, fake client)."""
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ble_advertiser as b  # noqa: E402
from api_client import ApiError  # noqa: E402

ID = "00112233445566778899aabbccddeeff"


class Parse(unittest.TestCase):
    def test_identifier(self):
        raw, until = b.parse_identifier({"identifier": ID, "valid_until": "2030-01-01T00:00:00.000Z"})
        self.assertEqual(len(raw), 16); self.assertEqual(raw.hex(), ID); self.assertEqual(until.year, 2030)

    def test_bad_identifier_rejected(self):
        for bad in ({}, {"identifier": "abc"}, {"identifier": "z" * 32}, None):
            with self.assertRaises(ValueError): b.parse_identifier(bad)

    def test_status_mapping(self):
        self.assertEqual(b.map_status("Started")[0], "STARTED")
        self.assertEqual(b.map_status("STOPPED")[0], "STOPPED")
        self.assertEqual(b.map_status("Aborted", "RadioNotAvailable")[0], "ABORTED")
        self.assertIsNone(b.map_status("Waiting")); self.assertIsNone(b.map_status("Created"))


class Behaviour(unittest.TestCase):
    def test_unsupported_without_winsdk(self):
        a = b.BleAdvertiser(object(), log=lambda m: None)   # real loader: not Windows here
        self.assertFalse(a.start())
        self.assertEqual(a.status()["state"], "UNSUPPORTED"); self.assertTrue(a.status()["detail"])

    def test_ble_disabled_reports_not_running(self):
        class C:
            def ble_identifier(self): raise ApiError(403, "BLE_DISABLED", "discovery off")
        a = b.BleAdvertiser(C(), log=lambda m: None, winsdk_loader=lambda: ({}, None))
        a.start(); time.sleep(0.3); a.stop()
        s = a.status(); self.assertEqual(s["state"], "NOT_RUNNING"); self.assertIn("BLE_DISABLED", s["detail"])

    def test_started_only_after_event(self):
        events = {}

        class Pub:
            def __init__(self):
                self.advertisement = type("A", (), {"manufacturer_data": []})()
            def add_status_changed(self, h): events["h"] = h; events["pub"] = self
            def start(self): events["started_called"] = True
            def stop(self): pass

        class MD: company_id = None; data = None
        class W:
            def write_bytes(self, x): events["bytes"] = bytes(x)
            def detach_buffer(self): return "buf"
        sdk = {"Publisher": Pub, "ManufacturerData": MD, "DataWriter": W}

        class C:
            def ble_identifier(self): return {"identifier": ID, "valid_until": "2099-01-01T00:00:00Z"}
        a = b.BleAdvertiser(C(), log=lambda m: None, winsdk_loader=lambda: (sdk, None))
        a.start(); time.sleep(0.3)
        self.assertTrue(events.get("started_called"))
        self.assertEqual(a.status()["state"], "NOT_RUNNING")        # start() called, no Started event yet
        self.assertEqual(events["bytes"].hex(), ID)
        self.assertEqual(events["pub"].advertisement.manufacturer_data[0].company_id, 0xFFFF)
        Status = type("S", (), {"name": "Started"})
        events["h"](events["pub"], type("Args", (), {"status": Status, "error": None})())
        self.assertEqual(a.status()["state"], "STARTED")
        a.stop()


if __name__ == "__main__":
    unittest.main()
