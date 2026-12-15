// GoRouter — Login -> Term -> Gate -> persistent staff workspace.
// Bottom/drawer destinations use go; records and editors use push.
// Menu: Advisory (adviser-only) + shared Workspace Class/Attendance (both
// roles, same web data). Gradebook detail is push-only under /workspace/classes.
// Deprecated /teacher/* + /adviser/attendance redirect to /workspace/*.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../core/api_client.dart';
import '../core/config.dart';
import '../design/shell.dart';
import '../design/portal_shell.dart';
import 'student/student_attention_page.dart';
import 'student/student_identity_page.dart';
import 'student/student_portal_pages.dart';
import 'student/student_self_reflection_page.dart';
import 'student/student_subject_attendance_page.dart';
import 'student/student_subject_record_page.dart';
import 'parent/parent_portal_pages.dart';
import 'portal/portal_notifications_page.dart';
import 'portal/portal_settings_page.dart';
import 'portal/portal_term_select_page.dart';
import '../shared/models.dart';
import 'adviser/academic_overview_page.dart';
import 'adviser/adm_cases_page.dart';
import 'adviser/interventions_page.dart';
import 'adviser/self_reflections_page.dart';
import 'adviser/advisory_list_page.dart';
import 'adviser/advisory_attendance_detail_page.dart';
import 'adviser/advisory_attendance_page.dart';
import 'anecdotal/anecdotal_repo_page.dart';
import 'adviser/adviser_schedule_page.dart';
import 'adviser/student_detail_page.dart';
import 'auth/auth_flow_ui.dart';
import 'auth/first_time_gate.dart';
import 'auth/forgot_password_page.dart';
import 'auth/legal_docs.dart';
import 'auth/legal_page.dart';
import 'auth/login_page.dart';
import 'auth/register_complete_page.dart';
import 'auth/register_email_page.dart';
import 'auth/register_page.dart';
import 'auth/term_select_page.dart';
import 'bama/bama_chat_page.dart';
import 'bama/bama_conversations.dart';
import 'bama/bama_history_page.dart';
import 'home/role_home.dart';
import 'home/overview_page.dart';
import 'referral/referral_page.dart';
import 'teacher/classes_page.dart';
import 'teacher/class_list_page.dart';
import 'teacher/gradebook_dashboard_page.dart';
import 'teacher/gradebook_page.dart';
import 'teacher/assessment_score_page.dart';
import 'teacher/assessments_page.dart';
import 'workspace/workspace_attendance_page.dart';
import 'workspace/attendance_record_page.dart';
import 'workspace/attendance_data.dart';
import '../core/session.dart'
    show authProvider, sessionRoleHint, mobilePortalForRole;
import 'coordinator/coordinator_shell.dart';
import 'coordinator/coordinator_pages.dart';
import 'coordinator/coordinator_case_page.dart';
import 'coordinator/coordinator_devices.dart';
import 'coordinator/coordinator_models.dart' show AdmDevice;
import 'coordinator/coordinator_meeting_form.dart';
import 'coordinator/coordinator_monitoring.dart';
import 'coordinator/coordinator_settings.dart';
import 'coordinator/coordinator_notifications.dart';

/// Google sign-up stays reachable while signed out; an authenticated visit is
/// redirected by the router like `/login`.
bool _isRegisterRoute(String location) =>
    location == '/register' || location.startsWith('/register/');

/// The sign-in entry and its forgot-password flow are both reachable while
/// signed out (and both leave for the workspace once a session exists).
bool _isLoginRoute(String location) =>
    location == '/login' || location == '/login/reset';

/// The legal documents stay reachable while signed out (they are opened from
/// the sign-in consent footer).
bool _isLegalRoute(String location) => location.startsWith('/legal/');

/// Auth pages cross-fade over the one [AuthFlowShell] backdrop. The fade is the
/// Navigator's page transition; the shell deliberately does not wrap the
/// Navigator in an `AnimatedSwitcher` (that mounts its global key twice).
Page<void> _authPage(GoRouterState state, Widget child) {
  return CustomTransitionPage<void>(
    key: state.pageKey,
    child: child,
    transitionDuration: const Duration(milliseconds: 180),
    reverseTransitionDuration: const Duration(milliseconds: 180),
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      if (MediaQuery.disableAnimationsOf(context)) return child;
      return FadeTransition(
        opacity: CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
          reverseCurve: Curves.easeInCubic,
        ),
        child: child,
      );
    },
  );
}

