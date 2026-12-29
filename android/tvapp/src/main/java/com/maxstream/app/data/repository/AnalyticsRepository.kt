package com.maxstream.app.data.repository

import android.content.Context
import com.maxstream.app.data.local.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Records one daily "active user" record per account for the TV app, written
 * to the shared Firebase RTDB node `analytics/activity/{yyyy-MM-dd}/{uid}`.
 * Uses the same account UID as phone/desktop/web so a user is counted once per
 * day across every app.
 */
object AnalyticsRepository {
    private const val RTDB_BASE = "https://maxstream-8effc-default-rtdb.firebaseio.com"
    private const val GEO_URL = "https://maxstream-extractor.maxstream123.workers.dev/v1/geo"
    private const val PREFS = "analytics_prefs"
    private const val PLATFORM = "tv"
    private val JSON = "application/json".toMediaType()

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()
    }

    suspend fun recordActivity(context: Context) {
        val uid = SessionManager.uid(context)
        val token = SessionManager.idToken(context)
        if (uid.isEmpty() || token.isEmpty()) return
        withContext(Dispatchers.IO) {
            try {
                val now = java.util.Calendar.getInstance()
                val date = String.format(
                    "%04d-%02d-%02d",
                    now.get(java.util.Calendar.YEAR),
                    now.get(java.util.Calendar.MONTH) + 1,
                    now.get(java.util.Calendar.DAY_OF_MONTH),
                )
                val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val lastKey = prefs.getString("last_key_$PLATFORM", "")
                val key = "${uid}_${PLATFORM}_$date"
                if (lastKey == key) return@withContext

                val country = country(context, prefs)
                val body = JSONObject().apply {
                    put("email", SessionManager.email(context))
                    put("country", country)
                    put("lastSeen", System.currentTimeMillis())
                    put("platforms", JSONObject().put(PLATFORM, true))
                }
                val url = "$RTDB_BASE/analytics/activity/$date/$uid.json?auth=$token"
                val request = Request.Builder()
                    .url(url)
                    .patch(body.toString().toRequestBody(JSON))
                    .build()
                client.newCall(request).execute().use { res ->
                    if (res.isSuccessful) {
                        prefs.edit().putString("last_key_$PLATFORM", key).apply()
                    } else {
                        android.util.Log.w("AnalyticsRepository", "PATCH failed: ${res.code}")
                    }
                }
            } catch (e: Exception) {
                android.util.Log.w("AnalyticsRepository", "recordActivity failed: ${e.message}")
            }
        }
    }

    private fun country(context: Context, prefs: android.content.SharedPreferences): String {
        prefs.getString("country", "")?.takeIf { it.isNotEmpty() }?.let { return it }
        return try {
            val request = Request.Builder().url(GEO_URL).get().build()
            client.newCall(request).execute().use { res ->
                val text = res.body?.string().orEmpty()
                if (res.isSuccessful) {
                    val country = JSONObject(text).optString("country", "")
                    if (country.isNotEmpty()) prefs.edit().putString("country", country).apply()
                    country
                } else ""
            }
        } catch (e: Exception) {
            ""
        }
    }
}
