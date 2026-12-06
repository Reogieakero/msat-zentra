// Student/parent portal queries (backend/src/modules/{student,parent}/portal.routes.ts).
// Non-staff roles may browse historical terms, so every term-scoped call sends
// an explicit `?termId=`; null means "whatever the server considers active".

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../core/api_client.dart';
import '../core/config.dart';
import '../core/session.dart';
import '../shared/attendance_meetups.dart';
import '../shared/models.dart';

final portalTermIdProvider = StateProvider.autoDispose<String?>((ref) {
  final box = Hive.box(AppConfig.portalBox);
  final id = box.get('termId');
  return id is String && id.isNotEmpty ? id : null;
});

/// Remembers the browsed term for this device (cleared on logout with the rest
/// of `zentra.portal`) so opening a full-screen detail and coming back keeps
/// the historical scope instead of snapping to the current term.
void selectPortalTerm(WidgetRef ref, String? termId) {
  final box = Hive.box(AppConfig.portalBox);
  if (termId == null) {
    box.delete('termId');
  } else {
    box.put('termId', termId);
  }
  ref.read(portalTermIdProvider.notifier).state = termId;
}

final portalModulePageProvider = StateProvider.autoDispose<int>((ref) => 1);

Map<String, dynamic> _termQuery(Ref ref) {
  final id = ref.watch(portalTermIdProvider);
  return id == null ? const {} : {'termId': id};
}

/// Pull-to-refresh asks for the server's answer, not the saved copy that the
/// cache interceptor would otherwise replay. The window is short so a
/// multi-read desk refetch rides the same bypass; the fresh bodies still
/// overwrite the store (the interceptor only skips the *read*).
DateTime? _freshUntil;

void markPortalFresh() {
  _freshUntil = DateTime.now().add(const Duration(seconds: 10));
}

bool get _freshBurst => _freshUntil?.isAfter(DateTime.now()) ?? false;

