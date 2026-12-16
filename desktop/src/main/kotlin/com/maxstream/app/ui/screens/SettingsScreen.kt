package com.maxstream.app.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Api
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.HealthAndSafety
import androidx.compose.material.icons.filled.Help
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.maxstream.app.data.AppPrefs
import com.maxstream.app.data.cloud.AppSession
import com.maxstream.app.data.cloud.ProfileStore
import com.maxstream.app.core.AppConfig
import com.maxstream.app.download.DownloadManager
import com.maxstream.app.download.DownloadStatus
import com.maxstream.app.ui.components.ScrollableColumn
import com.maxstream.app.ui.components.appClickable
import com.maxstream.app.ui.components.appFocusRing
import com.maxstream.app.ui.theme.AppSpacing
import com.maxstream.app.update.UpdateService
import com.maxstream.app.update.compareVersions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URI

/**
 * Desktop settings hub — matches the mobile More screen sections:
 * Account, Appearance, Streaming quality, Subtitle settings,
 * Download settings, Streaming providers, Provider health, Profiles,
 * Updates, About.
 */
@Composable
fun SettingsScreen(
    useDarkTheme: Boolean,
    onThemeChange: (Boolean) -> Unit,
    onSignOut: () -> Unit,
    onManageProfiles: () -> Unit,
) {
    var quality by remember { mutableStateOf(AppPrefs.defaultQuality) }
    var qualityMenuOpen by remember { mutableStateOf(false) }
    var confirmSignOut by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var selected by remember { mutableStateOf("Account") }
    var sectionQuery by remember { mutableStateOf("") }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)) {
        Row(Modifier.fillMaxSize()) {
            // Left: grouped settings navigation with a search field, matching
            // the reference desktop layout: connected segmented rows in
            // surface-container colors with a secondary-container selection.
            Column(
                Modifier
                    .width(360.dp)
                    .fillMaxHeight()
                    .padding(horizontal = 20.dp, vertical = 16.dp),
            ) {
                OutlinedTextField(
                    value = sectionQuery,
                    onValueChange = { sectionQuery = it },
                    singleLine = true,
                    placeholder = {
                        Text(
                            "Search settings",
                            fontSize = 14.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    },
                    leadingIcon = {
                        Icon(
                            Icons.Default.Search,
                            null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp),
                        )
                    },
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(16.dp))
                ScrollableColumn(modifier = Modifier.fillMaxSize(), autoFocus = false) {
                    val query = sectionQuery.trim().lowercase()
                    settingsGroups.forEach { group ->
                        val visible = group.sections.filter { name ->
                            query.isEmpty() ||
                                name.lowercase().contains(query) ||
                                (sectionSubtitle(name)?.lowercase()?.contains(query) == true)
                        }
                        if (visible.isNotEmpty()) {
                            Text(
                                group.title,
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 8.dp),
                            )
                            visible.forEachIndexed { index, name ->
                                SettingsNavItem(
                                    name = name,
                                    selected = selected == name,
                                    first = index == 0,
                                    last = index == visible.lastIndex,
                                    onClick = { selected = name },
                                )
                                if (index != visible.lastIndex) Spacer(Modifier.height(4.dp))
                            }
                        }
                    }
                }
            }
            // Right: title header plus a rounded surface-container-low panel.
            Column(Modifier.weight(1f).fillMaxHeight().padding(end = 12.dp, bottom = 12.dp)) {
                Row(
                    Modifier.fillMaxWidth().height(80.dp).padding(start = 32.dp, end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        selected,
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
                Surface(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                ) {
                    ScrollableColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(20.dp),
                        autoFocus = false,
                    ) {
                        when (selected) {
                    "Account" -> SettingSection("Account") {
                        AccountSection(onSignOut = { confirmSignOut = true })
                    }
                    "Appearance" -> SettingSection("Appearance") {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                if (useDarkTheme) Icons.Default.DarkMode else Icons.Default.LightMode,
                                null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Text(
                                "Dark theme",
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.width(200.dp),
                            )
                            Switch(checked = useDarkTheme, onCheckedChange = onThemeChange)
                        }
                    }
                    "Streaming" -> SettingSection("Streaming") {
                        Column {
                            Text("Default quality", color = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.height(AppSpacing.sm))
                            OutlinedButton(onClick = { qualityMenuOpen = true }, modifier = Modifier.appFocusRing(cornerRadius = 12.dp)) {
                                Text(quality, color = MaterialTheme.colorScheme.onSurface)
                            }
                            DropdownMenu(expanded = qualityMenuOpen, onDismissRequest = { qualityMenuOpen = false }) {
                                listOf("Auto", "480p", "720p", "1080p", "4K").forEach { option ->
                                    DropdownMenuItem(
                                        text = { Text(option, color = MaterialTheme.colorScheme.onSurface) },
                                        onClick = {
                                            quality = option
                                            AppPrefs.setDefaultQuality(option)
                                            qualityMenuOpen = false
                                        },
                                    )
                                }
                            }
                            Spacer(Modifier.height(AppSpacing.sm))
                            Text("Used when a server offers multiple renditions.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        }
                    }
                    "Subtitle Settings" -> SettingSection("Subtitle Settings", leadingIcon = {
                        Icon(Icons.Default.Subtitles, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                    }) { SubtitleSettingsSection() }
                    "Download Settings" -> SettingSection("Download Settings", leadingIcon = {
                        Icon(Icons.Default.Download, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                    }) { DownloadSettingsSection() }
                    "Streaming Services" -> SettingSection("Streaming Services", leadingIcon = {
                        Icon(Icons.Default.Tv, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                    }) { StreamingProvidersSection() }
                    "Provider Health" -> SettingSection("Provider Health", leadingIcon = {
                        Icon(Icons.Default.HealthAndSafety, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                    }) { ProviderHealthSection() }
                    "Profiles" -> SettingSection("Profiles") {
                        Column {
                            Text(ProfileStore.activeProfile?.name ?: "No profile selected", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Spacer(Modifier.height(2.dp))
                            Text("${ProfileStore.profiles.size} of ${ProfileStore.MAX_PROFILES} profiles", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                            Spacer(Modifier.height(AppSpacing.sm))
                            OutlinedButton(onClick = onManageProfiles, modifier = Modifier.appFocusRing(cornerRadius = 12.dp)) {
                                Text("Manage profiles", color = MaterialTheme.colorScheme.onSurface)
                            }
                        }
                    }
                    "Updates" -> SettingSection("Updates") { UpdateSection() }
                    "About" -> SettingSection("About") {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Info, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text("MaxStream Desktop", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                Text("Version ${AppConfig.APP_VERSION}  •  Stream movies & series free", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                Text("Catalog by TMDB  •  Sync via Firebase", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                            }
                        }
                    }
                        }
                    }
                }
            }
        }
    }
    if (confirmSignOut) {
        AlertDialog(
            onDismissRequest = { confirmSignOut = false },
            containerColor = MaterialTheme.colorScheme.surface,
            title = { Text("Sign Out", color = MaterialTheme.colorScheme.onSurface) },
            text = {
                Text(
                    "Are you sure you want to sign out? Your watchlist stays in the cloud.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmSignOut = false
                        scope.launch {
                            runCatching { AppSession.signOut() }
                            runCatching { ProfileStore.clear() }
                            onSignOut()
                        }
                    },
                ) { Text("Sign Out", color = MaterialTheme.colorScheme.primary) }
            },
            dismissButton = {
                TextButton(onClick = { confirmSignOut = false }) {
                    Text("Cancel", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
    }
}

// ── Account ───────────────────────────────────────────────────────────────────

@Composable
private fun AccountSection(onSignOut: () -> Unit) {
    val user = AppSession.user
    val profile = ProfileStore.activeProfile

    if (user != null) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.CloudDone, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(10.dp))
                Column {
                    Text(
                        profile?.name ?: user.email,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp,
                    )
                    Text(
                        if (profile != null && profile.name != user.email) user.email
                        else "Watchlist & progress sync to Firebase",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                    )
                }
            }
            Spacer(Modifier.height(AppSpacing.sm))
            OutlinedButton(onClick = onSignOut, modifier = Modifier.appFocusRing(cornerRadius = 12.dp)) {
                Icon(Icons.AutoMirrored.Filled.Logout, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Sign out", color = MaterialTheme.colorScheme.primary)
            }
        }
        return
    }
    Text(
        "Sign in from the launch screen to sync your watchlist and progress across devices.",
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 13.sp,
    )
}

// ── Subtitle settings ─────────────────────────────────────────────────────────

private val subtitleColorOptions = listOf(
    "#FFFFFF" to "White",
    "#FFFF00" to "Yellow",
    "#00FF00" to "Lime",
    "#00FFFF" to "Cyan",
    "#FF6600" to "Orange",
    "#FF0000" to "Red",
    "#808080" to "Grey",
)

@Composable
private fun SubtitleSettingsSection() {
    var textColor by remember { mutableStateOf(AppPrefs.subtitleTextColor) }
    var fontSize by remember { mutableFloatStateOf(AppPrefs.subtitleFontSize) }
    var bgOpacity by remember { mutableFloatStateOf(AppPrefs.subtitleBgOpacity) }
    var edgeType by remember { mutableStateOf(AppPrefs.subtitleEdgeType) }
    var textShadow by remember { mutableStateOf(AppPrefs.subtitleTextShadow) }
    var position by remember { mutableStateOf(AppPrefs.subtitlePosition) }

    var edgeMenuOpen by remember { mutableStateOf(false) }
    var posMenuOpen by remember { mutableStateOf(false) }
    var textColorMenuOpen by remember { mutableStateOf(false) }

    // Live preview
    val previewBg = remember(AppPrefs.subtitleBgColor) { parseHexColor(AppPrefs.subtitleBgColor) }
    val previewText = remember(textColor) { parseHexColor(textColor) }

            Column(verticalArrangement = Arrangement.spacedBy(AppSpacing.sm)) {
            // Preview strip
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(72.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xFF111111)),
            contentAlignment = if (position == "top") Alignment.TopCenter else Alignment.BottomCenter,
        ) {
            Box(
                Modifier
                    .padding(AppSpacing.sm)
                    .background(previewBg.copy(alpha = bgOpacity), RoundedCornerShape(4.dp))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Text(
                    "This is a sample subtitle",
                    color = previewText,
                    fontSize = (fontSize.coerceIn(10f, 24f)).sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        // Text colour
        SubtitleRow(label = "Text color") {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                subtitleColorOptions.forEach { (hex, name) ->
                    val c = remember(hex) { parseHexColor(hex) }
                    val selected = textColor == hex
                    Box(
                        Modifier
                            .size(26.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(c)
                            .then(
                                if (selected)
                                    Modifier.border(2.dp, MaterialTheme.colorScheme.primary, RoundedCornerShape(4.dp))
                                else
                                    Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(4.dp))
                            )
                            .appClickable(cornerRadius = 4.dp) {
                                textColor = hex
                                AppPrefs.setSubtitleTextColor(hex)
                            },
                    )
                }
            }
        }

        // Font size
        SubtitleRow(label = "Font size  ${fontSize.toInt()} sp") {
            Slider(
                value = fontSize,
                onValueChange = { fontSize = it },
                onValueChangeFinished = { AppPrefs.setSubtitleFontSize(fontSize) },
                valueRange = 10f..32f,
                modifier = Modifier.width(220.dp),
            )
        }

        // Background opacity
        SubtitleRow(label = "Background opacity  ${"%.0f".format(bgOpacity * 100)}%") {
            Slider(
                value = bgOpacity,
                onValueChange = { bgOpacity = it },
                onValueChangeFinished = { AppPrefs.setSubtitleBgOpacity(bgOpacity) },
                valueRange = 0f..1f,
                modifier = Modifier.width(220.dp),
            )
        }

        // Edge type
        SubtitleRow(label = "Edge type") {
            Box {
                OutlinedButton(onClick = { edgeMenuOpen = true }, modifier = Modifier.appFocusRing(cornerRadius = 8.dp)) {
                    Text(edgeType.replaceFirstChar { it.uppercase() }, color = MaterialTheme.colorScheme.onSurface)
                }
                DropdownMenu(expanded = edgeMenuOpen, onDismissRequest = { edgeMenuOpen = false }) {
                    listOf("none", "outline", "dropShadow").forEach { opt ->
                        DropdownMenuItem(
                            text = { Text(opt.replaceFirstChar { it.uppercase() }, color = MaterialTheme.colorScheme.onSurface) },
                            onClick = { edgeType = opt; AppPrefs.setSubtitleEdgeType(opt); edgeMenuOpen = false },
                        )
                    }
                }
            }
        }

        // Text shadow toggle
        SubtitleRow(label = "Text shadow") {
            Switch(
                checked = textShadow,
                onCheckedChange = { textShadow = it; AppPrefs.setSubtitleTextShadow(it) },
            )
        }

        // Position
        SubtitleRow(label = "Position") {
            Box {
                OutlinedButton(onClick = { posMenuOpen = true }, modifier = Modifier.appFocusRing(cornerRadius = 8.dp)) {
                    Text(position.replaceFirstChar { it.uppercase() }, color = MaterialTheme.colorScheme.onSurface)
                }
                DropdownMenu(expanded = posMenuOpen, onDismissRequest = { posMenuOpen = false }) {
                    listOf("bottom", "top").forEach { opt ->
                        DropdownMenuItem(
                            text = { Text(opt.replaceFirstChar { it.uppercase() }, color = MaterialTheme.colorScheme.onSurface) },
                            onClick = { position = opt; AppPrefs.setSubtitlePosition(opt); posMenuOpen = false },
                        )
                    }
                }
            }
        }

        TextButton(onClick = {
            textColor = "#FFFFFF"; fontSize = 16f; bgOpacity = 0.6f
            edgeType = "outline"; textShadow = false; position = "bottom"
            AppPrefs.setSubtitleTextColor(textColor)
            AppPrefs.setSubtitleFontSize(fontSize)
            AppPrefs.setSubtitleBgOpacity(bgOpacity)
            AppPrefs.setSubtitleEdgeType(edgeType)
            AppPrefs.setSubtitleTextShadow(textShadow)
            AppPrefs.setSubtitlePosition(position)
        }) {
            Text("Reset to defaults", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        }
    }
}

@Composable
private fun SubtitleRow(label: String, content: @Composable () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(label, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, modifier = Modifier.width(220.dp))
        content()
    }
}

// ── Download settings ─────────────────────────────────────────────────────────

@Composable
private fun DownloadSettingsSection() {
    var dlQuality by remember { mutableStateOf(AppPrefs.downloadQuality) }
    var autoDel by remember { mutableStateOf(AppPrefs.downloadAutoDeleteAfterWatch) }
    var dlQualityMenuOpen by remember { mutableStateOf(false) }

    val downloadItems = DownloadManager.itemsForActiveProfile()
    val completed = downloadItems.count { it.status == DownloadStatus.COMPLETED }
    val storagePath = DownloadManager.storagePath
    val freeGb = DownloadManager.freeSpaceBytes() / (1024.0 * 1024.0 * 1024.0)

    var confirmClear by remember { mutableStateOf(false) }

            Column(verticalArrangement = Arrangement.spacedBy(AppSpacing.sm)) {
            // Storage info card
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surfaceContainer.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                    .padding(AppSpacing.sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Default.Storage, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    "$completed downloaded title${if (completed != 1) "s" else ""}",
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                )
                Text(
                    "${"%.1f".format(freeGb)} GB free  •  Stored in app data (not visible in Explorer)",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                )
            }
        }

        // Download quality
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Download quality", color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, modifier = Modifier.width(200.dp))
            Box {
                OutlinedButton(onClick = { dlQualityMenuOpen = true }, modifier = Modifier.appFocusRing(cornerRadius = 8.dp)) {
                    Text(
                        when (dlQuality) {
                            "360" -> "360p — Smallest"
                            "480" -> "480p — SD"
                            "720" -> "720p — HD"
                            "1080" -> "1080p — Full HD"
                            else -> "Auto — Best available"
                        },
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
                DropdownMenu(expanded = dlQualityMenuOpen, onDismissRequest = { dlQualityMenuOpen = false }) {
                    listOf(
                        "auto" to "Auto — Best available",
                        "1080" to "1080p — Full HD",
                        "720" to "720p — HD",
                        "480" to "480p — SD",
                        "360" to "360p — Smallest",
                    ).forEach { (value, label) ->
                        DropdownMenuItem(
                            text = { Text(label, color = MaterialTheme.colorScheme.onSurface) },
                            onClick = { dlQuality = value; AppPrefs.setDownloadQuality(value); dlQualityMenuOpen = false },
                        )
                    }
                }
            }
        }

        // Auto-delete after watch
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Auto-delete after watching", color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, modifier = Modifier.weight(1f))
            Switch(
                checked = autoDel,
                onCheckedChange = { autoDel = it; AppPrefs.setDownloadAutoDeleteAfterWatch(it) },
            )
        }
        Text(
            "Removes the downloaded file automatically once you finish watching.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
        )

        // Clear all
        if (completed > 0) {
            Spacer(Modifier.height(4.dp))
            OutlinedButton(
                onClick = { confirmClear = true },
                modifier = Modifier.appFocusRing(cornerRadius = 8.dp),
            ) {
                Icon(Icons.Default.Delete, null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("Clear all downloads", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (confirmClear) {
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            containerColor = MaterialTheme.colorScheme.surface,
            title = { Text("Clear All Downloads?", color = MaterialTheme.colorScheme.onSurface) },
            text = { Text("This will delete all $completed downloaded title${if (completed != 1) "s" else ""} and free their storage.", color = MaterialTheme.colorScheme.onSurfaceVariant) },
            confirmButton = {
                TextButton(onClick = { DownloadManager.clearCompleted(); confirmClear = false }) {
                    Text("Delete All", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmClear = false }) {
                    Text("Cancel", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
    }
}

// ── Streaming providers ───────────────────────────────────────────────────────

private data class DesktopProvider(val id: Int, val name: String, val colorHex: Long)

private val knownProviders = listOf(
    DesktopProvider(8, "Netflix", 0xFFE50914),
    DesktopProvider(9, "Prime Video", 0xFF00A8E1),
    DesktopProvider(337, "Disney+", 0xFF113CCF),
    DesktopProvider(15, "Hulu", 0xFF1CE783),
    DesktopProvider(350, "Apple TV+", 0xFF1F1F1F),
    DesktopProvider(1899, "Max", 0xFF542DBF),
    DesktopProvider(386, "Peacock", 0xFF1B365D),
    DesktopProvider(582, "Paramount+", 0xFF0064FF),
    DesktopProvider(526, "AMC+", 0xFF1A1A1A),
)

@Composable
private fun StreamingProvidersSection() {
    var preferred by remember { mutableStateOf(AppPrefs.preferredProviderIds) }

            Column(verticalArrangement = Arrangement.spacedBy(AppSpacing.sm)) {
            Text(
                "Enable notifications for new content on your favourite services.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.sp,
            )
            Spacer(Modifier.height(AppSpacing.xs))
            knownProviders.forEach { provider ->
                val enabled = provider.id in preferred
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            Color(provider.colorHex).copy(alpha = if (enabled) 0.18f else 0.07f),
                        )
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                ) {
                    Box(
                        Modifier
                            .size(10.dp)
                            .background(Color(provider.colorHex), RoundedCornerShape(3.dp)),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        provider.name,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 14.sp,
                        fontWeight = if (enabled) FontWeight.SemiBold else FontWeight.Normal,
                        modifier = Modifier.weight(1f),
                    )
                    Switch(
                        checked = enabled,
                        onCheckedChange = { on ->
                            AppPrefs.toggleProvider(provider.id, on)
                            preferred = AppPrefs.preferredProviderIds
                        },
                    )
                }
            }
        }
}

// ── Provider health ───────────────────────────────────────────────────────────

private data class ProviderEndpoint(val name: String, val domain: String)

private val healthEndpoints = listOf(
    ProviderEndpoint("VixSrc", "vixsrc.to"),
    ProviderEndpoint("VidLink", "vidlink.pro"),
    ProviderEndpoint("2Embed", "2embed.cc"),
    ProviderEndpoint("Videasy", "player.videasy.to"),
    ProviderEndpoint("VidFast", "vidfast.io"),
    ProviderEndpoint("VidsrcRu", "vidsrc.ru"),
    ProviderEndpoint("Moflix", "moflix-stream.xyz"),
    ProviderEndpoint("Vidrock", "vidrock.net"),
    ProviderEndpoint("PrimeSrc", "primesrc.me"),
    ProviderEndpoint("MaxStream API", "maxstream-api.maxstream123.workers.dev"),
)

private data class HealthResult(
    val name: String,
    val domain: String,
    val healthy: Boolean?,
    val ms: Int?,
    val error: String?,
)

@Composable
private fun ProviderHealthSection() {
    val results = remember { mutableStateListOf<HealthResult>().also { list ->
        healthEndpoints.forEach { ep -> list.add(HealthResult(ep.name, ep.domain, null, null, null)) }
    }}
    var testing by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun runTests() {
        testing = true
        done = false
        for (i in results.indices) results[i] = results[i].copy(healthy = null, ms = null, error = null)
        scope.launch(Dispatchers.IO) {
            healthEndpoints.forEachIndexed { i, ep ->
                val url = "https://${ep.domain}"
                val sw = System.currentTimeMillis()
                var healthy: Boolean?; var ms: Int?; var err: String?
                try {
                    val conn = URI(url).toURL().openConnection() as HttpURLConnection
                    conn.connectTimeout = 8_000
                    conn.readTimeout = 8_000
                    conn.instanceFollowRedirects = true
                    conn.requestMethod = "GET"
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0")
                    val code = conn.responseCode
                    ms = (System.currentTimeMillis() - sw).toInt()
                    healthy = code in 100..499
                    err = if (healthy == false) "HTTP $code" else null
                    conn.disconnect()
                } catch (t: Throwable) {
                    ms = (System.currentTimeMillis() - sw).toInt()
                    healthy = false
                    err = t.message?.take(60)
                }
                withContext(Dispatchers.Main) {
                    results[i] = HealthResult(ep.name, ep.domain, healthy, ms, err)
                }
            }
            withContext(Dispatchers.Main) { testing = false; done = true }
        }
    }

    val healthyCount = results.count { it.healthy == true }
    val unhealthyCount = results.count { it.healthy == false }

            Column(verticalArrangement = Arrangement.spacedBy(AppSpacing.sm)) {
            // Summary row
            if (done) {
                Row(horizontalArrangement = Arrangement.spacedBy(AppSpacing.lg)) {
                    Text("✓ $healthyCount healthy", color = Color(0xFF4CAF50), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text("✗ $unhealthyCount down", color = MaterialTheme.colorScheme.error, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            // Provider rows
            results.forEach { r ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceContainer.copy(alpha = 0.4f))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    when (r.healthy) {
                        true -> Icon(Icons.Default.CheckCircle, null, tint = Color(0xFF4CAF50), modifier = Modifier.size(16.dp))
                        false -> Icon(Icons.Default.Error, null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                        null -> if (testing) {
                            CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Default.Help, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(r.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Text(
                        when {
                            r.healthy == true && r.ms != null -> "${r.ms} ms"
                            r.healthy == false -> r.error ?: "Failed"
                            else -> r.domain
                        },
                        color = when (r.healthy) {
                            true -> Color(0xFF4CAF50)
                            false -> MaterialTheme.colorScheme.error
                            null -> MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        fontSize = 11.sp,
                    )
                }
            }

        Spacer(Modifier.height(4.dp))
        OutlinedButton(
            onClick = { runTests() },
            enabled = !testing,
            modifier = Modifier.appFocusRing(cornerRadius = 8.dp),
        ) {
            if (testing) {
                CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text("Testing…", color = MaterialTheme.colorScheme.onSurface)
            } else {
                Icon(Icons.Default.Refresh, null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (done) "Re-test all providers" else "Test all providers", color = MaterialTheme.colorScheme.onSurface)
            }
        }
    }
}

// ── Updates ───────────────────────────────────────────────────────────────────

@Composable
private fun UpdateSection() {
    val info = UpdateService.available
    val file = UpdateService.downloadedFile
    val checking = UpdateService.checking
    val downloading = UpdateService.downloading
    val done = UpdateService.downloadedBytes
    val total = UpdateService.downloadTotalBytes
    val error = UpdateService.downloadError ?: UpdateService.checkError

    Column {
        when {
            downloading -> {
                Text(
                    "Downloading ${formatBytes(done)}${if (total > 0) " of ${formatBytes(total)}" else ""}",
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.sp,
                )
                Spacer(Modifier.height(8.dp))
                val ratio = if (total > 0L) (done.toDouble() / total).toFloat().coerceIn(0f, 1f) else 0f
                LinearProgressIndicator(progress = { ratio }, modifier = Modifier.fillMaxWidth())
            }
            file != null && info != null -> {
                Text("Version ${info.version} downloaded", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Spacer(Modifier.height(4.dp))
                Text("MaxStream closes so the installer can finish.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { UpdateService.installAndExit(file) }, modifier = Modifier.appFocusRing(cornerRadius = 8.dp)) {
                        Text("Install update")
                    }
                    TextButton(onClick = { UpdateService.clearDownload() }) {
                        Text("Discard", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            info != null -> {
                val sameVersion = compareVersions(info.version, AppConfig.APP_VERSION) == 0
                Text(
                    if (sameVersion) "Version ${info.version} was rebuilt" else "Version ${info.version} is available",
                    color = MaterialTheme.colorScheme.onSurface,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 14.sp,
                )
                Spacer(Modifier.height(2.dp))
                Text("Installed: ${AppConfig.APP_VERSION}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                Spacer(Modifier.height(8.dp))
                Text(info.notes, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, maxLines = 6, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                Spacer(Modifier.height(10.dp))
                Button(onClick = { UpdateService.download(info) }, modifier = Modifier.appFocusRing(cornerRadius = 8.dp)) {
                    Icon(Icons.Default.Download, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        when {
                            sameVersion -> if (info.assetSize > 0) "Reinstall (${formatBytes(info.assetSize)})" else "Reinstall"
                            info.assetSize > 0 -> "Download (${formatBytes(info.assetSize)})"
                            else -> "Download update"
                        },
                    )
                }
            }
            checking -> Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(10.dp))
                Text("Checking for updates…", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            }
            error != null -> Text(error, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
            UpdateService.checkedOnce -> Text("MaxStream Desktop is up to date.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            else -> Text("Automatic check runs at launch.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
        }

        if (!downloading && !checking) {
            Spacer(Modifier.height(10.dp))
            TextButton(onClick = { UpdateService.checkNow() }, enabled = !checking && !downloading) {
                Text("Check for updates", color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

// ── Shared layout helpers ─────────────────────────────────────────────────────

private fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "0 MB"
    val mb = bytes / (1024.0 * 1024.0)
    return if (mb >= 1024.0) "%.2f GB".format(mb / 1024.0) else "%.1f MB".format(mb)
}

private data class SettingsGroup(val title: String, val sections: List<String>)

private val settingsGroups = listOf(
    SettingsGroup("General", listOf("Account", "Profiles")),
    SettingsGroup("Playback", listOf("Streaming", "Subtitle Settings")),
    SettingsGroup("Appearance", listOf("Appearance")),
    SettingsGroup("Downloads", listOf("Download Settings")),
    SettingsGroup("Services", listOf("Streaming Services", "Provider Health")),
    SettingsGroup("System", listOf("Updates", "About")),
)

private fun sectionSubtitle(name: String): String? = when (name) {
    "Account" -> "Sign in and account status"
    "Appearance" -> "Theme and display"
    "Streaming" -> "Default playback quality"
    "Subtitle Settings" -> "Captions and track language"
    "Download Settings" -> "Offline downloads and storage"
    "Streaming Services" -> "Sources and providers"
    "Provider Health" -> "Check provider status"
    "Profiles" -> "Switch and manage profiles"
    "Updates" -> "Version and updates"
    "About" -> "App info and credits"
    else -> null
}

/** Segmented group shape: outer corners rounded, inner corners tight. */
private fun connectedSettingsShape(first: Boolean, last: Boolean, outer: Dp = 20.dp, inner: Dp = 5.dp) =
    RoundedCornerShape(
        topStart = if (first) outer else inner,
        topEnd = if (first) outer else inner,
        bottomStart = if (last) outer else inner,
        bottomEnd = if (last) outer else inner,
    )

@Composable
private fun SettingsNavItem(
    name: String,
    selected: Boolean,
    first: Boolean,
    last: Boolean,
    onClick: () -> Unit,
) {
    val background by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.secondaryContainer
        else MaterialTheme.colorScheme.surfaceContainer,
        label = "settingsNavItem",
    )
    val shape = connectedSettingsShape(first, last)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clip(shape)
            .background(background)
            .appClickable(cornerRadius = if (first || last) 20.dp else 5.dp) { onClick() }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(32.dp), contentAlignment = Alignment.Center) {
            Icon(
                settingsIcon(name),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(24.dp),
            )
        }
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                name,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
            )
            sectionSubtitle(name)?.let { subtitle ->
                Text(
                    subtitle,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
            }
        }
    }
}

private fun settingsIcon(name: String): androidx.compose.ui.graphics.vector.ImageVector = when (name) {
    "Account" -> Icons.Default.CloudDone
    "Appearance" -> Icons.Default.DarkMode
    "Streaming" -> Icons.Default.Tv
    "Subtitle Settings" -> Icons.Default.Subtitles
    "Download Settings" -> Icons.Default.Download
    "Streaming Services" -> Icons.Default.Tv
    "Provider Health" -> Icons.Default.HealthAndSafety
    "Profiles" -> Icons.Default.Person
    "Updates" -> Icons.Default.Refresh
    "About" -> Icons.Default.Info
    else -> Icons.Default.Info
}

@Composable
private fun SettingSection(
    title: String,
    leadingIcon: (@Composable () -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (leadingIcon != null) {
                leadingIcon()
                Spacer(Modifier.width(8.dp))
            }
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
        Spacer(Modifier.height(AppSpacing.sm))
        content()
    }
}


/**
 * Parses a CSS hex colour string ("#RRGGBB" or "#AARRGGBB") into a Compose
 * [Color]. Returns [Color.White] on any parse failure. Pure JVM — no Android
 * runtime dependency.
 */
private fun parseHexColor(hex: String): Color {
    return try {
        val clean = hex.trimStart('#')
        when (clean.length) {
            6 -> Color((0xFF000000L or clean.toLong(16)).toInt())
            8 -> Color(clean.toLong(16).toInt())
            else -> Color.White
        }
    } catch (_: Throwable) {
        Color.White
    }
}
