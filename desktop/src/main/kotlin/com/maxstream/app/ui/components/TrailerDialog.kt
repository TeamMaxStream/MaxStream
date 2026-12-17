package com.maxstream.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.OpenInBrowser
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.maxstream.app.data.model.Trailer
import com.maxstream.app.player.PlayerController
import com.maxstream.app.player.VideoFrame
import com.maxstream.app.player.YtDlp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import org.jetbrains.skia.Image
import org.jetbrains.skia.Rect
import java.awt.Desktop
import java.net.URI

/**
 * Full-width in-app trailer player dialog. Uses a dedicated [PlayerController]
 * with ytdl enabled so YouTube URLs play through libmpv without touching the
 * shared playback session.
 *
 * Falls back gracefully: if ytdl isn't available (mpv built without it) the
 * dialog shows an error with a "Open in browser" button.
 */
@Composable
fun TrailerDialog(
    trailer: Trailer,
    title: String? = null,
    onDismiss: () -> Unit,
) {
    // Dedicated controller with ytdl enabled — isolated from the main session.
    //
    // yt-dlp's default (web) client returns googlevideo URLs that answer 403 to
    // anything but YouTube's own player, which is what made the trailer load and
    // then stall forever on a paused black frame. The android_vr client hands
    // back a plain progressive MP4 that serves 206 to libmpv.
    //
    // YtDlp.path() may download yt-dlp on first call; it must never run on the
    // composition thread. The controller is created with no yt-dlp path and the
    // path is applied asynchronously before play() is called.
    val controller = remember {
        PlayerController(
            extraOptions = mapOf(
                "ytdl" to "yes",
                "ytdl-raw-options" to "extractor-args=youtube:player_client=android_vr,web,ios,tv",
            ),
        )
    }

    var loadError by remember { mutableStateOf<String?>(null) }
    var retryToken by remember { mutableIntStateOf(0) }
    var playMode by remember { mutableIntStateOf(0) } // 0 = direct (yt-dlp), 1 = ytdl hook
    var buffering by remember { mutableStateOf(true) }
    var playing by remember { mutableStateOf(false) }
    var fraction by remember { mutableFloatStateOf(0f) }
    var eof by remember { mutableStateOf(false) }

    // Start playback once and clean up on dismiss.
    // YtDlp.path() may block to download yt-dlp on first call, so the entire
    // launch runs on IO. The script-opts property is set on the controller
    // *before* play() so mpv picks up the yt-dlp path before it hooks ytdl.
    LaunchedEffect(trailer.watchUrl, retryToken, playMode) {
        buffering = true
        loadError = null
        eof = false
        withContext(Dispatchers.IO) {
            val ytDlpPath = runCatching { YtDlp.path() }.getOrNull()
            runCatching {
                if (ytDlpPath != null && playMode == 1) {
                    controller.setScriptOpts("ytdl_hook-ytdl_path=$ytDlpPath")
                }
                val directUrl = if (playMode == 0 && ytDlpPath != null) {
                    YtDlp.resolve(trailer.watchUrl, ytDlpPath)
                } else null
                if (directUrl != null) {
                    controller.play(
                        url = directUrl,
                        referer = "https://www.youtube.com/",
                        userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                        origin = "https://www.youtube.com",
                    )
                } else {
                    controller.play(
                        url = trailer.watchUrl,
                        referer = null,
                        userAgent = null,
                        origin = null,
                    )
                }
            }.onFailure { e ->
                withContext(Dispatchers.Main) {
                    loadError = "Could not load trailer: ${e.message?.take(120)}"
                    buffering = false
                }
            }
        }
    }

    // Poll playback state at ~30 fps.
    LaunchedEffect(controller) {
        val startedAt = System.currentTimeMillis()
        while (isActive) {
            val hasMedia = runCatching { controller.hasMedia() }.getOrDefault(false)
            playing = runCatching { controller.isPlaying }.getOrDefault(false)
            eof = runCatching { controller.eofReached() }.getOrDefault(false)
            if (hasMedia && playing) buffering = false
            // Nothing at all after 25s: try the other method once, then give up.
            if (buffering && loadError == null &&
                runCatching { controller.time() }.getOrDefault(0L) == 0L &&
                System.currentTimeMillis() - startedAt > 25_000L
            ) {
                if (playMode == 0) {
                    playMode = 1
                    retryToken++
                } else {
                    buffering = false
                    loadError = "The trailer did not start. YouTube may be blocked or yt-dlp is missing."
                }
            }
            runCatching { controller.consumePlaybackError() }.getOrNull()?.let { error ->
                if (playMode == 0) {
                    playMode = 1
                    retryToken++
                } else {
                    buffering = false
                    loadError = "Could not load trailer: $error"
                }
            }
            val length = runCatching { controller.length() }.getOrDefault(0L)
            val pos = runCatching { controller.time() }.getOrDefault(0L)
            fraction = if (length > 0L) (pos.toFloat() / length).coerceIn(0f, 1f) else 0f
            delay(33)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { controller.stop() }
            runCatching { controller.release() }
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier.widthIn(max = 900.dp),
            shape = RoundedCornerShape(16.dp),
            color = Color(0xFF0D0D0D),
            shadowElevation = 32.dp,
        ) {
            Column {
                // ── Title bar ─────────────────────────────────────────────────
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            (title ?: trailer.name).ifBlank { "Trailer" },
                            color = Color.White,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 15.sp,
                        )
                        if (title != null && trailer.name.isNotBlank() && !trailer.name.equals(title, true)) {
                            Text(
                                trailer.name,
                                color = Color.White.copy(alpha = 0.6f),
                                fontSize = 12.sp,
                            )
                        }
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Default.Close, "Close", tint = Color.White.copy(alpha = 0.7f))
                    }
                }

                // ── Video area ────────────────────────────────────────────────
                Box(
                    Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .background(Color.Black),
                    contentAlignment = Alignment.Center,
                ) {
                    val error = loadError
                    when {
                        error != null -> {
                            // Error state: show message + fallback browser button.
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                                modifier = Modifier.padding(32.dp),
                            ) {
                                Text(
                                    error,
                                    color = Color.White.copy(alpha = 0.8f),
                                    fontSize = 13.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Spacer(Modifier.height(16.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton(onClick = { playMode = 0; retryToken++ }) {
                                        Icon(
                                            Icons.Default.Replay,
                                            null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text("Retry", color = MaterialTheme.colorScheme.primary)
                                    }
                                    TextButton(onClick = {
                                        runCatching { Desktop.getDesktop().browse(URI(trailer.watchUrl)) }
                                        onDismiss()
                                    }) {
                                        Icon(
                                            Icons.Default.OpenInBrowser,
                                            null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text("Open in browser", color = MaterialTheme.colorScheme.primary)
                                    }
                                }
                            }
                        }
                        else -> {
                            // Live video surface using the dedicated controller.
                            TrailerVideoSurface(
                                controller = controller,
                                modifier = Modifier.fillMaxSize(),
                            )
                            // Buffering spinner overlays the video until first frame.
                            if (buffering) {
                                CircularProgressIndicator(
                                    color = Color.White,
                                    strokeWidth = 3.dp,
                                    modifier = Modifier.size(48.dp),
                                )
                            }
                        }
                    }
                }

                // ── Controls ──────────────────────────────────────────────────
                if (loadError == null) {
                    LinearProgressIndicator(
                        progress = { fraction },
                        modifier = Modifier.fillMaxWidth().height(3.dp),
                        color = MaterialTheme.colorScheme.primary,
                        trackColor = Color.White.copy(alpha = 0.12f),
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        // Play/Pause or Replay
                        Box(
                            Modifier
                                .size(40.dp)
                                .background(Color.White.copy(alpha = 0.1f), CircleShape)
                                .appClickable(cornerRadius = 20.dp) {
                                    when {
                                        eof -> {
                                            controller.setTime(0L)
                                            controller.playControl()
                                            eof = false
                                        }
                                        playing -> controller.pause()
                                        else -> controller.playControl()
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                when {
                                    eof -> Icons.Default.Replay
                                    playing -> Icons.Default.Pause
                                    else -> Icons.Default.PlayArrow
                                },
                                contentDescription = "Play/Pause",
                                tint = Color.White,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = {
                            runCatching { Desktop.getDesktop().browse(URI(trailer.watchUrl)) }
                        }) {
                            Icon(
                                Icons.Default.OpenInBrowser,
                                null,
                                tint = Color.White.copy(alpha = 0.6f),
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(Modifier.width(4.dp))
                            Text("YouTube", color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

/**
 * Draws frames from an arbitrary [PlayerController], not the shared
 * [PlaybackSession]. Identical rendering logic to [PlayerSurface] but
 * controller-independent.
 */
@Composable
private fun TrailerVideoSurface(
    controller: PlayerController,
    modifier: Modifier = Modifier,
) {
    var frame by remember { mutableStateOf<VideoFrame?>(null) }

    LaunchedEffect(controller) {
        var lastRevision = -1L
        while (isActive) {
            val next = controller.videoFrame
            if (next == null) {
                if (frame != null) frame = null
                lastRevision = -1L
            } else if (next.revision != lastRevision) {
                frame = next
                lastRevision = next.revision
            }
            delay(8)
        }
    }

    Box(
        modifier
            .clipToBounds()
            .background(Color.Black)
            .onSizeChanged { size -> controller.setVideoViewport(size.width, size.height) }
            .drawBehind {
                val current = frame ?: return@drawBehind
                drawIntoCanvas { canvas ->
                    val image = Image.makeRaster(current.info, current.data, current.rowBytes)
                    try {
                        canvas.nativeCanvas.drawImageRect(
                            image,
                            Rect.makeWH(current.width.toFloat(), current.height.toFloat()),
                            Rect.makeWH(size.width, size.height),
                        )
                    } finally {
                        image.close()
                    }
                }
            },
    )
}
