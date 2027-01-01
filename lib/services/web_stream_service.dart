import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'stream_security.dart';

/// Web stream resolution service.
/// Calls Cloudflare Worker API to extract actual .m3u8 URLs server-side.
class WebStreamService {
  static const String _tag = 'WebStreamService';
  static const String _workerUrl =
      'https://maxstream-api.maxstream123.workers.dev';

  /// All available servers. Ids are passed straight through as the API's
  /// `server=` parameter, so they must match a provider the API exposes.
  static const List<Map<String, String>> servers = [
    {
      'name': 'NetMirror',
      'id': 'netmirror',
      'movieUrl': 'https://netmirror.ltd/watch-tmdb/{id}',
      'tvUrl': 'https://netmirror.ltd/watch-tmdb/{id}',
    },
    {
      'name': 'Nimbus',
      'id': 'nimbus',
      'movieUrl': 'https://moviebox26.com/',
      'tvUrl': 'https://moviebox26.com/',
    },
    {
      'name': 'VixSrc',
      'id': 'vixsrc',
      'movieUrl': 'https://vixsrc.to/api/movie/{id}?lang=en',
      'tvUrl': 'https://vixsrc.to/api/tv/{id}/{season}/{episode}?lang=en',
    },
    {
      'name': 'VidLink',
      'id': 'vidlink',
      'movieUrl': 'https://vidlink.pro/movie/{id}',
      'tvUrl': 'https://vidlink.pro/tv/{id}/{season}/{episode}',
    },
    {
      'name': 'Videasy',
      'id': 'videasy',
      'movieUrl': 'https://player.videasy.to/movie/{id}',
      'tvUrl': 'https://player.videasy.to/tv/{id}/{season}/{episode}',
    },
    // jtgflix.xyz embed servers (added from https://jtgflix.xyz/movie)
    {
      'name': 'Cinezo (jtgflix)',
      'id': 'cinezo',
      'movieUrl': 'https://player.cinezo.live/embed/movie/{id}',
      'tvUrl': 'https://player.cinezo.live/embed/tv/{id}/{season}/{episode}',
    },
    {
      'name': 'Helium (jtgflix)',
      'id': 'helium',
      'movieUrl': 'https://111movies.net/movie/{id}',
      'tvUrl': 'https://111movies.net/tv/{id}/{season}/{episode}',
    },
    {
      'name': 'VidSrc TO VIP (jtgflix)',
      'id': 'vidsrcvip',
      'movieUrl': 'https://vidsrc.to/embed/movie/{id}',
      'tvUrl': 'https://vidsrc.to/embed/tv/{id}/{season}/{episode}',
    },
    {
      'name': 'VidFast (jtgflix)',
      'id': 'vidfastvc',
      'movieUrl': 'https://vidfast.vc/movie/{id}',
      'tvUrl':
          'https://vidfast.vc/tv/{id}/{season}/{episode}?autoPlay=true&nextButton=true&autoNext=true',
    },
    {
      'name': 'VidBolt (jtgflix)',
      'id': 'vidbolt',
      'movieUrl': 'https://vidbolt.xyz/movie/{id}',
      'tvUrl': 'https://vidbolt.xyz/tv/{id}/{season}/{episode}?autoPlay=true',
    },
    {
      'name': 'VidSrc (jtgflix)',
      'id': 'vidsrcsh',
      'movieUrl': 'https://vidsrc.sh/embed/movie?tmdb={id}&autoplay=1',
      'tvUrl':
          'https://vidsrc.sh/embed/tv?tmdb={id}&season={season}&episode={episode}&autoplay=1',
    },
    {
      'name': 'VidCore (jtgflix)',
      'id': 'vidcore',
      'movieUrl': 'https://vidcore.org/embed/movie/{id}',
      'tvUrl': 'https://vidcore.org/embed/tv/{id}/{season}/{episode}',
    },
    {
      'name': 'VidNest (jtgflix)',
      'id': 'vidnestpro',
      'movieUrl': 'https://vidnest.pro/movie/{id}',
      'tvUrl': 'https://vidnest.pro/tv/{id}/{season}/{episode}?autoplay=1',
    },
    {
      'name': 'VidUp (jtgflix)',
      'id': 'vidup',
      'movieUrl': 'https://vidup.to/movie/{id}',
      'tvUrl':
          'https://vidup.to/tv/{id}/{season}/{episode}?autoPlay=true&nextButton=true&autoNext=true',
    },
    {
      'name': 'CinemaOS (jtgflix)',
      'id': 'cinemaos',
      'movieUrl': 'https://cinemaos.tech/player/{id}',
      'tvUrl': 'https://cinemaos.tech/player/{id}/{season}/{episode}',
    },
    {
      'name': 'MultiEmbed (jtgflix)',
      'id': 'multiembed',
      'movieUrl': 'https://multiembed.mov/?video_id={id}&tmdb=1',
      'tvUrl':
          'https://multiembed.mov/?video_id={id}&tmdb=1&s={season}&e={episode}',
    },
  ];

