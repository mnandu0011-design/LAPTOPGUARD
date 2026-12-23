package com.laptopguard.app.data

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

sealed class ApiResult<out T> {
    data class Success<T>(val data: T, val httpStatus: Int = 200) : ApiResult<T>()
    data class Failure(val code: String, val message: String, val httpStatus: Int = 0) : ApiResult<Nothing>()
}

/** Parses the `{"ok":true,"data":...}` / `{"ok":false,"error":{code,message}}` envelope. */
fun <T> parseEnvelope(body: String, httpStatus: Int, serializer: KSerializer<T>): ApiResult<T> {
    val root: JsonObject? = try {
        ApiJson.parseToJsonElement(body) as? JsonObject
    } catch (e: IllegalArgumentException) {
        null
    }
    if (root == null) {
        return ApiResult.Failure("BAD_RESPONSE", "Server returned an unreadable response (HTTP $httpStatus).", httpStatus)
    }
    val ok = (root["ok"] as? JsonPrimitive)?.booleanOrNull
    if (ok == true) {
        val data: JsonElement = root["data"] ?: JsonNull
        return try {
            ApiResult.Success(ApiJson.decodeFromJsonElement(serializer, data), httpStatus)
        } catch (e: IllegalArgumentException) {
            ApiResult.Failure("BAD_RESPONSE", "Server data did not match the expected format.", httpStatus)
        }
    }
    if (ok == false) {
        val err = root["error"] as? JsonObject
        val code = (err?.get("code") as? JsonPrimitive)?.contentOrNull ?: "ERROR"
        val msg = (err?.get("message") as? JsonPrimitive)?.contentOrNull ?: "Request failed (HTTP $httpStatus)."
        return ApiResult.Failure(code, msg, httpStatus)
    }
    return ApiResult.Failure("BAD_RESPONSE", "Server response was not in the expected format (HTTP $httpStatus).", httpStatus)
}
