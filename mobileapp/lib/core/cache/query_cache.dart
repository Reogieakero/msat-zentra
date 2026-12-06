// Zentra mobile — read cache store.
//
// One store shared by every screen: a small LRU in memory for the current
// session and a bounded Hive box for the few landing reads that should paint
// on a cold start. Values are raw JSON strings (not models), so a cached
// response is exactly the payload the API returned and no model needs a
// `toJson` method.
//
// Identity and scope are part of every key:
//   v1|<userId>|<role>|<schoolYearId>|<termId>|GET|<path>|<query>
// That is what keeps an account switch, a term switch and a parent's child
// picker from ever reading someone else's data.

// The public constructor uses readable names (`box`, `portalBox`, …); a
// private named parameter would not be callable from main.dart.
// ignore_for_file: prefer_initializing_formals

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:hive/hive.dart';

import 'cache_policy.dart';
import 'hive_key.dart';

class CacheEntry {
  const CacheEntry({required this.at, required this.body, required this.bytes});

  /// Epoch milliseconds when the payload was fetched.
  final int at;
  final String body;
  final int bytes;
}

class CacheStats {
  int hits = 0;
  int staleHits = 0;
  int misses = 0;
  int writes = 0;
  int evictions = 0;

  @override
  String toString() =>
      'hits=$hits stale=$staleHits misses=$misses writes=$writes evictions=$evictions';
}

/// The one cache instance for this process. It is installed by `main` after
/// Hive opens; tests never install it, so `ApiClient` stays uncached there.
class QueryCache {
  QueryCache({
    required Box box,
    required Box portalBox,
    required Box termBox,
    required this.schema,
    this.maxMemoryEntries = 80,
    this.maxMemoryBytes = 6 * 1024 * 1024,
    this.maxDiskEntries = 200,
    this.maxDiskBytes = 8 * 1024 * 1024,
  }) : _box = box,
       _portalBox = portalBox,
       _termBox = termBox;

  static QueryCache? active;

  static void install(QueryCache? cache) => active = cache;

  final Box _box;
  final Box _portalBox;
  final Box _termBox;
  final int schema;
  final int maxMemoryEntries;
  final int maxMemoryBytes;
  final int maxDiskEntries;
  final int maxDiskBytes;
  final stats = CacheStats();

  final _memory = <String, CacheEntry>{};
  int _memoryBytes = 0;
  int _diskBytes = 0;

  /// Bumped on every purge/invalidation. A response that started before the
  /// bump is never allowed to repopulate the cache with pre-write data.
  int epoch = 0;

  /// Entries stored before this instant are treated as stale. Bumped on app
  /// resume so a screen that comes back after hours revalidates even when its
  /// TTL would still call the payload fresh.
  int _staleBefore = 0;

  String? get userId {
    try {
      final value = _portalBox.get('userId');
      return value is String && value.isNotEmpty ? value : null;
    } catch (_) {
      return null;
    }
  }

  String? get role {
    try {
      final value = _portalBox.get('role');
      return value is String && value.isNotEmpty ? value : null;
    } catch (_) {
      return null;
    }
  }

  bool get _isTeacherRole => role == 'adviser' || role == 'subject_teacher';

  String? get _scopeYear {
    if (!_isTeacherRole) return null;
    try {
      return _termBox.get('schoolYearId')?.toString();
    } catch (_) {
      return null;
    }
  }

  String? get _scopeTerm {
    if (!_isTeacherRole) return null;
    try {
      return _termBox.get('termId')?.toString();
    } catch (_) {
      return null;
    }
  }

  String? get _userPrefix {
    final uid = userId;
    return uid == null ? null : 'v$schema|$uid|';
  }

  /// Builds the storage key for a request. Null means the request cannot be
  /// cached safely yet (no authenticated identity in this process).
  String? keyFor(RequestOptions options) {
    final uid = userId;
    if (uid == null) return null;
    final roleName = role ?? '';
    final year = _scopeYear ?? '';
    final term = _scopeTerm ?? '';
    final method = options.method.toUpperCase();
    var path = options.path.isEmpty ? '/' : options.path;
    if (path.length > 1 && path.endsWith('/')) {
      path = path.substring(0, path.length - 1);
    }
    final query = _canonicalQuery(options.queryParameters);
    // Hive key lengths are one byte: a longer key silently corrupts the frame.
    return boundedHiveKey(
      'v$schema|$uid|$roleName|$year|$term|$method|$path$query',
    );
  }