String? coordinatorRedirect(String? role, String location, bool hasTerm) {
  if (role == 'adm_coordinator') {
    if (location == '/coordinator') return '/coordinator/overview';
    return location.startsWith('/coordinator/')
        ? null
        : '/coordinator/overview';
  }
  if (location == '/coordinator' || location.startsWith('/coordinator/')) {
    return hasTerm ? '/gate' : '/term';
  }
  return null;
}

// Coordinator routes inherit the app Appearance setting; each desk scopes its
// own presentation theme from it.
Widget _coordinatorView(Widget child) => child;

/// The five coordinator desks (plus Settings) share one persistent shell, so
/// the header and floating pill navigation stay mounted exactly like the
/// adviser workspace while only the body changes. Case details and
/// notifications remain root-level full screens.
List<RouteBase> _coordinatorDeskRoute() => [
  ShellRoute(
    builder: (context, state, child) =>
        _coordinatorView(CoordinatorShell(path: state.uri.path, child: child)),
    routes: [
      GoRoute(
        path: '/coordinator/overview',
        pageBuilder: (_, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const CoordinatorOverviewPage(),
        ),
      ),
      for (final desk in const [
        (path: 'referrals', desk: 'referrals'),
        (path: 'enrolled', desk: 'enrolled'),
        (path: 'files', desk: 'certifications'),
        (path: 'devices', desk: 'devices'),
      ])
        GoRoute(
          path: '/coordinator/${desk.path}',
          pageBuilder: (_, state) => NoTransitionPage<void>(
            key: state.pageKey,
            child: CoordinatorListPage(desk: desk.desk),
          ),
        ),
      GoRoute(
        path: '/coordinator/referrals/:caseId/meeting',
        pageBuilder: (_, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: CoordinatorMeetingPage(
            caseId: state.pathParameters['caseId']!,
            meetingId: state.uri.queryParameters['meetingId'],
          ),
        ),
      ),
      GoRoute(
        path: '/coordinator/settings',
        pageBuilder: (_, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const CoordinatorSettingsPage(),
        ),
      ),
    ],
  ),
];

// Workspace/list and record destinations share chrome. Editing screens,
// other details, conversations and authentication stay on the root navigator.
const _staffShellPaths = {
  '/workspace/overview',
  '/workspace/schedule',
  '/workspace/classes',
  '/workspace/classes/:id',
  '/workspace/classes/:id/list',
  '/workspace/gradebook',
  '/workspace/attendance',
  '/workspace/attendance/records/:sectionId/:subjectId',
  '/teacher/more',
  '/adviser/advisory',
  '/adviser/advisory/attendance',
  '/adviser/academic',
  '/adviser/adm-cases',
  '/adviser/self-reflections',
  '/adviser/interventions',
  '/adviser/anecdotal',
  '/adviser/schedule',
  '/adviser/referrals',
  '/adviser/bama',
};

List<RouteBase> persistentStaffRoutes(List<RouteBase> routes) {
  final staff = <RouteBase>[];
  final root = <RouteBase>[];
  for (final route in routes) {
    if (route is GoRoute && _staffShellPaths.contains(route.path)) {
      staff.add(
        GoRoute(
          path: route.path,
          pageBuilder: (context, state) => NoTransitionPage<void>(
            key: state.pageKey,
            child: route.builder!(context, state),
          ),
        ),
      );
    } else {
      root.add(route);
    }
  }
  return [
    ...root,
    ShellRoute(
      builder: (context, state, child) => StaffShellScope(
        child: ZentraShell(selectedPath: state.uri.path, child: child),
      ),
      routes: staff,
    ),
  ];
}

