// Zentra mobile — offline-first anecdotal filing.
//
// Filing a GCForm-01 used to depend on the request landing: offline it queued a
// bare outbox row with no save-task feedback, and a transient 5xx lost the
// record. This runner gives the write the same contract as attendance and
// scores — the app-wide save queue owns it, offline/transient work parks in the
// outbox, and auto-sync acknowledges it later.

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/sync_outbox.dart';

/// Local so the runner does not depend on a type name from another library
/// (hot reload on a freshly added file cannot always resolve a new import).
class _ScopeChanged implements Exception {
  const _ScopeChanged();
  @override
  String toString() =>
      'The selected term changed. Open Bama again and file there.';
}

class AnecdotalFileOutcome {
  const AnecdotalFileOutcome({this.saved = 0, this.queued = 0, this.recordId});

  final int saved;
  final int queued;

  /// Server id when the record was written online; null when queued.
  final String? recordId;
}

/// Files one anecdotal record. Offline (or a transient server answer) parks the
/// exact POST body in the outbox so auto-sync can replay it; only a real 4xx is
/// reported as a rejection.
Future<AnecdotalFileOutcome> runAnecdotalFile({
  required ApiClient api,
  required Outbox outbox,
  required Map<String, dynamic> body,
  required bool Function() termIsCurrent,
  Future<void> Function(String id, int count)? onQueued,
}) async {
  if (!termIsCurrent()) {
    throw const _ScopeChanged();
  }
  final connectivity = await Connectivity().checkConnectivity();
  final offline = connectivity.contains(ConnectivityResult.none);

  Future<AnecdotalFileOutcome> enqueue({required bool attempted}) async {
    final id = await outbox.enqueue(
      method: 'POST',
      path: Outbox.anecdotalCreatePath,
      body: body,
      // `attempted` tells the flush that a previous POST may have reached the
      // server, so it reconciles against /api/anecdotal/mine before retrying
      // instead of creating a duplicate confidential record.
      meta: {'anecdotal': true, if (attempted) 'attempted': true},
    );
    await onQueued?.call(id, 1);
    return const AnecdotalFileOutcome(queued: 1);
  }

  if (offline) return enqueue(attempted: false);
  try {
    final response = await api.dio.post(
      Outbox.anecdotalCreatePath,
      data: body,
    );
    final data = response.data;
    final id = data is Map ? data['id']?.toString() : null;
    return AnecdotalFileOutcome(saved: 1, recordId: id);
  } on DioException catch (error) {
    final status = error.response?.statusCode;
    // A 4xx is a real answer (not the adviser's section, bad payload): retrying
    // can never succeed, so surface it. Everything else is transient.
    if (status != null && status < 500) throw api.toApiException(error);
    return enqueue(attempted: true);
  }
}

/// Anecdotal records still waiting in the outbox. Pass [termId] for a
/// term-scoped desk (Bama); omit it for the school-year records desk.
int queuedAnecdotalCount(Outbox outbox, {String? termId}) {
  if (!Hive.isBoxOpen(AppConfig.outboxBox)) return 0;
  var count = 0;
  for (final op in outbox.pending) {
    if (op['method']?.toString().toUpperCase() != 'POST') continue;
    if (op['path'] != Outbox.anecdotalCreatePath) continue;
    if (termId != null && op['termId'] != null && op['termId'] != termId) {
      continue;
    }
    count++;
  }
  return count;
}