  static String _canonicalQuery(Map<String, dynamic> queryParameters) {
    if (queryParameters.isEmpty) return '';
    final parts = <String>[];
    queryParameters.forEach((key, value) {
      if (value == null) return;
      final values = value is Iterable ? value : <Object?>[value];
      for (final item in values) {
        if (item == null) continue;
        parts.add(
          '${Uri.encodeQueryComponent(key)}=${Uri.encodeQueryComponent('$item')}',
        );
      }
    });
    if (parts.isEmpty) return '';
    parts.sort();
    return '?${parts.join('&')}';
  }

  CacheEntry? read(String key, CachePolicy policy) {
    final now = DateTime.now().millisecondsSinceEpoch;
    var entry = _memory.remove(key);
    if (entry != null) {
      _memory[key] = entry;
    } else if (policy.disk) {
      Object? raw;
      try {
        raw = _box.get(key);
      } catch (_) {
        raw = null;
      }
      if (raw is Map) {
        final disk = _entryFrom(raw);
        if (disk != null) {
          entry = disk;
          _remember(key, disk);
        } else {
          try {
            _box.delete(key);
          } catch (_) {
            // Fail-open: a bad disk entry never blocks the network read.
          }
        }
      }
    }
    if (entry == null) return null;
    if (now - entry.at > policy.maxStale.inMilliseconds) {
      remove(key);
      return null;
    }
    return entry;
  }

  bool isFresh(CacheEntry entry, CachePolicy policy) {
    // `<=`: a resume and a write can share a millisecond; the payload that
    // existed when the app was backgrounded must still revalidate.
    if (entry.at <= _staleBefore) return false;
    final age = DateTime.now().millisecondsSinceEpoch - entry.at;
    return age <= policy.ttl.inMilliseconds;
  }

  CacheEntry? write(
    String key,
    String path,
    Object? data,
    CachePolicy policy, {
    int? expectedEpoch,
  }) {
    if (expectedEpoch != null && expectedEpoch != epoch) return null;
    if (data is! Map && data is! List) return null;
    final String body;
    try {
      body = jsonEncode(data);
    } catch (_) {
      return null;
    }
    // One oversized class record must not evict a dozen landing screens.
    if (body.length > 512 * 1024) return null;

    final now = DateTime.now().millisecondsSinceEpoch;
    final entry = CacheEntry(
      at: now,
      body: body,
      bytes: body.length + key.length,
    );
    _remember(key, entry);
    stats.writes++;

    if (policy.disk) {
      try {
        final previous = _box.get(key);
        final previousBody = previous is Map ? previous['b'] : null;
        // Polls often return the same payload. Rewriting it would append a new
        // Hive frame every 20s without changing what a cold start reads.
        if (previousBody != body) {
          if (previousBody is String) _diskBytes -= previousBody.length;
          _diskBytes += body.length;
          _box.put(key, <String, dynamic>{
            'v': schema,
            'at': now,
            'ms': policy.maxStale.inMilliseconds,
            'b': body,
          });
          _trimDisk();
        }
      } catch (_) {
        // The memory tier still answers this session; a disk failure is not a
        // request failure.
      }
    }
    return entry;
  }

  void remove(String key) {
    _memory.remove(key);
    final raw = _boxGet(key);
    if (raw is Map && raw['b'] is String) {
      _diskBytes -= (raw['b'] as String).length;
    }
    if (raw != null) _boxDelete(key);
    _recountMemory();
  }

  /// Drops every entry for the signed-in user. Called after a successful write
  /// so a refetch can never replay the pre-write payload.
  void purgeCurrentUser() {
    epoch++;
    final prefix = _userPrefix;
    if (prefix == null) return;
    _memory.removeWhere((key, _) => key.startsWith(prefix));
    _recountMemory();
    final doomed = <dynamic>[
      for (final key in _boxKeys())
        if (key is String && key.startsWith(prefix)) key,
    ];
    if (doomed.isEmpty) return;
    for (final key in doomed) {
      final raw = _boxGet(key);
      if (raw is Map && raw['b'] is String) {
        _diskBytes -= (raw['b'] as String).length;
      }
    }
    _boxDeleteAll(doomed);
    if (_diskBytes < 0) _diskBytes = 0;
  }

  /// Drops every cacheable response whose path starts with [pathPrefix].
  /// Used by notification read receipts, which only change the inbox.
  void invalidatePath(String pathPrefix) {
    epoch++;
    final needle = '|GET|$pathPrefix';
    _memory.removeWhere((key, _) => key.contains(needle));
    _recountMemory();
    final doomed = <dynamic>[
      for (final key in _boxKeys())
        if (key is String && key.contains(needle)) key,
    ];
    if (doomed.isEmpty) return;
    for (final key in doomed) {
      final raw = _boxGet(key);
      if (raw is Map && raw['b'] is String) {
        _diskBytes -= (raw['b'] as String).length;
      }
    }
    _boxDeleteAll(doomed);
    if (_diskBytes < 0) _diskBytes = 0;
  }

