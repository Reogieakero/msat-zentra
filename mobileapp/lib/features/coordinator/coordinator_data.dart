import 'dart:async';

import 'package:dio/dio.dart';

import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/cache/document_cache.dart';
import '../../core/connectivity.dart';
import '../../core/session.dart';
import '../../core/notifications.dart' show ZNotification;
import '../../shared/models.dart';
import '../../shared/user_messages.dart';
import 'coordinator_models.dart';

typedef AdmListQuery = ({String desk, int page, String q, String filter});

// Keep commands alive across dialogs/routes, but recreate on every auth hand-off.
// A read-only command consumer must not lose its repository mid-confirmation.
final coordinatorRepositoryProvider = Provider<CoordinatorRepository>((ref) {
  final auth = ref.watch(authProvider);
  if (!auth.loggedIn || auth.role != 'adm_coordinator') {
    throw ApiException('FORBIDDEN', 'Sign in as an ADM coordinator.');
  }
  final repo = CoordinatorRepository(ref.watch(apiClientProvider));
  ref.onDispose(repo.dispose);
  return repo;
});

final coordinatorDashboardProvider = FutureProvider.autoDispose<AdmJson>(
  (ref) => ref.watch(coordinatorRepositoryProvider).dashboard(),
);
final coordinatorProfileProvider = FutureProvider.autoDispose<AdmJson>(
  (ref) => ref.watch(coordinatorRepositoryProvider).profile(),
);
final coordinatorInboxProvider =
    FutureProvider.autoDispose<List<ZNotification>>(
      (ref) => ref.watch(coordinatorRepositoryProvider).inbox(),
    );

/// The server-managed school scope shown on the desk header. Coordinator
/// requests never steer a term; this resolves the active school year and the
/// term whose dates contain today (Philippine time).
class CoordinatorScope {
  const CoordinatorScope({this.schoolYearName = '', this.termNumber});
  final String schoolYearName;
  final int? termNumber;
}

final coordinatorScopeProvider = FutureProvider.autoDispose<CoordinatorScope>((
  ref,
) async {
  final years = await ref.watch(schoolYearsProvider.future);
  final active =
      years.where((y) => y.isActive).firstOrNull ?? years.firstOrNull;
  if (active == null) return const CoordinatorScope();
  final now = admPhilippineNow();
  final day = DateTime(now.year, now.month, now.day);
  Term? current;
  for (final term in active.terms) {
    final start = term.startDate;
    final end = term.endDate;
    if (start == null || end == null) continue;
    if (!day.isBefore(DateTime(start.year, start.month, start.day)) &&
        !day.isAfter(DateTime(end.year, end.month, end.day))) {
      current = term;
      break;
    }
  }
  final term = current ?? active.terms.firstOrNull;
  return CoordinatorScope(
    schoolYearName: active.name,
    termNumber: term?.termNumber,
  );
});
final coordinatorListProvider = FutureProvider.autoDispose
    .family<AdmPage<AdmCaseRow>, AdmListQuery>(
      (ref, query) => ref.watch(coordinatorRepositoryProvider).cases(query),
    );
final coordinatorDevicesProvider = FutureProvider.autoDispose
    .family<AdmPage<AdmDevice>, AdmListQuery>(
      (ref, query) => ref.watch(coordinatorRepositoryProvider).devices(query),
    );
final coordinatorDeviceProvider = FutureProvider.autoDispose
    .family<AdmDevice?, String>(
      (ref, id) => ref.watch(coordinatorRepositoryProvider).device(id),
    );
final coordinatorCaseProvider = FutureProvider.autoDispose
    .family<AdmCaseDetail, String>(
      (ref, id) => ref.watch(coordinatorRepositoryProvider).caseFile(id),
    );
final coordinatorMonitoringProvider = FutureProvider.autoDispose
    .family<AdmMonitoring, String>(
      (ref, id) => ref.watch(coordinatorRepositoryProvider).monitoring(id),
    );
