package com.maxstream.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import org.jetbrains.compose.resources.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.WindowPlacement
import androidx.compose.ui.window.WindowState
import androidx.compose.ui.window.rememberWindowState
import com.maxstream.app.data.AppPrefs
import com.maxstream.app.data.KidsMode
import com.maxstream.app.data.WatchStateStore
import com.maxstream.app.data.cloud.Analytics
import com.maxstream.app.data.cloud.AppSession
import com.maxstream.app.data.cloud.CloudSync
import com.maxstream.app.data.cloud.ProfileStore
import com.maxstream.app.data.model.PlayRequest
import com.maxstream.app.data.repository.TmdbRepository
import com.maxstream.app.player.PlaybackSession
import com.maxstream.app.resources.Res
import com.maxstream.app.resources.app_icon
import com.maxstream.app.ui.components.LocalSearchActive
import com.maxstream.app.ui.components.MiniPlayer
import com.maxstream.app.ui.components.UpdateBanner
import com.maxstream.app.ui.components.appClickable
import com.maxstream.app.ui.navigation.AppRoute
import com.maxstream.app.ui.screens.AuthScreen
import com.maxstream.app.ui.screens.DetailsScreen
import com.maxstream.app.ui.screens.DownloadsScreen
import com.maxstream.app.ui.screens.HistoryScreen
import com.maxstream.app.ui.screens.HomeScreen
import com.maxstream.app.ui.screens.MoviesScreen
import com.maxstream.app.ui.screens.PlayerScreen
import com.maxstream.app.ui.screens.ProfileSelectScreen
import com.maxstream.app.ui.screens.SeriesScreen
import com.maxstream.app.ui.screens.SettingsScreen
import com.maxstream.app.ui.screens.SplashScreen
import com.maxstream.app.ui.screens.WatchlistScreen
import com.maxstream.app.ui.theme.DesktopTheme

private val repository = TmdbRepository

private val topLevels = listOf<AppRoute>(
    AppRoute.Home,
    AppRoute.Movies(),
    AppRoute.Series(),
    AppRoute.Watchlist,
    AppRoute.Downloads,
    AppRoute.History,
    AppRoute.Settings,
)

private sealed interface AppPhase {
    data object Splash : AppPhase
    data object Auth : AppPhase
    data object Profile : AppPhase
    data object Main : AppPhase
}

/** Coarse depth for push vs pop slide direction (Details/Player deeper). */
private fun AppRoute.depth(): Int = when (this) {
    AppRoute.Home, is AppRoute.Movies, is AppRoute.Series, AppRoute.Watchlist,
    AppRoute.Downloads, AppRoute.History, AppRoute.Settings -> 0
    is AppRoute.Detail -> 1
    is AppRoute.Player -> 2
}

