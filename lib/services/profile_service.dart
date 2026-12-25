import 'dart:convert';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/profile.dart';

/// Manages user profiles under users/$uid/profiles/ in Firebase RTDB.
/// Profiles are the foundation for per-profile watch progress, kids mode,
/// and content filtering across phone and TV.
class ProfileService {
  static const int maxProfiles = 5;
  static const String _profilesKey = 'user_profiles';
  static const String _activeProfileKey = 'active_profile_id';

  static final FirebaseDatabase _rtdb = FirebaseDatabase.instance;

  static DatabaseReference _profilesRef(String uid) =>
      _rtdb.ref('users/$uid/profiles');

  // ── Local persistence ──────────────────────────────────────────────

  static Future<List<Profile>> _loadLocal() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_profilesKey);
    if (raw == null) return [];
    try {
      final list = jsonDecode(raw) as List;
      return list
          .map((e) => Profile.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> _saveLocal(List<Profile> profiles) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _profilesKey,
      jsonEncode(profiles.map((p) => p.toJson()).toList()),
    );
  }

  static Future<String?> getActiveProfileId() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_activeProfileKey);
  }

  static Future<void> setActiveProfileId(String id) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_activeProfileKey, id);
  }

  static Future<void> clearActiveProfile() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_activeProfileKey);
  }

  /// Clears ALL profile data from local storage (called on sign-out).
  static Future<void> clearAllProfileData() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_profilesKey);
    await prefs.remove(_activeProfileKey);
    await prefs.remove('user_profile_picture');
  }

  // ── CRUD ───────────────────────────────────────────────────────────

  static Future<List<Profile>> getProfiles() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return [];
    final local = await _loadLocal();
    if (local.isNotEmpty) return local;
    // Local is empty: try to restore from cloud before creating a new
    // default profile. Otherwise sign-in on a new device (or after sign-out)
    // would mint a fresh default profile and overwrite the cloud list.
    // Retry briefly: right after sign-in the RTDB auth token can still be
    // settling, and a failed read must not look like an empty account.
    var pulled = false;
    for (var attempt = 0; attempt < 4; attempt++) {
      pulled = await pullFromCloud();
      final afterCloud = await _loadLocal();
      if (afterCloud.isNotEmpty) return afterCloud;
      if (pulled) break;
      await Future<void>.delayed(Duration(milliseconds: 250 * (attempt + 1)));
    }
    // Only push a new default profile when the cloud read actually succeeded
    // (or there is no signed-in user to overwrite). A failed read creates a
    // local placeholder that must not replace the account's cloud profiles.
    return _createDefaultProfile(pushToCloud: pulled);
  }

  static Future<List<Profile>> _createDefaultProfile({
    bool pushToCloud = true,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    final defaultProfile = Profile(
      id: Profile.generateId(),
      name: user?.displayName ?? 'Profile 1',
      avatar: const ProfileAvatar(),
      createdAt: DateTime.now(),
    );
    await _saveLocal([defaultProfile]);
    if (pushToCloud) await _pushToCloud([defaultProfile]);
    return [defaultProfile];
  }

  static Future<Profile?> createProfile({
    required String name,
    ProfileAvatar? avatar,
    bool isKids = false,
    String? pinHash,
  }) async {
    final profiles = await getProfiles();
    if (profiles.length >= maxProfiles) return null;

    final newProfile = Profile(
      id: Profile.generateId(),
      name: name,
      avatar: avatar ?? const ProfileAvatar(),
      isKids: isKids,
      pinHash: pinHash,
      createdAt: DateTime.now(),
    );

    final updated = [...profiles, newProfile];
    await _saveLocal(updated);
    await _pushToCloud(updated);
    return newProfile;
  }

  static Future<Profile?> updateProfile({
    required String id,
    String? name,
    ProfileAvatar? avatar,
    bool? isKids,
    String? pinHash,
    bool clearPin = false,
  }) async {
    final profiles = await getProfiles();
    final index = profiles.indexWhere((p) => p.id == id);
    if (index == -1) return null;

    final updated = profiles[index].copyWith(
      name: name,
      avatar: avatar,
      isKids: isKids,
      pinHash: pinHash,
      clearPin: clearPin,
    );

    final newProfiles = [...profiles];
    newProfiles[index] = updated;
    await _saveLocal(newProfiles);
    await _pushToCloud(newProfiles);
    return updated;
  }

  static Future<bool> deleteProfile(String id) async {
    final profiles = await getProfiles();
    if (profiles.length <= 1) return false; // Must keep at least one

    final updated = profiles.where((p) => p.id != id).toList();
    await _saveLocal(updated);
    await _pushToCloud(updated);

    // If deleted the active profile, switch to the first remaining
    final activeId = await getActiveProfileId();
    if (activeId == id) {
      await setActiveProfileId(updated.first.id);
    }
    return true;
  }

  static Future<Profile?> getProfileById(String id) async {
    final profiles = await getProfiles();
    try {
      return profiles.firstWhere((p) => p.id == id);
    } catch (_) {
      return null;
    }
  }

  // ── Firebase Cloud Sync ────────────────────────────────────────────

  static Future<void> _pushToCloud(List<Profile> profiles) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      final ref = _profilesRef(uid);
      final map = <String, dynamic>{};
      for (final p in profiles) {
        map[p.id] = p.toJson();
      }
      await ref.set(map);
    } catch (e) {
      debugPrint('ProfileService: cloud push failed: $e');
    }
  }

  /// Pull profiles from Firebase RTDB and merge with local.
  /// Called on app start so TV picks up profiles created on phone.
  /// Returns true when the cloud read succeeded (even if the account has no
  /// profiles yet), false when it failed or the user is signed out.
  static Future<bool> pullFromCloud() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return false;

    try {
      final snapshot = await _profilesRef(uid).get();
      if (!snapshot.exists || snapshot.value == null) return true;

      final data = Map<String, dynamic>.from(snapshot.value as Map);
      final cloudProfiles = data.values
          .map((e) => Profile.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();

      if (cloudProfiles.isEmpty) return true;

      final local = await _loadLocal();
      final cloudIds = cloudProfiles.map((p) => p.id).toSet();
      final localIds = local.map((p) => p.id).toSet();

      // Merge: cloud entries not in local are added; existing entries keep
      // local version (local is source of truth for name/avatar edits).
      // Drop a local-only auto-created placeholder ("Profile 1") when the
      // account already has real cloud profiles. Older builds created this
      // placeholder while signed out and then hid the account's profiles.
      final merged = local.where((p) {
        if (cloudIds.contains(p.id)) return true;
        return !(_looksLikeAutoDefault(p) && cloudProfiles.isNotEmpty);
      }).toList();
      for (final cp in cloudProfiles) {
        if (!localIds.contains(cp.id)) {
          merged.add(cp);
        }
      }

      await _saveLocal(merged);
      return true;
    } catch (e) {
      debugPrint('ProfileService: cloud pull failed: $e');
      return false;
    }
  }

  static bool _looksLikeAutoDefault(Profile profile) {
    const fallback = ProfileAvatar();
    return profile.name.trim() == 'Profile 1' &&
        !profile.isKids &&
        profile.pinHash == null &&
        profile.avatar.colorIndex == fallback.colorIndex &&
        profile.avatar.iconCodePoint == fallback.iconCodePoint;
  }

  // ── Helpers ────────────────────────────────────────────────────────

  /// Check if profile has a PIN set (returns false if pinHash is null).
  static Future<bool> verifyPin(String profileId, String pin) async {
    final profile = await getProfileById(profileId);
    if (profile?.pinHash == null) return true; // No PIN set
    // Simple hash comparison (production should use bcrypt)
    return profile!.pinHash == _hashPin(pin);
  }

  static String hashPin(String pin) => _hashPin(pin);

  static String _hashPin(String pin) {
    // Simple hash for now — production should use bcrypt via flutter_bcrypt
    var hash = 0;
    for (var i = 0; i < pin.length; i++) {
      hash = ((hash << 5) - hash + pin.codeUnitAt(i)) & 0xFFFFFFFF;
    }
    return hash.toRadixString(16);
  }

  // ── Profile Picture (Base64 in RTDB) ──────────────────────────────

  /// Save profile picture as Base64 in Firebase RTDB (free, no Storage needed).
  static Future<String?> uploadProfilePicture(String imagePath) async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) throw Exception('User not authenticated');

      final file = File(imagePath);
      if (!file.existsSync()) throw Exception('File does not exist');

      final bytes = await file.readAsBytes();
      final base64Image = base64Encode(bytes);

      await _rtdb.ref('users/${user.uid}/profile').update({
        'profilePictureBase64': base64Image,
        'email': user.email,
        'displayName': user.displayName,
        'updatedAt': ServerValue.timestamp,
      });

      // Cache locally
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('user_profile_picture', imagePath);

      debugPrint('ProfileService: profile picture uploaded');
      return base64Image;
    } catch (e) {
      debugPrint('ProfileService: upload failed: $e');
      return null;
    }
  }

  /// Get profile picture path (local file path, not base64).
  static Future<String?> getProfilePicturePath() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('user_profile_picture');
  }
}