final coordinatorAnecdotalPdfProvider = FutureProvider.autoDispose
    .family<Uint8List, String>(
      (ref, id) => ref.watch(coordinatorRepositoryProvider).anecdotalPdf(id),
    );
final coordinatorGcForm03Provider = FutureProvider.autoDispose
    .family<Uint8List, String>(
      (ref, id) => ref.watch(coordinatorRepositoryProvider).gcForm03Pdf(id),
    );
final coordinatorHistoryProvider = FutureProvider.autoDispose
    .family<List<AdmJson>, ({String profileId, String referralId})>(
      (ref, ids) => ref
          .watch(coordinatorRepositoryProvider)
          .history(ids.profileId, ids.referralId),
    );

class CoordinatorRepository {
  CoordinatorRepository(this.api);

  /// How long a saved generated form counts as fresh enough to open without
  /// re-rendering it on the server. A parent-meeting/referral edit marks the
  /// saved copies stale immediately, so this only covers plain repeat opens.
  static const _documentFreshFor = Duration(minutes: 2);

  final ApiClient api;
  final _cancel = CancelToken();
  bool _disposed = false;
  DateTime? _freshUntil;

  void dispose() {
    _disposed = true;
    _cancel.cancel('Coordinator session ended');
  }

  /// Reads a coordinator GET through the cache. [fresh] bypasses the cache
  /// read: decision points (the meeting gate) must not act on a saved payload
  /// that still says "under review" a minute after endorsement.
  Future<Object?> _get(String path, [AdmJson? query, bool fresh = false]) async {
    if (_disposed) throw ApiException('SESSION_EXPIRED', 'Sign in again.');
    try {
      final response = await api.dio.get<Object?>(
        path,
        queryParameters: query,
        cancelToken: _cancel,
        options: Options(
          headers: {
            if (fresh || _freshUntil?.isAfter(DateTime.now()) == true)
              'x-zentra-fresh': '1',
          },
        ),
      );
      if (_disposed) {
        throw ApiException(
          'SESSION_CHANGED',
          'Your session changed. Reopen the workspace.',
        );
      }
      return response.data;
    } on DioException catch (e) {
      throw api.toApiException(e);
    }
  }

  Future<void> _write(String method, String path, Object body) async {
    if (_disposed) throw ApiException('SESSION_EXPIRED', 'Sign in again.');
    try {
      await api.dio.request<Object?>(
        path,
        data: body,
        cancelToken: _cancel,
        options: Options(method: method),
      );
      // Existing server cache invalidation can be fire-and-forget.
      _freshUntil = DateTime.now().add(const Duration(seconds: 10));
    } on DioException catch (e) {
      throw api.toApiException(e);
    }
  }

  Future<AdmJson> dashboard() async => admMap(await _get('/api/adm/dashboard'));
  Future<AdmJson> profile() async =>
      admMap(await _get('/api/adm/settings/profile'));
  Future<List<ZNotification>> inbox() async {
    final data = await _get('/api/notifications/');
    final rows = data is List
        ? admMaps(data)
        : admMaps(admMap(data)['notifications']);
    return rows.map(ZNotification.fromJson).toList();
  }

  Future<void> readNotification(String id) =>
      _write('POST', '/api/notifications/read/${Uri.encodeComponent(id)}', {});
  Future<void> readAllNotifications() =>
      _write('POST', '/api/notifications/read-all', {});
  Future<void> saveProfile(String name) =>
      _write('PATCH', '/api/adm/settings/profile', {'fullName': name.trim()});
  Future<void> savePhoto(List<int> bytes, String mime) {
    final data = 'data:$mime;base64,${base64Encode(bytes)}';
    if (![
          'image/png',
          'image/jpeg',
          'image/gif',
          'image/webp',
        ].contains(mime) ||
        bytes.isEmpty ||
        data.length > 2800000) {
      throw ApiException(
        'PHOTO_INVALID',
        'Choose a PNG, JPG, GIF or WEBP photo smaller than 2 MB.',
      );
    }
    return _write('POST', '/api/adm/settings/photo', {'photoUrl': data});
  }