  /// Account switch / logout: nothing from the previous session may survive.
  void purgeAll() {
    epoch++;
    _memory.clear();
    _memoryBytes = 0;
    _diskBytes = 0;
    // `Box.clear()` awaits its backend write and then clears the keystore,
    // which can wipe an entry stored in the same tick. Deleting the known keys
    // updates the keystore synchronously and cannot resurrect a late write.
    final keys = _boxKeys().toList();
    if (keys.isNotEmpty) _boxDeleteAll(keys);
  }

  /// Keeps the current teacher term and drops the scopes that can no longer
  /// be reached from the desk. Portal reads are not term-keyed and stay.
  void onTermChanged() {
    epoch++;
    final uid = userId;
    final roleName = role;
    if (uid == null || roleName == null || !_isTeacherRole) return;
    final year = _scopeYear;
    final term = _scopeTerm;
    if (year == null || term == null) return;
    final rolePrefix = 'v$schema|$uid|$roleName|';
    final keep = '$rolePrefix$year|$term|';
    _memory.removeWhere(
      (key, _) => key.startsWith(rolePrefix) && !key.startsWith(keep),
    );
    _recountMemory();
    final doomed = <dynamic>[
      for (final key in _boxKeys())
        if (key is String &&
            key.startsWith(rolePrefix) &&
            !key.startsWith(keep))
          key,
    ];
    if (doomed.isEmpty) return;
    for (final key in doomed) {
      final raw = _boxGet(key);
      if (raw is Map && raw['b'] is String) {
        _diskBytes -= (raw['b'] as String).length;
      }
    }
    _boxDeleteAll(doomed);
    if (_diskBytes < 0) _diskBytes = 0;
  }

  /// Called on resume: everything stored before this call is now stale and
  /// will revalidate the next time a screen reads it.
  void markResumed() {
    _staleBefore = DateTime.now().millisecondsSinceEpoch;
  }

  /// After a write the pre-write payloads must not count as fresh, but they
  /// must not be deleted either: a teacher who saves and immediately loses
  /// signal still needs Overview/Class/Gradebook to open. Bumping the epoch
  /// keeps an in-flight pre-write response from repopulating the store.
  void markAllStale() {
    epoch++;
    _staleBefore = DateTime.now().millisecondsSinceEpoch;
  }

  /// Removes incompatible, expired and over-cap entries before the first read.
  /// Safe to await during startup; boxes are small by design.
  Future<void> pruneOnBoot() async {
    try {
      final now = DateTime.now().millisecondsSinceEpoch;
      final doomed = <dynamic>[];
      final survivors = <(dynamic key, int at, int bytes)>[];
      var bytes = 0;
      for (final key in _boxKeys().toList()) {
        final raw = _boxGet(key);
        if (raw is! Map) {
          doomed.add(key);
          continue;
        }
        final version = raw['v'];
        final at = raw['at'];
        final maxStale = raw['ms'];
        final body = raw['b'];
        if (version != schema ||
            at is! int ||
            maxStale is! int ||
            body is! String ||
            now - at > maxStale) {
          doomed.add(key);
          continue;
        }
        final size = body.length + key.toString().length;
        bytes += size;
        survivors.add((key, at, size));
      }
      survivors.sort((a, b) => b.$2.compareTo(a.$2));
      var count = survivors.length;
      for (final row in survivors) {
        if (count <= maxDiskEntries && bytes <= maxDiskBytes) break;
        doomed.add(row.$1);
        bytes -= row.$3;
        count--;
      }
      if (doomed.isNotEmpty) await _box.deleteAll(doomed);
      _diskBytes = bytes < 0 ? 0 : bytes;
    } catch (_) {
      // A corrupt/closed box must never block startup; the memory tier still
      // works and the next launch prunes again.
    }
  }

