import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../utils/kids_theme.dart';
import 'maxstream_home_screen.dart';
import 'maxstream_search_screen.dart';
import 'maxstream_series_list_screen.dart';
import 'maxstream_library_screen.dart';
import 'maxstream_recommendations_screen.dart';
import '../services/update_service.dart';
import '../services/notification_permission_service.dart';
import '../services/content_notification_service.dart';
import '../services/recommendation_notification_service.dart';
import '../services/miniplayer_service.dart';
import '../services/biometric_service.dart';
import '../widgets/miniplayer_bar.dart';
import '../widgets/video_player_screen.dart';

class MaxStreamMainScreen extends StatefulWidget {
  const MaxStreamMainScreen({super.key});

  @override
  State<MaxStreamMainScreen> createState() => _MaxStreamMainScreenState();
}

class _MaxStreamMainScreenState extends State<MaxStreamMainScreen>
    with WidgetsBindingObserver {
  int _currentIndex = 0;
  Timer? _updateTimer;
  Timer? _contentCheckTimer;
  Timer? _recommendationTimer;
  bool _checkingForUpdate = false;
  bool _miniplayerActive = false;

  void _onTabChange(int index) {
    setState(() {
      _currentIndex = index;
    });
  }

  void _miniplayerListener() {
    final wasActive = _miniplayerActive;
    final isNowActive = MiniplayerService.instance.isActive;
    if (wasActive != isNowActive && mounted) {
      setState(() => _miniplayerActive = isNowActive);
    }
  }

  @override
  void initState() {
    super.initState();
    _miniplayerActive = MiniplayerService.instance.isActive;
    MiniplayerService.instance.addListener(_miniplayerListener);
    WidgetsBinding.instance.addObserver(this);
    if (!kIsWeb) {
      _initializeServices();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Never let the miniplayer keep audio playing while the app is unseen —
    // the bar is only visible in-foreground, so background playback reads as
    // a phantom "audio with no UI". Full-screen playback is unaffected.
    if (state == AppLifecycleState.paused) {
      MiniplayerService.instance.pauseIfPlaying();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    MiniplayerService.instance.removeListener(_miniplayerListener);
    _updateTimer?.cancel();
    _contentCheckTimer?.cancel();
    _recommendationTimer?.cancel();
    super.dispose();
  }

  Future<void> _initializeServices() async {
    await _checkBiometricLock();
    final autoCheck = await UpdateService.isAutoCheckEnabled();
    if (autoCheck) {
      unawaited(_checkForUpdates());
      _updateTimer = Timer.periodic(
        const Duration(hours: 1),
        (_) => unawaited(_checkForUpdates()),
      );
    }
    _checkNotificationPermission();
    _contentCheckTimer = Timer.periodic(
      const Duration(hours: 6),
      (_) => unawaited(ContentNotificationService.checkAndNotifyNewContent()),
    );
    unawaited(ContentNotificationService.checkAndNotifyNewContent());
    _recommendationTimer = Timer.periodic(
      const Duration(hours: 8),
      (_) => unawaited(RecommendationNotificationService.checkAndNotify()),
    );
    unawaited(RecommendationNotificationService.checkAndNotify());
  }

  Future<void> _checkForUpdates() async {
    if (_checkingForUpdate) return;
    _checkingForUpdate = true;
    try {
      final info = await UpdateService.checkForUpdate();
      if (info == null) return;
      try {
        await UpdateService.checkAndNotify(info: info);
      } catch (error) {
        debugPrint('Could not show update notification: $error');
      }
      if (mounted && UpdateService.reserveUpdateDialog(info.version)) {
        _showUpdateDialog(info);
      }
    } catch (error) {
      debugPrint('Could not check for updates: $error');
    } finally {
      _checkingForUpdate = false;
    }
  }

  Future<void> _checkBiometricLock() async {
    final prefs = await SharedPreferences.getInstance();
    final biometricEnabled = prefs.getBool('biometric_lock') ?? false;
    if (!biometricEnabled || !mounted) return;
    final isAvailable = await BiometricService.canUseBiometric();
    if (!isAvailable || !mounted) {
      // Biometrics no longer available, disable the setting
      await prefs.setBool('biometric_lock', false);
      return;
    }

    // Prompt with a proper dialog instead of just authenticating silently
    final biometrics = await BiometricService.getAvailableBiometrics();
    String reason = 'Unlock MaxStream';
    if (biometrics.contains(BiometricType.face)) {
      reason = 'Scan your face to unlock MaxStream';
    } else if (biometrics.contains(BiometricType.fingerprint)) {
      reason = 'Scan your fingerprint to unlock MaxStream';
    }

    final result = await BiometricService.authenticateDetailed(
      reason: reason,
      biometricOnly: false, // Allow PIN fallback
    );

    if (!result.success && mounted) {
      // Show dialog before closing
      await showDialog(
        context: context,
        barrierDismissible: false,
        builder: (ctx) => AlertDialog(
          backgroundColor: const Color(0xFF1A1A1A),
          title: const Text(
            'Authentication Required',
            style: TextStyle(color: Colors.white),
          ),
          content: Text(
            result.error ??
                'You must authenticate to use MaxStream. Would you like to try again or exit?',
            style: TextStyle(color: Colors.grey),
          ),
          actions: [
            TextButton(
              onPressed: () {
                Navigator.of(ctx).pop();
                SystemNavigator.pop();
              },
              child: const Text('Exit', style: TextStyle(color: Colors.red)),
            ),
            TextButton(
              onPressed: () {
                Navigator.of(ctx).pop();
                _checkBiometricLock(); // Retry
              },
              child: const Text('Retry', style: TextStyle(color: Colors.green)),
            ),
          ],
        ),
      );
    }
  }

  Future<void> _checkNotificationPermission() async {
    final hasRequested =
        await NotificationPermissionService.hasRequestedNotificationPermission();
    final isGranted =
        await NotificationPermissionService.isNotificationPermissionGranted();

    if (!hasRequested && !isGranted && mounted) {
      await Future.delayed(const Duration(milliseconds: 500));
      if (mounted) {
        NotificationPermissionService.showNotificationPermissionDialog(
          context,
          onAllow: () {
            debugPrint('User allowed notifications');
          },
        );
      }
    }
  }

  void _showUpdateDialog(UpdateInfo info) {
    // Keep the host screen's context alive past the dialog. The old code used
    // the dialog builder's context after popping it, so the download finished
    // with an unmounted context and never closed its progress dialog.
    final hostContext = context;
    showDialog(
      context: hostContext,
      barrierDismissible: false,
      builder: (dialogContext) => AlertDialog(
        title: Text('Update to v${info.version}'),
        content: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'A new version is available. Would you like to download it?',
                style: TextStyle(fontSize: 14),
              ),
              if (info.changelog.isNotEmpty) ...[
                const SizedBox(height: 12),
                const Text(
                  'What\'s New:',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 6),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 200),
                  child: SingleChildScrollView(
                    child: Text(
                      info.changelog,
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Later'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.of(dialogContext).pop();
              UpdateService.downloadAndInstallUpdate(
                hostContext,
                info.downloadUrl,
                checksumUrl: info.checksumUrl,
              );
            },
            child: const Text('Update Now'),
          ),
        ],
      ),
    );
  }

  List<Widget> get _screens => [
    MaxStreamHomeScreen(onTabChange: _onTabChange),
    const MaxStreamRecommendationsScreen(),
    const MaxStreamSearchScreen(),
    const MaxStreamSeriesListScreen(),
    const MaxStreamLibraryScreen(),
  ];

  void _selectTab(int index) {
    if (_currentIndex == index) return;
    HapticFeedback.lightImpact();
    setState(() => _currentIndex = index);
  }

  Widget _buildNavBar() {
    final bottomPadding = MediaQuery.of(context).padding.bottom;
    final accent = KidsTheme.navSelected;
    final unselected = const Color(0xFFB0B0B0);
    // Screen indices: 0 Home, 1 Explore, 2 Search, 3 Series, 4 Library.
    final pillItems = const [
      (Icons.home_rounded, 'Home', 0),
      (Icons.explore_rounded, 'Explore', 1),
      (Icons.tv_rounded, 'Series', 3),
      (Icons.collections_bookmark_rounded, 'Library', 4),
    ];

    Widget navItem(IconData icon, String label, int index) {
      final selected = _currentIndex == index;
      return GestureDetector(
        onTap: () => _selectTab(index),
        behavior: HitTestBehavior.opaque,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          height: 44,
          padding: EdgeInsets.symmetric(horizontal: selected ? 12 : 9),
          decoration: BoxDecoration(
            color: selected
                ? accent.withValues(alpha: 0.22)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (selected) ...[
                Icon(icon, size: 18, color: accent),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                  color: selected ? accent : unselected,
                ),
              ),
            ],
          ),
        ),
      );
    }

    final searchSelected = _currentIndex == 2;

    return Positioned(
      left: 0,
      right: 0,
      bottom: bottomPadding + 10,
      child: Center(
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              height: 60,
              padding: const EdgeInsets.symmetric(horizontal: 6),
              decoration: BoxDecoration(
                color: const Color(0xFF1C1C1E),
                borderRadius: BorderRadius.circular(30),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.45),
                    blurRadius: 18,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final item in pillItems)
                    navItem(item.$1, item.$2, item.$3),
                ],
              ),
            ),
            const SizedBox(width: 10),
            GestureDetector(
              onTap: () => _selectTab(2),
              behavior: HitTestBehavior.opaque,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                width: 60,
                height: 60,
                decoration: BoxDecoration(
                  color: searchSelected
                      ? accent.withValues(alpha: 0.22)
                      : const Color(0xFF1C1C1E),
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.45),
                      blurRadius: 18,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Icon(
                  Icons.search_rounded,
                  size: 24,
                  color: searchSelected ? accent : unselected,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _restoreMiniplayer() {
    final service = MiniplayerService.instance;
    final controller = service.controller;
    if (controller == null) return;

    final title = service.title;
    final tmdbId = service.tmdbId;
    final isMovie = service.isMovie;
    final season = service.season;
    final episode = service.episode;
    final genreIds = service.genreIds;

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => buildVideoPlayerScreen(
          title: title,
          tmdbId: tmdbId,
          isMovie: isMovie,
          season: season,
          episode: episode,
          genreIds: genreIds,
        ),
      ),
    );
  }

  void _closeMiniplayer() {
    MiniplayerService.instance.close();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _currentIndex == 0,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop && _currentIndex != 0) {
          setState(() {
            _currentIndex = 0;
          });
        }
      },
      child: Scaffold(
        extendBody: true,
        body: Stack(
          children: [
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 200),
              transitionBuilder: (child, animation) {
                return FadeTransition(opacity: animation, child: child);
              },
              child: _screens[_currentIndex],
            ),
            if (_miniplayerActive)
              Positioned(
                right: 16,
                bottom: MediaQuery.of(context).padding.bottom + 70,
                child: MiniplayerBar(
                  onTap: _restoreMiniplayer,
                  onClose: _closeMiniplayer,
                ),
              ),
            _buildNavBar(),
          ],
        ),
      ),
    );
  }
}