  Future<AdmPage<AdmCaseRow>> cases(AdmListQuery query) async {
    final candidates = query.desk == 'deviceCandidates';
    final files = query.desk == 'certifications';
    if (files && query.filter.isEmpty) return _certificationFiles(query.q);
    final approved = candidates || (files && query.filter == 'approved');
    return AdmPage.fromJson(
      await _get(approved ? '/api/adm/approvals' : '/api/adm/referrals/all', {
        // The coordinator lists render the full cohort (approvals included);
        // no desk pages any more.
        'all': '1',
        if (query.q.trim().isNotEmpty) 'q': query.q.trim(),
        // Device picker parity with the ledger: principal-approved learners
        // with no device yet, minus the ones their adviser archived.
        if (candidates) 'eligible': 'devices',
        if (!approved && query.filter.isNotEmpty) 'stage': query.filter,
      }),
      AdmCaseRow.fromJson,
    );
  }

  /// The Files desk mirrors web: its default view merges the two
  /// certification stages with the approved-approvals rows, deduplicated by
  /// case id. Each source still comes from the same endpoints the status
  /// filters use.
  ///
  /// Offline, one source can be missing from the saved cache (approvals used to
  /// be memory-only). A source that never reached the server is skipped so the
  /// rest of the desk still opens; a real server answer still fails the desk.
  Future<AdmPage<AdmCaseRow>> _certificationFiles(String search) async {
    final q = search.trim();
    final settled = await Future.wait([
      _settle(
        _get('/api/adm/referrals/all', {
          'all': '1',
          'stage': 'certification',
          if (q.isNotEmpty) 'q': q,
        }),
      ),
      _settle(
        _get('/api/adm/referrals/all', {
          'all': '1',
          'stage': 'principal_approval',
          if (q.isNotEmpty) 'q': q,
        }),
      ),
      _settle(_get('/api/adm/approvals', {'all': '1', if (q.isNotEmpty) 'q': q})),
    ]);
    final seen = <String>{};
    final rows = <AdmCaseRow>[];
    var sources = 0;
    Object? offlineError;
    for (final (data, error) in settled) {
      if (data != null) {
        sources++;
        for (final row in AdmPage.fromJson(data, AdmCaseRow.fromJson).rows) {
          if (seen.add(row.id)) rows.add(row);
        }
        continue;
      }
      if (!isOfflineError(error)) throw error!;
      offlineError ??= error;
    }
    if (sources == 0) throw offlineError!;
    return AdmPage(
      rows: rows,
      total: rows.length,
      page: 1,
      totalPages: 1,
    );
  }

  /// Runs one merge source, keeping its payload or its failure so the caller
  /// can decide whether the failure is recoverable offline.
  Future<(Object?, Object?)> _settle(Future<Object?> request) async {
    try {
      return (await request, null);
    } catch (e) {
      return (null, e);
    }
  }

  Future<AdmPage<AdmDevice>> devices(AdmListQuery query) async =>
      AdmPage.fromJson(
        await _get('/api/adm/devices', {
          if (query.q.trim().isNotEmpty) 'q': query.q.trim(),
          if (query.filter.isNotEmpty) 'status': query.filter,
        }),
        AdmDevice.fromJson,
      );

  /// Deep-link lookup: the devices endpoint returns the full list when no
  /// paging params are sent.
  Future<AdmDevice?> device(String id) async {
    final page = AdmPage.fromJson(
      await _get('/api/adm/devices'),
      AdmDevice.fromJson,
    );
    return page.rows.where((device) => device.id == id).firstOrNull;
  }

