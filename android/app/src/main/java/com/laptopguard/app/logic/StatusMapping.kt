package com.laptopguard.app.logic

enum class Tone { GOOD, WARN, BAD, NEUTRAL, DEMO }

enum class VerificationStatus(val tone: Tone) {
    VERIFIED(Tone.GOOD), PENDING(Tone.WARN), FAILED(Tone.BAD), UNAVAILABLE(Tone.NEUTRAL),
    MANUAL_REVIEW(Tone.WARN), REJECTED(Tone.BAD), UNKNOWN(Tone.NEUTRAL);

    companion object {
        fun from(raw: String?): VerificationStatus =
            entries.firstOrNull { it != UNKNOWN && it.name.equals(raw?.trim(), ignoreCase = true) } ?: UNKNOWN

        /** The exact status word from the API (uppercased); "UNKNOWN" if absent. */
        fun chipText(raw: String?): String = raw?.trim()?.uppercase()?.takeIf { it.isNotEmpty() } ?: "UNKNOWN"
    }
}

enum class TrackingStatus(val tone: Tone) {
    LIVE(Tone.GOOD), LAST_SEEN(Tone.WARN), OFFLINE(Tone.WARN), LOCATION_UNAVAILABLE(Tone.WARN),
    NO_LOCATION(Tone.NEUTRAL), DEMO(Tone.DEMO), UNKNOWN(Tone.NEUTRAL);

    val label: String get() = name.replace('_', ' ')

    companion object {
        fun from(raw: String?): TrackingStatus =
            entries.firstOrNull { it != UNKNOWN && it.name.equals(raw?.trim(), ignoreCase = true) } ?: UNKNOWN
    }
}

enum class Connection(val tone: Tone) {
    ONLINE(Tone.GOOD), OFFLINE(Tone.WARN), NOT_PAIRED(Tone.NEUTRAL), REVOKED(Tone.BAD), UNKNOWN(Tone.NEUTRAL);

    val label: String get() = name.replace('_', ' ')

    companion object {
        fun from(raw: String?): Connection =
            entries.firstOrNull { it != UNKNOWN && it.name.equals(raw?.trim(), ignoreCase = true) } ?: UNKNOWN
    }
}
