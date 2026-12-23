package com.laptopguard.app.logic

enum class DetectorState(val label: String) {
    NOT_TESTED("NOT TESTED"),
    BLUETOOTH_NOT_SUPPORTED("BLUETOOTH NOT SUPPORTED"),
    BLUETOOTH_DISABLED("BLUETOOTH DISABLED"),
    PERMISSION_DENIED("PERMISSION DENIED"),
    SCANNING("SCANNING"),
    DETECTION_SUBMITTED("DETECTION SUBMITTED"),
}

object ScanErrors {
    fun name(code: Int): String = when (code) {
        1 -> "SCAN_FAILED_ALREADY_STARTED"
        2 -> "SCAN_FAILED_APPLICATION_REGISTRATION_FAILED"
        3 -> "SCAN_FAILED_INTERNAL_ERROR"
        4 -> "SCAN_FAILED_FEATURE_UNSUPPORTED"
        5 -> "SCAN_FAILED_OUT_OF_HARDWARE_RESOURCES"
        6 -> "SCAN_FAILED_SCANNING_TOO_FREQUENTLY"
        else -> "UNKNOWN"
    }
}

/** State is only advanced by real events; SCANNING requires an actual onScanResult. */
data class DetectorStatus(
    val state: DetectorState = DetectorState.NOT_TESTED,
    val submittedCount: Int = 0,
    val scanErrorCode: Int? = null,
    val detail: String? = null,
    val active: Boolean = false,
) {
    fun statusLine(): String {
        val base = if (state == DetectorState.DETECTION_SUBMITTED) "${state.label} ($submittedCount)" else state.label
        return if (scanErrorCode != null) "$base — scan failed: error code $scanErrorCode (${ScanErrors.name(scanErrorCode)})" else base
    }

    /** Android has no "scan started" success callback, so this does NOT claim SCANNING. */
    fun scanStartRequested() = copy(
        state = DetectorState.NOT_TESTED, submittedCount = 0, scanErrorCode = null, active = true,
        detail = "Scan started; waiting for the first matching advertisement (Android gives no start-success callback).",
    )

    fun scanResultSeen() = copy(
        state = if (state == DetectorState.DETECTION_SUBMITTED) state else DetectorState.SCANNING,
        scanErrorCode = null, active = true,
    )

    fun submitted() = copy(state = DetectorState.DETECTION_SUBMITTED, submittedCount = submittedCount + 1, detail = "Last detection accepted by the server.")
    fun submitFailed(message: String) = copy(detail = message)
    fun scanFailed(code: Int) = copy(state = DetectorState.NOT_TESTED, scanErrorCode = code, active = false, detail = null)
    fun bluetoothUnsupported() = copy(state = DetectorState.BLUETOOTH_NOT_SUPPORTED, active = false, detail = "This phone has no Bluetooth LE.")
    fun bluetoothDisabled() = copy(state = DetectorState.BLUETOOTH_DISABLED, active = false, detail = "Turn Bluetooth on; scanning resumes automatically while the service runs.")
    fun permissionDenied(detail: String) = copy(state = DetectorState.PERMISSION_DENIED, active = false, detail = detail)

    fun stopped(): DetectorStatus = when (state) {
        DetectorState.BLUETOOTH_NOT_SUPPORTED, DetectorState.PERMISSION_DENIED, DetectorState.BLUETOOTH_DISABLED -> copy(active = false)
        else -> copy(state = DetectorState.NOT_TESTED, active = false, detail = "Scanning stopped.")
    }

    companion object {
        fun describeSubmitFailure(code: String, httpStatus: Int, message: String): String = when {
            httpStatus == 401 -> "Detector token rejected (401). Revoke this detector and register again."
            httpStatus == 409 || code == "REPLAYED_DETECTION" -> "Server ignored a replayed detection (409)."
            httpStatus == 422 || code == "INVALID_IDENTIFIER" -> "Server rejected the identifier (422 INVALID_IDENTIFIER)."
            else -> "Submit failed ($code): $message"
        }
    }
}
