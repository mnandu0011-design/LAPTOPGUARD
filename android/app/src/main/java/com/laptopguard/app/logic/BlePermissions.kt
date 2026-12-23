package com.laptopguard.app.logic

/**
 * Permission design: BLUETOOTH_SCAN is declared WITHOUT neverForLocation because the app can attach the
 * phone's location to detections. Android then also needs ACCESS_FINE_LOCATION for scan results, so it is
 * required on every API level. The location itself is only read/sent when the user enabled sharing.
 */
object BlePermissions {
    const val BLUETOOTH_SCAN = "android.permission.BLUETOOTH_SCAN"
    const val FINE_LOCATION = "android.permission.ACCESS_FINE_LOCATION"
    const val POST_NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS"

    fun required(sdkInt: Int): List<String> =
        if (sdkInt >= 31) listOf(BLUETOOTH_SCAN, FINE_LOCATION) else listOf(FINE_LOCATION)

    /** Required + optional (notification display on API 33+, not needed for scanning). */
    fun requestable(sdkInt: Int): List<String> =
        required(sdkInt) + if (sdkInt >= 33) listOf(POST_NOTIFICATIONS) else emptyList()

    fun missing(required: List<String>, isGranted: (String) -> Boolean): List<String> =
        required.filterNot(isGranted)

    /** A phone fix older than this is not attached to a detection (it would misrepresent where the phone was). */
    const val MAX_LOCATION_AGE_MS = 5 * 60 * 1000L

    fun isFreshFix(ageMs: Long): Boolean = ageMs in 0..MAX_LOCATION_AGE_MS
}
