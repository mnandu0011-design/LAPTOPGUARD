package com.laptopguard.app.logic

object BleIdentifier {
    /** Manufacturer id (company id) used by the LaptopGuard agent advertisement. */
    const val MANUFACTURER_ID = 0xFFFF
    const val PAYLOAD_LENGTH = 16

    private val HEX = "0123456789abcdef".toCharArray()

    /** Lowercase hex, 2 chars per byte. */
    fun toHex(bytes: ByteArray): String {
        val out = CharArray(bytes.size * 2)
        for (i in bytes.indices) {
            val v = bytes[i].toInt() and 0xFF
            out[i * 2] = HEX[v ushr 4]
            out[i * 2 + 1] = HEX[v and 0x0F]
        }
        return String(out)
    }

    /** Returns the 32-char identifier only when the payload is EXACTLY 16 bytes; otherwise null. */
    fun fromManufacturerData(data: ByteArray?): String? =
        if (data != null && data.size == PAYLOAD_LENGTH) toHex(data) else null

    fun isValidIdentifier(s: String?): Boolean = s != null && s.length == 32 && s.all { it in '0'..'9' || it in 'a'..'f' }
}
