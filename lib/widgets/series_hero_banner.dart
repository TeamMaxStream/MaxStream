import 'dart:async';
import 'package:flutter/material.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';
import '../models/movie.dart';
import '../screens/maxstream_series_screen.dart';
import '../services/tmdb_api_service.dart';
import '../services/trailer_feed_service.dart';
import '../database/db_helper.dart';
import '../utils/responsive_utils.dart';
import '../utils/app_route_observer.dart';
import 'video_player_screen.dart';

class SeriesHeroBanner extends StatefulWidget {
  const SeriesHeroBanner({super.key});

  @override
  State<SeriesHeroBanner> createState() => _SeriesHeroBannerState();
}

class _SeriesHeroBannerState extends State<SeriesHeroBanner> with RouteAware {
  // Remember where each trailer stopped, per video id, so returning to this
  // screen continues playback instead of restarting from the beginning.
  static final Map<String, double> _trailerPositions = {};
  // Item id of the hero page that was showing last, so returning to this
  // screen reopens the same page and its trailer.
  static String? _lastItemId;
  bool _pausedByRoute = false;
  String? _pendingResumeKey;
  double _pendingResumeSeconds = 0;

  List<Movie> featuredSeries = [];
  final PageController _pageController = PageController();
  Timer? _timer;
  int _currentPage = 0;
  final Set<int> _watchlistIds = {};
  bool _isPlayingVideo = false;

  final Map<String, String?> _trailerKeys = {};
  YoutubePlayerController? _trailerController;
  String? _activeTrailerId;
  bool _advanceRequested = false;

  @override
  void initState() {
    super.initState();
    _loadFeaturedSeries();
    _loadWatchlistIds();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final route = ModalRoute.of(context);
    if (route != null) appRouteObserver.subscribe(this, route);
  }

  @override
  void didPushNext() {
    // Another screen covered this one: pause and remember the trailer spot.
    _pausedByRoute = true;
    _rememberCurrentItem();
    _rememberTrailerPosition();
    _timer?.cancel();
    _timer = null;
    try {
      _trailerController?.pause();
    } catch (_) {}
  }

  @override
  void didPopNext() {
    if (!_pausedByRoute) return;
    _pausedByRoute = false;
    final controller = _trailerController;
    final key = _activeTrailerId;
    if (controller != null && key != null) {
      final seconds = _trailerPositions[key] ?? 0;
      if (seconds > 0) {
        try {
          controller.seekTo(Duration(milliseconds: (seconds * 1000).round()));
        } catch (_) {}
      }
      try {
        controller.play();
      } catch (_) {}
    } else if (featuredSeries.isNotEmpty) {
      _scheduleAdvance(const Duration(seconds: 7));
    }
  }

  void _rememberCurrentItem() {
    if (_currentPage < featuredSeries.length) {
      _lastItemId = featuredSeries[_currentPage].id;
    }
  }

  void _rememberTrailerPosition() {
    final controller = _trailerController;
    final key = _activeTrailerId;
    if (controller == null || key == null) return;
    final value = controller.value;
    if (value.playerState == PlayerState.ended) {
      _trailerPositions.remove(key);
      return;
    }
    final seconds = value.position.inMilliseconds / 1000.0;
    if (seconds > 0) _trailerPositions[key] = seconds;
  }