  /// [fresh] bypasses the saved copy — used by the meeting gate, which must see
  /// the current stage/consultation state.
  Future<AdmCaseDetail> caseFile(String id, {bool fresh = false}) async =>
      AdmCaseDetail.fromJson(
        admMap(
          await _get(
            '/api/adm/case/${Uri.encodeComponent(id)}',
            null,
            fresh,
          ),
        ),
      );
  Future<AdmMonitoring> monitoring(String id) async => AdmMonitoring.fromJson(
    admMap(await _get('/api/adm/cases/${Uri.encodeComponent(id)}')),
  );
  /// GCForm-01. Generated PDFs are binary, so they live in the document store
  /// (the JSON read cache refuses `ResponseType.bytes`): a form opened online
  /// once is readable offline afterwards. Online keeps the fresh server copy —
  /// the form can change after an anecdote or meeting edit.
  Future<Uint8List> anecdotalPdf(String id) {
    final path = '/api/anecdotal/${Uri.encodeComponent(id)}/pdf';
    return _document(path, () async {
      final res = await api.dio.get<List<int>>(
        path,
        cancelToken: _cancel,
        options: Options(responseType: ResponseType.bytes),
      );
      return Uint8List.fromList(res.data ?? []);
    });
  }

  /// GCForm-03, rendered server-side — same offline document store as above.
  Future<Uint8List> gcForm03Pdf(String referralId) {
    final path =
        '/api/referrals/${Uri.encodeComponent(referralId)}/gcform03.pdf';
    return _document(path, () async {
      final res = await api.dio.get<List<int>>(
        path,
        cancelToken: _cancel,
        options: Options(responseType: ResponseType.bytes),
      );
      return Uint8List.fromList(res.data ?? []);
    });
  }

  /// Serves a generated document: a copy saved moments ago is returned without
  /// waiting on the server at all, a saved copy is served immediately when the
  /// device already knows it is offline, and otherwise the live file is
  /// fetched and written through (a generated form can change after an
  /// anecdote/meeting edit), with the saved copy as the transport-failure
  /// fallback. A real server error still surfaces.
  Future<Uint8List> _document(
    String path,
    Future<Uint8List> Function() fetch,
  ) async {
    if (_disposed) throw ApiException('SESSION_EXPIRED', 'Sign in again.');
    final cache = DocumentCache.active;
    if (cache != null) {
      // The form is rendered per request (GCForm-03 runs LibreOffice for
      // ~3-6s), so a copy from the last couple of minutes is served as-is;
      // every write marks saved copies stale, so an edit is never hidden.
      final saved = await cache.read(
        path,
        maxAge: ConnectivityStatus.online == false
            ? null
            : _documentFreshFor,
      );
      if (saved != null) return saved;
    }
    try {
      final bytes = await fetch();
      if (cache != null && bytes.isNotEmpty) {
        // Best effort: a viewer never waits on the disk copy.
        unawaited(cache.write(path, bytes));
      }
      return bytes;
    } catch (e) {
      // `fetch` throws DioException; the repository's public surface throws
      // ApiException. Both are checked for a transport-only failure.
      final failure = e is DioException ? api.toApiException(e) : e;
      if (cache != null && isOfflineError(failure)) {
        final saved = await cache.read(path);
        if (saved != null) return saved;
      }
      if (e is DioException) throw failure;
      rethrow;
    }
  }

  Future<List<AdmJson>> history(String profileId, String referralId) async =>
      admMaps(
        admMap(
          await _get('/api/adm/history', {
            if (profileId.isNotEmpty) 'profileId': profileId,
            if (referralId.isNotEmpty) 'referralId': referralId,
          }),
        )['events'],
      );
  Future<List<AdmJson>> staff(AdmCaseDetail detail) async => admMaps(
    admMap(
      await _get('/api/adm/staff', {
        if (detail.profileId.isNotEmpty)
          'profileId': detail.profileId
        else
          'referralId': detail.referralId,
      }),
    )['staff'],
  );

