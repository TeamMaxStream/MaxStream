import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/material.dart';
import '../services/analytics_service.dart';

/// Admin-style usage dashboard built from the daily activity records each app
/// writes to `analytics/activity/{yyyy-MM-dd}/{uid}`. It shows active users by
/// day, average per day, retention after 1 day, 2 days, 1 week and 1 month, and
/// users grouped by country.
class UsageAnalyticsScreen extends StatefulWidget {
  const UsageAnalyticsScreen({super.key});

  @override
  State<UsageAnalyticsScreen> createState() => _UsageAnalyticsScreenState();
}

class _UsageAnalyticsScreenState extends State<UsageAnalyticsScreen> {
  bool _isLoading = true;
  String? _error;
  _AnalyticsData? _data;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (!AnalyticsService.isAdmin) {
      setState(() {
        _isLoading = false;
        _error = 'Only the app owner can view usage analytics.';
      });
      return;
    }
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final snap = await FirebaseDatabase.instance
          .ref('analytics/activity')
          .get();
      final raw = snap.value;
      final data = _AnalyticsData.compute(
        raw is Map ? Map<String, dynamic>.from(raw) : const {},
      );
      if (!mounted) return;
      setState(() {
        _data = data;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load analytics: $e';
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF121212),
      appBar: AppBar(
        backgroundColor: const Color(0xFF1A1A1A),
        title: const Text(
          'Usage Analytics',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
        iconTheme: const IconThemeData(color: Colors.white),
        actions: [
          IconButton(
            onPressed: _isLoading ? null : _load,
            icon: const Icon(Icons.refresh, color: Colors.white),
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: _isLoading
          ? const Center(
              child: CircularProgressIndicator(color: Color(0xFFE50914)),
            )
          : _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  _error!,
                  style: const TextStyle(color: Colors.white70),
                  textAlign: TextAlign.center,
                ),
              ),
            )
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
                children: [
                  _buildMetricGrid(context),
                  const SizedBox(height: 8),
                  _buildSectionTitle('Daily active users (last 14 days)'),
                  _buildDailyBars(context),
                  const SizedBox(height: 16),
                  _buildSectionTitle('Retention'),
                  _buildRetention(context),
                  const SizedBox(height: 16),
                  _buildSectionTitle('Countries'),
                  _buildCountries(context),
                ],
              ),
            ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 12, 4, 10),
      child: Text(
        title,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 16,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }

  Widget _buildMetricGrid(BuildContext context) {
    final data = _data!;
    final cards = [
      _Metric('Active today', '${data.activeToday}', 'accounts seen today'),
      _Metric(
        'Avg per day',
        data.averagePerDay.toStringAsFixed(1),
        'last 7 days',
      ),
      _Metric('Weekly active', '${data.weeklyActive}', 'last 7 days'),
      _Metric('Monthly active', '${data.monthlyActive}', 'last 30 days'),
    ];
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 1.5,
      children: cards.map((m) => _buildMetricCard(m)).toList(),
    );
  }

  Widget _buildMetricCard(_Metric m) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF1E1E1E),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            m.value,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 28,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            m.label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            m.hint,
            style: const TextStyle(color: Colors.grey, fontSize: 11),
          ),
        ],
      ),
    );
  }

  Widget _buildDailyBars(BuildContext context) {
    final data = _data!;
    if (data.daily.isEmpty) {
      return const Text(
        'No activity recorded yet.',
        style: TextStyle(color: Colors.grey),
      );
    }
    final maxCount = data.daily.fold<int>(
      1,
      (prev, e) => e.count > prev ? e.count : prev,
    );
    return Container(
      height: 160,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFF1E1E1E),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: data.daily.map((day) {
          final ratio = day.count / maxCount;
          return Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text(
                    '${day.count}',
                    style: const TextStyle(color: Colors.white70, fontSize: 9),
                  ),
                  const SizedBox(height: 2),
                  Container(
                    height: (100 * ratio).clamp(4, 100),
                    decoration: BoxDecoration(
                      color: const Color(0xFFE50914),
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    day.label,
                    style: const TextStyle(color: Colors.grey, fontSize: 8),
                    maxLines: 1,
                    overflow: TextOverflow.clip,
                  ),
                ],
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildRetention(BuildContext context) {
    final data = _data!;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF1E1E1E),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        children: [
          _retentionRow('After 1 day', data.retention1d),
          _retentionRow('After 2 days', data.retention2d),
          _retentionRow('After 1 week', data.retention7d),
          _retentionRow('After 1 month', data.retention30d),
        ],
      ),
    );
  }

  Widget _retentionRow(String label, double? percent) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Colors.white70)),
          Text(
            percent == null ? '—' : '${percent.toStringAsFixed(1)}%',
            style: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.bold,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCountries(BuildContext context) {
    final data = _data!;
    if (data.countries.isEmpty) {
      return const Text(
        'No country data yet.',
        style: TextStyle(color: Colors.grey),
      );
    }
    final maxUsers = data.countries.first.count;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF1E1E1E),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        children: data.countries.map((c) {
          final ratio = maxUsers == 0 ? 0.0 : c.count / maxUsers;
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                SizedBox(
                  width: 110,
                  child: Text(
                    _countryName(c.country),
                    style: const TextStyle(color: Colors.white),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: ratio,
                      minHeight: 8,
                      backgroundColor: Colors.white12,
                      valueColor: const AlwaysStoppedAnimation<Color>(
                        Color(0xFFE50914),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                SizedBox(
                  width: 32,
                  child: Text(
                    '${c.count}',
                    textAlign: TextAlign.right,
                    style: const TextStyle(
                      color: Colors.white70,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  static String _countryName(String code) {
    if (code.isEmpty || code == '??') return 'Unknown';
    const names = {
      'US': 'United States',
      'GB': 'United Kingdom',
      'NG': 'Nigeria',
      'KE': 'Kenya',
      'GH': 'Ghana',
      'ZA': 'South Africa',
      'CA': 'Canada',
      'DE': 'Germany',
      'FR': 'France',
      'IN': 'India',
      'BR': 'Brazil',
      'AU': 'Australia',
      'UG': 'Uganda',
      'TZ': 'Tanzania',
      'EG': 'Egypt',
      'ET': 'Ethiopia',
      'ZM': 'Zambia',
      'ZW': 'Zimbabwe',
      'RW': 'Rwanda',
      'NL': 'Netherlands',
      'ES': 'Spain',
      'IT': 'Italy',
      'PH': 'Philippines',
      'ID': 'Indonesia',
      'PK': 'Pakistan',
    };
    return names[code] ?? code;
  }
}

class _Metric {
  final String label;
  final String value;
  final String hint;
  const _Metric(this.label, this.value, this.hint);
}

class _DayCount {
  final String date;
  final int count;
  final String label;
  const _DayCount(this.date, this.count, this.label);
}

class _CountryCount {
  final String country;
  final int count;
  const _CountryCount(this.country, this.count);
}

class _AnalyticsData {
  final Map<String, Set<String>> dateUsers; // date -> uids
  final Map<String, String> userCountry; // uid -> country
  final int activeToday;
  final double averagePerDay;
  final int weeklyActive;
  final int monthlyActive;
  final List<_DayCount> daily; // last 14 days oldest -> newest
  final double? retention1d;
  final double? retention2d;
  final double? retention7d;
  final double? retention30d;
  final List<_CountryCount> countries;

  const _AnalyticsData({
    required this.dateUsers,
    required this.userCountry,
    required this.activeToday,
    required this.averagePerDay,
    required this.weeklyActive,
    required this.monthlyActive,
    required this.daily,
    required this.retention1d,
    required this.retention2d,
    required this.retention7d,
    required this.retention30d,
    required this.countries,
  });

  static String _fmt(DateTime d) {
    final y = d.year.toString().padLeft(4, '0');
    final m = d.month.toString().padLeft(2, '0');
    final day = d.day.toString().padLeft(2, '0');
    return '$y-$m-$day';
  }

  static DateTime? _parse(String date) {
    try {
      final parts = date.split('-');
      if (parts.length != 3) return null;
      return DateTime(
        int.parse(parts[0]),
        int.parse(parts[1]),
        int.parse(parts[2]),
      );
    } catch (_) {
      return null;
    }
  }

  static _AnalyticsData compute(Map<String, dynamic> raw) {
    final dateUsers = <String, Set<String>>{};
    final userCountry = <String, String>{};

    for (final entry in raw.entries) {
      final date = entry.key;
      final users = entry.value;
      if (users is! Map) continue;
      final set = <String>{};
      for (final u in users.entries) {
        final uid = u.key;
        final info = u.value;
        set.add(uid);
        if (info is Map) {
          final country = (info['country'] ?? '').toString();
          if (country.isNotEmpty) userCountry[uid] = country;
        }
      }
      if (set.isNotEmpty) dateUsers[date] = set;
    }

    final today = DateTime.now();
    final todayKey = _fmt(today);
    final activeToday = dateUsers[todayKey]?.length ?? 0;

    // Last 7 days average (inclusive of today).
    int sum7 = 0;
    for (int i = 0; i < 7; i++) {
      final key = _fmt(today.subtract(Duration(days: i)));
      sum7 += dateUsers[key]?.length ?? 0;
    }
    final averagePerDay = sum7 / 7;

    final weeklySet = <String>{};
    for (int i = 0; i < 7; i++) {
      weeklySet.addAll(
        dateUsers[_fmt(today.subtract(Duration(days: i)))] ?? {},
      );
    }
    final monthlySet = <String>{};
    for (int i = 0; i < 30; i++) {
      monthlySet.addAll(
        dateUsers[_fmt(today.subtract(Duration(days: i)))] ?? {},
      );
    }

    final daily = <_DayCount>[];
    for (int i = 13; i >= 0; i--) {
      final d = today.subtract(Duration(days: i));
      final key = _fmt(d);
      daily.add(
        _DayCount(key, dateUsers[key]?.length ?? 0, '${d.day}/${d.month}'),
      );
    }

    // Retention: of users active on a given day, the share active again on
    // day + N. Averaged over all base days that have that future day present.
    double? retention(int offset) {
      final baseDates = dateUsers.keys
          .map(_parse)
          .whereType<DateTime>()
          .toList();
      double sum = 0;
      int days = 0;
      for (final base in baseDates) {
        final baseKey = _fmt(base);
        final baseUsers = dateUsers[baseKey];
        if (baseUsers == null || baseUsers.isEmpty) continue;
        final futureKey = _fmt(base.add(Duration(days: offset)));
        final futureUsers = dateUsers[futureKey];
        if (futureUsers == null) continue;
        final returned = baseUsers.where(futureUsers.contains).length;
        sum += returned / baseUsers.length * 100;
        days++;
      }
      if (days == 0) return null;
      return sum / days;
    }

    // Countries: distinct accounts per country using their latest country.
    final countryCounts = <String, int>{};
    for (final uid in monthlySet) {
      final c = userCountry[uid] ?? 'Unknown';
      countryCounts[c] = (countryCounts[c] ?? 0) + 1;
    }
    final countries =
        countryCounts.entries.map((e) => _CountryCount(e.key, e.value)).toList()
          ..sort((a, b) => b.count.compareTo(a.count));

    return _AnalyticsData(
      dateUsers: dateUsers,
      userCountry: userCountry,
      activeToday: activeToday,
      averagePerDay: averagePerDay,
      weeklyActive: weeklySet.length,
      monthlyActive: monthlySet.length,
      daily: daily,
      retention1d: retention(1),
      retention2d: retention(2),
      retention7d: retention(7),
      retention30d: retention(30),
      countries: countries,
    );
  }
}
