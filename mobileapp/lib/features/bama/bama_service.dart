import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';

final bamaServiceProvider = Provider(
  (ref) => BamaService(ref.watch(apiClientProvider)),
);

/// Same REST contracts as web services/anecdotal/records.service.ts.
/// The historically named grade-flags endpoint supplies anecdotal options too.
class BamaService {
  const BamaService(this.api);
  final ApiClient api;

  /// The picker needs the adviser's advisees and their section subjects. The
  /// read-cache covers a warm session, but a cold launch with no signal can
  /// miss it (term switch, eviction); the last good options payload is also
  /// kept in the Bama box so the picker still opens offline. Filing itself
  /// queues through the outbox.
  Future<Map<String, dynamic>> fetchOptions() async {
    // `scope=advisory`: Bama only files GCForm-01 for the teacher's own
    // advisees, so the picker must not offer learners from sections the
    // teacher merely teaches.
    try {
      final response = await api.dio.get(
        '/api/teacher/grade-flags/options',
        queryParameters: const {'scope': 'advisory'},
      );
      final data = Map<String, dynamic>.from(response.data as Map);
      _saveOptions(data);
      return data;
    } on DioException {
      final cached = _readOptions();
      if (cached != null) return cached;
      rethrow;
    } catch (_) {
      final cached = _readOptions();
      if (cached != null) return cached;
      rethrow;
    }
  }

  Future<Map<String, dynamic>> createRecord(
    Map<String, dynamic> payload,
  ) async {
    final response = await api.dio.post('/api/anecdotal', data: payload);
    return Map<String, dynamic>.from(response.data as Map);
  }

  // --- offline options snapshot -------------------------------------------
  //
  // Keyed by account + term so switching either never shows another class's
  // advisees. Payloads older than the read cache's offline window are ignored;
  // the live request wins whenever the server answers.

  static const _maxAge = Duration(days: 30);

  String _optionsKey() {
    final portal = Hive.isBoxOpen(AppConfig.portalBox)
        ? Hive.box(AppConfig.portalBox)
        : null;
    final term = Hive.isBoxOpen(AppConfig.termScopeBox)
        ? Hive.box(AppConfig.termScopeBox)
        : null;
    final uid = portal?.get('userId')?.toString() ?? '';
    final year = term?.get('schoolYearId')?.toString() ?? '';
    final termId = term?.get('termId')?.toString() ?? '';
    return 'options|$uid|$year|$termId';
  }

  void _saveOptions(Map<String, dynamic> data) {
    try {
      final box = Hive.box(AppConfig.bamaBox);
      box.put(_optionsKey(), {
        'at': DateTime.now().millisecondsSinceEpoch,
        'body': jsonEncode(data),
      });
    } catch (_) {
      // A storage failure must never block the live picker.
    }
  }

  Map<String, dynamic>? _readOptions() {
    try {
      if (!Hive.isBoxOpen(AppConfig.bamaBox)) return null;
      final raw = Hive.box(AppConfig.bamaBox).get(_optionsKey());
      if (raw is! Map) return null;
      final at = raw['at'];
      final body = raw['body'];
      if (at is! int || body is! String) return null;
      if (DateTime.now().millisecondsSinceEpoch - at >
          _maxAge.inMilliseconds) {
        return null;
      }
      final decoded = jsonDecode(body);
      if (decoded is! Map) return null;
      return Map<String, dynamic>.from(decoded);
    } catch (_) {
      return null;
    }
  }
}
