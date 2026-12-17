package com.maxstream.app.player

import com.sun.jna.Memory
import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.StringArray
import java.util.Locale

/**
 * Thin wrapper around libmpv so the UI never touches native types.
 *
 * Video is decoded and converted to packed RGB by mpv's software render API.
 * [videoFrame] is the latest frame; Compose paints it like any other image, so
 * the player and the mini-player can live entirely inside the Compose scene
 * (no native child window, no interop blending, no z-order surprises).
 *
 * Control commands stay on the UI thread; rendering runs on its own thread as
 * required by libmpv's render API.
 */
class PlayerController(
    /** Test/automation overrides applied after the production defaults. */
    private val extraOptions: Map<String, String> = emptyMap(),
) {
    private val lock = Any()
    private val cLibrary: CLibrary? by lazy {
        if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
            null
        } else {
            runCatching { Native.load("c", CLibrary::class.java) }.getOrNull()
        }
    }
    private var library: MpvLibrary? = null
    private var handle: Pointer? = null
    private var eventThread: Thread? = null

    @Volatile
    private var renderTarget: MpvVideoRenderer? = null

    @Volatile
    private var viewportWidth = 0

    @Volatile
    private var viewportHeight = 0

    @Volatile
    private var eventLoopRunning = false

    @Volatile
    private var loaded = false

    @Volatile
    private var released = false

    private var desiredVolume = 80
    private var desiredMute = false

    /**
     * Reason mpv gave up on the current media, or null while it is fine.
     * Set from the event thread, consumed (and cleared) by the player screen so
     * a dead server surfaces once instead of on every poll.
     */
    @Volatile
    private var playbackError: String? = null

    fun consumePlaybackError(): String? {
        val error = playbackError ?: return null
        playbackError = null
        return error
    }

    private data class LoadRequest(
        val url: String,
        val referer: String?,
        val userAgent: String?,
        val origin: String?,
    )

    fun play(url: String, referer: String?, userAgent: String?, origin: String?) {
        synchronized(lock) {
            check(!released) { "Player has been released" }
            ensureInitializedLocked()
            loadLocked(LoadRequest(url, referer, userAgent, origin))
        }
    }

    /**
     * Sets an mpv script-opts string (e.g. "ytdl_hook-ytdl_path=/path/to/yt-dlp").
     * Safe to call before or after initialization; when called before the first
     * [play] it is queued and applied during [ensureInitializedLocked].
     */
    fun setScriptOpts(opts: String) {
        synchronized(lock) {
            val ctx = handle
            if (ctx != null) {
                // Already initialized: apply directly.
                val lib = library ?: return
                lib.mpv_set_property_string(ctx, "script-opts", opts)
            } else {
                // Not yet initialized: merge into extraOptions so the value is
                // applied by ensureInitializedLocked → optionLocked.
                pendingScriptOpts = opts
            }
        }
    }

    @Volatile
    private var pendingScriptOpts: String? = null

    /** True once media has been handed to mpv (cleared by [stop]/[release]). */
    fun hasMedia(): Boolean = loaded && synchronized(lock) { handle != null }

    /** Latest decoded frame, or null until video starts (or after [stop]). */
    val videoFrame: VideoFrame?
        get() = renderTarget?.frame

    /**
     * Output size in physical pixels. Called from the UI as the player window
     * (or mini-player preview) is laid out. Kept as a field so a renderer
     * created later immediately uses the current size.
     */
    fun setVideoViewport(width: Int, height: Int) {
        viewportWidth = width
        viewportHeight = height
        renderTarget?.setViewport(width, height)
    }

    val isPlaying: Boolean
        get() = synchronized(lock) {
            val ctx = handle ?: return false
            if (!loaded) return false
            !flagLocked(ctx, "pause") &&
                !flagLocked(ctx, "idle-active") &&
                !flagLocked(ctx, "eof-reached")
        }

    fun eofReached(): Boolean = synchronized(lock) {
        val ctx = handle ?: return false
        flagLocked(ctx, "eof-reached")
    }

    /** True when mpv is idle (no active file / playback not running). */
    fun isIdle(): Boolean = synchronized(lock) {
        val ctx = handle ?: return true
        if (!loaded) return true
        flagLocked(ctx, "idle-active")
    }

    fun time(): Long = synchronized(lock) {
        val ctx = handle ?: return 0L
        (doubleLocked(ctx, "time-pos") ?: 0.0)
            .takeIf { it.isFinite() && it >= 0.0 }
            ?.times(1000.0)?.toLong() ?: 0L
    }

    fun length(): Long = synchronized(lock) {
        val ctx = handle ?: return 0L
        (doubleLocked(ctx, "duration") ?: 0.0)
            .takeIf { it.isFinite() && it > 0.0 }
            ?.times(1000.0)?.toLong() ?: 0L
    }

    fun playControl() {
        synchronized(lock) {
            val ctx = handle ?: return
            if (flagLocked(ctx, "eof-reached")) {
                runCatching { commandLocked("seek", "0", "absolute+exact") }
            }
            propertyLocked("pause", "no")
        }
    }

    fun pause() {
        synchronized(lock) {
            propertyLocked("pause", "yes")
        }
    }

    fun stop() {
        synchronized(lock) {
            loaded = false
            val ctx = handle ?: return
            runCatching { commandLocked("stop") }
            renderTarget?.clearFrame()
        }
    }

    fun setTime(ms: Long) {
        synchronized(lock) {
            val ctx = handle ?: return
            if (!loaded) return
            val seconds = (ms.coerceAtLeast(0L) / 1000.0)
            runCatching {
                commandLocked("seek", "%.3f".format(Locale.ROOT, seconds), "absolute+exact")
            }
        }
    }

    fun setPosition(frac: Float) {
        synchronized(lock) {
            val ctx = handle ?: return
            if (!loaded) return
            val percent = (frac.coerceIn(0f, 1f) * 100.0)
            runCatching {
                commandLocked(
                    "seek",
                    "%.3f".format(Locale.ROOT, percent),
                    "absolute-percent+exact",
                )
            }
        }
    }

    fun setVolume(pct: Int) {
        synchronized(lock) {
            desiredVolume = pct.coerceIn(0, 100)
            propertyLocked("volume", desiredVolume.toString())
        }
    }

    fun setMute(muted: Boolean) {
        synchronized(lock) {
            desiredMute = muted
            propertyLocked("mute", if (muted) "yes" else "no")
        }
    }

    /** Audio tracks mpv exposes (id + display name), or empty before parsing. */
    fun audioTrackDescriptions(): List<Pair<Int, String>> = synchronized(lock) {
        val ctx = handle ?: return emptyList()
        val count = longLocked(ctx, "track-list/count") ?: return emptyList()
        buildList {
            for (i in 0 until count.coerceIn(0L, 64L)) {
                if (stringLocked(ctx, "track-list/$i/type") != "audio") continue
                val id = longLocked(ctx, "track-list/$i/id") ?: continue
                val title = stringLocked(ctx, "track-list/$i/title").orEmpty().trim()
                val lang = stringLocked(ctx, "track-list/$i/lang").orEmpty().trim()
                val languageName = if (lang.isBlank() || lang.equals("und", true)) {
                    ""
                } else {
                    runCatching {
                        Locale.forLanguageTag(lang).getDisplayLanguage(Locale.ENGLISH)
                    }.getOrDefault("")
                }
                val parts = listOf(title, languageName, lang)
                    .filter { it.isNotBlank() }
                    .distinctBy { it.lowercase() }
                val label = parts.joinToString(" • ").ifBlank { "Track ${id.toInt()}" }
                add(id.toInt() to label)
            }
        }
    }

    /** Currently selected audio track id (-1 = automatic/none). */
    fun currentAudioTrack(): Int = synchronized(lock) {
        val ctx = handle ?: return -1
        val value = stringLocked(ctx, "aid") ?: return -1
        value.toIntOrNull() ?: -1
    }

    /** Selects an audio track by mpv id; -1/0 means automatic. */
    fun selectAudioTrack(id: Int) {
        synchronized(lock) {
            if (id <= 0) propertyLocked("aid", "auto")
            else propertyLocked("aid", id.toString())
        }
    }

    /** Adds an external subtitle track and selects it. Returns its mpv track id, or null. */
    fun setSubtitleFile(path: String): Int? = synchronized(lock) {
        val ctx = handle ?: return null
        // "auto" starts the file as a selected sid; "select" would take an
        // mpv-remembered index and silently ignore the new track.
        runCatching { commandLocked("sub-add", path, "auto") }
        val id = stringLocked(ctx, "sid")?.toIntOrNull()?.takeIf { it > 0 }
        if (id == null) runCatching { commandLocked("sub-add", path, "select") }
        stringLocked(ctx, "sid")?.toIntOrNull()?.takeIf { it > 0 }
    }

    /** Turns subtitles off without disturbing the selected audio track. */
    fun disableSubtitles() {
        synchronized(lock) { propertyLocked("sid", "no") }
    }

    // ── subtitle plumbing ──────────────────────────────────────────────────

    /** mpv ids of the subtitle tracks currently attached (embedded or external). */
    fun subtitleTrackIds(): List<Int> = synchronized(lock) {
        val ctx = handle ?: return emptyList()
        val count = longLocked(ctx, "track-list/count") ?: return emptyList()
        buildList {
            for (i in 0 until count.coerceIn(0L, 64L)) {
                if (stringLocked(ctx, "track-list/$i/type") != "sub") continue
                val id = longLocked(ctx, "track-list/$i/id") ?: continue
                if (id > 0) add(id.toInt())
            }
        }
    }

    /** True when the track is flagged external (no uri = embedded track). */
    fun isExternalSubtitle(id: Int): Boolean = synchronized(lock) {
        val ctx = handle ?: return false
        val count = longLocked(ctx, "track-list/count") ?: return false
        for (i in 0 until count.coerceIn(0L, 64L)) {
            if (longLocked(ctx, "track-list/$i/id")?.toInt() != id) continue
            return stringLocked(ctx, "track-list/$i/external")?.equals("yes", true) == true
        }
        false
    }

    fun selectSubtitle(id: Int) {
        synchronized(lock) {
            if (id <= 0) propertyLocked("sid", "no") else propertyLocked("sid", id.toString())
        }
    }

    fun currentSubtitle(): Int = synchronized(lock) {
        val ctx = handle ?: return -1
        val value = stringLocked(ctx, "sid") ?: return -1
        if (value.equals("no", true) || value.isBlank()) -1 else value.toIntOrNull() ?: -1
    }

    fun togglePlayPause() {
        if (isPlaying) pause() else playControl()
    }

    /** Terminates libmpv. Called on sign-out (after [stop]) and window close. */
    fun release() {
        synchronized(lock) {
            released = true
            releaseLocked()
        }
    }

    /** Allows a released controller to be reused after a profile switch. */
    fun revive() {
        synchronized(lock) { released = false }
    }

    // ── libmpv plumbing ────────────────────────────────────────────────────

    private fun ensureInitializedLocked() {
        if (handle != null) return

        // libmpv aborts mpv_create() with a NULL handle when LC_NUMERIC is not
        // "C". JVMs inherit the user's locale (C.UTF-8 here), so pin it first.
        cLibrary?.let { runCatching { it.setlocale(1, "C") } }

        val lib = MpvRuntime.load()
        val ctx = lib.mpv_create() ?: throw MpvException("mpv_create() returned NULL")
        library = lib
        handle = ctx
        var renderer: MpvVideoRenderer? = null

        try {
            optionLocked("config", "no")
            optionLocked("terminal", "no")
            optionLocked("input-default-bindings", "no")
            optionLocked("input-builtin-bindings", "no")
            optionLocked("input-vo-keyboard", "no")
            optionLocked("input-cursor", "no")
            optionLocked("osc", "no")
            optionLocked("osd-level", "0")
            optionLocked("osd-bar", "no")
            optionLocked("force-window", "no")
            optionLocked("keep-open", "no")
            optionLocked("idle", "yes")
            optionLocked("audio-client-name", "MaxStream")
            optionLocked("title", "MaxStream")
            optionLocked("hwdec", "auto-safe")
            optionLocked("cache", "yes")
            optionLocked("demuxer-max-bytes", "256MiB")
            optionLocked("demuxer-max-back-bytes", "64MiB")
            optionLocked("network-timeout", "30")
            optionLocked("sub-auto", "no")
            optionLocked("audio-file-auto", "no")
            optionLocked("ytdl", "no")
            // The software render API owns the video output; do not let mpv
            // create a window or pump frames through a GPU context.
            optionLocked("vo", "libmpv")
            optionLocked("sw-fast", "yes")
            // The UI paints at its own pace; mpv must not block the render
            // thread waiting for a display's vsync.
            optionLocked("video-timing-offset", "0")
            extraOptions.forEach { (name, value) -> optionLocked(name, value) }
            pendingScriptOpts?.let { optionLocked("script-opts", it) }

            val video = MpvVideoRenderer(lib, ctx)
            renderer = video
            video.create()
            video.setViewport(viewportWidth, viewportHeight)

            val rc = lib.mpv_initialize(ctx)
            if (rc < 0) throw MpvException("mpv_initialize failed: ${error(lib, rc)}")

            video.start()
            renderTarget = video
            applyAudioLocked(ctx)
            startEventLoopLocked(lib, ctx)
        } catch (t: Throwable) {
            runCatching { renderer?.stop() }
            if (renderTarget === renderer) renderTarget = null
            runCatching { lib.mpv_terminate_destroy(ctx) }
            library = null
            handle = null
            throw t
        }
    }

    private fun loadLocked(request: LoadRequest) {
        val ctx = handle ?: throw MpvException("mpv is not initialized")
        playbackError = null
        configureHeadersLocked(ctx, request.referer, request.userAgent, request.origin)
        val rc = commandLocked("loadfile", request.url, "replace")
        if (rc < 0) throw MpvException("mpv could not open the stream: ${error(library, rc)}")
        loaded = true
    }

    private fun configureHeadersLocked(
        ctx: Pointer,
        referer: String?,
        userAgent: String?,
        origin: String?,
    ) {
        propertyLocked("referrer", referer.orEmpty())
        propertyLocked("user-agent", userAgent.orEmpty())
        runCatching { commandLocked("change-list", "http-header-fields", "clr", "") }
        if (!origin.isNullOrBlank()) {
            runCatching {
                commandLocked("change-list", "http-header-fields", "append", "Origin: $origin")
            }
        }
    }

    private fun applyAudioLocked(ctx: Pointer) {
        propertyLocked("volume", desiredVolume.toString())
        propertyLocked("mute", if (desiredMute) "yes" else "no")
    }

    private fun startEventLoopLocked(lib: MpvLibrary, ctx: Pointer) {
        eventLoopRunning = true
        eventThread = Thread({
            while (eventLoopRunning) {
                val event = runCatching { lib.mpv_wait_event(ctx, 0.5) }.getOrNull()
                    ?: break
                runCatching { handleEventLocked(lib, event) }
            }
        }, "maxstream-mpv-events").apply {
            isDaemon = true
            start()
        }
    }

    /**
     * mpv_event is `{ int event_id; int error; uint64 reply_userdata; void *data }`
     * (the pointer sits at offset 16 on both 32- and 64-bit layouts), and
     * mpv_event_end_file starts with `{ int reason; int error; }`.
     */
    private fun handleEventLocked(lib: MpvLibrary, event: Pointer) {
        if (event.getInt(0) != MPV_EVENT_END_FILE) return
        val data = event.getPointer(16) ?: return
        val reason = data.getInt(0)
        // reason 4 = MPV_END_FILE_REASON_ERROR: the stream itself failed, as
        // opposed to EOF or the playlist moving on. EOF with a non-success
        // error code (interrupted network, rejected request) is treated the
        // same way so failover still fires when mpv reports EOF instead of ERROR.
        val isError = reason == MPV_END_FILE_REASON_ERROR
        val isFailedEof = reason == 0 && data.getInt(4) != 0
        if (!isError && !isFailedEof) return
        if (!loaded) return
        val code = data.getInt(4)
        playbackError = runCatching { lib.mpv_error_string(code) }.getOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: "playback failed (mpv error $code)"
    }

    private fun releaseLocked() {
        loaded = false
        eventLoopRunning = false
        val lib = library
        val ctx = handle
        if (lib != null && ctx != null) {
            runCatching { lib.mpv_wakeup(ctx) }
        }
        // libmpv requires the render context to be destroyed before the core.
        runCatching { renderTarget?.stop() }
        renderTarget = null
        eventThread?.let { thread ->
            runCatching { thread.join(2_000) }
            if (thread.isAlive) {
                System.err.println("PlayerController: mpv event thread did not stop in time")
            }
        }
        eventThread = null
        if (lib != null && ctx != null) {
            runCatching { lib.mpv_terminate_destroy(ctx) }
        }
        handle = null
        library = null
    }

    private fun propertyLocked(name: String, value: String) {
        val lib = library ?: return
        val ctx = handle ?: return
        lib.mpv_set_property_string(ctx, name, value)
    }

    private fun optionLocked(name: String, value: String) {
        val lib = library ?: return
        val ctx = handle ?: return
        lib.mpv_set_option_string(ctx, name, value)
    }

    private companion object {
        const val MPV_EVENT_END_FILE = 7
        const val MPV_END_FILE_REASON_ERROR = 4
    }

    private fun commandLocked(vararg args: String): Int {
        val lib = library ?: return -1
        val ctx = handle ?: return -1
        val array = StringArray(args, "UTF-8")
        return lib.mpv_command(ctx, array)
    }

    private fun stringLocked(ctx: Pointer, name: String): String? {
        val lib = library ?: return null
        val pointer = lib.mpv_get_property_string(ctx, name) ?: return null
        return try {
            pointer.getString(0, "UTF-8")
        } finally {
            lib.mpv_free(pointer)
        }
    }

    private fun doubleLocked(ctx: Pointer, name: String): Double? {
        val lib = library ?: return null
        val mem = Memory(8)
        val rc = lib.mpv_get_property(ctx, name, MpvFormat.DOUBLE, mem)
        return if (rc >= 0) mem.getDouble(0) else null
    }

    private fun longLocked(ctx: Pointer, name: String): Long? {
        val lib = library ?: return null
        val mem = Memory(8)
        val rc = lib.mpv_get_property(ctx, name, MpvFormat.INT64, mem)
        return if (rc >= 0) mem.getLong(0) else null
    }

    private fun flagLocked(ctx: Pointer, name: String): Boolean {
        val lib = library ?: return false
        val mem = Memory(4)
        val rc = lib.mpv_get_property(ctx, name, MpvFormat.FLAG, mem)
        return rc >= 0 && mem.getInt(0) != 0
    }

    private fun error(lib: MpvLibrary?, code: Int): String {
        if (lib == null) return "error $code"
        return runCatching { lib.mpv_error_string(code) }.getOrNull() ?: "error $code"
    }
}
