package com.laptopguard.app

import com.laptopguard.app.data.*
import com.laptopguard.app.logic.MapModel
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class ContractParsingTest {
    private val login = """{"ok":true,"data":{"token":"jwt.x.y","user":{"id":7,"email":"a@b.c","display_name":"Ann","is_admin":false,"extra":1}}}"""

    private val devices = """
    {"ok":true,"data":[
     {"id":"d1","nickname":"Work","brand":"Dell","model":"XPS","serial_number":"SN12345678",
      "verification_status":"VERIFIED","verification_method":"agent","verification_date":"2026-01-01T00:00:00Z","is_demo":false,
      "tracking":{"status":"LIVE","connection":"ONLINE","last_agent_seen_at":"2026-01-01T11:59:00Z","age_seconds":60,"approximate":false,"sleep_status":null},
      "latest_location":{"latitude":52.5,"longitude":13.4,"accuracy_m":12.5,"source":"gps","is_demo":false,"recorded_at":"2026-01-01T11:59:00Z"},
      "latest_detection":{"latitude":52.51,"longitude":13.41,"accuracy_m":30,"rssi":-70,"detected_at":"2026-01-01T11:58:00Z"},
      "bluetooth_status":"on","wifi_status":"connected"},
     {"id":2,"nickname":null,"brand":"HP","model":null,"serial_number":null,"verification_status":"PENDING","is_demo":true,
      "tracking":{"status":"NO_LOCATION","connection":"NOT_PAIRED"},"latest_location":null,"latest_detection":null}
    ]}"""

    @Test fun login() {
        val r = parseEnvelope(login, 200, LoginData.serializer()) as ApiResult.Success
        assertEquals("jwt.x.y", r.data.token)
        assertEquals("7", r.data.user.id)
        assertEquals("Ann", r.data.user.displayName)
    }

    @Test fun devices() {
        val r = parseEnvelope(devices, 200, ListSerializer(Device.serializer())) as ApiResult.Success
        val d = r.data
        assertEquals(2, d.size)
        assertEquals(12.5, d[0].latestLocation!!.accuracyM!!, 0.0)
        assertEquals("LIVE", d[0].tracking!!.status)
        assertEquals(-70, d[0].latestDetection!!.rssi)
        assertNull(d[1].latestLocation)
        assertEquals("2", d[1].id)
        assertTrue(d[1].isDemo)
    }

    @Test fun markersOnlyForDevicesWithLocationAndSightingsSeparate() {
        val d = (parseEnvelope(devices, 200, ListSerializer(Device.serializer())) as ApiResult.Success).data
        val now = Instant.parse("2026-01-01T12:00:00Z")
        val m = MapModel.deviceMarkers(d, now)
        assertEquals(1, m.size)
        assertEquals("Work", m[0].title)
        assertTrue(m[0].snippet.contains("LIVE") && m[0].snippet.contains("gps") && m[0].snippet.contains("±"))
        val s = MapModel.sightings(d, null, now)
        assertEquals(1, s.size)
        assertTrue(s[0].snippet.startsWith(MapModel.SIGHTING_DISCLAIMER))
    }

    @Test fun overviewAndDetectorRegistration() {
        val ov = """{"ok":true,"data":{"detectors":[{"id":"x","label":"Pixel","last_seen_at":null,"revoked_at":null}],
          "detections":[{"id":"1","device_id":"d1","device_name":"Work","latitude":1.0,"longitude":2.0,"accuracy_m":5,"rssi":-60,"detected_at":"2026-01-01T11:00:00Z"},
                        {"id":"2","device_id":"d1","device_name":"Work","latitude":null,"longitude":null,"rssi":-60,"detected_at":"2026-01-01T11:00:00Z"}]}}"""
        val o = (parseEnvelope(ov, 200, BleOverview.serializer()) as ApiResult.Success).data
        assertEquals(1, o.detectors.size)
        assertEquals(1, MapModel.sightings(emptyList(), o, Instant.parse("2026-01-01T12:00:00Z")).size)
        val nd = parseEnvelope("""{"ok":true,"data":{"id":"9","label":"P","token":"lgd_abc"}}""", 201, NewDetector.serializer()) as ApiResult.Success
        assertTrue(nd.data.token.startsWith("lgd_"))
    }

    @Test fun errorEnvelope() {
        val f = parseEnvelope("""{"ok":false,"error":{"code":"INVALID_IDENTIFIER","message":"bad"}}""", 422, JsonElement.serializer()) as ApiResult.Failure
        assertEquals("INVALID_IDENTIFIER", f.code); assertEquals(422, f.httpStatus)
    }

    @Test fun garbageIsFailureNotSuccess() {
        assertTrue(parseEnvelope("<html>", 502, JsonElement.serializer()) is ApiResult.Failure)
        assertTrue(parseEnvelope("""{"foo":1}""", 200, JsonElement.serializer()) is ApiResult.Failure)
        assertTrue(parseEnvelope("""{"ok":true,"data":{"nope":1}}""", 200, LoginData.serializer()) is ApiResult.Failure)
    }

    @Test fun detectionRequestEncoding() {
        val s = ApiJson.encodeToString(DetectionRequest.serializer(), DetectionRequest("a".repeat(32), null, null, null, -55, "2026-01-01T00:00:00.000Z"))
        assertTrue(s.contains("\"rssi\":-55") && s.contains("detected_at") && !s.contains("latitude") && !s.contains("null"))
        val l = ApiJson.encodeToString(NewDetectorRequest.serializer(), NewDetectorRequest("P", true))
        assertTrue(l.contains("\"consent\":true"))
    }
}