/// Learner portals render inside [PortalShell] (own header, drawer, floating
/// navigation) instead of the teacher shell. Desks swap without a page
/// transition, exactly like the adviser workspace tabs.
List<RouteBase> _portalRoutes() => [
  ShellRoute(
    builder: (context, state, child) =>
        PortalShellChrome(location: state.uri.path, child: child),
    routes: [
      GoRoute(
        path: '/student/home',
        redirect: (context, _) => '/student/overview',
      ),
      GoRoute(
        path: '/student/overview',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentOverviewPage(),
        ),
      ),
      GoRoute(
        path: '/student/grades',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentGradesPage(),
        ),
      ),
      GoRoute(
        path: '/student/attendance',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentAttendancePage(),
        ),
      ),
      GoRoute(
        path: '/student/schedule',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentSchedulePage(),
        ),
      ),
      GoRoute(
        path: '/student/modules',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: StudentModulesPage(kind: state.uri.queryParameters['kind']),
        ),
      ),
      GoRoute(
        path: '/student/self-reflection',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentSelfReflectionPage(),
        ),
      ),
      GoRoute(
        path: '/student/sessions',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentSessionsPage(),
        ),
      ),
      GoRoute(
        path: '/parent/home',
        redirect: (context, _) => '/parent/overview',
      ),
      GoRoute(
        path: '/parent/overview',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentOverviewPage(),
        ),
      ),
      GoRoute(
        path: '/parent/grades',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentGradesPage(),
        ),
      ),
      GoRoute(
        path: '/parent/attendance',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentAttendancePage(),
        ),
      ),
      GoRoute(
        path: '/parent/schedule',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentSchedulePage(),
        ),
      ),
      GoRoute(
        path: '/parent/modules',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentModulesPage(),
        ),
      ),
      GoRoute(
        path: '/parent/sessions',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const ParentSessionsPage(),
        ),
      ),
    ],
  ),
];

