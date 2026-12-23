package com.laptopguard.app.logic

object SerialMask {
    /** Shows only the last 4 characters. Serials of 4 or fewer chars are fully hidden. */
    fun mask(serial: String?): String {
        val s = serial?.trim().orEmpty()
        if (s.isEmpty()) return "Serial not reported"
        if (s.length <= 4) return "••••"
        val hidden = minOf(s.length - 4, 8)
        return "•".repeat(hidden) + s.takeLast(4)
    }
}
