package com.maxstream.app.data.repository

import android.content.Context
import com.maxstream.app.data.local.ProfileData
import com.maxstream.app.data.local.ProfileScope
import com.maxstream.app.data.local.SessionManager
import com.maxstream.app.data.repository.AuthRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Reads/writes profiles to Firebase RTDB via REST API.
 * Profiles live at `users/$uid/profiles/` — same path the Flutter phone app
 * writes to, so profiles created on phone auto-appear on TV and vice versa.
 *
 * No Firebase SDK needed — pure OkHttp + REST, matching CloudSyncRepository.
 */
object ProfileRepository {
    private const val PROJECT_ID = "maxstream-8effc"
    private const val RTDB_BASE = "https://$PROJECT_ID-default-rtdb.firebaseio.com"
    private val JSON = "application/json".toMediaType()

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    private fun rtdbUrl(path: String, context: Context): String {
        val token = SessionManager.idToken(context)
        val base = "$RTDB_BASE$path.json"
        return if (token.isNotEmpty()) "$base?auth=$token" else base
    }

    private suspend fun ensureFreshToken(context: Context) {
        if (SessionManager.idToken(context).isEmpty()) return
        AuthRepository.ensureFreshIdToken(context)
    }

    // ── Read ──────────────────────────────────────────────────────────

    /** Fetch all profiles from RTDB and cache locally. */
    suspend fun pullProfiles(context: Context): List<ProfileData> =
        pullProfilesWithStatus(context).first

    /**
     * Fetch all profiles from RTDB and cache locally.
     * Returns (profiles, pullSucceeded, errorMessage) so callers can tell a
     * genuine empty account apart from a failed read and avoid overwriting
     * cloud profiles, and can surface the failure reason on screen.
     */
    suspend fun pullProfilesWithStatus(context: Context): Triple<List<ProfileData>, Boolean, String> =
        withContext(Dispatchers.IO) {
            val uid = AuthRepository.ensureUid(context)
            if (uid.isEmpty()) {
                return@withContext Triple(ProfileScope.getCachedProfiles(context), false, "No session uid")
            }

            ensureFreshToken(context)

            val path = "/users/$uid/profiles"
            var lastError = ""

            // Attempt the read; on 401/403 force a token refresh and retry once.
            for (attempt in 0..1) {
                if (attempt == 1) {
                    val refreshed = AuthRepository.refreshIdToken(context)
                    if (refreshed == null) {
                        // Could not refresh; stop trying.
                        break
                    }
                }
                val request = Request.Builder().url(rtdbUrl(path, context)).get().build()
                try {
                    client.newCall(request).execute().use { response ->
                        if (!response.isSuccessful) {
                            lastError = "HTTP ${response.code}"
                            android.util.Log.e("ProfileRepository", "$lastError for uid=$uid")
                            // Only retry on auth failures.
                            if (response.code == 401 || response.code == 403) {
                                return@use // trigger retry
                            }
                            // Non-auth failure: no retry.
                            return@withContext Triple(ProfileScope.getCachedProfiles(context), false, lastError)
                        }

                        val text = response.body?.string()
                        if (text.isNullOrBlank() || text == "null") {
                            ProfileScope.cacheProfiles(context, emptyList())
                            return@withContext Triple(emptyList(), true, "")
                        }

                        val data = JSONObject(text)
                        val profiles = data.keys().asSequence().map { key ->
                            ProfileData.fromJson(data.getJSONObject(key))
                        }.toList()

                        ProfileScope.cacheProfiles(context, profiles)
                        return@withContext Triple(profiles, true, "")
                    }
                } catch (e: Exception) {
                    lastError = e.message ?: "network error"
                    android.util.Log.e("ProfileRepository", "Network error: $lastError", e)
                    return@withContext Triple(ProfileScope.getCachedProfiles(context), false, lastError)
                }
            }

            Triple(ProfileScope.getCachedProfiles(context), false, lastError.ifEmpty { "Pull failed" })
        }

    /** Push a full profile list to RTDB (replaces all profiles). Returns true on success. */
    suspend fun pushProfiles(context: Context, profiles: List<ProfileData>): Boolean = withContext(Dispatchers.IO) {
        val uid = AuthRepository.ensureUid(context)
        if (uid.isEmpty()) {
            android.util.Log.e("ProfileRepository", "push skipped: no uid")
            return@withContext false
        }

        ensureFreshToken(context)

        val path = "/users/$uid/profiles"
        val body = JSONObject().apply {
            profiles.forEach { put(it.id, it.toJson()) }
        }.toString()

        val request = Request.Builder()
            .url(rtdbUrl(path, context))
            .put(body.toRequestBody(JSON))
            .build()

        return@withContext try {
            client.newCall(request).execute().use { response ->
                val ok = response.isSuccessful
                if (!ok) android.util.Log.e("ProfileRepository", "push failed: HTTP ${response.code}")
                if (ok) ProfileScope.cacheProfiles(context, profiles)
                ok
            }
        } catch (e: Exception) {
            android.util.Log.e("ProfileRepository", "push exception: ${e.message}", e)
            false
        }
    }

    /** Create a new profile and push to cloud. */
    suspend fun createProfile(
        context: Context,
        name: String,
        colorIndex: Int = 0,
        iconCodePoint: Int = 0xe4ff,
        isKids: Boolean = false,
    ): ProfileData? {
        val existing = ProfileScope.getCachedProfiles(context)
        if (existing.size >= 5) return null

        val id = "p_${System.currentTimeMillis()}_${(System.currentTimeMillis() % 100000).toString().padStart(5, '0')}"
        val profile = ProfileData(
            id = id,
            name = name,
            colorIndex = colorIndex,
            iconCodePoint = iconCodePoint,
            isKids = isKids,
        )

        val updated = existing + profile
        val ok = pushProfiles(context, updated)
        if (!ok) {
            android.util.Log.e("ProfileRepository", "createProfile push failed")
            return null
        }
        return profile
    }

    /** Delete a profile by ID and push to cloud. */
    suspend fun deleteProfile(context: Context, profileId: String): Boolean {
        val existing = ProfileScope.getCachedProfiles(context)
        if (existing.size <= 1) return false

        val updated = existing.filter { it.id != profileId }
        pushProfiles(context, updated)

        if (ProfileScope.activeProfileId(context) == profileId) {
            ProfileScope.setActiveProfileId(context, updated.first().id)
        }
        return true
    }
}
