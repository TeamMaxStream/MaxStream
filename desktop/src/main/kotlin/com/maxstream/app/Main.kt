package com.maxstream.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import com.maxstream.app.data.AppPrefs
import com.maxstream.app.data.cloud.AppSession
import com.maxstream.app.data.cloud.ProfileStore
import com.maxstream.app.download.DownloadManager
import com.maxstream.app.player.MpvRuntime
import com.maxstream.app.player.PlaybackSession
import com.maxstream.app.resources.Res
import com.maxstream.app.resources.app_icon
import com.maxstream.app.ui.Shell
import com.maxstream.app.ui.theme.DesktopTheme
import com.maxstream.app.update.UpdateService
import org.jetbrains.compose.resources.painterResource

fun main() {
    // One-time bootstrap, strictly before the first composition. Running these
    // inside application { } would re-execute them on every recomposition
    // (re-reading AppSession could clobber an in-flight token refresh).
    var mpvError: String? = null
    runCatching { MpvRuntime.ensure() }
        .onFailure { e ->
            System.err.println("libmpv runtime init failed (playback will not start): $e")
            mpvError = e.message ?: e.javaClass.simpleName
        }
    runCatching { AppSession.restore() }
        .onFailure { e -> System.err.println("Session restore failed (signed out): $e") }
    runCatching { ProfileStore.restoreLocal() }
        .onFailure { e -> System.err.println("Profile restore failed: $e") }
    runCatching { AppPrefs.restore() }
        .onFailure { e -> System.err.println("Prefs restore failed (defaults used): $e") }
    runCatching { DownloadManager.restore() }
        .onFailure { e -> System.err.println("Download queue restore failed: $e") }
    // Non-blocking: the shell paints immediately, the banner appears if a
    // newer desktop build is published.
    UpdateService.checkInBackground()

    application {
        val windowState = rememberWindowState(width = 1320.dp, height = 840.dp)
        Window(
            onCloseRequest = {
                // Stop the event loop and unload the native library before the JVM
                // exits; otherwise libmpv's threads can keep the process alive.
                runCatching { PlaybackSession.stop() }
                runCatching { PlaybackSession.controller.release() }
                exitApplication()
            },
            state = windowState,
            title = "MaxStream",
            icon = painterResource(Res.drawable.app_icon),
        ) {
            DesktopTheme(useDarkTheme = true, kids = false) {
                val capturedError = mpvError
                if (capturedError != null) {
                    // Show a readable error screen instead of a blank window so
                    // users know exactly what failed and what to do about it.
                    var dismissed by remember { mutableStateOf(false) }
                    if (!dismissed) {
                        Surface(Modifier.fillMaxSize()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(40.dp),
                                verticalArrangement = Arrangement.Center,
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(
                                    "Failed to start playback engine",
                                    style = MaterialTheme.typography.headlineSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.error,
                                )
                                Spacer(Modifier.height(16.dp))
                                Text(
                                    "MaxStream could not load libmpv. Browsing and downloading " +
                                        "still work, but video playback will not be available until " +
                                        "this is resolved.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.widthIn(max = 560.dp),
                                )
                                Spacer(Modifier.height(12.dp))
                                Text(
                                    "Detail: $capturedError",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.widthIn(max = 560.dp),
                                )
                                Spacer(Modifier.height(24.dp))
                                Button(onClick = { dismissed = true }) {
                                    Text("Continue to app")
                                }
                            }
                        }
                    } else {
                        Shell(windowState = windowState)
                    }
                } else {
                    Shell(windowState = windowState)
                }
            }
        }
    }
}