  Future<void> _loadFeaturedSeries() async {
    try {
      final series = await TmdbApiService.fetchTrendingSeries();
      if (series.isEmpty) return;

      if (mounted) {
        setState(() {
          featuredSeries = series
              .take(5)
              .map((item) => Movie.fromJson(item))
              .toList();
          final savedId = _lastItemId;
          final savedIndex = savedId == null
              ? -1
              : featuredSeries.indexWhere((item) => item.id == savedId);
          if (savedIndex > 0) {
            _currentPage = savedIndex;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && _pageController.hasClients) {
                _pageController.jumpToPage(savedIndex);
              }
            });
          }
          _trailerKeys.clear();
        });
        _syncTrailer();
        unawaited(_loadTrailerKeys());
      }
    } catch (e) {
      // Error loading featured series
    }
  }

  Future<void> _loadWatchlistIds() async {
    final watchlist = await DBHelper.getWatchlist();
    setState(() {
      _watchlistIds.addAll(
        watchlist
            .where((item) => item.mediaType == 'tv')
            .map((item) => int.parse(item.id)),
      );
    });
  }

  Future<void> _loadTrailerKeys() async {
    final items = List<Movie>.from(featuredSeries);
    for (final item in items) {
      try {
        final id = int.parse(item.id);
        final videos = await TmdbApiService.getVideos(id, isMovie: false);
        final key = TrailerFeedService.selectTrailerKey(
          videos.map((v) => Map<String, dynamic>.from(v)).toList(),
        );
        if (!mounted) return;
        _trailerKeys[item.id] = key;
        if (_currentPage < featuredSeries.length &&
            featuredSeries[_currentPage].id == item.id) {
          _syncTrailer();
        }
      } catch (_) {
        if (mounted) _trailerKeys[item.id] = null;
      }
    }
  }

  void _syncTrailer() {
    if (featuredSeries.isEmpty) return;
    final item = featuredSeries[_currentPage];
    final loaded = _trailerKeys.containsKey(item.id);
    final key = _trailerKeys[item.id];
    if (!loaded || key == null || key.isEmpty) {
      _stopTrailer();
      _scheduleAdvance(const Duration(seconds: 7));
      return;
    }
    if (_activeTrailerId == key && _trailerController != null) return;
    _stopTrailer();
    _timer?.cancel();
    _advanceRequested = false;
    _activeTrailerId = key;
    final resumeSeconds = _trailerPositions[key] ?? 0;
    _pendingResumeKey = key;
    _pendingResumeSeconds = resumeSeconds;
    final controller = YoutubePlayerController(
      initialVideoId: key,
      flags: YoutubePlayerFlags(
        autoPlay: true,
        mute: true,
        enableCaption: true,
        captionLanguage: 'en',
        hideControls: true,
        hideThumbnail: true,
        disableDragSeek: true,
        useHybridComposition: true,
        startAt: resumeSeconds.round(),
      ),
    )..addListener(_onTrailerValue);
    _trailerController = controller;
    if (mounted) setState(() {});
  }

  void _onTrailerValue() {
    final controller = _trailerController;
    if (controller == null) return;
    final value = controller.value;
    final key = _activeTrailerId;
    if (value.errorCode != 0) {
      _advanceRequested = true;
      _trailerPositions.remove(key);
      _pendingResumeKey = null;
      _stopTrailer();
      _scheduleAdvance(const Duration(seconds: 6));
      return;
    }
    if (value.playerState == PlayerState.ended && !_advanceRequested) {
      _advanceRequested = true;
      _trailerPositions.remove(key);
      _pendingResumeKey = null;
      _goToNextPage();
      return;
    }
    // Keep the playback position current while the trailer plays. This is
    // saved per video key, so leaving the screen or switching tabs resumes
    // from this spot.
    if (key != null && value.playerState != PlayerState.ended) {
      final seconds = value.position.inMilliseconds / 1000.0;
      if (seconds > 0) _trailerPositions[key] = seconds;
    }
    // Some devices ignore the startAt flag. Once the player is ready, seek to
    // the saved position so resume works on them too.
    if (key != null && _pendingResumeKey == key && value.isReady) {
      _pendingResumeKey = null;
      final target = _pendingResumeSeconds;
      if (target > 0.5) {
        final current = value.position.inMilliseconds / 1000.0;
        if ((current - target).abs() > 1.5) {
          try {
            controller.seekTo(Duration(milliseconds: (target * 1000).round()));
          } catch (_) {}
        }
        try {
          controller.play();
        } catch (_) {}
      }
    }
  }

  void _scheduleAdvance(Duration delay) {
    _timer?.cancel();
    _timer = Timer(delay, _goToNextPage);
  }

  void _goToNextPage() {
    if (!mounted || featuredSeries.isEmpty) return;
    final next = (_currentPage + 1) % featuredSeries.length;
    if (_pageController.hasClients) {
      _pageController.animateToPage(
        next,
        duration: const Duration(milliseconds: 600),
        curve: Curves.easeInOutCubic,
      );
    }
  }

  void _stopTrailer() {
    _rememberTrailerPosition();
    _timer?.cancel();
    _timer = null;
    final controller = _trailerController;
    _trailerController = null;
    _activeTrailerId = null;
    if (controller != null) {
      controller.removeListener(_onTrailerValue);
      try {
        controller.dispose();
      } catch (_) {}
    }
  }

  Future<void> _toggleWatchlist(Movie series) async {
    final wasInWatchlist = _watchlistIds.contains(int.parse(series.id));

    if (wasInWatchlist) {
      await DBHelper.removeMovie(series.id, series.mediaType);
      setState(() => _watchlistIds.remove(int.parse(series.id)));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                const Icon(
                  Icons.favorite_border,
                  color: Colors.white,
                  size: 20,
                ),
                const SizedBox(width: 8),
                Text('${series.title} removed from watchlist'),
              ],
            ),
            backgroundColor: Colors.red.shade600,
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            duration: const Duration(seconds: 2),
          ),
        );
      }
    } else {
      await DBHelper.addToWatchlist(series);
      setState(() => _watchlistIds.add(int.parse(series.id)));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                const Icon(Icons.favorite, color: Colors.white, size: 20),
                const SizedBox(width: 8),
                Text('${series.title} added to watchlist'),
              ],
            ),
            backgroundColor: Colors.green.shade600,
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            duration: const Duration(seconds: 2),
          ),
        );
      }
    }
  }

  Future<void> _playVideo(Movie series) async {
    try {
      if (!mounted) return;

      setState(() => _isPlayingVideo = true);

      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (context) => buildVideoPlayerScreen(
            title: series.title,
            tmdbId: series.id,
            isMovie: false,
            season: 1,
            episode: 1,
          ),
        ),
      ).then((_) {
        if (mounted) {
          setState(() => _isPlayingVideo = false);
        }
      });
    } catch (e) {
      if (mounted) {
        setState(() => _isPlayingVideo = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to load video: $e'),
            backgroundColor: Colors.red,
            duration: const Duration(seconds: 3),
          ),
        );
      }
    }
  }

  @override
  void dispose() {
    _rememberCurrentItem();
    appRouteObserver.unsubscribe(this);
    _stopTrailer();
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bannerHeight = ResponsiveUtils.getHeroBannerHeight(context);

    if (featuredSeries.isEmpty) {
      return Container(
        height: bannerHeight,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Colors.grey.shade900, Colors.black],
          ),
        ),
        child: const Center(
          child: CircularProgressIndicator(color: Color(0xFFE50914)),
        ),
      );
    }

    return SizedBox(
      height: bannerHeight,
      child: PageView.builder(
        controller: _pageController,
        itemCount: featuredSeries.length,
        onPageChanged: (index) {
          setState(() {
            _currentPage = index;
            _advanceRequested = false;
            if (index < featuredSeries.length) {
              _lastItemId = featuredSeries[index].id;
            }
          });
          _syncTrailer();
        },
        itemBuilder: (context, index) {
          final series = featuredSeries[index];
          final isInWatchlist = _watchlistIds.contains(int.parse(series.id));
          final showTrailer =
              index == _currentPage &&
              _trailerController != null &&
              _activeTrailerId == _trailerKeys[series.id];

          return _AnimatedSeriesPage(
            key: ValueKey(series.id),
            isActive: index == _currentPage,
            child: Column(
              children: [
                // Media area: trailer or image. Trailer captions render
                // at the bottom of this area, above the details panel.
                Expanded(
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      // Still image behind the trailer, and the fallback when
                      // no trailer is available.
                      Container(
                        decoration: BoxDecoration(
                          image: series.backdrop.isNotEmpty
                              ? DecorationImage(
                                  image: NetworkImage(
                                    TmdbApiService.getBackdropUrl(
                                      series.backdrop,
                                    ),
                                  ),
                                  fit: BoxFit.cover,
                                )
                              : null,
                          color: series.backdrop.isEmpty
                              ? Colors.grey.shade800
                              : null,
                        ),
                        child: series.backdrop.isEmpty
                            ? const Center(
                                child: Icon(
                                  Icons.tv,
                                  size: 100,
                                  color: Colors.white54,
                                ),
                              )
                            : null,
                      ),
                      if (showTrailer)
                        Positioned.fill(
                          child: _SeriesTrailerBackground(
                            key: ValueKey(_activeTrailerId),
                            controller: _trailerController!,
                          ),
                        ),

                      // Horizontal gradient (left side)
                      Container(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.centerLeft,
                            end: Alignment.centerRight,
                            colors: [
                              Colors.black.withOpacity(0.6),
                              Colors.transparent,
                            ],
                            stops: const [0.0, 0.5],
                          ),
                        ),
                      ),

                      // Vertical gradient (bottom)
                      Positioned.fill(
                        child: Align(
                          alignment: Alignment.bottomCenter,
                          child: Container(
                            height: bannerHeight * 0.35,
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [
                                  Colors.transparent,
                                  Colors.black.withOpacity(0.65),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),

                      // Animated Page Indicators
                      Positioned(
                        top: 10,
                        left: 0,
                        right: 0,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: List.generate(
                            featuredSeries.length,
                            (index) => AnimatedContainer(
                              duration: const Duration(milliseconds: 400),
                              curve: Curves.easeInOut,
                              width: index == _currentPage ? 24 : 7,
                              height: 7,
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(4),
                                color: index == _currentPage
                                    ? const Color(0xFFE50914)
                                    : Colors.white.withAlpha(
                                        (255 * 0.35).round(),
                                      ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                // Details panel below the media so trailer captions are
                // never covered by the movie details.
                Container(
                  width: double.infinity,
                  color: const Color(0xFF121212),
                  padding: EdgeInsets.fromLTRB(
                    ResponsiveUtils.getHorizontalPadding(context),
                    12,
                    ResponsiveUtils.getHorizontalPadding(context),
                    14,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      // Title
                      Text(
                        series.title,
                        style: TextStyle(
                          fontSize: ResponsiveUtils.getFontSize(
                            context,
                            mobile: 26,
                          ),
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                          height: 1.1,
                          shadows: const [
                            Shadow(
                              color: Colors.black,
                              blurRadius: 8,
                              offset: Offset(0, 2),
                            ),
                          ],
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 8),

                      // Metadata row
                      Row(
                        children: [
                          const Icon(Icons.star, color: Colors.amber, size: 16),
                          const SizedBox(width: 4),
                          Text(
                            series.rating.toStringAsFixed(1),
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(width: 12),
                          if (series.releaseDate.isNotEmpty)
                            Text(
                              series.releaseDate.split('-')[0],
                              style: const TextStyle(
                                color: Colors.white70,
                                fontWeight: FontWeight.w500,
                                fontSize: 13,
                              ),
                            ),
                          const SizedBox(width: 12),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: const Color(0xFFE50914),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: const Text(
                              'TV',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 9,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                      ),

                      // Overview
                      if (series.overview.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(
                          series.overview,
                          style: const TextStyle(
                            color: Colors.white60,
                            fontSize: 12,
                            height: 1.3,
                          ),
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                      const SizedBox(height: 14),

                      // Action Buttons
                      Row(
                        children: [
                          // Play Button (red like TV)
                          Expanded(
                            flex: 2,
                            child: ElevatedButton.icon(
                              onPressed: _isPlayingVideo
                                  ? null
                                  : () => _playVideo(series),
                              icon: _isPlayingVideo
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        valueColor:
                                            AlwaysStoppedAnimation<Color>(
                                              Colors.white,
                                            ),
                                      ),
                                    )
                                  : const Icon(
                                      Icons.play_arrow_rounded,
                                      color: Colors.white,
                                      size: 22,
                                    ),
                              label: Text(
                                _isPlayingVideo ? 'Loading...' : 'Play S1:E1',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 14,
                                ),
                              ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFFE50914),
                                padding: const EdgeInsets.symmetric(
                                  vertical: 11,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                elevation: 4,
                                shadowColor: Colors.red.shade900,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),

                          // Watchlist Button
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 300),
                            curve: Curves.easeInOut,
                            decoration: BoxDecoration(
                              color: isInWatchlist
                                  ? Colors.red.shade600.withValues(alpha: 0.8)
                                  : Colors.black.withValues(alpha: 0.5),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: isInWatchlist
                                    ? Colors.red.shade400
                                    : Colors.white38,
                                width: 1,
                              ),
                            ),
                            child: IconButton(
                              onPressed: () => _toggleWatchlist(series),
                              icon: AnimatedSwitcher(
                                duration: const Duration(milliseconds: 300),
                                transitionBuilder: (child, animation) {
                                  return ScaleTransition(
                                    scale: animation,
                                    child: child,
                                  );
                                },
                                child: Icon(
                                  isInWatchlist
                                      ? Icons.favorite
                                      : Icons.favorite_border,
                                  key: ValueKey(isInWatchlist),
                                  color: Colors.white,
                                  size: 20,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),

                          // More Info Button
                          Container(
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.5),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: Colors.white38,
                                width: 1,
                              ),
                            ),
                            child: IconButton(
                              onPressed: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => MaxStreamSeriesScreen(
                                      seriesItem: series,
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(
                                Icons.info_outline,
                                color: Colors.white,
                                size: 20,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Full-bleed, muted, non-interactive trailer video behind the hero text.
class _SeriesTrailerBackground extends StatelessWidget {
  const _SeriesTrailerBackground({super.key, required this.controller});

  final YoutubePlayerController controller;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: LayoutBuilder(
        builder: (context, constraints) {
          // Fit the full 16:9 video inside the media area. Earlier the video
          // was scaled to cover, which cropped the bottom of the frame and
          // cut off the YouTube captions.
          var width = constraints.maxWidth;
          var height = width * 9 / 16;
          if (height > constraints.maxHeight) {
            height = constraints.maxHeight;
            width = height * 16 / 9;
          }
          return Center(
            child: SizedBox(
              width: width,
              height: height,
              child: YoutubePlayer(
                controller: controller,
                width: width,
                aspectRatio: 16 / 9,
                showVideoProgressIndicator: false,
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Wraps each series hero page with staggered fade+slide animation when it
/// becomes the active page, matching the TV hero's AnimatedContent transition.
class _AnimatedSeriesPage extends StatefulWidget {
  final Widget child;
  final bool isActive;

  const _AnimatedSeriesPage({
    required super.key,
    required this.child,
    required this.isActive,
  });

  @override
  State<_AnimatedSeriesPage> createState() => _AnimatedSeriesPageState();
}

class _AnimatedSeriesPageState extends State<_AnimatedSeriesPage>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fadeAnimation;
  late final Animation<Offset> _slideAnimation;
  late final Animation<double> _scaleAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 500),
    );
    _fadeAnimation = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeOut,
    );
    _slideAnimation = Tween<Offset>(
      begin: const Offset(0.0, 0.06),
      end: Offset.zero,
    ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic));
    _scaleAnimation = Tween<double>(
      begin: 1.05,
      end: 1.0,
    ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic));

    if (widget.isActive) {
      _controller.forward();
    }
  }

  @override
  void didUpdateWidget(covariant _AnimatedSeriesPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isActive && !oldWidget.isActive) {
      _controller.forward(from: 0.0);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        return Opacity(
          opacity: _fadeAnimation.value,
          child: Transform.translate(
            offset: _slideAnimation.value,
            child: Transform.scale(scale: _scaleAnimation.value, child: child),
          ),
        );
      },
      child: widget.child,
    );
  }
}
