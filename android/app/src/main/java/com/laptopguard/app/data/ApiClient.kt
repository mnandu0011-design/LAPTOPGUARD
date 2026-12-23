package com.laptopguard.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class ApiClient(
    baseUrl: String,
    private val userToken: () -> String?,
) {
    private val base = baseUrl.trim().trimEnd('/')
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private suspend fun <T> call(
        method: String,
        path: String,
        body: String?,
        bearer: String?,
        serializer: KSerializer<T>,
    ): ApiResult<T> = withContext(Dispatchers.IO) {
        try {
            val builder = Request.Builder().url(base + path).header("Accept", "application/json")
            if (bearer != null) builder.header("Authorization", "Bearer $bearer")
            when (method) {
                "GET" -> builder.get()
                "DELETE" -> builder.delete()
                else -> builder.method(method, (body ?: "").toRequestBody(jsonType))
            }
            http.newCall(builder.build()).execute().use { resp ->
                parseEnvelope(resp.body?.string().orEmpty(), resp.code, serializer)
            }
        } catch (e: IOException) {
            ApiResult.Failure("NETWORK", "Cannot reach the server at $base: ${e.message ?: "network error"}")
        } catch (e: IllegalArgumentException) {
            ApiResult.Failure("BAD_URL", "Invalid server URL: $base")
        }
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    suspend fun login(email: String, password: String): ApiResult<LoginData> =
        call("POST", "/api/auth/login", ApiJson.encodeToString(LoginRequest.serializer(), LoginRequest(email, password)), null, LoginData.serializer())

    suspend fun logout(): ApiResult<JsonElement> =
        call("POST", "/api/auth/logout", "{}", userToken(), JsonElement.serializer())

    suspend fun devices(): ApiResult<List<Device>> =
        call("GET", "/api/devices", null, userToken(), ListSerializer(Device.serializer()))

    suspend fun locations(deviceId: String, limit: Int = 100): ApiResult<List<LocationFix>> =
        call("GET", "/api/devices/${enc(deviceId)}/locations?limit=$limit", null, userToken(), ListSerializer(LocationFix.serializer()))

    suspend fun bleOverview(): ApiResult<BleOverview> =
        call("GET", "/api/ble/overview", null, userToken(), BleOverview.serializer())

    suspend fun registerDetector(label: String): ApiResult<NewDetector> =
        call("POST", "/api/ble/detectors", ApiJson.encodeToString(NewDetectorRequest.serializer(), NewDetectorRequest(label, true)), userToken(), NewDetector.serializer())

    suspend fun revokeDetector(id: String): ApiResult<JsonElement> =
        call("DELETE", "/api/ble/detectors/${enc(id)}", null, userToken(), JsonElement.serializer())

    /** Uses the detector token (lgd_...), never the user JWT. */
    suspend fun postDetection(detectorToken: String, req: DetectionRequest): ApiResult<JsonElement> =
        call("POST", "/api/detections", ApiJson.encodeToString(DetectionRequest.serializer(), req), detectorToken, JsonElement.serializer())
}
