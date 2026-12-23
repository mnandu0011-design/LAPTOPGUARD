package com.laptopguard.app

import com.laptopguard.app.logic.*
import java.time.Instant
import org.junit.Assert.*
import org.junit.Test

class BleIdentifierTest {
    @Test fun hexIsLowercase32Chars() {
        val b = ByteArray(16) { (it * 17 + 0xAB).toByte() }
        val hex = BleIdentifier.toHex(b)
        assertEquals(32, hex.length)
        assertEquals(hex.lowercase(), hex)
        assertEquals("00ff10ab", BleIdentifier.toHex(byteArrayOf(0, -1, 0x10, 0xAB.toByte())))
    }
    @Test fun onlyExactly16BytesAccepted() {
        assertNull(BleIdentifier.fromManufacturerData(null))
        assertNull(BleIdentifier.fromManufacturerData(ByteArray(15)))
        assertNull(BleIdentifier.fromManufacturerData(ByteArray(17)))
        assertNull(BleIdentifier.fromManufacturerData(ByteArray(0)))
        assertEquals("0".repeat(32), BleIdentifier.fromManufacturerData(ByteArray(16)))
    }
    @Test fun validator() {
        assertTrue(BleIdentifier.isValidIdentifier("0123456789abcdef0123456789abcdef"))
        assertFalse(BleIdentifier.isValidIdentifier("0123456789ABCDEF0123456789ABCDEF"))
        assertFalse(BleIdentifier.isValidIdentifier("abc"))
        assertFalse(BleIdentifier.isValidIdentifier(null))
    }
    @Test fun manufacturerIdIs0xFFFF() = assertEquals(65535, BleIdentifier.MANUFACTURER_ID)
}

class SerialMaskTest {
    @Test fun showsLast4Only() {
        val m = SerialMask.mask("PF3ABC1234")
        assertTrue(m.endsWith("1234"))
        assertFalse(m.contains("PF3"))
    }
    @Test fun shortAndMissing() {
        assertEquals("••••", SerialMask.mask("AB12"))
        assertEquals("Serial not reported", SerialMask.mask(null))
        assertEquals("Serial not reported", SerialMask.mask("  "))
    }
    @Test fun longSerialBulletsCapped() = assertEquals("••••••••6789", SerialMask.mask("ABCDEFGHIJKLMNOP6789"))
}

class StatusMappingTest {
    @Test fun verification() {
        assertEquals(VerificationStatus.VERIFIED, VerificationStatus.from("verified"))
        assertEquals(VerificationStatus.MANUAL_REVIEW, VerificationStatus.from("MANUAL_REVIEW"))
        assertEquals(VerificationStatus.UNKNOWN, VerificationStatus.from("SOMETHING_NEW"))
        assertEquals(Tone.BAD, VerificationStatus.REJECTED.tone)
        assertEquals("MANUAL_REVIEW", VerificationStatus.chipText("MANUAL_REVIEW"))
        assertEquals("UNKNOWN", VerificationStatus.chipText(null))
    }
    @Test fun trackingAndConnection() {
        assertEquals("LOCATION UNAVAILABLE", TrackingStatus.from("LOCATION_UNAVAILABLE").label)
        assertEquals(Tone.DEMO, TrackingStatus.from("DEMO").tone)
        assertEquals(TrackingStatus.UNKNOWN, TrackingStatus.from(null))
        assertEquals(Connection.NOT_PAIRED, Connection.from("NOT_PAIRED"))
        assertEquals(Tone.BAD, Connection.from("REVOKED").tone)
    }
}

class DeduperTest {
    @Test fun suppressesWithin10s() {
        val d = DetectionDeduper()
        assertTrue(d.shouldSubmit("a", 1_000))
        assertFalse(d.shouldSubmit("a", 5_000))
        assertFalse(d.shouldSubmit("a", 10_999))
        assertTrue(d.shouldSubmit("a", 11_000))
        assertFalse(d.shouldSubmit("a", 15_000))
    }
    @Test fun differentIdentifiersIndependent() {
        val d = DetectionDeduper()
        assertTrue(d.shouldSubmit("a", 0)); assertTrue(d.shouldSubmit("b", 1))
    }
}

class DetectorStatusTest {
    @Test fun startDoesNotClaimScanning() {
        val s = DetectorStatus().scanStartRequested()
        assertEquals(DetectorState.NOT_TESTED, s.state)
        assertEquals("NOT TESTED", s.statusLine())
    }
    @Test fun scanningOnlyAfterResult() {
        assertEquals("SCANNING", DetectorStatus().scanStartRequested().scanResultSeen().statusLine())
    }
    @Test fun submittedCountsAndSticks() {
        val s = DetectorStatus().scanStartRequested().scanResultSeen().submitted().submitted().scanResultSeen()
        assertEquals("DETECTION SUBMITTED (2)", s.statusLine())
    }
    @Test fun scanFailedShowsCode() {
        val s = DetectorStatus().scanStartRequested().scanFailed(2)
        assertTrue(s.statusLine().contains("error code 2"))
        assertFalse(s.active)
    }
    @Test fun terminalStatesSurviveStop() {
        assertEquals(DetectorState.BLUETOOTH_DISABLED, DetectorStatus().bluetoothDisabled().stopped().state)
        assertEquals(DetectorState.NOT_TESTED, DetectorStatus().scanResultSeen().stopped().state)
    }
    @Test fun failureMessages() {
        assertTrue(DetectorStatus.describeSubmitFailure("X", 401, "m").contains("401"))
        assertTrue(DetectorStatus.describeSubmitFailure("REPLAYED_DETECTION", 409, "m").contains("replayed"))
        assertTrue(DetectorStatus.describeSubmitFailure("INVALID_IDENTIFIER", 422, "m").contains("INVALID_IDENTIFIER"))
    }
}

class PermissionsTest {
    @Test fun byApiLevel() {
        assertEquals(listOf(BlePermissions.FINE_LOCATION), BlePermissions.required(30))
        assertEquals(listOf(BlePermissions.BLUETOOTH_SCAN, BlePermissions.FINE_LOCATION), BlePermissions.required(31))
        assertTrue(BlePermissions.POST_NOTIFICATIONS in BlePermissions.requestable(33))
        assertFalse(BlePermissions.POST_NOTIFICATIONS in BlePermissions.requestable(32))
    }
    @Test fun missingAndFreshness() {
        assertEquals(listOf("b"), BlePermissions.missing(listOf("a", "b")) { it == "a" })
        assertTrue(BlePermissions.isFreshFix(1000)); assertFalse(BlePermissions.isFreshFix(10 * 60 * 1000L)); assertFalse(BlePermissions.isFreshFix(-1))
    }
}

class TimeFormatTest {
    private val now = Instant.parse("2026-01-01T12:00:00Z")
    @Test fun relative() {
        assertEquals("just now", TimeFormat.relative("2026-01-01T12:00:00Z", now))
        assertEquals("5 min ago", TimeFormat.relative("2026-01-01T11:55:00Z", now))
        assertEquals("2 h ago", TimeFormat.relative("2026-01-01T10:00:00+00:00", now))
        assertEquals("time unknown", TimeFormat.relative("garbage", now))
        assertEquals("time unknown", TimeFormat.relative("2026-01-01T11:00:00", now))
    }
    @Test fun formatUtc() = assertEquals("2026-01-01T12:00:00.123Z", TimeFormat.formatUtc(Instant.parse("2026-01-01T12:00:00.123456Z")))
}
