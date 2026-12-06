// Zentra mobile — Hive string-key guard.
//
// Hive 2.x stores a String key's UTF-8 length in a single byte. Anything over
// 255 bytes wraps that length, so the reader takes a 33-byte prefix as the key
// and interprets the rest of the key as the value (usually "unknown typeId").
// The box then fails to open on the next launch, which surfaced as a white
// screen. Cache keys can grow past that limit because they carry the account,
// role, school year, term, path and query.
//
// Bound them deterministically: keep as much of the readable scope as fits
// (account/term/route prefixes still drive invalidation) and append a SHA-1 of
// the full key so two long keys can never share a slot.

import 'dart:convert';

import 'package:crypto/crypto.dart';

/// Maximum bytes Hive can store as a string key (one-byte length).
const hiveMaxStringKeyBytes = 255;

String boundedHiveKey(
  String key, {
  int maxBytes = hiveMaxStringKeyBytes,
}) {
  final bytes = utf8.encode(key);
  if (bytes.length <= maxBytes) return key;

  final digest = sha1.convert(bytes).toString(); // 40 hex chars
  final budget = maxBytes - digest.length - 1;
  var prefix = key;
  while (prefix.isNotEmpty && utf8.encode(prefix).length > budget) {
    prefix = prefix.substring(0, prefix.length - 1);
  }
  return '$prefix|$digest';
}