Future<Map<String, dynamic>> _get(
  Ref ref,
  String path, {
  Map<String, dynamic>? query,
}) async {
  final api = ref.watch(apiClientProvider);
  try {
    final res = await api.dio.get(
      path,
      queryParameters: query,
      options: _freshBurst
          ? Options(headers: const {'x-zentra-fresh': '1'})
          : null,
    );
    return Map<String, dynamic>.from(res.data as Map);
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
}

// ---- Student -------------------------------------------------------------

final studentMeProvider = FutureProvider.autoDispose<PortalLearner>((
  ref,
) async {
  final data = await _get(ref, '/api/student/me', query: _termQuery(ref));
  final learner = data['learner'];
  if (learner is! Map) {
    // Active account with no class yet (or no learner profile at all). The
    // backend reports this as a placement state instead of a 404.
    throw ApiException(
      'NOT_PLACED',
      'Your account is not linked to a class yet. Ask your adviser for your class code.',
      statusCode: 409,
    );
  }
  return PortalLearner.fromJson(Map<String, dynamic>.from(learner));
});

final studentTermsProvider = FutureProvider.autoDispose<List<PortalTerm>>((
  ref,
) async {
  final data = await _get(ref, '/api/student/terms');
  return [
    for (final t in (data['terms'] as List? ?? []))
      PortalTerm.fromJson(Map<String, dynamic>.from(t as Map)),
  ];
});

final studentHomeProvider = FutureProvider.autoDispose<PortalHome>((ref) async {
  return PortalHome.fromJson(
    await _get(ref, '/api/student/home', query: _termQuery(ref)),
  );
});

/// The learner's live risk level — the same engine value the intervention
/// desks show. `/api/risk/students/:id` already lets a student read their own
/// row (`isSelf` in riskLookups.service), so the overview needs no new API.
/// It is always computed for the server's active term; the page hides it while
/// an older term is being browsed.
final studentRiskLevelProvider = FutureProvider.autoDispose
    .family<String?, String>((ref, studentId) async {
      if (studentId.isEmpty) return null;
      final data = await _get(
        ref,
        '/api/risk/students/${Uri.encodeComponent(studentId)}',
      );
      final level = (data['riskLevel'] ?? '').toString().trim();
      return level.isEmpty ? null : level;
    });

final studentGradesProvider = FutureProvider.autoDispose<PortalGrades>((
  ref,
) async {
  return PortalGrades.fromJson(
    await _get(ref, '/api/student/grades', query: _termQuery(ref)),
  );
});

/// One subject's assessment record (read-only Grade Record).
final studentSubjectRecordProvider = FutureProvider.autoDispose
    .family<PortalSubjectRecord, String>((ref, subjectId) async {
      return PortalSubjectRecord.fromJson(
        await _get(
          ref,
          '/api/student/subjects/${Uri.encodeComponent(subjectId)}/record',
          query: _termQuery(ref),
        ),
      );
    });

final studentAttendanceProvider = FutureProvider.autoDispose<PortalAttendance>((
  ref,
) async {
  final base = PortalAttendance.fromJson(
    await _get(ref, '/api/student/attendance', query: _termQuery(ref)),
  );
  // The server already returns each class on its elapsed meetups, so the desk
  // paints from one read instead of loading the schedule and every subject
  // attendance record just to rebuild the same totals.
  return PortalAttendance(
    term: base.term,
    summary: meetupOverallSummary(base.bySubject),
    bySubject: base.bySubject,
    recent: base.recent,
  );
});

/// One subject's attendance record (summary, log, heatmap).
final studentSubjectAttendanceProvider = FutureProvider.autoDispose
    .family<PortalSubjectAttendanceDetail, String>((ref, subjectId) async {
      return PortalSubjectAttendanceDetail.fromJson(
        await _get(
          ref,
          '/api/student/subjects/${Uri.encodeComponent(subjectId)}/attendance',
          query: _termQuery(ref),
        ),
      );
    });

/// One subject's attendance record with elapsed-meetup totals. The teacher
/// Student Profile gets these from its own endpoint; the portal rebuilds them
/// from the published timetable and this subject's heatmap/log.
final studentSubjectAttendanceViewProvider = FutureProvider.autoDispose
    .family<PortalSubjectAttendanceDetail, String>((ref, subjectId) async {
      final detail = await ref.watch(
        studentSubjectAttendanceProvider(subjectId).future,
      );
      List<PortalScheduleSlot> slots = const [];
      try {
        slots = (await ref.watch(studentScheduleProvider.future)).slots;
      } catch (_) {
        // Offline without a saved schedule: the heatmap fallback still counts one
        // meetup per scheduled day.
      }
      return withMeetupAttendance(detail, slots);
    });

final studentScheduleProvider = FutureProvider.autoDispose<PortalSchedule>((
  ref,
) async {
  return PortalSchedule.fromJson(
    await _get(ref, '/api/student/schedule', query: _termQuery(ref)),
  );
});

final studentSessionsProvider = FutureProvider.autoDispose<List<PortalSession>>(
  (ref) async {
    final data = await _get(ref, '/api/student/sessions');
    return [
      for (final s in (data['sessions'] as List? ?? []))
        PortalSession.fromJson(Map<String, dynamic>.from(s as Map)),
    ];
  },
);

/// The learner's own self-reflection entries for the selected term.
final studentSelfReflectionsProvider =
    FutureProvider.autoDispose<PortalSelfReflectionFeed>((ref) async {
      return PortalSelfReflectionFeed.fromJson(
        await _get(ref, '/api/student/self-reflection', query: _termQuery(ref)),
      );
    });

final studentModulesProvider = FutureProvider.autoDispose
    .family<PortalModules, String?>((ref, kind) async {
      final page = ref.watch(portalModulePageProvider);
      return PortalModules.fromJson(
        await _get(
          ref,
          '/api/student/modules',
          query: {
            ..._termQuery(ref),
            'page': page,
            'pageSize': 15,
            'kind': ?kind,
          },
        ),
      );
    });

// ---- Portal scope (term breadcrumbs + parent child picker) ---------------

/// The learner's terms, with the server's active term so the scope pills can
/// show the same term the data call resolved without duplicating date logic.
class PortalTermsResult {
  final List<PortalTerm> terms;
  final String? activeTermId;
  const PortalTermsResult({required this.terms, this.activeTermId});
}

final portalTermsResultProvider = FutureProvider.autoDispose<PortalTermsResult>(
  (ref) async {
    final role = ref.watch(authProvider).role;
    final childId = role == 'parent' ? ref.watch(selectedChildProvider) : null;
    if (role == 'parent' && childId == null) {
      return const PortalTermsResult(terms: []);
    }
    final path = role == 'parent'
        ? '/api/parent/children/$childId/terms'
        : '/api/student/terms';
    final data = await _get(ref, path);
    return PortalTermsResult(
      terms: [
        for (final t in (data['terms'] as List? ?? []))
          PortalTerm.fromJson(Map<String, dynamic>.from(t as Map)),
      ],
      activeTermId: data['activeTermId']?.toString(),
    );
  },
);

/// Term currently shown: the one picked from the drawer, else the server's
/// active term, else the newest term the learner has.
final portalScopeProvider = Provider.autoDispose<AsyncValue<PortalTerm?>>((
  ref,
) {
  final wanted = ref.watch(portalTermIdProvider);
  return ref.watch(portalTermsResultProvider).whenData((result) {
    final target = wanted ?? result.activeTermId;
    for (final term in result.terms) {
      if (term.id == target) return term;
    }
    return result.terms.isEmpty ? null : result.terms.first;
  });
});

/// Convenience for the page headers (`term.schoolYearName`, `term.termNumber`).
PortalTerm? portalScopeTerm(WidgetRef ref) =>
    ref.watch(portalScopeProvider).asData?.value;

// ---- Parent --------------------------------------------------------------

final parentChildrenProvider = FutureProvider.autoDispose<List<PortalChild>>((
  ref,
) async {
  final data = await _get(ref, '/api/parent/children');
  return [
    for (final c in (data['children'] as List? ?? []))
      PortalChild.fromJson(Map<String, dynamic>.from(c as Map)),
  ];
});

/// Pending LRN link requests filed by this guardian (approved links become
/// children). Polled by the parent overview while a request is waiting.
final parentLinkRequestsProvider =
    FutureProvider.autoDispose<List<PortalLinkRequest>>((ref) async {
      final data = await _get(ref, '/api/parent/link-requests');
      return [
        for (final r in (data['requests'] as List? ?? []))
          PortalLinkRequest.fromJson(Map<String, dynamic>.from(r as Map)),
      ];
    });

/// File an LRN link request; the administrator approves it from the school
/// desk, after which [parentChildrenProvider] starts returning the learner.
Future<void> requestParentLink(
  WidgetRef ref, {
  required String lrn,
  required String relationship,
}) async {
  final api = ref.read(apiClientProvider);
  try {
    await api.dio.post(
      '/api/parent/link-requests',
      data: {'lrn': lrn, 'relationship': relationship},
    );
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
  ref.invalidate(parentLinkRequestsProvider);
  ref.invalidate(parentChildrenProvider);
}

/// Withdraw a pending link request.
Future<void> cancelParentLink(WidgetRef ref, String id) async {
  final api = ref.read(apiClientProvider);
  try {
    await api.dio.delete(
      '/api/parent/link-requests/${Uri.encodeComponent(id)}',
    );
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
  ref.invalidate(parentLinkRequestsProvider);
}

/// The guardian's own identity for the account panel (name/email only).
final parentMeProvider = FutureProvider.autoDispose<PortalParent?>((ref) async {
  final data = await _get(ref, '/api/parent/me');
  final parent = data['parent'];
  return parent is Map
      ? PortalParent.fromJson(Map<String, dynamic>.from(parent))
      : null;
});

/// Last child the parent picked, remembered per device. Cleared on logout with
/// the rest of `zentra.portal`.
final _storedChildIdProvider = StateProvider<String?>((ref) {
  final box = Hive.box(AppConfig.portalBox);
  final id = box.get('childId');
  return id is String && id.isNotEmpty ? id : null;
});

/// Effective child: the remembered one when it is still linked, otherwise the
/// first approved child. Never null while the parent has a linked learner, so
/// a first login lands on a dashboard without an extra tap.
final selectedChildProvider = Provider.autoDispose<String?>((ref) {
  final stored = ref.watch(_storedChildIdProvider);
  final childrenAsync = ref.watch(parentChildrenProvider);
  final children = childrenAsync.asData?.value;
  // A loaded empty roster means nothing is linked: never keep pointing at a
  // learner the guardian can no longer read (every desk then shows the link
  // prompt instead of a 403 error). While the list is still loading, the
  // remembered child is restored for a fast first paint.
  if (children != null && children.isEmpty) return null;
  if (children == null || children.isEmpty) return stored;
  if (stored != null && children.any((c) => c.studentId == stored)) {
    return stored;
  }
  return children.first.studentId;
});

void selectPortalChild(WidgetRef ref, String childId) {
  Hive.box(AppConfig.portalBox).put('childId', childId);
  ref.read(_storedChildIdProvider.notifier).state = childId;
}

final parentHomeProvider = FutureProvider.autoDispose
    .family<PortalHome, String>((ref, childId) async {
      return PortalHome.fromJson(
        await _get(
          ref,
          '/api/parent/children/$childId/home',
          query: _termQuery(ref),
        ),
      );
    });

final parentGradesProvider = FutureProvider.autoDispose
    .family<PortalGrades, String>((ref, childId) async {
      return PortalGrades.fromJson(
        await _get(
          ref,
          '/api/parent/children/$childId/grades',
          query: _termQuery(ref),
        ),
      );
    });

/// Child + subject key for the shared Grade Record / Attendance Record screens.
typedef ParentSubjectKey = ({String childId, String subjectId});

/// One child's assessment record for a subject (read-only Grade Record).
final parentSubjectRecordProvider = FutureProvider.autoDispose
    .family<PortalSubjectRecord, ParentSubjectKey>((ref, key) async {
      return PortalSubjectRecord.fromJson(
        await _get(
          ref,
          '/api/parent/children/${Uri.encodeComponent(key.childId)}/subjects/'
          '${Uri.encodeComponent(key.subjectId)}/record',
          query: _termQuery(ref),
        ),
      );
    });

/// One child's attendance record for a subject (summary, log, heatmap).
final parentSubjectAttendanceProvider = FutureProvider.autoDispose
    .family<PortalSubjectAttendanceDetail, ParentSubjectKey>((ref, key) async {
      return PortalSubjectAttendanceDetail.fromJson(
        await _get(
          ref,
          '/api/parent/children/${Uri.encodeComponent(key.childId)}/subjects/'
          '${Uri.encodeComponent(key.subjectId)}/attendance',
          query: _termQuery(ref),
        ),
      );
    });

/// One child subject's attendance record with elapsed-meetup totals.
final parentSubjectAttendanceViewProvider = FutureProvider.autoDispose
    .family<PortalSubjectAttendanceDetail, ParentSubjectKey>((ref, key) async {
      final detail = await ref.watch(
        parentSubjectAttendanceProvider(key).future,
      );
      List<PortalScheduleSlot> slots = const [];
      try {
        slots = (await ref.watch(parentScheduleProvider(key.childId).future))
            .slots;
      } catch (_) {
        // Offline without a saved schedule: fall back to one meetup per day.
      }
      return withMeetupAttendance(detail, slots);
    });

final parentAttendanceProvider = FutureProvider.autoDispose
    .family<PortalAttendance, String>((ref, childId) async {
      final base = PortalAttendance.fromJson(
        await _get(
          ref,
          '/api/parent/children/$childId/attendance',
          query: _termQuery(ref),
        ),
      );
      // Server-side meetup totals: one read per child, no schedule/subject
      // fan-out (same payload as the student desk).
      return PortalAttendance(
        term: base.term,
        summary: meetupOverallSummary(base.bySubject),
        bySubject: base.bySubject,
        recent: base.recent,
      );
    });

final parentScheduleProvider = FutureProvider.autoDispose
    .family<PortalSchedule, String>((ref, childId) async {
      return PortalSchedule.fromJson(
        await _get(
          ref,
          '/api/parent/children/$childId/schedule',
          query: _termQuery(ref),
        ),
      );
    });

final parentSessionsProvider = FutureProvider.autoDispose
    .family<List<PortalSession>, String>((ref, childId) async {
      final data = await _get(ref, '/api/parent/children/$childId/sessions');
      return [
        for (final s in (data['sessions'] as List? ?? []))
          PortalSession.fromJson(Map<String, dynamic>.from(s as Map)),
      ];
    });

final parentModulesProvider = FutureProvider.autoDispose
    .family<PortalModules, String>((ref, childId) async {
      final page = ref.watch(portalModulePageProvider);
      return PortalModules.fromJson(
        await _get(
          ref,
          '/api/parent/children/$childId/modules',
          query: {..._termQuery(ref), 'page': page, 'pageSize': 15},
        ),
      );
    });

final parentTermsProvider = FutureProvider.autoDispose
    .family<List<PortalTerm>, String>((ref, childId) async {
      final data = await _get(ref, '/api/parent/children/$childId/terms');
      return [
        for (final t in (data['terms'] as List? ?? []))
          PortalTerm.fromJson(Map<String, dynamic>.from(t as Map)),
      ];
    });