final routerProvider = Provider<GoRouter>((ref) {
  final authChanges = ValueNotifier<int>(0);
  ref.listen(authProvider, (_, _) => authChanges.value++);

  /// Resolves the landing route for [state]. Kept separate so a failure in any
  /// dependency (secure storage, Hive, a provider) lands on the login screen
  /// instead of leaving GoRouter without a page — a blank white app in release.
  Future<String?> resolveRedirect(
    BuildContext context,
    GoRouterState state,
  ) async {
    final box = Hive.box(AppConfig.termScopeBox);
    final hasTerm = box.get('termId') != null;
    final container = ProviderScope.containerOf(context);
    final token = await container.read(apiClientProvider).accessToken();
    final loc = state.matchedLocation;
    final registerRoute = _isRegisterRoute(loc);
    final legalRoute = _isLegalRoute(loc);
    if (token == null && !_isLoginRoute(loc) && !registerRoute && !legalRoute) {
      return '/login';
    }
    if (token != null) {
      final role =
          container.read(authProvider).role ??
          sessionRoleHint(
            Hive.box(AppConfig.portalBox).get('role') as String?,
            token,
          );
      final coordinator = coordinatorRedirect(role, loc, hasTerm);
      if (coordinator != null) return coordinator;
      if (role == 'adm_coordinator') return null;
      final portal =
          mobilePortalForRole(role) ??
          container.read(authProvider).portal ??
          Hive.box(AppConfig.portalBox).get('portal') as String? ??
          'staff';
      if (portal == 'student' || portal == 'parent') {
        if (loc.startsWith('/portal/') || loc.startsWith('/$portal/')) {
          return null;
        }
        return '/$portal/overview';
      }
      if (loc.startsWith('/student') ||
          loc.startsWith('/parent') ||
          loc.startsWith('/portal/')) {
        return hasTerm ? '/gate' : '/term';
      }
    }
    if (token != null && (_isLoginRoute(loc) || registerRoute)) {
      return hasTerm ? '/gate' : '/term';
    }
    if (token != null && !hasTerm && loc != '/term') return '/term';
    // Role gate for adviser routes (cached role set by overviewProvider).
    final role = container.read(authProvider).role;
    if (loc.startsWith('/adviser/') && role == 'subject_teacher') {
      return '/workspace/classes';
    }
    // Root redirects to defaults.
    if (loc == '/adviser') return '/workspace/overview';
    if (loc == '/teacher') return '/workspace/overview';
    return null;
  }

  final router = GoRouter(
    refreshListenable: authChanges,
    initialLocation: '/login',
    redirect: (context, state) async {
      try {
        return await resolveRedirect(context, state);
      } catch (_) {
        return state.matchedLocation == '/login' ? null : '/login';
      }
    },
    routes: [
      // Learner full-screen details (identity, term scope, settings, subject
      // records) swap with no transition, like the portal desks, so entering
      // and going back never slides over the main header.
      GoRoute(
        path: '/portal/term',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const PortalTermSelectPage(),
        ),
      ),
      GoRoute(
        path: '/portal/settings',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const PortalSettingsPage(),
        ),
      ),
      // Full-screen learner inbox, above the portal shell exactly like the
      // staff Notifications screen.
      GoRoute(
        path: '/portal/notifications',
        builder: (context, state) => const PortalNotificationsPage(),
      ),
      // The Overview "See all" attention desk, above the portal shell like the
      // learner inbox.
      GoRoute(
        path: '/student/attention',
        builder: (context, state) => const StudentAttentionPage(),
      ),
      GoRoute(
        path: '/student/profile',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentIdentityPage(),
        ),
      ),
      GoRoute(
        path: '/student/profile/qr',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: const StudentIdentityPage(qr: true),
        ),
      ),
      GoRoute(
        path: '/student/grades/:subjectId',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: StudentSubjectRecordPage(
            subjectId: state.pathParameters['subjectId'] ?? '',
            subjectName: state.extra is String ? state.extra as String : null,
          ),
        ),
      ),
      GoRoute(
        path: '/student/attendance/:subjectId',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: StudentSubjectAttendancePage(
            subjectId: state.pathParameters['subjectId'] ?? '',
            subjectName: state.extra is String ? state.extra as String : null,
          ),
        ),
      ),
      GoRoute(
        path: '/parent/children/:studentId/grades/:subjectId',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: StudentSubjectRecordPage(
            childId: state.pathParameters['studentId'] ?? '',
            subjectId: state.pathParameters['subjectId'] ?? '',
            subjectName: state.extra is String ? state.extra as String : null,
          ),
        ),
      ),
      GoRoute(
        path: '/parent/children/:studentId/attendance/:subjectId',
        pageBuilder: (context, state) => NoTransitionPage<void>(
          key: state.pageKey,
          child: StudentSubjectAttendancePage(
            childId: state.pathParameters['studentId'] ?? '',
            subjectId: state.pathParameters['subjectId'] ?? '',
            subjectName: state.extra is String ? state.extra as String : null,
          ),
        ),
      ),
      ...persistentStaffRoutes([
        ShellRoute(
          builder: (context, state, child) =>
              AuthFlowShell(child: child),
          routes: [
            GoRoute(
              path: '/login',
              pageBuilder: (context, state) =>
                  _authPage(state, const LoginPage()),
            ),
            GoRoute(
              path: '/login/reset',
              pageBuilder: (context, state) =>
                  _authPage(state, const ForgotPasswordPage()),
            ),
            GoRoute(
              path: '/register',
              pageBuilder: (context, state) => _authPage(
                state,
                RegisterPage(reason: state.uri.queryParameters['reason']),
              ),
            ),
            GoRoute(
              path: '/register/email',
              pageBuilder: (context, state) => _authPage(
                state,
                RegisterEmailPage(
                  role: state.uri.queryParameters['role'] == 'parent'
                      ? 'parent'
                      : 'student',
                ),
              ),
            ),
            GoRoute(
              path: '/register/complete',
              pageBuilder: (context, state) =>
                  _authPage(state, const RegisterCompletePage()),
            ),
          ],
        ),
        GoRoute(
          path: '/legal/:kind',
          builder: (context, state) =>
              LegalPage(doc: legalDocFor(state.pathParameters['kind'])),
        ),
        GoRoute(
          path: '/coordinator',
          redirect: (_, _) => '/coordinator/overview',
        ),
        ..._coordinatorDeskRoute(),
        GoRoute(
          path: '/coordinator/referrals/:id',
          builder: (_, state) => _coordinatorView(
            CoordinatorCasePage(
              key: ValueKey(state.pathParameters['id']),
              caseId: state.pathParameters['id']!,
            ),
          ),
        ),
        GoRoute(
          path: '/coordinator/files/:id',
          builder: (_, state) => _coordinatorView(
            CoordinatorCasePage(
              key: ValueKey(state.pathParameters['id']),
              caseId: state.pathParameters['id']!,
              title: 'Student Files',
            ),
          ),
        ),
        GoRoute(
          path: '/coordinator/enrolled/:id',
          builder: (_, state) => _coordinatorView(
            CoordinatorMonitoringPage(
              key: ValueKey(state.pathParameters['id']),
              caseId: state.pathParameters['id']!,
            ),
          ),
        ),
        GoRoute(
          path: '/coordinator/devices/issue',
          builder: (_, _) =>
              _coordinatorView(const CoordinatorIssueDevicePage()),
        ),
        GoRoute(
          path: '/coordinator/devices/detail/:id',
          builder: (_, state) {
            final extra = state.extra;
            return _coordinatorView(
              CoordinatorDeviceDetailPage(
                deviceId: Uri.decodeComponent(state.pathParameters['id'] ?? ''),
                initial: extra is AdmDevice ? extra : null,
              ),
            );
          },
        ),
        GoRoute(
          path: '/coordinator/notifications',
          builder: (_, _) =>
              _coordinatorView(const CoordinatorNotificationsPage()),
        ),
        GoRoute(path: '/term', builder: (context, _) => const TermSelectPage()),
        GoRoute(path: '/gate', builder: (context, _) => const FirstTimeGate()),
        // Adviser section (drawer replace-targets)
        GoRoute(
          path: '/adviser/interventions',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.interventions,
            child: InterventionsPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/advisory',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.advisory,
            child: AdvisoryListPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/advisory/attendance',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.advisoryAttendance,
            child: AdvisoryAttendancePage(),
          ),
        ),
        GoRoute(
          path: '/adviser/advisory/attendance/:studentId',
          builder: (context, state) {
            final extra = state.extra;
            final selection = extra is AdvisoryAttendanceSelection
                ? extra
                : null;
            // Pushed from the list with the loaded snapshot; a deep link falls
            // back to `?section=` and reloads the matrix itself.
            return AdvisoryAttendanceDetailPage(
              studentId: Uri.decodeComponent(
                state.pathParameters['studentId'] ?? '',
              ),
              sectionId: state.uri.queryParameters['section'],
              student: selection?.student,
              subjects: selection?.subjects,
            );
          },
        ),
        GoRoute(
          path: '/adviser/academic',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.academic,
            child: AcademicOverviewPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/adm-cases',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.admCases,
            child: AdmCasesPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/self-reflections',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.selfReflections,
            child: SelfReflectionsPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/anecdotal',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.anecdotal,
            child: AnecdotalRepoPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/schedule',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.schedule,
            child: AdviserSchedulePage(),
          ),
        ),
        GoRoute(
          path: '/adviser/bama',
          builder: (context, state) => AdviserShell(
            selected: AdviserRoute.bama,
            child: BamaChatPage(
              freshEntry: state.uri.queryParameters['new'] == '1',
            ),
          ),
        ),
        GoRoute(
          path: '/adviser/referrals',
          builder: (context, _) => const AdviserShell(
            selected: AdviserRoute.referrals,
            child: ReferralPage(),
          ),
        ),
        GoRoute(
          path: '/adviser/bama/conversation/:conversationId',
          builder: (context, state) => BamaChatPage(
            key: ValueKey(state.pathParameters['conversationId']),
            conversationId: state.pathParameters['conversationId']!,
            newConversation: state.uri.queryParameters['new'] == '1',
          ),
        ),
        GoRoute(
          path: '/adviser/bama/history',
          builder: (context, state) {
            // Legacy grade-flag deep links must not reopen unsupported chats.
            const type = 'anecdotal';
            final extra = state.extra;
            List<BamaConversation> convos = const [];
            Future<void> Function(String) onResume = (_) async {};
            ValueChanged<BamaConversation> onDelete = (_) {};
            if (extra is Map) {
              if (extra['conversations'] is List) {
                convos = (extra['conversations'] as List)
                    .whereType<BamaConversation>()
                    .toList();
              }
              if (extra['onResume'] is Future<void> Function(String)) {
                onResume = extra['onResume'] as Future<void> Function(String);
              }
              if (extra['onDelete'] is ValueChanged<BamaConversation>) {
                onDelete = extra['onDelete'] as ValueChanged<BamaConversation>;
              }
            }
            return BamaHistoryPage(
              type: type,
              conversations: convos,
              onResume: onResume,
              onDelete: onDelete,
            );
          },
        ),
        GoRoute(
          path: '/adviser/students/:id',
          builder: (context, state) {
            final extra = state.extra;
            // Pushed from AdvisoryListPage with the full object; fallback to
            // deep-link stub (detail fetches live data itself). Detail screens
            // sit outside the shell: one header, the learner's name.
            if (extra is AdvisoryStudent) {
              return StudentDetailPage(student: extra);
            }
            final id = state.pathParameters['id'] ?? '';
            return StudentDetailPage(
              student: AdvisoryStudent(
                studentId: Uri.decodeComponent(id),
                name: 'Student',
                lrn: '—',
                hasAccount: true,
              ),
            );
          },
        ),
        // Shared Workspace (both roles, same web data)
        GoRoute(
          path: '/workspace/overview',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.overview,
            child: OverviewPage(),
          ),
        ),
        GoRoute(
          path: '/workspace/schedule',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.schedule,
            child: AdviserSchedulePage(advisory: false),
          ),
        ),
        GoRoute(
          path: '/workspace/classes',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.classes,
            child: ClassesPage(),
          ),
        ),
        GoRoute(
          path: '/workspace/gradebook',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.gradebook,
            child: GradebookDashboardPage(),
          ),
        ),
        GoRoute(
          path: '/workspace/classes/:id/assessments',
          builder: (context, state) => AssessmentsPage(
            classId: state.pathParameters['id']!,
            audience: state.uri.queryParameters['audience'] == 'adm'
                ? 'adm'
                : 'regular',
          ),
        ),
        GoRoute(
          path: '/workspace/classes/:id/assessments/:assessmentId',
          builder: (context, state) => AssessmentScorePage(
            classId: state.pathParameters['id']!,
            assessmentId: state.pathParameters['assessmentId']!,
            reviewSaveId: state.uri.queryParameters['reviewSave'],
          ),
        ),
        GoRoute(
          path: '/workspace/classes/:id/list',
          builder: (context, state) => ClassListPage(
            key: ValueKey(state.pathParameters['id']),
            classId: state.pathParameters['id']!,
          ),
        ),
        GoRoute(
          path: '/workspace/classes/:id',
          builder: (context, state) {
            final id = Uri.decodeComponent(state.pathParameters['id'] ?? '');
            final title = state.uri.queryParameters['title'] ?? 'Gradebook';
            // Record keeps its own header inside the persistent staff shell.
            return GradebookPage(classId: id, title: title);
          },
        ),
        GoRoute(
          path: '/workspace/attendance',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.attendance,
            child: WorkspaceAttendancePage(),
          ),
        ),
        GoRoute(
          path: '/workspace/attendance/records/:sectionId/:subjectId',
          builder: (context, state) {
            final sectionId = state.pathParameters['sectionId']!;
            final subjectId = state.pathParameters['subjectId']!;
            final pair = state.extra;
            if (pair is AttendancePair &&
                pair.sectionId == sectionId &&
                pair.subjectId == subjectId) {
              return AttendanceRecordPage(
                key: ValueKey('$sectionId|$subjectId'),
                pair: pair,
              );
            }
            return AttendanceRecordRoute(
              sectionId: sectionId,
              subjectId: subjectId,
            );
          },
        ),
        GoRoute(
          path: '/teacher/more',
          builder: (context, _) => const WorkspaceShell(
            selected: WorkspaceRoute.more,
            child: TeacherMorePage(),
          ),
        ),
        // Deprecated aliases (one release): old installs may hold these paths.
        GoRoute(
          path: '/workspace/gradebook/:id',
          redirect: (context, state) {
            final id = state.pathParameters['id'] ?? '';
            final title = state.uri.queryParameters['title'];
            return '/workspace/classes/$id${title == null ? '' : '?title=${Uri.encodeComponent(title)}'}';
          },
        ),
        GoRoute(
          path: '/adviser/attendance',
          redirect: (context, _) => '/workspace/attendance',
        ),
        GoRoute(
          path: '/teacher/classes',
          redirect: (context, _) => '/workspace/classes',
        ),
        GoRoute(
          path: '/teacher/attendance',
          redirect: (context, _) => '/workspace/attendance',
        ),
        GoRoute(
          path: '/teacher/gradebook/:id',
          redirect: (context, state) {
            final id = state.pathParameters['id'] ?? '';
            final title = state.uri.queryParameters['title'];
            return '/workspace/classes/$id${title == null ? '' : '?title=${Uri.encodeComponent(title)}'}';
          },
        ),
      ]),
      ..._portalRoutes(),
    ],
    errorBuilder: (context, _) =>
        const Scaffold(body: Center(child: Text('Page not found'))),
  );
  ref.onDispose(() {
    router.dispose();
    authChanges.dispose();
  });
  return router;
});
