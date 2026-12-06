// Zentra mobile — offline document store (PDFs).
//
// The read cache stores JSON only: `CacheInterceptor` refuses
// `ResponseType.bytes`, so a generated form (GCForm-01 / GCForm-03) used to be
// unreachable without a connection. This is a separate, deliberately small
// store for binaries: the payload is written as a real file under the app's
// support directory and a tiny Hive index remembers when it was fetched.
//
// Identity is part of every key (`v<schema>|<userId>|<role>|GET|<path>`), so an
// account switch can never read another coordinator's documents. Files are
// purged on logout / account hand-off, and entries age out after [maxStale].
// Everything is best-effort: a filesystem or Hive failure must never fail the
// request that was trying to cache or read a document.

// The public constructor uses readable names; a private named parameter would
// not be callable from main.dart.
// ignore_for_file: prefer_initializing_formals

import 'dart:io';
import 'dart:typed_data';

import 'package:hive/hive.dart';

import 'hive_key.dart';

class DocumentCache {
  DocumentCache({
    required Box indexBox,
    required Box portalBox,
    required Directory directory,
    this.schema = 1,
    this.maxBytes = 40 * 1024 * 1024,
    this.maxEntries = 40,
    this.maxEntryBytes = 16 * 1024 * 1024,
    this.maxStale = const Duration(days: 30),
  }) : _index = indexBox,
       _portal = portalBox,
       directory = directory;

  /// The one store for this process. Null until `main` opens it (and in tests,
  /// which therefore exercise the online path).
  static DocumentCache? active;

  static void install(DocumentCache? cache) => active = cache;

  final Box _index;
  final Box _portal;
  final Directory directory;
  final int schema;

  /// Hard caps for the whole store. Documents are larger than JSON payloads, so
  /// this budget is separate from `QueryCache`'s disk tier.
  final int maxBytes, maxEntries, maxEntryBytes;

  /// Hard age cap; older documents are dropped instead of shown as current.
  final Duration maxStale;

  String? get _owner {
    try {
      final userId = _portal.get('userId');
      if (userId is! String || userId.isEmpty) return null;
      final role = _portal.get('role');
      return 'v$schema|$userId|${role is String ? role : ''}|GET|';
    } catch (_) {
      return null;
    }
  }

  /// Storage key for [path], or null before a session identity exists (never
  /// cache documents under an unknown account).
  String? keyFor(String path) {
    final owner = _owner;
    if (owner == null) return null;
    // Same one-byte key limit as the JSON store; paths can carry long ids.
    return boundedHiveKey('$owner$path');
  }

  /// Documents stored before this instant must not be served as "still fresh"
  /// (a write happened since). The offline path ignores it: a saved copy is
  /// all we have without a connection.
  int _staleBefore = 0;

  /// Called after a write so the next online open re-renders the form instead
  /// of showing the copy from before the edit.
  void markAllStale() {
    _staleBefore = DateTime.now().millisecondsSinceEpoch;
  }

  /// Returns the saved document.
  ///
  /// With [maxAge] the copy is only served when it is newer than that and no
  /// write has happened since — the "still fresh, don't re-render" path. A
  /// [maxAge] miss never deletes the file: the copy is still the offline
  /// fallback. Without [maxAge] any copy inside [maxStale] is returned.
  Future<Uint8List?> read(String path, {Duration? maxAge}) async {
    final key = keyFor(path);
    if (key == null) return null;
    try {
      final raw = _index.get(key);
      if (raw is! Map) return null;
      final name = raw['f'];
      final at = raw['at'];
      final ms = raw['ms'];
      final size = raw['n'];
      if (raw['v'] != schema ||
          name is! String ||
          at is! int ||
          ms is! int ||
          size is! int) {
        await _drop(key, raw);
        return null;
      }
      final now = DateTime.now().millisecondsSinceEpoch;
      if (now - at > ms) {
        await _drop(key, raw);
        return null;
      }
      if (maxAge != null) {
        if (at <= _staleBefore || now - at > maxAge.inMilliseconds) {
          return null;
        }
      }
      final file = File(_pathOf(name));
      if (!await file.exists()) {
        await _drop(key, raw);
        return null;
      }
      final bytes = await file.readAsBytes();
      if (bytes.length != size) {
        await _drop(key, raw);
        return null;
      }
      return bytes;
    } catch (_) {
      return null;
    }
  }

