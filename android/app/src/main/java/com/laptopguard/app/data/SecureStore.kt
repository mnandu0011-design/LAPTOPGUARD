package com.laptopguard.app.data

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/** All secrets (user JWT, detector token) live in EncryptedSharedPreferences. */
class SecureStore(context: Context) {
    private val prefs: SharedPreferences = open(context.applicationContext)

    var jwt: String?
        get() = prefs.getString(K_JWT, null)
        set(v) = prefs.edit { if (v == null) remove(K_JWT) else putString(K_JWT, v) }

    val detectorToken: String? get() = prefs.getString(K_DET_TOKEN, null)
    val detectorId: String? get() = prefs.getString(K_DET_ID, null)
    val detectorLabel: String? get() = prefs.getString(K_DET_LABEL, null)
    val consentAtMillis: Long? get() = if (prefs.contains(K_CONSENT_AT)) prefs.getLong(K_CONSENT_AT, 0L) else null

    var shareLocation: Boolean
        get() = prefs.getBoolean(K_SHARE_LOC, false)
        set(v) = prefs.edit { putBoolean(K_SHARE_LOC, v) }

    fun saveSession(token: String, user: UserDto) = prefs.edit {
        putString(K_JWT, token)
        putString(K_USER_ID, user.id)
        putString(K_USER_EMAIL, user.email)
        putString(K_USER_NAME, user.displayName)
        putBoolean(K_USER_ADMIN, user.isAdmin)
    }

    fun loadUser(): UserDto? {
        if (jwt == null) return null
        val id = prefs.getString(K_USER_ID, null) ?: return null
        val email = prefs.getString(K_USER_EMAIL, null) ?: return null
        return UserDto(id, email, prefs.getString(K_USER_NAME, null), prefs.getBoolean(K_USER_ADMIN, false))
    }

    fun saveDetector(id: String, token: String, label: String, consentAt: Long, share: Boolean) = prefs.edit {
        putString(K_DET_ID, id)
        putString(K_DET_TOKEN, token)
        putString(K_DET_LABEL, label)
        putLong(K_CONSENT_AT, consentAt)
        putBoolean(K_SHARE_LOC, share)
    }

    fun clearDetector() = prefs.edit {
        remove(K_DET_ID); remove(K_DET_TOKEN); remove(K_DET_LABEL); remove(K_CONSENT_AT); remove(K_SHARE_LOC)
    }

    fun clearAll() = prefs.edit { clear() }

    private companion object {
        const val FILE = "laptopguard_secure"
        const val K_JWT = "jwt"
        const val K_USER_ID = "user_id"
        const val K_USER_EMAIL = "user_email"
        const val K_USER_NAME = "user_name"
        const val K_USER_ADMIN = "user_admin"
        const val K_DET_ID = "detector_id"
        const val K_DET_TOKEN = "detector_token"
        const val K_DET_LABEL = "detector_label"
        const val K_CONSENT_AT = "consent_at"
        const val K_SHARE_LOC = "share_location"

        fun open(ctx: Context): SharedPreferences {
            fun build(): SharedPreferences {
                val key = MasterKey.Builder(ctx).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
                return EncryptedSharedPreferences.create(
                    ctx, FILE, key,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
                )
            }
            return try {
                build()
            } catch (e: Exception) {
                // Keystore/file corruption: secrets are unrecoverable, start clean (user must log in again).
                ctx.deleteSharedPreferences(FILE)
                build()
            }
        }
    }
}