  Future<void> createProfile(String referralId) =>
      _write('POST', '/api/adm/profiles', {'referralId': referralId});
  Future<void> certify(String profileId, String recommendation) => _write(
    'POST',
    '/api/adm/${Uri.encodeComponent(profileId)}/certification',
    {'recommendation': recommendation.trim()},
  );
  Future<void> endorse(String profileId) => _write(
    'PATCH',
    '/api/adm/${Uri.encodeComponent(profileId)}/stage',
    {'stage': 'principal_approval'},
  );
  Future<void> completeCase(String profileId) async {
    final latest = await monitoring(profileId);
    if (latest.header['stage'] != 'enrollment_monitoring' ||
        admText(latest.header['approvedAt']).isEmpty ||
        latest.modules.isEmpty ||
        latest.modules.any((m) => m['submitted'] != true)) {
      throw ApiException(
        'ADM_MODULES_INCOMPLETE',
        'Refresh the case and confirm that all released modules are submitted.',
      );
    }
    await _write('PATCH', '/api/adm/${Uri.encodeComponent(profileId)}/stage', {
      'stage': 'completion',
    });
  }

  Future<void> book(AdmCaseDetail detail, AdmJson body) => _write(
    'POST',
    detail.profileId.isNotEmpty
        ? '/api/adm/${Uri.encodeComponent(detail.profileId)}/meetings'
        : '/api/adm/referral/${Uri.encodeComponent(detail.referralId)}/meetings',
    body,
  );
  Future<void> reschedule(String meetingId, AdmJson body) => _write(
    'PATCH',
    '/api/adm/meetings/${Uri.encodeComponent(meetingId)}/reschedule',
    body,
  );
  Future<void> outcome(String meetingId, AdmJson body) => _write(
    'PATCH',
    '/api/adm/meetings/${Uri.encodeComponent(meetingId)}',
    body,
  );
  Future<void> upload(
    String meetingId,
    List<({String name, String mime, List<int> bytes})> files,
  ) {
    if (files.isEmpty ||
        files.length > 5 ||
        files.any(
          (f) =>
              f.bytes.length > 5 * 1024 * 1024 ||
              !['image/jpeg', 'image/png', 'image/webp'].contains(f.mime),
        )) {
      throw ApiException(
        'UPLOAD_INVALID',
        'Choose up to five JPG, PNG or WEBP images, 5 MB each.',
      );
    }
    return _write(
      'POST',
      '/api/adm/meetings/${Uri.encodeComponent(meetingId)}/attachments',
      FormData.fromMap({
        'files': [
          for (final file in files)
            MultipartFile.fromBytes(
              file.bytes,
              filename: file.name,
              contentType: DioMediaType.parse(file.mime),
            ),
        ],
      }),
    );
  }

  Future<void> removeAttachment(String meetingId, String attachmentId) =>
      _write(
        'DELETE',
        '/api/adm/meetings/${Uri.encodeComponent(meetingId)}/attachments/'
            '${Uri.encodeComponent(attachmentId)}',
        {},
      );

  Future<void> issueDevice(
    AdmCaseRow learner,
    String type,
    String serial,
    String notes,
  ) async {
    // Recheck the authoritative approvals list rather than trusting a stale picker.
    final page = await cases((
      desk: 'deviceCandidates',
      page: 1,
      q: learner.lrn,
      filter: '',
    ));
    if (!page.rows.any(
      (r) =>
          r.id == learner.id && r.approvedBy.isNotEmpty && r.devicesIssued == 0,
    )) {
      throw ApiException(
        'DEVICE_NOT_ELIGIBLE',
        'Refresh the approved learner list before issuing a device.',
      );
    }
    await _write('POST', '/api/adm/devices/issue', {
      'admLearnerProfileId': learner.id,
      'deviceType': type.trim(),
      'deviceSerial': serial.trim(),
      'conditionNotes': notes.trim(),
    });
  }

  Future<void> returnDevice(String id) =>
      _write('POST', '/api/adm/devices/${Uri.encodeComponent(id)}/return', {});
}