  Future<void> write(String path, Uint8List bytes) async {
    final key = keyFor(path);
    if (key == null || bytes.isEmpty || bytes.length > maxEntryBytes) return;
    try {
      await directory.create(recursive: true);
      await _makeRoom(key, bytes.length);
      final name = _nameFor(key);
      await File(_pathOf(name)).writeAsBytes(bytes, flush: false);
      await _index.put(key, <String, dynamic>{
        'v': schema,
        'at': DateTime.now().millisecondsSinceEpoch,
        'ms': maxStale.inMilliseconds,
        'n': bytes.length,
        'f': name,
      });
    } catch (_) {
      // A document that cannot be stored is still returned by the caller.
    }
  }

  /// Drops expired, corrupt and over-cap entries. Safe to await during startup.
  Future<void> prune() async {
    try {
      final now = DateTime.now().millisecondsSinceEpoch;
      final doomed = <dynamic>[];
      for (final key in _index.keys.toList()) {
        final raw = _index.get(key);
        if (raw is! Map || raw['v'] != schema) {
          doomed.add(key);
          continue;
        }
        final at = raw['at'];
        final ms = raw['ms'];
        final name = raw['f'];
        if (at is! int || ms is! int || name is! String) {
          doomed.add(key);
          continue;
        }
        if (now - at > ms || !await File(_pathOf(name)).exists()) {
          doomed.add(key);
        }
      }
      await _dropAll(doomed);
      await _makeRoom(null, 0);
    } catch (_) {
      // Fail-open: a corrupt store simply means documents load online.
    }
  }

  /// The signed-in account changed: nothing from the previous session may
  /// survive. A no-op when the identity is unknown.
  Future<void> purgeCurrentUser() async {
    final owner = _owner;
    if (owner == null) return;
    try {
      final doomed = <dynamic>[
        for (final key in _index.keys.toList())
          if (key is String && key.startsWith(owner)) key,
      ];
      await _dropAll(doomed);
    } catch (_) {
      // Fail-open.
    }
  }

  /// Sign-out / account hand-off: every saved document is dropped.
  Future<void> purgeAll() async {
    try {
      await _dropAll(_index.keys.toList());
      if (await directory.exists()) {
        await directory.delete(recursive: true);
      }
    } catch (_) {
      // Fail-open.
    }
  }

  /// Evicts oldest entries until [incoming] more bytes would fit.
  Future<void> _makeRoom(String? replacingKey, int incoming) async {
    final rows = <(dynamic key, int at, int size, String name)>[];
    var count = 0;
    var bytes = 0;
    for (final key in _index.keys.toList()) {
      final raw = _index.get(key);
      if (raw is! Map) continue;
      final at = raw['at'];
      final size = raw['n'];
      final name = raw['f'];
      if (at is! int || size is! int || name is! String) continue;
      if (key == replacingKey) continue;
      rows.add((key, at, size, name));
      count++;
      bytes += size;
    }
    rows.sort((a, b) => a.$2.compareTo(b.$2));
    final doomed = <dynamic>[];
    var index = 0;
    while ((count + 1 > maxEntries || bytes + incoming > maxBytes) &&
        index < rows.length) {
      final row = rows[index++];
      doomed.add(row.$1);
      count--;
      bytes -= row.$3;
    }
    await _dropAll(doomed);
  }

  Future<void> _drop(dynamic key, Map raw) async {
    final name = raw['f'];
    if (name is String) {
      try {
        final file = File(_pathOf(name));
        if (await file.exists()) await file.delete();
      } catch (_) {
        // The index entry still goes away.
      }
    }
    try {
      await _index.delete(key);
    } catch (_) {
      // Fail-open.
    }
  }

  Future<void> _dropAll(Iterable<dynamic> keys) async {
    for (final key in keys) {
      final raw = _index.get(key);
      if (raw is Map) {
        await _drop(key, raw);
      } else {
        try {
          await _index.delete(key);
        } catch (_) {
          // Fail-open.
        }
      }
    }
  }

  String _pathOf(String name) {
    final sep = Platform.pathSeparator;
    return '${directory.path}$sep$name';
  }

  /// Stable, filesystem-safe file name for a key. FNV-1a/32 keeps this
  /// dependency-free and deterministic across launches (see the index's `f`).
  static String _nameFor(String key) => '${_fnv1a(key)}-${key.length}.pdf';

  static String _fnv1a(String value) {
    var hash = 0x811C9DC5;
    for (final unit in value.codeUnits) {
      hash = (hash ^ unit) & 0xFFFFFFFF;
      hash = (hash * 0x01000193) & 0xFFFFFFFF;
    }
    return hash.toRadixString(16).padLeft(8, '0');
  }
}