@Composable
fun Shell(windowState: WindowState = rememberWindowState()) {
    // Launch phases: splash → auth (if needed) → profile pick → main shell.
    var phase by remember { mutableStateOf<AppPhase>(AppPhase.Splash) }
    // Navigation history: last entry is the current route. Top-level sidebar
    // selections reset the stack; detail/player push so Back returns.
    var backStack by remember { mutableStateOf(listOf<AppRoute>(AppRoute.Home)) }
    val route = backStack.last()
    var query by remember { mutableStateOf("") }
    // True while the title-bar search field holds keyboard focus; guards the
    // route-change focus grab (typing jumps routes and must not steal focus).
    var searchFocused by remember { mutableStateOf(false) }
    // Dark is the MaxStream default; Settings/sidebar can force light (persisted).
    var darkOverride by remember { mutableStateOf(AppPrefs.darkTheme) }
    // Bumped when cloud watch history / profile changes so Home reloads CW.
    var syncRevision by remember { mutableIntStateOf(CloudSync.dataRevision) }
    val contentFocus = remember { FocusRequester() }
    // Placement to return to when the player closes. Only an *automatic*
    // maximize may be undone automatically: if the user maximized the window
    // themselves, navigating between screens must keep it maximized.
    var priorPlacement by remember { mutableStateOf(windowState.placement) }
    var autoMaximized by remember { mutableStateOf(false) }

    val useDark = darkOverride

    fun push(next: AppRoute) {
        if (next != route) backStack = backStack + next
    }

    fun replaceRoot(next: AppRoute) {
        backStack = listOf(next)
    }

    fun back() {
        if (backStack.size > 1) backStack = backStack.dropLast(1)
    }

    // Pull cloud watch history whenever the signed-in state changes.
    LaunchedEffect(AppSession.isSignedIn) {
        if (AppSession.isSignedIn) {
            runCatching { Analytics.recordActivity() }
            CloudSync.syncWatchHistory()
            syncRevision = CloudSync.dataRevision
        }
    }

    // After profile pick / phase change into Main, pull that profile's data
    // before (or as) Home loads so Continue Watching isn't empty.
    LaunchedEffect(phase) {
        if (phase == AppPhase.Main && AppSession.isSignedIn) {
            CloudSync.syncWatchHistory()
            syncRevision = CloudSync.dataRevision
        }
    }

    // Observe revision bumps without reading snapshot state in this
    // composition — a keyed read here recomposed the whole Shell (window
    // placement, phases, theme) on every watch-history push.
    LaunchedEffect(Unit) {
        snapshotFlow { CloudSync.dataRevision }.collect { syncRevision = it }
    }

    // Maximize while the player is open; restore prior placement on exit.
    LaunchedEffect(route) {
        if (route is AppRoute.Player) {
            if (windowState.placement != WindowPlacement.Fullscreen) {
                priorPlacement = windowState.placement
            }
            if (windowState.placement == WindowPlacement.Floating) {
                windowState.placement = WindowPlacement.Maximized
                autoMaximized = true
            }
        } else if (autoMaximized) {
            autoMaximized = false
            // Fullscreen belongs to the player; leaving it must drop back out.
            windowState.placement = if (windowState.placement == WindowPlacement.Fullscreen) {
                WindowPlacement.Maximized
            } else {
                priorPlacement
            }
        }
    }

    // Returning from the player restores keyboard focus to the shell content,
    // but never while the user is typing in search (route changes under them).
    // The field unmounts on Player/Detail without dispatching a focus-lost
    // callback, so clear any stale flag there or focus would never restore.
    LaunchedEffect(route, searchFocused) {
        if (searchFocused && (route is AppRoute.Player || route is AppRoute.Detail)) {
            searchFocused = false
            return@LaunchedEffect
        }
        if (route !is AppRoute.Player && phase == AppPhase.Main && !searchFocused) {
            runCatching { contentFocus.requestFocus() }
        }
    }

    DesktopTheme(useDarkTheme = useDark, kids = KidsMode.isActive) {
        when (phase) {
            AppPhase.Splash -> SplashScreen(
                onDone = {
                    phase = if (AppSession.isSignedIn) AppPhase.Profile else AppPhase.Auth
                },
            )
            AppPhase.Auth -> AuthScreen(
                onSuccess = { phase = AppPhase.Profile },
            )
            AppPhase.Profile -> ProfileSelectScreen(
                onSelected = { phase = AppPhase.Main },
            )
            AppPhase.Main -> CompositionLocalProvider(LocalSearchActive provides searchFocused) {
                MainShell(
                    route = route,
                    backStack = backStack,
                    query = query,
                    darkOverride = darkOverride,
                    syncRevision = syncRevision,
                    searchFocused = searchFocused,
                    onSearchFocusChange = { searchFocused = it },
                    contentFocus = contentFocus,
                    windowState = windowState,
                    onPush = ::push,
                    onReplaceRoot = ::replaceRoot,
                    onBack = ::back,
                    onQueryChange = { query = it },
                    onThemeChange = {
                        darkOverride = it
                        AppPrefs.setDarkTheme(it)
                    },
                    onSignOut = {
                        // Back to the auth gate; clear local CW/watch states so the
                        // next signed-in user doesn't inherit the previous profile's
                        // progress (cloud pull only replaces our data when signed in).
                        PlaybackSession.stop()
                        WatchStateStore.clearAll()
                        phase = AppPhase.Auth
                        replaceRoot(AppRoute.Home)
                        query = ""
                        syncRevision = CloudSync.dataRevision
                    },
                    onManageProfiles = {
                        PlaybackSession.stop()
                        phase = AppPhase.Profile
                        // Leave fullscreen (a player may still be mounted) but
                        // never shrink a window the user maximized themselves.
                        autoMaximized = false
                        priorPlacement = WindowPlacement.Floating
                        if (windowState.placement == WindowPlacement.Fullscreen) {
                            windowState.placement = WindowPlacement.Maximized
                        }
                    },
                    onSwitchProfile = {
                        PlaybackSession.stop()
                        phase = AppPhase.Profile
                        autoMaximized = false
                        priorPlacement = WindowPlacement.Floating
                        if (windowState.placement == WindowPlacement.Fullscreen) {
                            windowState.placement = WindowPlacement.Maximized
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun MainShell(
    route: AppRoute,
    backStack: List<AppRoute>,
    query: String,
    darkOverride: Boolean,
    syncRevision: Int,
    searchFocused: Boolean,
    onSearchFocusChange: (Boolean) -> Unit,
    contentFocus: FocusRequester,
    windowState: WindowState,
    onPush: (AppRoute) -> Unit,
    onReplaceRoot: (AppRoute) -> Unit,
    onBack: () -> Unit,
    onQueryChange: (String) -> Unit,
    onThemeChange: (Boolean) -> Unit,
    onSignOut: () -> Unit,
    onManageProfiles: () -> Unit,
    onSwitchProfile: () -> Unit,
) {
    fun push(next: AppRoute) {
        if (next != route) onPush(next)
    }

    fun replaceRoot(next: AppRoute) {
        onReplaceRoot(next)
    }

    fun back() {
        if (backStack.size > 1) onBack()
    }

    // Escape / browser-style Back anywhere except the root screen.
    // Player handles Escape itself (exit fullscreen first) while focused.
    // `.focusable()` matters: without it the focusRequester below targets a
    // non-focusable node, requestFocus() silently failed (runCatching), and
    // key events only arrived when some child already had focus.
    Box(
        Modifier
            .fillMaxSize()
            .focusRequester(contentFocus)
            .focusable()
            .onKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                if (route is AppRoute.Player) return@onKeyEvent false
                when (event.key) {
                    Key.Escape -> {
                        when {
                            // Esc clears an active search first; a second Esc
                            // then performs the usual back navigation.
                            searchFocused && query.isNotBlank() -> {
                                onQueryChange("")
                                true
                            }
                            backStack.size > 1 -> {
                                back()
                                true
                            }
                            else -> false
                        }
                    }
                    else -> false
                }
            },
    ) {
        if (route is AppRoute.Player) {
            val player = route as AppRoute.Player
            PlayerScreen(
                request = player.request,
                repository = repository,
                onBack = { back() },
                windowState = windowState,
            )
            return@Box
        }
        Row(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            NavRail(
                current = route,
                onSelectRoot = {
                    replaceRoot(it)
                    // A rail tap is an explicit nav; drop stale search text.
                    onQueryChange("")
                },
                useDarkTheme = darkOverride,
                onToggleTheme = onThemeChange,
                onSwitchProfile = onSwitchProfile,
            )
            Column(Modifier.weight(1f).fillMaxHeight()) {
                TitleBar(
                    route = route,
                    canGoBack = backStack.size > 1,
                    onBack = { back() },
                    query = query,
                    onFocusChange = onSearchFocusChange,
                onQueryChange = {
                    onQueryChange(it)
                    // Typing from another top-level route jumps to Home results.
                    if (it.isNotBlank() && route != AppRoute.Home && route !is AppRoute.Detail && route !is AppRoute.Player) {
                        replaceRoot(AppRoute.Home)
                    }
                },
                )
                Spacer(Modifier.height(1.dp).fillMaxWidth().background(MaterialTheme.colorScheme.outlineVariant))
                UpdateBanner(onOpenSettings = { replaceRoot(AppRoute.Settings) })
                AnimatedContent(
                    targetState = route,
                    transitionSpec = {
                        // Push (deeper route) enters from right; pop enters from left.
                        // Key off initialState/targetState — a captured route from
                        // the composition scope is stale by the time this runs, so
                        // the direction check never fired (transition was dead).
                        val forward = targetState.depth() > initialState.depth()
                        if (forward) {
                            slideInHorizontally(tween(240, easing = FastOutSlowInEasing)) { it / 4 } + fadeIn(tween(200)) togetherWith
                                slideOutHorizontally(tween(240, easing = FastOutSlowInEasing)) { -it / 6 } + fadeOut(tween(160))
                        } else if (targetState.depth() < initialState.depth()) {
                            slideInHorizontally(tween(240, easing = FastOutSlowInEasing)) { -it / 6 } + fadeIn(tween(200)) togetherWith
                                slideOutHorizontally(tween(240, easing = FastOutSlowInEasing)) { it / 4 } + fadeOut(tween(160))
                        } else {
                            fadeIn(tween(180)) togetherWith fadeOut(tween(140))
                        }
                    },
                    label = "routeContent",
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                ) { target ->
                    when (target) {
                        is AppRoute.Home -> HomeScreen(
                            repository = repository,
                            query = query,
                            syncRevision = syncRevision,
                            onOpen = { push(AppRoute.Detail(it.id, it.mediaType, it.id)) },
                            onPlay = { m ->
                                push(
                                    AppRoute.Player(
                                        PlayRequest(
                                            m.id,
                                            m.mediaType,
                                            m.title,
                                            posterPath = m.posterPath,
                                        ),
                                    ),
                                )
                            },
                            onSeeAllMovies = { section -> push(AppRoute.Movies(section)) },
                            onSeeAllSeries = { section -> push(AppRoute.Series(section)) },
                        )
                        is AppRoute.Movies -> MoviesScreen(
                            repository = repository,
                            initialSection = target.initialSection,
                            onOpen = { push(AppRoute.Detail(it.id, it.mediaType, it.id)) },
                        )
                        is AppRoute.Series -> SeriesScreen(
                            repository = repository,
                            initialSection = target.initialSection,
                            onOpen = { push(AppRoute.Detail(it.id, it.mediaType, it.id)) },
                        )
                        is AppRoute.Watchlist -> WatchlistScreen(
                            repository = repository,
                            isSignedIn = AppSession.isSignedIn,
                            syncRevision = syncRevision,
                            onOpen = { push(AppRoute.Detail(it.id, it.mediaType, it.id)) },
                        )
                        is AppRoute.Downloads -> DownloadsScreen(
                            onPlay = { req -> push(AppRoute.Player(req)) },
                        )
                        is AppRoute.History -> HistoryScreen(
                            revision = syncRevision,
                            onPlay = { req -> push(AppRoute.Player(req)) },
                        )
                        is AppRoute.Settings -> SettingsScreen(
                            useDarkTheme = darkOverride,
                            onThemeChange = onThemeChange,
                            onSignOut = onSignOut,
                            onManageProfiles = onManageProfiles,
                        )
                        is AppRoute.Detail -> DetailsScreen(
                            itemId = target.itemId,
                            mediaType = target.mediaType,
                            repository = repository,
                            onPlay = { req: PlayRequest ->
                                push(AppRoute.Player(req))
                            },
                            onOpen = { m ->
                                // Push (not replace) so Back steps through a chain
                                // of similar titles instead of losing history.
                                push(AppRoute.Detail(m.id, m.mediaType, m.id))
                            },
                        )
                        is AppRoute.Player -> Unit
                    }
                }
            }
        }

        if (PlaybackSession.nowPlaying != null) {
            MiniPlayer(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 24.dp, bottom = 24.dp),
                onExpand = { req -> push(AppRoute.Player(req)) },
            )
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Left navigation rail — collapsible (icon-only ↔ expanded), click-driven
// ─────────────────────────────────────────────────────────────────────────────

private data class RailItem(
    val label: String,
    val icon: ImageVector,
    val route: AppRoute,
)

@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable
private fun NavRail(
    current: AppRoute,
    onSelectRoot: (AppRoute) -> Unit,
    useDarkTheme: Boolean,
    onToggleTheme: (Boolean) -> Unit,
    onSwitchProfile: () -> Unit,
) {
    val itemGroups = listOf(
        "Browse" to listOf(
            RailItem("Home", Icons.Default.Home, AppRoute.Home),
            RailItem("Movies", Icons.Default.Movie, AppRoute.Movies()),
            RailItem("Series", Icons.Default.LiveTv, AppRoute.Series()),
        ),
        "Library" to listOf(
            RailItem("Watchlist", Icons.Default.Bookmark, AppRoute.Watchlist),
            RailItem("Downloads", Icons.Default.Download, AppRoute.Downloads),
            RailItem("History", Icons.Default.History, AppRoute.History),
        ),
        "More" to listOf(
            RailItem("Settings", Icons.Default.Settings, AppRoute.Settings),
        ),
    )
    // Hover expands labels; chevron can pin the expanded state open.
    var pinnedExpanded by remember { mutableStateOf(false) }
    var railHovered by remember { mutableStateOf(false) }
    val expanded = pinnedExpanded || railHovered

    val railWidth by animateDpAsState(
        targetValue = if (expanded) 232.dp else 80.dp,
        animationSpec = tween(durationMillis = 180, easing = FastOutSlowInEasing),
        label = "railWidth",
    )

    val selectedRoute = when (current) {
        is AppRoute.Detail -> AppRoute.Home
        else -> current
    }
    val profile = ProfileStore.activeProfile
    val user = AppSession.user

    Column(
        Modifier
            .width(railWidth)
            .fillMaxHeight()
            .onPointerEvent(PointerEventType.Enter) { railHovered = true }
            .onPointerEvent(PointerEventType.Exit) { railHovered = false }
            .background(MaterialTheme.colorScheme.surface)
            .padding(vertical = 16.dp),
    ) {
        // Header: centered mark when collapsed; logo + title + pin when open.
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = if (expanded) 12.dp else 0.dp, vertical = 8.dp),
        ) {
            // app_icon = installed-app mark (M only); maxstream_logo = wordmark splash.
            Image(
                painter = painterResource(Res.drawable.app_icon),
                contentDescription = "MaxStream",
                modifier = Modifier
                    .size(40.dp)
                    .appClickable { pinnedExpanded = !pinnedExpanded },
            )
            if (expanded) {
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "MaxStream",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (KidsMode.isActive) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            "KIDS",
                            color = MaterialTheme.colorScheme.primary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .background(
                                    MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                                    RoundedCornerShape(4.dp),
                                )
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        )
                    }
                }
                IconButton(
                    onClick = { pinnedExpanded = false },
                    modifier = Modifier.size(32.dp),
                ) {
                    Icon(
                        Icons.AutoMirrored.Filled.KeyboardArrowLeft,
                        contentDescription = "Collapse sidebar",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }

        Spacer(Modifier.height(8.dp))

        // Grouped navigation: headings in the primary color, rows as
        // connected segmented surfaces (outer 20dp, inner 5dp), with a
        // secondary-container highlight on the selected row.
        itemGroups.forEachIndexed { groupIndex, (groupTitle, groupItems) ->
            if (expanded) {
                Text(
                    groupTitle,
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(
                        start = 24.dp,
                        top = if (groupIndex == 0) 0.dp else 16.dp,
                        bottom = 8.dp,
                    ),
                )
            } else if (groupIndex > 0) {
                Spacer(Modifier.height(12.dp))
            }
            groupItems.forEachIndexed { index, item ->
                RailRow(
                    item = item,
                    selected = selectedRoute == item.route,
                    first = index == 0,
                    last = index == groupItems.lastIndex,
                    expanded = expanded,
                    onClick = { onSelectRoot(item.route) },
                )
                if (index != groupItems.lastIndex) Spacer(Modifier.height(4.dp))
            }
        }

        Spacer(Modifier.weight(1f))

        Spacer(Modifier.height(8.dp))
        // Theme toggle row — same segmented surface treatment as nav rows.
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp)
                .heightIn(min = if (expanded) 56.dp else 48.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .appClickable(cornerRadius = 20.dp) { onToggleTheme(!useDarkTheme) }
                .padding(horizontal = if (expanded) 16.dp else 0.dp, vertical = 12.dp),
        ) {
            Box(Modifier.size(32.dp), contentAlignment = Alignment.Center) {
                Icon(
                    if (useDarkTheme) Icons.Default.LightMode else Icons.Default.DarkMode,
                    contentDescription = "Toggle theme",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(24.dp),
                )
            }
            if (expanded) {
                Spacer(Modifier.width(16.dp))
                Text(
                    if (useDarkTheme) "Light mode" else "Dark mode",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }

        Spacer(Modifier.height(4.dp))
        // Footer: profile row (click → switch profile) with palette avatar.
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp)
                .heightIn(min = if (expanded) 64.dp else 56.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .appClickable(cornerRadius = 20.dp) { onSwitchProfile() }
                .padding(horizontal = if (expanded) 16.dp else 0.dp, vertical = 12.dp),
        ) {
            val avatarColor = profileColor(profile?.colorIndex ?: 0)
            Box(
                Modifier
                    .size(32.dp)
                    .background(avatarColor, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Default.Person, null, tint = Color.White, modifier = Modifier.size(18.dp))
            }
            if (expanded) {
                Spacer(Modifier.width(16.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        profile?.name ?: if (user != null) "You" else "Guest",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontWeight = if (profile != null) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        if (user != null) user.email else "Switch profile",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** Segmented group shape for sidebar rows: outer 20dp, inner 5dp. */
private fun connectedRailShape(first: Boolean, last: Boolean, outer: Dp = 20.dp, inner: Dp = 5.dp) =
    RoundedCornerShape(
        topStart = if (first) outer else inner,
        topEnd = if (first) outer else inner,
        bottomStart = if (last) outer else inner,
        bottomEnd = if (last) outer else inner,
    )

@Composable
private fun RailRow(
    item: RailItem,
    selected: Boolean,
    first: Boolean,
    last: Boolean,
    expanded: Boolean,
    onClick: () -> Unit,
) {
    val background by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.secondaryContainer
        else MaterialTheme.colorScheme.surfaceContainer,
        label = "railRowBackground",
    )
    val shape = if (expanded) connectedRailShape(first, last) else RoundedCornerShape(20.dp)
    val radius = if (expanded && !first && !last) 5.dp else 20.dp
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = if (expanded) Arrangement.Start else Arrangement.Center,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp)
            .heightIn(min = if (expanded) 64.dp else 56.dp)
            .clip(shape)
            .background(background)
            .appClickable(cornerRadius = radius) { onClick() }
            .padding(horizontal = if (expanded) 16.dp else 0.dp, vertical = 12.dp),
    ) {
        Box(Modifier.size(32.dp), contentAlignment = Alignment.Center) {
            Icon(
                item.icon,
                contentDescription = item.label,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(24.dp),
            )
        }
        if (expanded) {
            Spacer(Modifier.width(16.dp))
            Text(
                item.label,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
            )
        }
    }
}

/** Same avatar palette order as ProfileSelectScreen / mobile ProfileAvatar. */
private fun profileColor(index: Int): Color {
    val palette = listOf(
        0xFFE50914, 0xFF6366F1, 0xFF8B5CF6, 0xFFEC4899,
        0xFFF59E0B, 0xFF10B981, 0xFF06B6D4, 0xFF3B82F6,
        0xFFEF4444, 0xFF14B8A6, 0xFFF97316, 0xFFA855F7,
    )
    return Color(palette[index.mod(palette.size)])
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TitleBar(
    route: AppRoute,
    canGoBack: Boolean,
    onBack: () -> Unit,
    query: String,
    onFocusChange: (Boolean) -> Unit,
    onQueryChange: (String) -> Unit,
) {
    val title = when (route) {
        is AppRoute.Home -> "Home"
        is AppRoute.Movies -> "Movies"
        is AppRoute.Series -> "Series"
        is AppRoute.Watchlist -> "Watchlist"
        is AppRoute.Downloads -> "Downloads"
        is AppRoute.History -> "History"
        is AppRoute.Settings -> "Settings"
        is AppRoute.Detail -> "Details"
        is AppRoute.Player -> "Player"
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().height(52.dp).background(MaterialTheme.colorScheme.surface)
            .padding(horizontal = 8.dp),
    ) {
        if (canGoBack) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back",
                    tint = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(start = if (canGoBack) 0.dp else 8.dp),
        )
        Spacer(Modifier.weight(1f))
        // Search is available on every content route (Details keeps its title).
        if (route !is AppRoute.Detail && route !is AppRoute.Player) {
            TitleSearchField(
                query = query,
                onQueryChange = onQueryChange,
                onFocusChange = onFocusChange,
            )
        }
    }
}

/**
 * Compact title-bar search control built on [BasicTextField].
 *
 * A fixed-height Material OutlinedTextField clipped its single-line text on
 * Windows (the 38dp title-bar variant had less height than the decoration's
 * internal padding), so typed words were invisible. This custom decoration
 * gives the text its own measured row, an explicit onSurface colour, and a
 * click-anywhere focus target so the magnifier works as expected.
 */
@Composable
private fun TitleSearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    onFocusChange: (Boolean) -> Unit,
) {
    val focusRequester = remember { FocusRequester() }
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(8.dp)
    val borderColor = if (focused) {
        MaterialTheme.colorScheme.primary
    } else {
        MaterialTheme.colorScheme.outlineVariant
    }

    BasicTextField(
        value = query,
        onValueChange = onQueryChange,
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyMedium.copy(
            color = MaterialTheme.colorScheme.onSurface,
        ),
        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
        modifier = Modifier
            .width(300.dp)
            .height(38.dp)
            .focusRequester(focusRequester)
            .onFocusChanged {
                focused = it.isFocused
                onFocusChange(it.isFocused)
            },
        decorationBox = { innerTextField ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.surface, shape)
                    .border(1.dp, borderColor, shape)
                    .clickable { runCatching { focusRequester.requestFocus() } }
                    .padding(start = 10.dp, end = 4.dp),
            ) {
                Icon(
                    Icons.Default.Search,
                    contentDescription = null,
                    tint = if (focused) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(8.dp))
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (query.isEmpty()) {
                        Text(
                            "Search titles, genres…",
                            color = MaterialTheme.colorScheme.outline,
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    innerTextField()
                }
                if (query.isNotEmpty()) {
                    Box(
                        Modifier
                            .size(28.dp)
                            .clickable { onQueryChange("") },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = "Clear search",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
            }
        },
    )
}
