import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:local_auth/local_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/user_service.dart';
import '../services/analytics_service.dart';
import '../services/auth_service.dart';
import '../services/biometric_service.dart';
import '../services/profile_scope.dart';
import '../screens/sign_in_screen.dart';
import '../screens/profile_settings_screen.dart';
import '../screens/profile_select_screen.dart';
import '../screens/streaming_provider_settings_screen.dart';
import '../screens/tv_pairing_screen.dart';
import '../screens/maxstream_about_screen.dart';
import '../screens/provider_health_screen.dart';
import '../screens/updates_screen.dart';
import '../screens/subtitle_settings_screen.dart';
import '../screens/downloads_settings_screen.dart';
import '../screens/usage_analytics_screen.dart';

import '../utils/kids_theme.dart';
import '../widgets/profile_avatar.dart';

class MaxStreamMoreScreen extends StatefulWidget {
  const MaxStreamMoreScreen({super.key});

  @override
  State<MaxStreamMoreScreen> createState() => _MaxStreamMoreScreenState();
}

class _MaxStreamMoreScreenState extends State<MaxStreamMoreScreen> {
  String _userName = 'MaxStream User';
  String _userEmail = 'user@maxstream.app';
  final UserService _userService = UserService();
  bool _biometricEnabled = false;
  final GlobalKey<NavigatorState> _rightNavKey = GlobalKey<NavigatorState>();
  String? _selectedSection;

  void _openFromMenu(String title, Widget page) {
    if (mounted) setState(() => _selectedSection = title);
    _pushScreen(context, page);
  }

  void _pushScreen(BuildContext context, Widget page) {
    final right = _rightNavKey.currentState;
    if (right != null) {
      right.push(MaterialPageRoute(builder: (_) => page));
    } else {
      Navigator.push(
        context,
        PageRouteBuilder(
          pageBuilder: (_, _, _) => page,
          transitionsBuilder: (context, animation, _, child) => SlideTransition(
            position:
                Tween<Offset>(
                  begin: const Offset(1.0, 0.0),
                  end: Offset.zero,
                ).animate(
                  CurvedAnimation(
                    parent: animation,
                    curve: Curves.fastOutSlowIn,
                  ),
                ),
            child: child,
          ),
          transitionDuration: const Duration(milliseconds: 250),
        ),
      );
    }
  }

