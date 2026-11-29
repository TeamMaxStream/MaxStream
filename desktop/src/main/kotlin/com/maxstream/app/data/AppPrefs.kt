package com.maxstream.app.data

import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Paths

/**
 * Local user preferences persisted under ~/.maxstream/preferences.json so
 * Settings choices survive restarts.
 */
object AppPrefs {

    // ── Appearance ───────────────────────────────────────────────────────────

    /** Material dark/light choice from Settings or the sidebar toggle. */
    var darkTheme: Boolean = true
        private set

    // ── Streaming / playback ─────────────────────────────────────────────────

    /** Settings → Streaming → Default quality label ("Auto", "720p", …). */
    var defaultQuality: String = "Auto"
        private set

    // ── Subtitle settings ────────────────────────────────────────────────────

    /** Subtitle text colour as a hex string, e.g. "#FFFFFF". */
    var subtitleTextColor: String = "#FFFFFF"
        private set

    /** Subtitle font size in sp. */
    var subtitleFontSize: Float = 16f
        private set

    /** Background colour hex. */
    var subtitleBgColor: String = "#000000"
        private set

    /** Background opacity 0–1. */
    var subtitleBgOpacity: Float = 0.6f
        private set

    /** Edge type: "none" | "outline" | "dropShadow". */
    var subtitleEdgeType: String = "outline"
        private set

    /** Edge colour hex. */
    var subtitleEdgeColor: String = "#000000"
        private set

    /** Whether a text shadow is applied. */
    var subtitleTextShadow: Boolean = false
        private set

    /** Text shadow colour hex. */
    var subtitleShadowColor: String = "#000000"
        private set

    /** Vertical position: "bottom" | "top". */
    var subtitlePosition: String = "bottom"
        private set

    // ── Download settings ────────────────────────────────────────────────────

    /** Download quality label: "auto" | "360" | "480" | "720" | "1080". */
    var downloadQuality: String = "auto"
        private set

    /** Whether to auto-delete a downloaded title after it finishes playing. */
    var downloadAutoDeleteAfterWatch: Boolean = false
        private set

    // ── Streaming provider preferences ───────────────────────────────────────

    /**
     * Set of TMDB provider IDs the user has enabled notifications for.
     * Stored as a comma-separated string in JSON.
     */
    var preferredProviderIds: Set<Int> = emptySet()
        private set

    // ── Restore / persist ────────────────────────────────────────────────────

    fun restore() {
        try {
            val f = file()
            if (Files.exists(f)) {
                val o = JSONObject(Files.readString(f))
                darkTheme = o.optBoolean("darkTheme", true)
                defaultQuality = o.optString("defaultQuality", "Auto").ifBlank { "Auto" }

                subtitleTextColor = o.optString("subtitleTextColor", "#FFFFFF").ifBlank { "#FFFFFF" }
                subtitleFontSize = o.optDouble("subtitleFontSize", 16.0).toFloat().coerceIn(10f, 36f)
                subtitleBgColor = o.optString("subtitleBgColor", "#000000").ifBlank { "#000000" }
                subtitleBgOpacity = o.optDouble("subtitleBgOpacity", 0.6).toFloat().coerceIn(0f, 1f)
                subtitleEdgeType = o.optString("subtitleEdgeType", "outline").ifBlank { "outline" }
                subtitleEdgeColor = o.optString("subtitleEdgeColor", "#000000").ifBlank { "#000000" }
                subtitleTextShadow = o.optBoolean("subtitleTextShadow", false)
                subtitleShadowColor = o.optString("subtitleShadowColor", "#000000").ifBlank { "#000000" }
                subtitlePosition = o.optString("subtitlePosition", "bottom").ifBlank { "bottom" }

                downloadQuality = o.optString("downloadQuality", "auto").ifBlank { "auto" }
                downloadAutoDeleteAfterWatch = o.optBoolean("downloadAutoDeleteAfterWatch", false)

                preferredProviderIds = o.optString("preferredProviderIds", "")
                    .split(",").mapNotNull { it.trim().toIntOrNull() }.toSet()
            }
        } catch (e: Exception) {
            System.err.println("AppPrefs: could not read preferences, using defaults: $e")
        }
    }

    fun setDarkTheme(value: Boolean) { darkTheme = value; persist() }
    fun setDefaultQuality(value: String) { defaultQuality = value.ifBlank { "Auto" }; persist() }

    fun setSubtitleTextColor(v: String) { subtitleTextColor = v; persist() }
    fun setSubtitleFontSize(v: Float) { subtitleFontSize = v.coerceIn(10f, 36f); persist() }
    fun setSubtitleBgColor(v: String) { subtitleBgColor = v; persist() }
    fun setSubtitleBgOpacity(v: Float) { subtitleBgOpacity = v.coerceIn(0f, 1f); persist() }
    fun setSubtitleEdgeType(v: String) { subtitleEdgeType = v; persist() }
    fun setSubtitleEdgeColor(v: String) { subtitleEdgeColor = v; persist() }
    fun setSubtitleTextShadow(v: Boolean) { subtitleTextShadow = v; persist() }
    fun setSubtitleShadowColor(v: String) { subtitleShadowColor = v; persist() }
    fun setSubtitlePosition(v: String) { subtitlePosition = v; persist() }

    fun setDownloadQuality(v: String) { downloadQuality = v; persist() }
    fun setDownloadAutoDeleteAfterWatch(v: Boolean) { downloadAutoDeleteAfterWatch = v; persist() }

    fun toggleProvider(id: Int, enabled: Boolean) {
        preferredProviderIds = if (enabled) preferredProviderIds + id else preferredProviderIds - id
        persist()
    }

    /** Target height for the preferred streaming quality; 0 = Auto. */
    fun defaultQualityHeight(): Int = when (defaultQuality) {
        "480p" -> 480
        "720p" -> 720
        "1080p" -> 1080
        "4K" -> 2160
        else -> 0
    }

    /** Target height for the download quality; 0 = Auto (highest available). */
    fun downloadQualityHeight(): Int = when (downloadQuality) {
        "360" -> 360
        "480" -> 480
        "720" -> 720
        "1080" -> 1080
        else -> 0
    }

    private fun persist() {
        try {
            com.maxstream.app.core.AtomicFiles.write(
                file(),
                JSONObject()
                    .put("darkTheme", darkTheme)
                    .put("defaultQuality", defaultQuality)
                    .put("subtitleTextColor", subtitleTextColor)
                    .put("subtitleFontSize", subtitleFontSize.toDouble())
                    .put("subtitleBgColor", subtitleBgColor)
                    .put("subtitleBgOpacity", subtitleBgOpacity.toDouble())
                    .put("subtitleEdgeType", subtitleEdgeType)
                    .put("subtitleEdgeColor", subtitleEdgeColor)
                    .put("subtitleTextShadow", subtitleTextShadow)
                    .put("subtitleShadowColor", subtitleShadowColor)
                    .put("subtitlePosition", subtitlePosition)
                    .put("downloadQuality", downloadQuality)
                    .put("downloadAutoDeleteAfterWatch", downloadAutoDeleteAfterWatch)
                    .put("preferredProviderIds", preferredProviderIds.joinToString(","))
                    .toString(),
            )
        } catch (e: Exception) {
            System.err.println("AppPrefs: failed to persist preferences: $e")
        }
    }

    private fun file() = Paths.get(System.getProperty("user.home"), ".maxstream", "preferences.json")
}
