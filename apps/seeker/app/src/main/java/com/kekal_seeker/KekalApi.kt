package com.kekal_seeker

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** An error answer from the Kekal web API: the HTTP status and the API's own error code. */
class ApiException(val status: Int, val error: String) : Exception("$status $error")

/** The shop this wallet owns, as the website's shop board reads it from the program on devnet. */
data class ShopBoard(
    val hasShop: Boolean,
    val dormant: Boolean,
    val lockedBase: Long,
    val freeBase: Long,
    val decimals: Int,
    val activeWarranties: Int,
    val openClaims: Int,
    val lastSeen: Long,
    val silentAt: Long,
    val chainNow: Long,
)

/**
 * The same public endpoints the website uses (apps/web/src/app/api):
 * POST /api/session/nonce, POST /api/session (wallet sign-in) and GET /api/shop/{owner}.
 * Blocking calls: run them off the main thread.
 */
class KekalApi(private val site: String, private val userAgent: String) {
    data class Challenge(val nonce: String, val message: String)

    /** The server's sign-in challenge for this wallet. The wallet signs `message` as it is. */
    fun challenge(pubkey: String, lang: String): Challenge {
        val j = call("POST", "/api/session/nonce", JSONObject().put("pubkey", pubkey).put("lang", lang).toString())
        return Challenge(j.getString("nonce"), j.getString("message"))
    }

    /** Sends the signed challenge; the server checks the Ed25519 signature and answers with the signed-in wallet. */
    fun signIn(pubkey: String, nonce: String, signatureBase64: String): String {
        val body = JSONObject().put("pubkey", pubkey).put("nonce", nonce).put("signature", signatureBase64).toString()
        return call("POST", "/api/session", body).getString("pubkey")
    }

    fun shop(owner: String): ShopBoard {
        val j = call("GET", "/api/shop/$owner", null)
        val decimals = j.optInt("decimals", 6)
        val chainNow = j.optLong("chainNow", 0)
        val s = j.optJSONObject("shop") ?: return ShopBoard(false, false, 0, 0, decimals, 0, 0, 0, 0, chainNow)
        return ShopBoard(
            hasShop = true,
            dormant = s.optInt("status", 0) != 0,
            lockedBase = s.optString("locked", "0").toLongOrNull() ?: 0,
            freeBase = s.optString("free", "0").toLongOrNull() ?: 0,
            decimals = decimals,
            activeWarranties = s.optInt("activeWarranties", 0),
            openClaims = s.optInt("openClaims", 0),
            lastSeen = s.optLong("lastSeen", 0),
            silentAt = s.optLong("silentAt", 0),
            chainNow = chainNow,
        )
    }

    private fun call(method: String, path: String, body: String?): JSONObject {
        val c = URL(site + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15_000
            c.readTimeout = 30_000
            c.setRequestProperty("accept", "application/json")
            c.setRequestProperty("user-agent", userAgent)
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("content-type", "application/json")
                c.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = c.responseCode
            val stream = if (code in 200..299) c.inputStream else c.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val json = runCatching { JSONObject(text) }.getOrDefault(JSONObject())
            if (code !in 200..299) throw ApiException(code, json.optString("error", "http_$code"))
            return json
        } finally {
            c.disconnect()
        }
    }
}
