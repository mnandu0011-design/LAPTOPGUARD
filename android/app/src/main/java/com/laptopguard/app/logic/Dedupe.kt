package com.laptopguard.app.logic

/** Suppresses repeats of the same identifier within [windowMs] of the last ACCEPTED one. */
class DetectionDeduper(private val windowMs: Long = 10_000L) {
    private val lastAccepted = HashMap<String, Long>()

    fun shouldSubmit(identifier: String, nowMs: Long): Boolean {
        val prev = lastAccepted[identifier]
        if (prev != null && nowMs >= prev && nowMs - prev < windowMs) return false
        lastAccepted[identifier] = nowMs
        if (lastAccepted.size > 512) {
            lastAccepted.entries.removeAll { nowMs - it.value >= windowMs }
        }
        return true
    }
}
