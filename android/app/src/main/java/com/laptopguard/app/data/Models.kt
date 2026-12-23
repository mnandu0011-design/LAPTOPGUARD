package com.laptopguard.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Lenient: ids may be numbers or strings; unknown keys are ignored; nulls are omitted when encoding. */
val ApiJson = Json {
    ignoreUnknownKeys = true
    isLenient = true
    explicitNulls = false
    coerceInputValues = true
    encodeDefaults = true
}

@Serializable
data class UserDto(
    val id: String,
    val email: String,
    @SerialName("display_name") val displayName: String? = null,
    @SerialName("is_admin") val isAdmin: Boolean = false,
)

@Serializable
data class LoginData(val token: String, val user: UserDto)

@Serializable
data class Tracking(
    val status: String? = null,
    val connection: String? = null,
    @SerialName("last_agent_seen_at") val lastAgentSeenAt: String? = null,
    @SerialName("age_seconds") val ageSeconds: Double? = null,
    val approximate: Boolean? = null,
    @SerialName("sleep_status") val sleepStatus: String? = null,
)

@Serializable
data class LocationFix(
    val latitude: Double,
    val longitude: Double,
    @SerialName("accuracy_m") val accuracyM: Double? = null,
    val source: String? = null,
    @SerialName("is_demo") val isDemo: Boolean = false,
    @SerialName("recorded_at") val recordedAt: String? = null,
)

@Serializable
data class LatestDetection(
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("accuracy_m") val accuracyM: Double? = null,
    val rssi: Int? = null,
    @SerialName("detected_at") val detectedAt: String? = null,
)

@Serializable
data class Device(
    val id: String,
    val nickname: String? = null,
    val brand: String? = null,
    val model: String? = null,
    @SerialName("serial_number") val serialNumber: String? = null,
    @SerialName("verification_status") val verificationStatus: String? = null,
    @SerialName("verification_method") val verificationMethod: String? = null,
    @SerialName("verification_date") val verificationDate: String? = null,
    @SerialName("is_demo") val isDemo: Boolean = false,
    val tracking: Tracking? = null,
    @SerialName("latest_location") val latestLocation: LocationFix? = null,
    @SerialName("latest_detection") val latestDetection: LatestDetection? = null,
    @SerialName("bluetooth_status") val bluetoothStatus: String? = null,
    @SerialName("wifi_status") val wifiStatus: String? = null,
)

@Serializable
data class DetectorInfo(
    val id: String,
    val label: String? = null,
    @SerialName("last_seen_at") val lastSeenAt: String? = null,
    @SerialName("revoked_at") val revokedAt: String? = null,
)

@Serializable
data class BleDetection(
    val id: String? = null,
    @SerialName("device_id") val deviceId: String? = null,
    @SerialName("device_name") val deviceName: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("accuracy_m") val accuracyM: Double? = null,
    val rssi: Int? = null,
    @SerialName("detected_at") val detectedAt: String? = null,
)

@Serializable
data class BleOverview(
    val detectors: List<DetectorInfo> = emptyList(),
    val detections: List<BleDetection> = emptyList(),
)

@Serializable
data class NewDetector(val id: String, val label: String? = null, val token: String)

@Serializable
data class LoginRequest(val email: String, val password: String)

@Serializable
data class NewDetectorRequest(val label: String, val consent: Boolean)

@Serializable
data class DetectionRequest(
    val identifier: String,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("accuracy_m") val accuracyM: Double? = null,
    val rssi: Int,
    @SerialName("detected_at") val detectedAt: String,
)