  /// Resolve a stream URL from a specific server.
  static Future<Map<String, dynamic>?> resolveFromServer({
    required String serverId,
    required String tmdbId,
    required bool isMovie,
    int season = 1,
    int episode = 1,
    String title = '',
  }) async {
    debugPrint('$_tag: Resolving from $serverId for TMDB $tmdbId');

    try {
      final url =
          '$_workerUrl/v1/stream'
          '?tmdb=$tmdbId'
          '&type=${isMovie ? 'movie' : 'tv'}'
          '&season=$season'
          '&episode=$episode'
          '&server=$serverId'
          '${title.isNotEmpty ? '&title=${Uri.encodeQueryComponent(title)}' : ''}';

      final response = await http
          .get(Uri.parse(url), headers: const {'Accept': 'application/json'})
          .timeout(const Duration(seconds: 25));
      if (response.statusCode == 200) {
        final data = json.decode(response.body) as Map<String, dynamic>;
        final streamUrl = data['url']?.toString() ?? '';
        if (data['ok'] != true || streamUrl.isEmpty) {
          debugPrint(
            '$_tag: API found no stream for $serverId: '
            '${data['error'] ?? 'empty url'}',
          );
          return null;
        }

        final headers = <String, String>{};
        (data['headers'] as Map?)?.forEach((key, value) {
          headers[key.toString()] = value.toString();
        });

        return StreamSecurity.sanitizeResolverResult({
          'url': streamUrl,
          'source': (data['label'] ?? data['provider'] ?? serverId).toString(),
          'type': _playerType(data['type']?.toString(), streamUrl),
          'headers': headers,
          'qualities': data['qualities'] is List ? data['qualities'] : null,
          'subtitles': data['subtitles'] is List ? data['subtitles'] : null,
        });
      }
      debugPrint(
        '$_tag: API returned HTTP ${response.statusCode} for $serverId',
      );
    } catch (e) {
      debugPrint('$_tag: API call failed: $e');
    }

    return null;
  }

  /// The API answers `hls`/`direct`/`dash`; the web player only knows
  /// `hls` (hls.js) and anything else (native <video src>).
  static String _playerType(String? raw, String url) {
    final type = (raw ?? '').toLowerCase();
    if (type == 'hls' || url.toLowerCase().contains('.m3u8')) return 'hls';
    if (type == 'dash') return 'dash';
    return 'direct';
  }

  /// Resolve a stream URL trying all servers in order.
  static Future<Map<String, dynamic>?> resolveStream({
    required String tmdbId,
    required bool isMovie,
    int season = 1,
    int episode = 1,
    String title = '',
  }) async {
    // Try each server in order
    for (final server in servers) {
      final result = await resolveFromServer(
        serverId: server['id']!,
        tmdbId: tmdbId,
        isMovie: isMovie,
        season: season,
        episode: episode,
        title: title,
      );
      if (result != null) {
        debugPrint('$_tag: Success with ${server['name']}');
        return result;
      }
    }

    debugPrint('$_tag: No direct streaming source was found');
    return null;
  }

  /// Get server list for UI picker.
  static List<Map<String, String>> getServerList() {
    return servers.map((s) => {'name': s['name']!, 'id': s['id']!}).toList();
  }
}
