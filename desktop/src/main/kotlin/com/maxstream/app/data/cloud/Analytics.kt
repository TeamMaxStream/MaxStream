package com.maxstream.app.data.cloud

import com.maxstream.app.core.AppConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Records one daily "active user" record per account for the desktop app,
 * written to the shared Firebase RTDB node
 * `analytics/activity/{yyyy-MM-dd}/{uid}`. Same schema as phone, TV and web.
 */
object Analytics {
    private const val GEO_URL = "https://maxstream-extractor.maxstream123.workers.dev/v1/geo"
    private const val PLATFORM = "desktop"
    private val JSON = "application/json; charset=utf-8".toMediaType()

    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private var lastRecordedKey: String? = null
    private var cachedCountry: String? = null

    suspend fun recordActivity() {
        val user = AppSession.user ?: return
        val token = AppSession.freshToken() ?: return
        withContext(Dispatchers.IO) {
            try {
                val now = java.time.LocalDate.now()
                val date = now.toString()
                val key = "${user.localId}_${PLATFORM}_$date"
                if (lastRecordedKey == key) return@withContext
                val country = country() ?: ""
                val body = JSONObject().apply {
                    put("email", user.email)
                    put("country", country)
                    put("lastSeen", System.currentTimeMillis())
                    put("platforms", JSONObject().put(PLATFORM, true))
                }
                val url = "${AppConfig.FIREBASE_RTDB_URL}/analytics/activity/$date/${user.localId}.json?auth=$token"
                val request = Request.Builder()
                    .url(url)
                    .patch(body.toString().toRequestBody(JSON))
                    .build()
                http.newCall(request).execute().use { res ->
                    if (res.isSuccessful) {
                        lastRecordedKey = key
                    } else {
                        System.err.println("Analytics: PATCH failed HTTP ${res.code}")
                    }
                }
            } catch (e: Exception) {
                System.err.println("Analytics: recordActivity failed: ${e.message}")
            }
        }
    }

    private fun country(): String? {
        cachedCountry?.let { return it }
        return try {
            val request = Request.Builder().url(GEO_URL).get().build()
            http.newCall(request).execute().use { res ->
                val text = res.body?.string().orEmpty()
                if (res.isSuccessful) {
                    val country = JSONObject(text).optString("country", "")
                    if (country.isNotEmpty()) cachedCountry = country
                    country
                } else null
            }
        } catch (e: Exception) {
            null
        }
    }
}
