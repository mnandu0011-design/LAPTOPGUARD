# Detector API (for an opted-in BLE detector app or script)

1. Owner: **Bluetooth Discovery -> Register a detector** (consent required) -> copy token `lgd_...`.
2. Owner: enable **Bluetooth discovery** on a laptop's device page. The laptop agent can then fetch its current rotating identifier with `GET /api/agent/ble-identifier` (agent token). It rotates every 15 minutes and never contains the serial number.
3. A detector that really observes that identifier over BLE submits:

```
POST /api/detections
Authorization: Bearer lgd_...
{ "identifier": "<32 hex chars observed>", "latitude": 12.97, "longitude": 77.59, "accuracy_m": 25, "rssi": -68, "detected_at": "2026-12-20T10:15:00.000Z" }
```
Responses: `201 {accepted:true}` (no owner info is returned), `422 INVALID_IDENTIFIER`, `409 REPLAYED_DETECTION`, `422 FUTURE_TIMESTAMP`, `401` bad token.

**Status:** the server side is implemented and tested. The laptop-side BLE *advertising* and the Android scanner are **not implemented**; they need real hardware and are listed as untested research.
