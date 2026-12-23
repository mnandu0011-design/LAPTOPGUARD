package com.laptopguard.app.logic

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit

object TimeFormat {
    /** Parses an ISO-8601 timestamp WITH zone/offset. Returns null otherwise (we never guess a zone). */
    fun parse(iso: String?): Instant? {
        if (iso.isNullOrBlank()) return null
        return try {
            OffsetDateTime.parse(iso.trim()).toInstant()
        } catch (e: DateTimeParseException) {
            null
        }
    }

    fun relative(then: Instant?, now: Instant): String {
        if (then == null) return "time unknown"
        val s = ChronoUnit.SECONDS.between(then, now)
        return when {
            s < -60 -> "timestamp in the future (clock skew?)"
            s < 5 -> "just now"
            s < 60 -> "$s s ago"
            s < 3600 -> "${s / 60} min ago"
            s < 86400 -> "${s / 3600} h ago"
            else -> "${s / 86400} d ago"
        }
    }

    fun relative(iso: String?, now: Instant): String = relative(parse(iso), now)

    fun absolute(then: Instant?, zone: ZoneId = ZoneId.systemDefault()): String =
        if (then == null) "unknown" else DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(zone).format(then)

    /** ISO-8601 UTC with millisecond precision, e.g. 2026-01-02T03:04:05.123Z */
    fun formatUtc(t: Instant): String = DateTimeFormatter.ISO_INSTANT.format(t.truncatedTo(ChronoUnit.MILLIS))
}