  /// Marks the reads a push notification invalidates. The inbox is always
  /// dropped; the source table narrows the rest so opening the linked screen
  /// after a tap cannot replay the payload from before the update.
  void invalidateForNotification({String? sourceTable, String? type}) {
    invalidatePath(notificationPathPrefix);
    final paths = <String>{};
    switch (sourceTable) {
      case 'interventions':
        paths.add('/api/teacher/advisory/interventions');
      case 'referrals':
      case 'counseling_sessions':
        paths.add('/api/referrals');
        paths.add('/api/teacher/advisory/interventions');
        paths.add('/api/adm/');
      case 'adm_parent_meetings':
      case 'adm_profiles':
      case 'adm_learner_profiles':
      case 'adm_modules':
      case 'adm_devices':
        paths.add('/api/adm/');
      case 'section_timetable_entries':
        paths.add('/api/teacher/schedule');
        paths.add('/api/student/schedule');
        paths.add('/api/parent/');
      case 'student_grades':
      case 'final_grades':
      case 'grade_flags':
        paths.add('/api/teacher/grading');
        paths.add('/api/teacher/overview');
        paths.add('/api/student/grades');
        paths.add('/api/parent/');
      case 'attendance_records':
        paths.add('/api/attendance');
        paths.add('/api/teacher/my-load');
        paths.add('/api/teacher/overview');
      case 'advisory_modules':
        paths.add('/api/teacher/advisory');
        paths.add('/api/student/modules');
        paths.add('/api/parent/');
    }
    if (type != null) {
      if (type.startsWith('learner_')) {
        // Family inbox rows can change the learner/guardian home, grades,
        // sessions, and module reads. Keep their saved desks in step with the
        // push so a tap never opens a pre-notification payload.
        paths.add('/api/parent/');
        paths.add('/api/student/');
      } else if (type.startsWith('attendance_')) {
        paths.add('/api/attendance');
        paths.add('/api/teacher/my-load');
      } else if (type.startsWith('adm_')) {
        paths.add('/api/adm/');
      } else if (type.startsWith('intervention')) {
        paths.add('/api/teacher/advisory/interventions');
      } else if (type.startsWith('grade_') ||
          type == 'finals_ready' ||
          type == 'score_saved') {
        paths.add('/api/teacher/grading');
        paths.add('/api/teacher/overview');
      }
    }
    for (final path in paths) {
      invalidatePath(path);
    }
  }

  void noteHit({required bool stale}) {
    if (stale) {
      stats.staleHits++;
    } else {
      stats.hits++;
    }
  }

  void noteMiss() => stats.misses++;

  void _remember(String key, CacheEntry entry) {
    final previous = _memory.remove(key);
    if (previous != null) _memoryBytes -= previous.bytes;
    _memory[key] = entry;
    _memoryBytes += entry.bytes;
    while (_memory.length > maxMemoryEntries ||
        (_memoryBytes > maxMemoryBytes && _memory.length > 1)) {
      final oldest = _memory.keys.first;
      final dropped = _memory.remove(oldest);
      if (dropped != null) _memoryBytes -= dropped.bytes;
      stats.evictions++;
    }
    if (_memoryBytes < 0) _memoryBytes = 0;
  }

  void _recountMemory() {
    _memoryBytes = 0;
    for (final entry in _memory.values) {
      _memoryBytes += entry.bytes;
    }
  }

  void _trimDisk() {
    if (_box.length <= maxDiskEntries && _diskBytes <= maxDiskBytes) return;
    final rows = <(dynamic key, int at, int bytes)>[];
    for (final key in _boxKeys()) {
      final raw = _boxGet(key);
      if (raw is Map && raw['at'] is int) {
        final body = raw['b'];
        rows.add((key, raw['at'] as int, body is String ? body.length : 0));
      }
    }
    rows.sort((a, b) => a.$2.compareTo(b.$2));
    final doomed = <dynamic>[];
    var count = rows.length;
    var bytes = _diskBytes;
    for (final row in rows) {
      if (count <= maxDiskEntries && bytes <= maxDiskBytes) break;
      doomed.add(row.$1);
      bytes -= row.$3;
      count--;
      stats.evictions++;
    }
    if (doomed.isNotEmpty) _boxDeleteAll(doomed);
    _diskBytes = bytes < 0 ? 0 : bytes;
  }

  Iterable<dynamic> _boxKeys() {
    try {
      return _box.keys.toList();
    } catch (_) {
      return const <dynamic>[];
    }
  }

  Object? _boxGet(dynamic key) {
    try {
      return _box.get(key);
    } catch (_) {
      return null;
    }
  }

  void _boxDelete(dynamic key) {
    try {
      _box.delete(key);
    } catch (_) {
      // Fail-open.
    }
  }

  void _boxDeleteAll(Iterable<dynamic> keys) {
    try {
      _box.deleteAll(keys);
    } catch (_) {
      // Fail-open.
    }
  }

  CacheEntry? _entryFrom(Map raw) {
    if (raw['v'] != schema) return null;
    final at = raw['at'];
    final body = raw['b'];
    if (at is! int || body is! String) return null;
    return CacheEntry(at: at, body: body, bytes: body.length);
  }
}