  /// Left navigation panel (used as the full body on phones, and as the left
  /// column in the two-panel layout on tablets).
  Widget _buildLeftPanel() {
    return Column(
      children: [
        _buildUserSection(),
        const SizedBox(height: 8),
        Expanded(
          child: SingleChildScrollView(
            child: Column(
              children: [_buildMenuItems(), const SizedBox(height: 24)],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildRightPanel() {
    return Container(
      margin: const EdgeInsets.fromLTRB(8, 0, 12, 12),
      decoration: BoxDecoration(
        color: const Color(0xFF181818),
        borderRadius: BorderRadius.circular(28),
      ),
      clipBehavior: Clip.antiAlias,
      child: Navigator(
        key: _rightNavKey,
        onGenerateRoute: (settings) {
          if (settings.name == Navigator.defaultRouteName) {
            return MaterialPageRoute(builder: (_) => const _SettingsHomePane());
          }
          return null;
        },
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    _loadUserInfo();
    _userService.loadAvatar();
    _userService.loadProfilePicture();
    _loadBiometricPreference();
  }

  Future<void> _loadBiometricPreference() async {
    final prefs = await SharedPreferences.getInstance();
    if (mounted) {
      setState(
        () => _biometricEnabled = prefs.getBool('biometric_lock') ?? false,
      );
    }
  }

  void _loadUserInfo() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      setState(() {
        _userName = user.displayName ?? 'MaxStream User';
        _userEmail = user.email ?? 'user@maxstream.app';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    final isTablet = width >= 700;
    if (isTablet) {
      // Two-panel layout for tablets, like the desktop Settings screen.
      return Scaffold(
        backgroundColor: const Color(0xFF121212),
        appBar: AppBar(
          backgroundColor: const Color(0xFF1A1A1A),
          title: const Text(
            'Settings',
            style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
          ),
        ),
        body: Row(
          children: [
            SizedBox(width: 340, child: _buildLeftPanel()),
            const VerticalDivider(color: Colors.white12, width: 1),
            Expanded(child: _buildRightPanel()),
          ],
        ),
      );
    }
    return Scaffold(
      backgroundColor: const Color(0xFF121212),
      appBar: AppBar(
        backgroundColor: const Color(0xFF1A1A1A),
        title: const Text(
          'Settings',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
      ),
      body: SingleChildScrollView(
        child: Column(
          children: [
            _buildUserSection(),
            const SizedBox(height: 20),
            _buildMenuItems(),
            const SizedBox(height: 100),
          ],
        ),
      ),
    );
  }

  Widget _buildUserSection() {
    return Container(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          ProfileAvatar(size: 80, userService: _userService),
          const SizedBox(height: 12),
          Text(
            _userName,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
          if (_userEmail.isNotEmpty)
            Text(
              _userEmail,
              style: const TextStyle(color: Colors.grey, fontSize: 14),
            ),
          const SizedBox(height: 16),
          _buildProfileChip(),
        ],
      ),
    );
  }

  Widget _buildProfileChip() {
    final profile = ProfileScope.activeProfile.value;
    final isKids = ProfileScope.isKidsProfile;
    final profileName = ProfileScope.currentProfileName;

    return GestureDetector(
      onTap: () {
        if (!mounted) return;
        _pushScreen(context, const ProfileSelectScreen(isLaunchScreen: false));
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: isKids
              ? const Color(0xFF132A42).withValues(alpha: 0.6)
              : Colors.white.withValues(alpha: 0.05),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isKids
                ? const Color(0xFF10B981).withValues(alpha: 0.3)
                : Colors.white.withValues(alpha: 0.1),
            width: 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: isKids
                    ? const Color(0xFF10B981)
                    : (profile?.avatar.color ?? Colors.red),
                shape: BoxShape.circle,
              ),
              child: Icon(
                profile?.avatar.icon ?? Icons.person,
                color: Colors.white,
                size: 18,
              ),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  profileName,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                if (isKids)
                  const Text(
                    'Kids Profile',
                    style: TextStyle(
                      color: Color(0xFF10B981),
                      fontSize: 11,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
              ],
            ),
            const SizedBox(width: 8),
            Icon(Icons.chevron_right, color: Colors.grey[500], size: 18),
          ],
        ),
      ),
    );
  }

  Widget _buildMenuItems() {
    // Check the signed-in email on every build so the owner-only menu item
    // is always in sync with the current account.
    final isAdmin = AnalyticsService.isAdmin;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionHeader('SECURITY'),
        _buildGroup([_buildBiometricToggle(first: true, last: true)]),
        const SizedBox(height: 16),
        _buildSectionHeader('SETTINGS'),
        _buildGroup([
          if (isAdmin)
            _buildMenuItem(
              first: true,
              icon: Icons.insights,
              title: 'Usage Analytics',
              subtitle: 'Active users, retention and countries',
              onTap: () => _openFromMenu(
                'Usage Analytics',
                const UsageAnalyticsScreen(),
              ),
            ),
          _buildMenuItem(
            first: !isAdmin,
            icon: Icons.subtitles,
            title: 'Subtitle Settings',
            subtitle: 'Caption appearance and language',
            onTap: () => _openFromMenu(
              'Subtitle Settings',
              const SubtitleSettingsScreen(),
            ),
          ),
          _buildMenuItem(
            icon: Icons.download,
            title: 'Download Settings',
            subtitle: 'Download quality and storage',
            onTap: () => _openFromMenu(
              'Download Settings',
              const DownloadsSettingsScreen(),
            ),
          ),
          _buildMenuItem(
            icon: Icons.person,
            title: 'Profile Settings',
            subtitle: 'Profile name, avatar and maturity',
            onTap: () => _openFromMenu(
              'Profile Settings',
              const ProfileSettingsScreen(),
            ),
          ),
          _buildMenuItem(
            icon: Icons.tv,
            title: 'Streaming Services',
            subtitle: 'Connected providers and sources',
            onTap: () => _openFromMenu(
              'Streaming Services',
              const StreamingProviderSettingsScreen(),
            ),
          ),
          _buildMenuItem(
            icon: Icons.tv_outlined,
            title: 'TV Pairing',
            subtitle: 'Pair a TV with your account',
            onTap: () => _openFromMenu('TV Pairing', const TVPairingScreen()),
          ),
          _buildMenuItem(
            icon: Icons.health_and_safety,
            title: 'Provider Health',
            subtitle: 'Check provider status',
            onTap: () =>
                _openFromMenu('Provider Health', const ProviderHealthScreen()),
          ),
          _buildMenuItem(
            icon: Icons.system_update,
            title: 'Updates',
            subtitle: 'Check for app updates',
            onTap: () => _openFromMenu('Updates', const UpdatesScreen()),
          ),
          _buildMenuItem(
            first: false,
            last: true,
            icon: Icons.info_outline,
            title: 'About',
            subtitle: 'App info and legal',
            onTap: () => _openFromMenu('About', const MaxStreamAboutScreen()),
          ),
        ]),
        const SizedBox(height: 16),
        _buildSectionHeader('ACCOUNT'),
        _buildGroup([
          _buildMenuItem(
            first: true,
            last: true,
            icon: Icons.logout,
            title: 'Sign Out',
            onTap: () => _signOut(),
            isDestructive: true,
          ),
        ]),
      ],
    );
  }

  Widget _buildGroup(List<Widget> children) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const SizedBox(height: 4),
            children[i],
          ],
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title) {
    final accent = KidsTheme.isKids
        ? const Color(0xFF10B981)
        : const Color(0xFFE50914);
    return Padding(
      padding: const EdgeInsets.fromLTRB(32, 12, 32, 8),
      child: Text(
        title,
        style: TextStyle(
          color: accent,
          fontSize: 13,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.4,
        ),
      ),
    );
  }

  Widget _buildBiometricToggle({bool first = true, bool last = true}) {
    return Container(
      constraints: const BoxConstraints(minHeight: 72),
      decoration: BoxDecoration(
        color: const Color(0xFF1E1E1E),
        borderRadius: _connectedShape(first, last),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Row(
        children: [
          SizedBox(
            width: 32,
            height: 32,
            child: Icon(Icons.fingerprint, color: Colors.grey[300], size: 24),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Biometric Lock',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 15,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  _biometricEnabled
                      ? 'Tap to disable'
                      : 'Tap to enable (requires authentication)',
                  style: TextStyle(color: Colors.grey[500], fontSize: 12),
                ),
              ],
            ),
          ),
          Switch(
            value: _biometricEnabled,
            onChanged: (value) async {
              if (value) {
                // Check if biometric is available
                final available = await BiometricService.canUseBiometric();
                if (!available) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text(
                          'Biometric authentication not available. Please set up a screen lock on your device first.',
                        ),
                        backgroundColor: Colors.red,
                      ),
                    );
                  }
                  return;
                }

                // Prompt user to authenticate to verify they can use biometrics
                final biometrics =
                    await BiometricService.getAvailableBiometrics();
                String reason = 'Authenticate to enable biometric lock';
                if (biometrics.contains(BiometricType.face)) {
                  reason = 'Scan your face to enable biometric lock';
                } else if (biometrics.contains(BiometricType.fingerprint)) {
                  reason = 'Scan your fingerprint to enable biometric lock';
                }

                final result = await BiometricService.authenticateDetailed(
                  reason: reason,
                  biometricOnly: false, // Allow PIN/password fallback
                );

                if (!result.success) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(result.error ?? 'Authentication failed.'),
                        backgroundColor: Colors.orange,
                      ),
                    );
                  }
                  return;
                }
              }

              final prefs = await SharedPreferences.getInstance();
              if (mounted) {
                setState(() => _biometricEnabled = value);
                await prefs.setBool('biometric_lock', value);
                if (value) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text(
                        'Biometric lock enabled. You will be prompted on next app launch.',
                      ),
                      backgroundColor: Colors.green,
                    ),
                  );
                } else {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Biometric lock disabled.'),
                      backgroundColor: Colors.grey,
                    ),
                  );
                }
              }
            },
            activeColor: Colors.green,
          ),
        ],
      ),
    );
  }

  Widget _buildMenuItem({
    required IconData icon,
    required String title,
    required VoidCallback onTap,
    bool first = false,
    bool last = false,
    bool isDestructive = false,
    String? subtitle,
  }) {
    final isSelected = _selectedSection == title && !isDestructive;
    final color = isDestructive ? Colors.red : Colors.white;
    final accent = KidsTheme.isKids
        ? const Color(0xFF10B981)
        : const Color(0xFFE50914);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(first || last ? 20 : 5),
      child: Container(
        constraints: const BoxConstraints(minHeight: 72),
        decoration: BoxDecoration(
          color: isDestructive
              ? const Color(0xFF1E1E1E)
              : isSelected
              ? accent.withValues(alpha: 0.18)
              : const Color(0xFF1E1E1E),
          borderRadius: _connectedShape(first, last),
          border: isSelected
              ? Border.all(color: accent.withValues(alpha: 0.45), width: 1)
              : null,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            SizedBox(
              width: 32,
              height: 32,
              child: Icon(
                icon,
                color: isDestructive ? Colors.red : Colors.grey[300],
                size: 24,
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      color: color,
                      fontSize: 15,
                      fontWeight: isSelected
                          ? FontWeight.w600
                          : FontWeight.w400,
                    ),
                  ),
                  if (subtitle != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: TextStyle(color: Colors.grey[500], fontSize: 12),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(width: 12),
            Icon(
              Icons.chevron_right,
              color: isDestructive ? Colors.red : Colors.grey[500],
              size: 22,
            ),
          ],
        ),
      ),
    );
  }

  BorderRadius _connectedShape(bool first, bool last) {
    const outer = Radius.circular(20);
    const inner = Radius.circular(5);
    return BorderRadius.only(
      topLeft: first ? outer : inner,
      topRight: first ? outer : inner,
      bottomLeft: last ? outer : inner,
      bottomRight: last ? outer : inner,
    );
  }

  void _signOut() async {
    final screenContext = context;
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: const Color(0xFF1E1E1E),
        title: const Text('Sign Out', style: TextStyle(color: Colors.white)),
        content: const Text(
          'Are you sure you want to sign out?',
          style: TextStyle(color: Colors.white),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel', style: TextStyle(color: Colors.grey)),
          ),
          TextButton(
            onPressed: () async {
              Navigator.pop(context);
              try {
                await ProfileScope.clear();
                await AuthService.signOut();
                if (mounted) {
                  Navigator.pushAndRemoveUntil(
                    screenContext,
                    MaterialPageRoute(builder: (_) => const SignInScreen()),
                    (route) => false,
                  );
                }
              } catch (e) {
                if (mounted) {
                  final messenger = ScaffoldMessenger.maybeOf(screenContext);
                  messenger?.showSnackBar(
                    SnackBar(
                      content: Text('Error signing out: $e'),
                      backgroundColor: Colors.red,
                    ),
                  );
                }
              }
            },
            child: const Text('Sign Out', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );
  }
}

/// Placeholder shown in the right panel of the tablet two-panel settings until
/// the user picks a section on the left.
class _SettingsHomePane extends StatelessWidget {
  const _SettingsHomePane();

  @override
  Widget build(BuildContext context) {
    return Container(
      alignment: Alignment.center,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.settings_outlined, size: 56, color: Colors.grey[700]),
          const SizedBox(height: 14),
          Text(
            'Choose a setting',
            style: TextStyle(
              color: Colors.grey[400],
              fontSize: 16,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Pick an option on the left to open it here.',
            style: TextStyle(color: Colors.grey[600], fontSize: 13),
          ),
        ],
      ),
    );
  }
}
