import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Records one daily "active user" record per account, per platform, in Firebase
/// Realtime Database under `analytics/activity/{yyyy-MM-dd}/{uid}`. The account
/// UID is the same on phone, TV, desktop and web (same Firebase project + same
/// account), so a single user is counted once per day across every app.
class AnalyticsService {
  /// Only this account can open the analytics dashboard. The same email is
  /// enforced in the Realtime Database rules, so other accounts cannot read
  /// the activity data even if they call the database directly.
  static const String adminEmail = 'franklinfinyange@gmail.com';

  static bool isAdminEmail(String? email) =>
      email != null && email.trim().toLowerCase() == adminEmail;

  static bool get isAdmin =>
      isAdminEmail(FirebaseAuth.instance.currentUser?.email);

  static const String _geoUrl =
      'https://maxstream-extractor.maxstream123.workers.dev/v1/geo';
  static const String _prefCountry = 'analytics_country';
  static String _inFlightKey = '';

  static String get platform {
    if (kIsWeb) return 'web';
    if (Platform.isAndroid || Platform.isIOS) return 'phone';
    return 'desktop';
  }

  static String _dateKey(DateTime now) {
    final y = now.year.toString().padLeft(4, '0');
    final m = now.month.toString().padLeft(2, '0');
    final d = now.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  static Future<String> _country() async {
    final prefs = await SharedPreferences.getInstance();
    final cached = prefs.getString(_prefCountry);
    if (cached != null && cached.isNotEmpty) return cached;
    try {
      final res = await http
          .get(Uri.parse(_geoUrl))
          .timeout(const Duration(seconds: 6));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final country = (data['country'] ?? '').toString();
        if (country.isNotEmpty) {
          await prefs.setString(_prefCountry, country);
          return country;
        }
      }
    } catch (_) {
      // Country is optional; a failed lookup must not block usage.
    }
    return '';
  }

  /// Records today's activity for the signed-in account. Safe to call often:
  /// it writes at most once per day per platform per account.
  static Future<void> recordActivity() async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) return;
      final now = DateTime.now();
      final date = _dateKey(now);
      final key = '${user.uid}_${platform}_$date';
      if (_inFlightKey == key) return;

      final prefs = await SharedPreferences.getInstance();
      if (prefs.getString('analytics_last_active_$platform') == key) return;
      _inFlightKey = key;

      final country = await _country();
      final ref = FirebaseDatabase.instance.ref(
        'analytics/activity/$date/${user.uid}',
      );
      await ref.update({
        'email': user.email ?? '',
        'country': country,
        'lastSeen': ServerValue.timestamp,
        'platforms/$platform': true,
      });
      await prefs.setString('analytics_last_active_$platform', key);
      _inFlightKey = '';
    } catch (e) {
      _inFlightKey = '';
      debugPrint('Analytics: recordActivity failed: $e');
    }
  }
}
