package com.laptopguard.app.logic

import com.laptopguard.app.data.BleOverview
import com.laptopguard.app.data.Device
import java.time.Instant
import java.util.Locale

data class DeviceMarker(
    val deviceId: String, val title: String, val snippet: String,
    val lat: Double, val lng: Double, val accuracyM: Double?, val isDemo: Boolean,
)

data class SightingMarker(
    val key: String, val deviceId: String?, val title: String, val snippet: String,
    val lat: Double, val lng: Double, val accuracyM: Double?,
)

object MapModel {
    const val SIGHTING_DISCLAIMER = "Detector sighting: position of the detecting phone, not the laptop's GPS"

    fun displayName(d: Device): String =
        d.nickname?.takeIf { it.isNotBlank() }
            ?: listOfNotNull(d.brand, d.model).filter { it.isNotBlank() }.joinToString(" ").ifBlank { "Unnamed laptop" }

    fun isValidCoordinate(lat: Double?, lng: Double?): Boolean =
        lat != null && lng != null && lat.isFinite() && lng.isFinite() && lat in -90.0..90.0 && lng in -180.0..180.0

    fun accuracyText(m: Double?): String = if (m == null || !m.isFinite() || m < 0) "accuracy unknown" else String.format(Locale.US, "±%.0f m", m)

    fun deviceMarkers(devices: List<Device>, now: Instant): List<DeviceMarker> = devices.mapNotNull { d ->
        val loc = d.latestLocation ?: return@mapNotNull null
        if (!isValidCoordinate(loc.latitude, loc.longitude)) return@mapNotNull null
        val demo = d.isDemo || loc.isDemo
        val status = TrackingStatus.from(d.tracking?.status).label
        val snippet = listOf(
            status,
            "source ${loc.source ?: "unknown"}",
            accuracyText(loc.accuracyM),
            TimeFormat.relative(loc.recordedAt, now),
        ).joinToString(" · ") + if (demo) " · DEMO data" else ""
        DeviceMarker(
            deviceId = d.id,
            title = displayName(d) + if (demo) " (DEMO)" else "",
            snippet = snippet, lat = loc.latitude, lng = loc.longitude,
            accuracyM = loc.accuracyM?.takeIf { it.isFinite() && it > 0 }, isDemo = demo,
        )
    }

    /** Sightings with a position only. Overview detections first; device.latest_detection as fallback. */
    fun sightings(devices: List<Device>, overview: BleOverview?, now: Instant): List<SightingMarker> {
        val out = ArrayList<SightingMarker>()
        val covered = HashSet<String>()
        overview?.detections?.forEach { s ->
            s.deviceId?.let { covered.add(it) }
            if (!isValidCoordinate(s.latitude, s.longitude)) return@forEach
            out.add(
                SightingMarker(
                    key = "o-${s.id ?: "${s.deviceId}-${s.detectedAt}"}", deviceId = s.deviceId,
                    title = "Sighting: ${s.deviceName ?: "laptop"}",
                    snippet = sightingSnippet(s.rssi, s.detectedAt, now),
                    lat = s.latitude!!, lng = s.longitude!!, accuracyM = s.accuracyM?.takeIf { it.isFinite() && it > 0 },
                ),
            )
        }
        devices.forEach { d ->
            val s = d.latestDetection ?: return@forEach
            if (d.id in covered || !isValidCoordinate(s.latitude, s.longitude)) return@forEach
            out.add(
                SightingMarker(
                    key = "d-${d.id}", deviceId = d.id, title = "Sighting: ${displayName(d)}",
                    snippet = sightingSnippet(s.rssi, s.detectedAt, now),
                    lat = s.latitude!!, lng = s.longitude!!, accuracyM = s.accuracyM?.takeIf { it.isFinite() && it > 0 },
                ),
            )
        }
        return out
    }

    private fun sightingSnippet(rssi: Int?, at: String?, now: Instant): String =
        SIGHTING_DISCLAIMER + "\n" + (if (rssi != null) "RSSI $rssi dBm · " else "") + TimeFormat.relative(at, now)
}
