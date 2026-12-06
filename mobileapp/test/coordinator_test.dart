import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/cache/document_cache.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/connectivity.dart';
import 'package:zentra_mobile/core/notifications.dart';
import 'package:zentra_mobile/core/save_tasks.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/design/theme.dart';
import 'package:zentra_mobile/features/app_router.dart';
import 'package:zentra_mobile/features/adviser/adm_case_card.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_case_page.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_case_sheet.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_data.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_forms.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_devices.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_meeting_form.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_models.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_monitoring.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_notifications.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_pages.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_saves.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_shell.dart';
import 'package:zentra_mobile/features/coordinator/coordinator_widgets.dart';
import 'package:zentra_mobile/shared/models.dart';
import 'package:zentra_mobile/shared/save_task_panel.dart';
import 'package:zentra_mobile/shared/user_messages.dart';

AdmJson caseJson({bool profile = true, String stage = 'meeting_parents'}) => {
  'id': profile ? 'profile-1' : 'referral:ref-1',
  'kind': profile ? 'profile' : 'referral',
  'profileId': profile ? 'profile-1' : null,
  'referralId': 'ref-1',
  'student': 'Mira Learner',
  'lrn': '123456789012',
  'grade': 'Grade 8',
  'stage': stage,
  'eligibilityStatus': 'pending',
  'referral': {
    'id': 'ref-1',
    'status': 'in_progress',
    'reason': 'ADM support',
    'referredBy': 'Adviser',
    'referralFormReady': true,
  },
  'anecdotal': {'id': 'record-1', 'descriptionOfIncident': 'Observation'},
  'meetings': [meetingJson(attended: true)],
  'forms': [],
  'certificationDetails': {},
};
AdmJson meetingJson({bool attended = false}) => {
  'id': 'meeting-1',
  'meetingDatetime': DateTime.now()
      .subtract(const Duration(hours: 1))
      .toUtc()
      .toIso8601String(),
  'venue': 'school',
  'attended': attended,
  'minutesOfMeeting': attended ? 'Discussed learner support' : '',
  'attendanceLogbookRef': attended ? 'Log 1' : '',
  'invitees': [],
  'attendees': [],
  'attachments': [],
};
AdmJson listRow([String id = 'profile-1']) => {
  'id': id,
  'student': 'Mira Learner',
  'lrn': '123456789012',
  'grade': 'Grade 8',
  'stage': 'enrollment_monitoring',
  'approvedBy': 'Principal',
  'devicesIssued': 0,
  'modulesSubmitted': 1,
  'modulesTotal': 2,
};

class CoordinatorApi extends ApiClient {
  CoordinatorApi() {
    dio.interceptors.clear();
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, handler) async {
          requests.add(o);
          if (o.method != 'GET' && pending != null) await pending!.future;
          if (offlineReads ||
              (o.method == 'GET' &&
                  offlinePaths.any((p) => o.path.startsWith(p)))) {
            handler.reject(
              DioException.connectionError(
                requestOptions: o,
                reason: 'offline',
              ),
            );
            return;
          }
          if ((failWrites && o.method != 'GET') || failReads) {
            handler.reject(
              DioException(
                requestOptions: o,
                type: DioExceptionType.badResponse,
                response: Response(
                  requestOptions: o,
                  statusCode: 503,
                  data: {
                    'error': {
                      'code': 'DATABASE_ERROR',
                      'message': 'secret internals',
                    },
                  },
                ),
              ),
            );
            return;
          }
          Object? data;
          if (o.path == '/api/adm/dashboard') {
            data = {
              'kpis': {'active': 21, 'signed': 9, 'pendingSignature': 3},
              'totalReferred': 24,
              'needsRevision': 2,
              'deviceSummary': {'issued': 4, 'returned': 1},
              'latestReferred': [],
            };
          } else if (o.path == '/api/adm/settings/profile') {
            data = {'fullName': 'Coordinator Name'};
          } else if (o.path == '/api/notifications/') {
            data = {'notifications': []};
          } else if (o.path == '/api/adm/staff') {
            data = {
              'staff': [
                {'id': 'staff-1', 'fullName': 'Nurse One', 'role': 'nurse'},
              ],
            };
          } else if (o.path == '/api/adm/history') {
            data = {
              'events': [
                {
                  'id': 'event-1',
                  'reason': 'Principal returned for revision: add detail',
                  'actor': 'Principal',
                  'at': '2026-11-17T00:00:00Z',
                },
              ],
            };
          } else if (o.path == '/api/adm/approvals' ||
              o.path == '/api/adm/referrals/all') {
            data = {
              'rows':
                  listRows ??
                  [
                    listRow(
                      o.queryParameters['page'] == 2
                          ? 'profile-2'
                          : 'profile-1',
                    ),
                  ],
              'total': 17,
              'page': o.queryParameters['page'] ?? 1,
              'totalPages': 2,
              'stageCounts': stageCounts,
            };
          } else if (o.path == '/api/adm/devices' && o.method == 'GET') {
            data = {'rows': [], 'total': 0, 'page': 1, 'totalPages': 1};
          } else if (o.path.startsWith('/api/adm/case/')) {
            data = detail;
          } else if (o.path.startsWith('/api/adm/cases/')) {
            data =
                monitoringData ??
                {
                  'header': {
                    'studentName': 'Mira Learner',
                    'section': 'Arts',
                    'stageLabel': 'Enrollment monitoring',
                    'lrn': '123456789012',
                  },
                  'progress': {'total': 2, 'submitted': 1, 'overdueCount': 1},
                  'modules': [
                    {
                      'moduleName': 'Mathematics',
                      'status': 'overdue',
                      'source': 'section',
                    },
                  ],
                };
          } else if (o.path.endsWith('/certification')) {
            detail['stage'] = 'principal_approval';
            detail['certificationDetails'] = {
              'recommendation': (o.data as Map)['recommendation'],
            };
            data = detail;
          } else {
            data = {};
          }
          if (o.responseType == ResponseType.bytes) {
            handler.resolve(
              Response(
                requestOptions: o,
                statusCode: 200,
                data: Uint8List.fromList('%PDF fresh'.codeUnits),
              ),
            );
            return;
          }
          handler.resolve(
            Response(requestOptions: o, statusCode: 200, data: data),
          );
        },
      ),
    );
  }
  final requests = <RequestOptions>[];
  AdmJson detail = caseJson();
  bool failWrites = false, failReads = false, offlineReads = false;
  Set<String> offlinePaths = const {};
  AdmJson? monitoringData;
  List<AdmJson>? listRows;
  Map<String, int> stageCounts = const {};
  Completer<void>? pending;
  Iterable<RequestOptions> get writes =>
      requests.where((o) => o.method != 'GET');
  @override
  Future<String?> accessToken() async => null;
}

class _AlreadyReturnedRepository extends CoordinatorRepository {
  _AlreadyReturnedRepository() : super(ApiClient());

  @override
  Future<void> returnDevice(String id) async {
    throw ApiException('ALREADY_RETURNED', 'Device already returned');
  }
}

class CoordinatorAuth extends AuthNotifier {
  CoordinatorAuth(super.api) {
    state = const AuthState(
      loggedIn: true,
      role: 'adm_coordinator',
      portal: 'staff',
    );
  }
  void change(String role) {
    state = AuthState(loggedIn: true, role: role, portal: 'staff');
  }
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

Future<void> mount(
  WidgetTester tester,
  CoordinatorApi api,
  Widget page, {
  double width = 390,
  double scale = 1,
  ThemeData? theme,
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = Size(width, 900);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(api.dio.close);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(api),
        authProvider.overrideWith((_) => CoordinatorAuth(api)),
        overviewProvider.overrideWith(
          (_) => throw StateError('Teacher provider called'),
        ),
        ...overrides,
      ],
      child: MaterialApp(
        theme: theme ?? zWorkspaceTheme(),
        home: page,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await settle(tester);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory temp;
  setUpAll(() async {
    temp = await Directory.systemTemp.createTemp('zentra-coordinator-');
    Hive.init(temp.path);
    await Hive.openBox(AppConfig.portalBox);
    await Hive.openBox(AppConfig.termScopeBox);
    await Hive.openBox(AppConfig.saveHistoryBox);
    await Hive.openBox('zentra.test.coordinator.docs');
  });
  tearDownAll(() async {
    await Hive.close();
    await temp.delete(recursive: true);
  });

  test('coordinator bypasses teacher term gate, other roles cannot enter', () {
    expect(
      coordinatorRedirect('adm_coordinator', '/term', false),
      '/coordinator/overview',
    );
    expect(
      coordinatorRedirect('adm_coordinator', '/gate', true),
      '/coordinator/overview',
    );
    expect(
      coordinatorRedirect('adm_coordinator', '/coordinator/referrals/a', false),
      isNull,
    );
    expect(
      coordinatorRedirect('subject_teacher', '/coordinator/devices', true),
      '/gate',
    );
    expect(
      coordinatorRedirect('adviser', '/coordinator/referrals/a', false),
      '/term',
    );
    final token =
        'a.${base64Url.encode(utf8.encode('{"role":"adm_coordinator"}'))}.b';
    expect(sessionRoleHint(null, token), 'adm_coordinator');
    expect(sessionRoleHint(null, 'invalid'), isNull);
  });

  test(
    'list and detail APIs preserve pagination, scope and encoded IDs',
    () async {
      final api = CoordinatorApi();
      addTearDown(api.dio.close);
      final repo = CoordinatorRepository(api);
      await repo.cases((
        desk: 'referrals',
        page: 2,
        q: ' Mira ',
        filter: 'meeting_parents',
      ));
      final request = api.requests.last;
      expect(request.path, '/api/adm/referrals/all');
      expect(request.queryParameters, {
        'all': '1',
        'q': 'Mira',
        'stage': 'meeting_parents',
      });
      await repo.cases((
        desk: 'enrolled',
        page: 1,
        q: '',
        filter: 'enrollment_monitoring',
      ));
      expect(api.requests.last.path, '/api/adm/referrals/all');
      expect(api.requests.last.queryParameters['all'], '1');
      expect(
        api.requests.last.queryParameters['stage'],
        'enrollment_monitoring',
      );
      await repo.cases((desk: 'deviceCandidates', page: 2, q: '', filter: ''));
      expect(api.requests.last.path, '/api/adm/approvals');
      expect(api.requests.last.queryParameters, {
        'all': '1',
        'eligible': 'devices',
      });
      await repo.monitoring('name/with space');
      expect(api.requests.last.path, '/api/adm/cases/name%2Fwith%20space');
      await repo.caseFile('referral:ref-1');
      expect(api.requests.last.path, '/api/adm/case/referral%3Aref-1');
      expect(
        api.requests.any((r) => r.queryParameters.containsKey('termId')),
        isFalse,
      );
    },
  );

  test('meeting contracts use correct IDs and outcome path', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    await repo.book(AdmCaseDetail.fromJson(caseJson(profile: false)), {
      'venue': 'school',
    });
    expect(api.requests.last.path, '/api/adm/referral/ref-1/meetings');
    await repo.book(AdmCaseDetail.fromJson(caseJson()), {'venue': 'home'});
    expect(api.requests.last.path, '/api/adm/profile-1/meetings');
    await repo.outcome('meeting/one', {'attended': false});
    expect(api.requests.last.path, '/api/adm/meetings/meeting%2Fone');
    expect(api.requests.last.method, 'PATCH');
    await repo.reschedule('meeting-1', {'venue': 'home'});
    expect(api.requests.last.path, '/api/adm/meetings/meeting-1/reschedule');
    expect(api.requests.last.data, {'venue': 'home'});
  });

  test('eligibility gates do not allow premature profile/certification', () {
    final ready = AdmCaseDetail.fromJson(caseJson());
    expect(ready.canCertify, isTrue);
    final referral = AdmCaseDetail.fromJson(caseJson(profile: false));
    expect(referral.canCreateProfile, isTrue);
    expect(referral.canCertify, isFalse);
    final noMeeting = caseJson()..['meetings'] = [];
    expect(AdmCaseDetail.fromJson(noMeeting).canCertify, isFalse);
    final underReview = caseJson();
    underReview['referral'] = {'status': 'pending', 'consultReviewer': 'nurse'};
    expect(AdmCaseDetail.fromJson(underReview).canCertify, isFalse);
    expect(
      AdmCaseDetail.fromJson(caseJson(stage: 'principal_approval')).canCertify,
      isFalse,
    );
  });

  test('school input converts PHT to UTC independently of device timezone', () {
    expect(
      admSchoolInput(DateTime(2026, 11, 18), 9, 30),
      DateTime.utc(2026, 11, 18, 1, 30),
    );
    expect(admSchoolTime(DateTime.utc(2026, 11, 18, 1)).hour, 9);
  });

  test('coordinator requests omit cached teacher scope headers', () async {
    FlutterSecureStorage.setMockInitialValues({});
    await Hive.box(AppConfig.portalBox).put('role', 'adm_coordinator');
    await Hive.box(AppConfig.termScopeBox).put('termId', 'old-teacher-term');
    await Hive.box(AppConfig.termScopeBox)
        .put('schoolYearId', 'old-teacher-year');
    final api = ApiClient();
    addTearDown(api.dio.close);
    RequestOptions? sent;
    api.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, handler) {
          sent = o;
          handler.resolve(
            Response(requestOptions: o, statusCode: 200, data: {}),
          );
        },
      ),
    );
    await api.dio.get('/api/adm/dashboard');
    expect(sent!.headers.containsKey('x-term-id'), isFalse);
    expect(sent!.headers.containsKey('x-school-year-id'), isFalse);
    await Hive.box(AppConfig.portalBox).put('role', 'adviser');
    await api.dio.get('/api/teacher/overview');
    expect(sent!.headers['x-term-id'], 'old-teacher-term');
    await Hive.box(AppConfig.portalBox).clear();
    await Hive.box(AppConfig.termScopeBox).clear();
  });

  test(
    'a late session restore cannot resurrect a logged-out coordinator',
    () async {
      final api = _DeferredRestoreApi();
      addTearDown(api.dio.close);
      final auth = AuthNotifier(api);
      addTearDown(auth.dispose);
      await auth.logout();
      api.token.complete(
        'a.${base64Url.encode(utf8.encode('{"role":"adm_coordinator"}'))}.b',
      );
      await Future<void>.delayed(Duration.zero);
      expect(auth.state.loggedIn, isFalse);
      expect(auth.state.role, isNull);
    },
  );

  test(
    'uploads enforce size/type/count; canceled repository cannot write',
    () async {
      final api = CoordinatorApi();
      addTearDown(api.dio.close);
      final repo = CoordinatorRepository(api);
      expect(
        () => repo.upload('m', [
          (name: 'bad.pdf', mime: 'application/pdf', bytes: [1]),
        ]),
        throwsA(isA<Exception>()),
      );
      expect(api.writes, isEmpty);
      await repo.upload('m/1', [
        (name: 'photo.png', mime: 'image/png', bytes: [1, 2]),
      ]);
      expect(api.requests.last.path, '/api/adm/meetings/m%2F1/attachments');
      expect(api.requests.last.data, isA<FormData>());
      await repo.caseFile('profile-1');
      expect(api.requests.last.headers['x-zentra-fresh'], '1');
      repo.dispose();
      await expectLater(
        repo.returnDevice('device-1'),
        throwsA(isA<Exception>()),
      );
      expect(api.writes.length, 1);
    },
  );

  test(
    'device issuance rechecks approvals and never uses student ID',
    () async {
      final api = CoordinatorApi();
      addTearDown(api.dio.close);
      final repo = CoordinatorRepository(api);
      await repo.issueDevice(
        AdmCaseRow.fromJson(listRow()),
        'Tablet',
        ' SN-1 ',
        'Good',
      );
      expect(api.writes.single.path, '/api/adm/devices/issue');
      expect(
        api.requests
            .firstWhere((r) => r.path == '/api/adm/approvals')
            .queryParameters['eligible'],
        'devices',
      );
      expect(api.writes.single.data, {
        'admLearnerProfileId': 'profile-1',
        'deviceType': 'Tablet',
        'deviceSerial': 'SN-1',
        'conditionNotes': 'Good',
      });
      await expectLater(
        repo.issueDevice(
          AdmCaseRow.fromJson(listRow('other')),
          'Tablet',
          'SN-2',
          '',
        ),
        throwsA(isA<Exception>()),
      );
      expect(api.writes.length, 1);
    },
  );

  test('completion rechecks monitoring and never edits modules', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    await expectLater(
      repo.completeCase('profile-1'),
      throwsA(isA<Exception>()),
    );
    expect(api.writes, isEmpty);
    api.monitoringData = {
      'header': {
        'profileId': 'profile-1',
        'stage': 'enrollment_monitoring',
        'approvedAt': '2026-11-18T00:00:00Z',
      },
      'modules': [
        {'source': 'case', 'submitted': true},
      ],
    };
    await repo.completeCase('profile-1');
    expect(api.writes.single.path, '/api/adm/profile-1/stage');
    expect(api.writes.single.data, {'stage': 'completion'});
    expect(api.writes.any((r) => r.path.contains('/modules')), isFalse);
  });

  test('photo updates preserve web colors and validate payload size', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    await repo.savePhoto([1, 2, 3], 'image/png');
    expect(api.writes.single.path, '/api/adm/settings/photo');
    expect((api.writes.single.data as Map).keys, ['photoUrl']);
    expect(() => repo.savePhoto([], 'image/png'), throwsA(isA<Exception>()));
    expect(api.writes.length, 1);
  });

  test('notifications never interpret meeting or device IDs as case IDs', () {
    ZNotification n(String table, String id) => ZNotification(
      id: 'n',
      type: '',
      sourceTable: table,
      sourceId: id,
      message: '',
      isRead: false,
      createdAt: '',
    );
    expect(
      coordinatorNotificationTarget(n('referrals', 'r/1')),
      '/coordinator/referrals/referral%3Ar%2F1',
    );
    expect(
      coordinatorNotificationTarget(n('adm_devices', 'd')),
      '/coordinator/devices',
    );
    expect(
      coordinatorNotificationTarget(n('adm_parent_meetings', 'm')),
      '/coordinator/referrals',
    );
  });

  testWidgets('overview shows real totals without teacher providers', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(tester, api, const Scaffold(body: CoordinatorOverviewPage()));
    expect(find.text('Welcome back,\nCoordinator Name.'), findsOneWidget);
    expect(find.text('24'), findsOneWidget);
    expect(find.text('21'), findsOneWidget);
    expect(api.requests.any((r) => r.path.contains('/teacher/')), isFalse);
    expect(tester.takeException(), isNull);
  });

  testWidgets('meeting preview reads queue slots rather than dashboard rows', (
    tester,
  ) async {
    final api = CoordinatorApi();
    final row = listRow();
    row['meeting'] = meetingJson()
      ..['meetingDatetime'] = DateTime.now()
          .add(const Duration(hours: 3))
          .toUtc()
          .toIso8601String();
    api.listRows = [row];
    await mount(tester, api, const Scaffold(body: CoordinatorOverviewPage()));
    expect(find.text('Mira Learner'), findsOneWidget);
    expect(api.requests.any((r) => r.path == '/api/adm/referrals/all'), isTrue);
  });

  testWidgets('case certification submits once and endorses atomically', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(tester, api, const CoordinatorCasePage(caseId: 'profile-1'));
    final action = find.text('Certify and endorse to Principal');
    await tester.ensureVisible(action);
    await tester.tap(action);
    await settle(tester);
    await tester.enterText(
      find.byType(TextFormField),
      'Needs flexible learning support.',
    );
    api.pending = Completer<void>();
    final save = find.text('Create certification and endorse');
    await tester.ensureVisible(save);
    await tester.tap(save);
    await settle(tester);
    expect(find.text('Saving…'), findsOneWidget);
    expect(api.writes.length, 1);
    api.pending!.complete();
    await settle(tester);
    expect(api.writes.single.path, '/api/adm/profile-1/certification');
    expect(api.writes.where((r) => r.path.endsWith('/stage')), isEmpty);
    expect(api.detail['stage'], 'principal_approval');
    expect(tester.takeException(), isNull);
  });

  testWidgets('student files screen keeps the dedicated name', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorCasePage(caseId: 'profile-1', title: 'Student Files'),
    );
    expect(find.text('Student Files'), findsOneWidget);
    expect(find.text('Mira Learner'), findsOneWidget);
    expect(find.text('REFERRAL'), findsOneWidget);
    await tester.tap(find.text('Referral'));
    await settle(tester);
    expect(find.text('REFERRAL'), findsOneWidget);
    expect(find.text('ANECDOTAL'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('failed certification preserves text and shows safe error', (
    tester,
  ) async {
    final api = CoordinatorApi()..failWrites = true;
    final repo = CoordinatorRepository(api);
    // This form's repository must be the same instance as the scoped provider.
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: AdmEditPage(
            title: 'Certify',
            repository: repo,
            fields: const [AdmField('Recommendation', min: 10, lines: 4)],
            onSave: (r, v) => r.certify('profile-1', v[0]),
          ),
        ),
      ),
    );
    await tester.enterText(
      find.byType(TextFormField),
      'Keep my recommendation.',
    );
    await tester.tap(find.text('Save'));
    await settle(tester);
    expect(find.text('Keep my recommendation.'), findsOneWidget);
    expect(find.textContaining('secret internals'), findsNothing);
    expect(api.writes.length, 1);
    await tester.pumpWidget(const SizedBox.shrink());
    api.dio.close();
  });

  testWidgets('case list loads the full cohort without pagination', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const Scaffold(body: CoordinatorListPage(desk: 'referrals')),
    );
    expect(find.byTooltip('Next page'), findsNothing);
    expect(find.byTooltip('Previous page'), findsNothing);
    expect(api.requests.last.queryParameters['all'], '1');
    expect(api.requests.last.queryParameters.containsKey('page'), isFalse);
    expect(api.requests.last.queryParameters.containsKey('pageSize'), isFalse);
    await tester.enterText(find.byType(TextField).first, 'Mira');
    await settle(tester);
    expect(api.requests.last.queryParameters['q'], 'Mira');
    expect(api.requests.last.queryParameters['all'], '1');
    expect(api.requests.last.queryParameters.containsKey('page'), isFalse);
    await tester.tap(find.text('All stages'));
    await settle(tester);
    await tester.tap(find.text('Parent meeting').last);
    await settle(tester);
    expect(api.requests.last.queryParameters['stage'], 'meeting_parents');
    expect(tester.takeException(), isNull);
  });

  testWidgets('ADM case counters summarise the whole desk', (tester) async {
    final api = CoordinatorApi()
      ..listRows = [
        {...listRow('profile-1'), 'stage': 'consultation', 'approvedBy': ''},
        {
          ...listRow('profile-2'),
          'stage': 'meeting_parents',
          'meeting': meetingJson(),
        },
        listRow('profile-3'),
      ];
    await mount(
      tester,
      api,
      const Scaffold(body: CoordinatorListPage(desk: 'referrals')),
    );
    final counters = tester.widget<AdmCaseCounters>(
      find.byType(AdmCaseCounters),
    );
    expect(counters.counts, [('Total', 3), ('Needs review', 1), ('Booked', 1)]);
    expect(find.text('Home visit'), findsNothing);
    expect(find.text('In ADM'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('ADM case card shows meeting facts and opens the record sheet', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const Scaffold(body: CoordinatorListPage(desk: 'referrals')),
    );
    expect(find.textContaining('Book: Not booked'), findsOneWidget);
    expect(find.textContaining('Type: '), findsOneWidget);
    await tester.tap(find.text('Mira Learner'));
    await settle(tester);
    expect(find.text('ADM details'), findsOneWidget);
    // Book/Reschedule rides at the bottom of the scrolling record instead of a
    // pinned footer, so it is reached by scrolling the sheet content.
    final bookButton = find.byKey(const ValueKey('coordinator-case-book'));
    final sheetList = find.descendant(
      of: find.byType(BottomSheet),
      matching: find.byType(ListView),
    );
    await tester.drag(sheetList, const Offset(0, -400));
    await settle(tester);
    expect(bookButton, findsOneWidget);
    expect(
      find.descendant(of: sheetList, matching: bookButton),
      findsOneWidget,
    );
    await tester.pumpWidget(const SizedBox.shrink());
    api.dio.close();
  });

  testWidgets('routed meeting screen uses the Grade Record chrome', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorMeetingPage(caseId: 'profile-1', meetingId: 'meeting-1'),
    );
    expect(find.text('Reschedule meeting'), findsOneWidget);
    expect(find.text('Save meeting'), findsOneWidget);
    expect(find.byTooltip('Back'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('derived ADM case status mirrors the web labels', () {
    AdmCaseRow row(String stage, {String status = 'in_progress'}) =>
        AdmCaseRow.fromJson({
          ...listRow(),
          'stage': stage,
          'referralStatus': status,
        });
    expect(row('consultation').status.label, 'Need review by ADM');
    expect(row('meeting_parents').status.label, 'Parent meeting');
    expect(row('principal_approval').status.label, 'Endorsed');
    expect(
      row('principal_approval', status: 'dismissed').status.label,
      'Cancelled',
    );
    expect(row('completion', status: 'resolved').status.label, 'Resolved');
    expect(row('enrollment_monitoring').status.label, 'Monitoring');
  });

  test('meeting booking follows the server pre-certification stages', () {
    AdmCaseRow row({
      String stage = 'meeting_parents',
      String status = 'in_progress',
      String? reviewer,
      String? approvedBy,
    }) => AdmCaseRow.fromJson({
      ...listRow(),
      'id': 'profile-1',
      'stage': stage,
      'referralStatus': status,
      'consultReviewer': reviewer,
      'approvedBy': approvedBy,
    });

    // Parent meeting and home visitation book; a home visit is how a missed
    // in-school meeting is rebooked (the server's PRE_CERT_STAGES).
    expect(row().bookable, isTrue);
    expect(row().bookBlockedReason, isNull);
    expect(row(stage: 'home_visitation').bookable, isTrue);

    // Still out for the nurse/guidance consultation.
    final underReview = row(status: 'pending', reviewer: 'guidance_counselor');
    expect(underReview.bookable, isFalse);
    expect(underReview.bookBlockedReason, contains('consultation review'));

    // Signed / closed / past certification never book.
    expect(row(approvedBy: 'Principal').bookable, isFalse);
    expect(row(approvedBy: 'Principal').bookBlockedReason, contains('principal'));
    expect(row(status: 'dismissed').bookable, isFalse);
    expect(row(status: 'dismissed').bookBlockedReason, contains('cancelled'));
    expect(row(stage: 'certification').bookable, isFalse);
    expect(row(stage: 'certification').bookBlockedReason, contains('before certification'));

    // The case file uses the same stage list.
    AdmCaseDetail detail(String stage) =>
        AdmCaseDetail.fromJson({...caseJson(), 'stage': stage});
    expect(detail('meeting_parents').preCertification, isTrue);
    expect(detail('home_visitation').preCertification, isTrue);
    expect(detail('certification').preCertification, isFalse);
  });

  testWidgets('devices desk floats the issue-device add button', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const Scaffold(body: CoordinatorListPage(desk: 'devices')),
    );
    expect(
      find.byKey(const ValueKey('coordinator-issue-device')),
      findsOneWidget,
    );
    expect(find.byType(FloatingActionButton), findsOneWidget);
    // Empty ledger explains the state like web and offers the same action:
    // the one principal-approved candidate still needs a device.
    expect(find.text('No devices issued yet'), findsOneWidget);
    expect(
      find.text('1 principal-approved case still needs a device.'),
      findsOneWidget,
    );
    expect(find.text('Issue device'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('issue device form validates fields and saves in the background', (
    tester,
  ) async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);
    final row = AdmCaseRow.fromJson(listRow());
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        CoordinatorIssueDeviceForm(row: row, repository: repo),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await settle(tester);
    expect(find.text('Device details'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Issue device'));
    await settle(tester);
    expect(find.text('Enter the device type.'), findsOneWidget);
    expect(find.text('Enter the serial number.'), findsOneWidget);
    expect(api.writes, isEmpty);
    await tester.enterText(
      find.byKey(const ValueKey('issue-device-type')),
      'Learning tablet · 10.1" Android 14, 64GB',
    );
    await tester.enterText(
      find.byKey(const ValueKey('issue-device-serial')),
      'SN-1',
    );
    await tester.enterText(
      find.byKey(const ValueKey('issue-device-notes')),
      'Good',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Issue device'));
    await settle(tester);
    // The form closes at once; the queue owns the write.
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.byType(CoordinatorIssueDeviceForm), findsNothing);
    expect(api.writes.single.path, '/api/adm/devices/issue');
    expect(api.writes.single.data, {
      'admLearnerProfileId': 'profile-1',
      'deviceType': 'Learning tablet · 10.1" Android 14, 64GB',
      'deviceSerial': 'SN-1',
      'conditionNotes': 'Good',
    });
    final tasks = ProviderScope.containerOf(
      tester.element(find.text('Open')),
    ).read(saveTasksProvider);
    expect(tasks.tasks.single.status, SaveTaskStatus.done);
    expect(tasks.tasks.single.message, 'Device issued');
  });

  testWidgets('coordinator notifications match the adviser inbox and mark all read', (
    tester,
  ) async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
          coordinatorInboxProvider.overrideWith(
            (ref) async => const [
              ZNotification(
                id: 'n1',
                type: 'device_issued',
                message: 'A learning device was issued.',
                isRead: false,
                createdAt: '2026-11-24T08:00:00Z',
              ),
              ZNotification(
                id: 'n2',
                type: 'announcement',
                message: 'Reminder for the desk.',
                isRead: true,
                createdAt: '2026-11-23T08:00:00Z',
              ),
            ],
          ),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: const CoordinatorNotificationsPage(),
        ),
      ),
    );
    await settle(tester);
    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Device issued'), findsOneWidget);
    expect(find.text('A learning device was issued.'), findsOneWidget);
    expect(find.text('Reminder for the desk.'), findsOneWidget);
    expect(find.byType(RefreshIndicator), findsOneWidget);
    await tester.tap(find.byTooltip('Actions'));
    await settle(tester);
    await tester.tap(find.text('Mark all read'));
    await settle(tester);
    expect(api.writes.single.path, '/api/notifications/read-all');
  });

  testWidgets('files counters follow the merged cohort lanes', (tester) async {
    final api = CoordinatorApi()
      ..listRows = [
        listRow('profile-1'), // approved
        {...listRow('profile-2'), 'approvedBy': '', 'stage': 'certification'},
        {
          ...listRow('profile-3'),
          'approvedBy': '',
          'stage': 'principal_approval',
        },
      ];
    await mount(
      tester,
      api,
      const Scaffold(body: CoordinatorListPage(desk: 'certifications')),
    );
    final counters = tester.widget<AdmCaseCounters>(
      find.byType(AdmCaseCounters),
    );
    expect(counters.counts, [
      ('Prepared', 1),
      ('Awaiting', 1),
      ('Approved', 1),
    ]);
    expect(find.text('Needs revision'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('device return confirmation saves in the background', (
    tester,
  ) async {
    final api = CoordinatorApi();
    final device = AdmDevice.fromJson({
      'id': 'device/1',
      'student': 'Mira Learner',
      'deviceSerial': 'SN-1',
      'deviceType': 'Tablet',
      'issuedDate': '2026-11-17',
      'conditionNotes': 'Minor scratches on the back.',
    });
    await mount(
      tester,
      api,
      Scaffold(body: CoordinatorDeviceCard(device: device)),
    );
    expect(find.text('Tablet'), findsNothing);
    expect(find.text('Serial SN-1'), findsNothing);
    await tester.tap(find.byKey(const ValueKey('device-card-device/1')));
    await settle(tester);
    expect(find.text('Device Details'), findsOneWidget);
    expect(find.text('Tablet'), findsWidgets);
    expect(find.text('Condition Notes'), findsOneWidget);
    expect(find.text('Minor scratches on the back.'), findsOneWidget);
    expect(find.text('Display'), findsNothing);
    expect(find.text('Operating System'), findsNothing);
    expect(find.text('Storage'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Record return'),
      120,
      scrollable: find.byType(Scrollable).last,
    );
    await settle(tester);
    await tester.tap(find.text('Record return'));
    await settle(tester);
    expect(api.writes, isEmpty);
    await tester.tap(find.text('Confirm'));
    await settle(tester);
    await tester.pump(const Duration(milliseconds: 500));

    // The details screen closes at once; the queue persists the return.
    expect(api.writes.single.path, '/api/adm/devices/device%2F1/return');
    expect(find.text('Device Details'), findsNothing);
    final tasks = ProviderScope.containerOf(
      tester.element(find.byType(CoordinatorDeviceCard)),
    ).read(saveTasksProvider);
    expect(tasks.tasks.single.status, SaveTaskStatus.done);
    expect(tasks.tasks.single.message, 'Device return recorded');
  });

  testWidgets('device details show type and condition notes only', (
    tester,
  ) async {
    final api = CoordinatorApi();
    final device = AdmDevice.fromJson({
      'id': 'device-2',
      'student': 'Mira Learner',
      'deviceSerial': 'SN-2',
      'deviceType': 'Learning tablet · 10.1" Android 14, 64GB',
      'issuedDate': '2026-11-17',
    });
    await mount(
      tester,
      api,
      Scaffold(body: CoordinatorDeviceCard(device: device)),
    );
    await tester.tap(find.byKey(const ValueKey('device-card-device-2')));
    await settle(tester);
    expect(find.text('Learning tablet'), findsWidgets);
    expect(find.textContaining('10.1'), findsNothing);
    expect(find.text('Operating System'), findsNothing);
    expect(find.text('Storage'), findsNothing);
    expect(find.text('Condition Notes'), findsOneWidget);
    expect(find.text('No condition notes recorded.'), findsOneWidget);
  });

  testWidgets('polling stops while another route covers the desk', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(tester, api, const Scaffold(body: CoordinatorOverviewPage()));
    final context = tester.element(find.byType(CoordinatorOverviewPage));
    int dashboardGets() =>
        api.requests.where((r) => r.path == '/api/adm/dashboard').length;
    final initial = dashboardGets();
    await tester.pump(const Duration(seconds: 20));
    await settle(tester);
    expect(dashboardGets(), initial + 1);
    unawaited(
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => const Scaffold(body: Text('Covered')),
        ),
      ),
    );
    await settle(tester);
    final before = dashboardGets();
    await tester.pump(const Duration(seconds: 40));
    await settle(tester);
    expect(dashboardGets(), before);
    Navigator.of(context).pop();
    await settle(tester);
  });

  testWidgets('booking a meeting closes at once and saves in the background', (
    tester,
  ) async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    final detail = AdmCaseDetail.fromJson(caseJson());
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => CoordinatorMeetingForm(
                      detail: detail,
                      repository: repo,
                    ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await settle(tester);
    expect(find.text('Staff invitees'), findsNothing);
    expect(find.text('Invite up to 10 staff'), findsNothing);

    await tester.ensureVisible(find.text('Save meeting'));
    await tester.tap(find.text('Save meeting'));
    await settle(tester);
    // Let the popped route finish its transition.
    await tester.pump(const Duration(milliseconds: 500));

    // The form is gone before the write lands; the queue owns it now.
    expect(find.byType(CoordinatorMeetingForm), findsNothing);
    expect(find.text('Open'), findsOneWidget);

    expect(api.writes.single.path, '/api/adm/profile-1/meetings');
    expect(
      (api.writes.single.data as Map).containsKey('inviteeIds'),
      isFalse,
    );
    final container = ProviderScope.containerOf(
      tester.element(find.text('Open')),
    );
    final tasks = container.read(saveTasksProvider);
    expect(tasks.tasks, hasLength(1));
    expect(tasks.tasks.single.title, contains('Parent meeting'));
    expect(tasks.tasks.single.status, SaveTaskStatus.done);
    expect(tasks.tasks.single.saved, 1);
  });

  test('the meeting gate reads the case file fresh', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);

    await repo.caseFile('profile-1', fresh: true);
    expect(api.requests.last.headers['x-zentra-fresh'], '1');

    await repo.caseFile('profile-1');
    expect(api.requests.last.headers['x-zentra-fresh'], isNull);
  });

  testWidgets('a locked case names the reason instead of failing generically', (
    tester,
  ) async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    // The case is still out for the guidance consultation: the sheet should
    // not have allowed booking, and the form must say why.
    api.detail = {
      ...caseJson(),
      'referral': {
        ...(caseJson()['referral'] as Map<String, dynamic>),
        'status': 'pending',
        'consultReviewer': 'guidance_counselor',
      },
    };
    final repo = CoordinatorRepository(api);
    final detail = AdmCaseDetail.fromJson(caseJson());
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => CoordinatorMeetingForm(
                      detail: detail,
                      repository: repo,
                    ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await settle(tester);

    await tester.ensureVisible(find.text('Save meeting'));
    await tester.tap(find.text('Save meeting'));
    await settle(tester);

    expect(
      find.textContaining('still under consultation review'),
      findsOneWidget,
    );
    expect(api.writes, isEmpty);
  });

  testWidgets('the case sheet disables booking with the reason', (
    tester,
  ) async {
    final row = AdmCaseRow.fromJson({
      ...listRow(),
      'stage': 'meeting_parents',
      'referralStatus': 'pending',
      'consultReviewer': 'nurse',
      'approvedBy': null,
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: zWorkspaceTheme(),
        home: Scaffold(
          body: CoordinatorCaseSheet(row: row, onBook: () {}),
        ),
      ),
    );
    await tester.pump();

    final button = tester.widget<FilledButton>(
      find.byKey(const ValueKey('coordinator-case-book')),
    );
    expect(button.onPressed, isNull);
    expect(
      find.byKey(const ValueKey('coordinator-case-book-blocked')),
      findsOneWidget,
    );
    expect(
      find.textContaining('consultation review'),
      findsOneWidget,
    );
  });

  testWidgets('rescheduling its own meeting is not blocked as a duplicate', (
    tester,
  ) async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    // The case already has one open booking — the meeting being rescheduled.
    final futureMeeting = {
      ...meetingJson(attended: false),
      'meetingDatetime': DateTime.now()
          .add(const Duration(days: 1))
          .toUtc()
          .toIso8601String(),
    };
    api.detail = {
      ...caseJson(),
      'meetings': [futureMeeting],
    };
    final repo = CoordinatorRepository(api);
    final detail = AdmCaseDetail.fromJson(caseJson());
    final meeting = AdmMeeting.fromJson(futureMeeting);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => CoordinatorMeetingForm(
                      detail: detail,
                      repository: repo,
                      meeting: meeting,
                    ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await settle(tester);

    await tester.ensureVisible(find.text('Save meeting'));
    await tester.tap(find.text('Save meeting'));
    await settle(tester);
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.byType(CoordinatorMeetingForm), findsNothing);
    expect(
      api.writes.map((w) => w.path),
      contains('/api/adm/meetings/meeting-1/reschedule'),
    );
    expect(api.writes.any((w) => w.path.endsWith('/meetings')), isFalse);
  });

  test('device saves reuse the existing issue and return endpoints', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);

    final issued = await runCoordinatorIssueDevice(
      repository: repo,
      learner: AdmCaseRow.fromJson(listRow()),
      type: 'Tablet',
      serial: 'SN-1',
      notes: 'Good',
    );
    expect(issued.message, 'Device issued');
    expect(api.writes.last.path, '/api/adm/devices/issue');

    final returned = await runCoordinatorReturnDevice(
      repository: repo,
      deviceId: 'device-1',
    );
    expect(returned.message, 'Device return recorded');
    expect(api.writes.last.path, '/api/adm/devices/device-1/return');
  });

  test('already-returned devices count as a completed return save', () async {
    final result = await runCoordinatorReturnDevice(
      repository: _AlreadyReturnedRepository(),
      deviceId: 'device-1',
    );
    expect(result.saved, 1);
    expect(result.failed, 0);
    expect(result.message, 'Device was already returned');
  });

  test('meeting saves reuse the existing book and reschedule endpoints', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);
    final detail = AdmCaseDetail.fromJson(caseJson());

    final booked = await runCoordinatorMeetingSave(
      repository: repo,
      request: CoordinatorMeetingSaveRequest(
        detail: detail,
        body: {'meetingDatetime': '2026-12-02T01:00:00.000Z', 'venue': 'school'},
      ),
    );
    expect(booked.saved, 1);
    expect(booked.message, 'Parent meeting booked');
    expect(api.writes.single.path, '/api/adm/profile-1/meetings');

    final moved = await runCoordinatorMeetingSave(
      repository: repo,
      request: CoordinatorMeetingSaveRequest(
        detail: detail,
        meetingId: 'meeting-1',
        body: {'meetingDatetime': '2026-12-03T01:00:00.000Z', 'venue': 'home'},
      ),
    );
    expect(moved.message, 'Meeting rescheduled');
    expect(api.writes.last.path, '/api/adm/meetings/meeting-1/reschedule');
  });

  testWidgets('the coordinator shell hosts the save pill', (tester) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/referrals',
        child: CoordinatorListPage(desk: 'referrals'),
      ),
    );
    expect(find.byType(SaveTaskHost), findsOneWidget);

    // A background booking shows up on the pill while it runs.
    final container = ProviderScope.containerOf(
      tester.element(find.byType(CoordinatorShell)),
    );
    container.read(saveTasksProvider).submit(
      title: 'Parent meeting · Mira Learner',
      subtitle: 'Dec 2, 2026 · In school',
      action: () async {
        await Future<void>.delayed(const Duration(milliseconds: 200));
        return const SaveTaskResult(saved: 1, message: 'Parent meeting booked');
      },
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(SaveTaskPanel), findsOneWidget);
    expect(find.text('Saving 1 change…'), findsOneWidget);

    // Let the task settle so no timer outlives the test.
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump();
    expect(find.textContaining('1 save'), findsWidgets);
  });

  testWidgets('no-show records outcome without inventing a home visit', (
    tester,
  ) async {
    final api = CoordinatorApi();
    final repo = CoordinatorRepository(api);
    final detail = AdmCaseDetail.fromJson(caseJson());
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => CoordinatorAuth(api)),
          coordinatorRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(
                    builder: (_) => CoordinatorMeetingForm(
                      detail: detail,
                      repository: repo,
                      meeting: AdmMeeting.fromJson(meetingJson()),
                      outcome: true,
                    ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await settle(tester);
    expect(
      tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value,
      isFalse,
    );
    await tester.ensureVisible(find.text('Record outcome'));
    await tester.tap(find.text('Record outcome'));
    await settle(tester);
    expect(api.writes.single.path, '/api/adm/meetings/meeting-1');
    expect((api.writes.single.data as Map)['attended'], false);
    expect(api.writes.any((r) => r.path.endsWith('/reschedule')), isFalse);
    await tester.pumpWidget(const SizedBox.shrink());
    api.dio.close();
  });

  for (final width in [360.0, 760.0, 1100.0]) {
    testWidgets('read-only monitoring fits $width and large text', (
      tester,
    ) async {
      final api = CoordinatorApi();
      await mount(
        tester,
        api,
        const CoordinatorMonitoringPage(caseId: 'profile-1'),
        width: width,
        scale: 1.6,
      );
      expect(find.text('Student Profile'), findsOneWidget);
      expect(find.text('1 / 2'), findsOneWidget);
      expect(find.text('SUBMITTED'), findsOneWidget);
      expect(find.text('In progress'), findsWidgets);
      expect(find.text('Save'), findsNothing);
      expect(api.writes, isEmpty);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('shell reuses the adviser chrome with five desk destinations', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/overview',
        child: CoordinatorOverviewPage(),
      ),
    );
    expect(find.byKey(const ValueKey('coordinator-nav-bar')), findsOneWidget);
    for (final destination in coordinatorDestinations) {
      expect(find.text(destination.label), findsWidgets);
    }
    // The desk follows the app appearance: dark when the app is dark.
    final shellTheme = Theme.of(
      tester.element(find.byType(Scaffold).first),
    );
    expect(shellTheme.brightness, Brightness.dark);
    expect(shellTheme.scaffoldBackgroundColor, const Color(0xFF050807));
    // Settings moved into the account panel, not the bottom bar.
    expect(find.text('Settings'), findsNothing);
    // The coordinator header shows the Zentra mark, not a menu button.
    expect(find.byTooltip('Menu'), findsNothing);
    expect(find.byKey(const ValueKey('coordinator-logo')), findsOneWidget);
    tester.state<ScaffoldState>(find.byType(Scaffold).first).openDrawer();
    await settle(tester);
    expect(find.text('ADM workspace'), findsOneWidget);
    expect(find.text('Settings'), findsNothing);
    expect(api.requests.any((r) => r.path.contains('/teacher/')), isFalse);
    expect(tester.takeException(), isNull);
  });

  testWidgets('coordinator shell follows the light appearance', (tester) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/overview',
        child: CoordinatorOverviewPage(),
      ),
      theme: zLightTheme(),
    );
    final shellTheme = Theme.of(
      tester.element(find.byType(Scaffold).first),
    );
    expect(shellTheme.brightness, Brightness.light);
    expect(shellTheme.scaffoldBackgroundColor, Colors.white);
    expect(tester.takeException(), isNull);
  });

  testWidgets('meeting record hides the shell header and bottom navigation', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/referrals/profile-1/meeting',
        child: CoordinatorMeetingPage(
          caseId: 'profile-1',
          meetingId: 'meeting-1',
        ),
      ),
    );
    expect(find.byKey(const ValueKey('coordinator-nav-bar')), findsNothing);
    expect(find.byKey(const ValueKey('coordinator-logo')), findsNothing);
    expect(find.text('Reschedule meeting'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('account panel hosts settings, appearance and logout', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/overview',
        child: CoordinatorOverviewPage(),
      ),
    );
    await tester.tap(find.byKey(const ValueKey('profile-avatar')));
    await settle(tester);
    expect(find.text('Profile'), findsOneWidget);
    expect(find.text('ADM Coordinator'), findsWidgets);
    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Appearance'), findsOneWidget);
    expect(find.text('Settings'), findsOneWidget);
    expect(find.text('Logout'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('account change clears coordinator cached data', (tester) async {
    final api = CoordinatorApi();
    await mount(
      tester,
      api,
      const CoordinatorShell(
        path: '/coordinator/overview',
        child: CoordinatorOverviewPage(),
      ),
    );
    final context = tester.element(find.byType(CoordinatorShell));
    final container = ProviderScope.containerOf(context);
    (container.read(authProvider.notifier) as CoordinatorAuth).change(
      'subject_teacher',
    );
    await settle(tester);
    expect(find.textContaining('Welcome'), findsNothing);
    expect(find.text('ADM coordinator access required.'), findsOneWidget);
  });

  testWidgets('production router opens coordinator without a selected term', (
    tester,
  ) async {
    final api = CoordinatorApi();
    await tester.runAsync(() => Hive.box(AppConfig.termScopeBox).clear());
    await tester.runAsync(
      () => Hive.box(AppConfig.portalBox).put('role', 'adm_coordinator'),
    );
    // Keep accessToken injectable while exercising the real route tree.
    final tokenApi = _RestoredCoordinatorApi();
    final container = ProviderContainer(
      overrides: [
        apiClientProvider.overrideWithValue(tokenApi),
        authProvider.overrideWith((_) => CoordinatorAuth(tokenApi)),
      ],
    );
    final router = container.read(routerProvider);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await settle(tester);
    expect(
      router.routeInformationProvider.value.uri.path,
      '/coordinator/overview',
    );
    expect(tokenApi.requests.any((r) => r.path.contains('/teacher/')), isFalse);
    await tester.pumpWidget(const SizedBox.shrink());
    container.dispose();
    tokenApi.dio.close();
    api.dio.close();
    await tester.runAsync(() => Hive.box(AppConfig.portalBox).clear());
  });

  testWidgets('a failed refresh keeps the saved record on screen', (
    tester,
  ) async {
    final saved = const AsyncData<List<String>>(['profile-1', 'profile-2']);
    final failed = AsyncError<List<String>>(
      ApiException('NETWORK', 'offline'),
      StackTrace.empty,
    ).copyWithPrevious(saved);
    await tester.pumpWidget(
      MaterialApp(
        theme: zWorkspaceTheme(),
        home: Scaffold(
          body: AdmAsync<List<String>>(
            value: failed,
            retry: () {},
            builder: (rows) => Text(rows.join(',')),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('profile-1,profile-2'), findsOneWidget);
    expect(find.text('Saved data · couldn’t refresh'), findsOneWidget);
  });

  testWidgets('a never-saved record says so instead of failing generically', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: zWorkspaceTheme(),
        home: Scaffold(
          body: AdmAsync<List<String>>(
            value: AsyncError<List<String>>(
              ApiException('NETWORK', 'offline'),
              StackTrace.empty,
            ),
            retry: () {},
            builder: (rows) => Text(rows.join(',')),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.text(offlineUnsavedMessage), findsOneWidget);
  });

  testWidgets('a document viewer is never wrapped in a column', (tester) async {
    // The PDF page is a Positioned.fill stack: a wrapper would give it an
    // unbounded height and the viewer would paint a blank white page.
    await tester.pumpWidget(
      MaterialApp(
        theme: zWorkspaceTheme(),
        home: Scaffold(
          body: AdmAsync<int>(
            value: const AsyncData(1),
            fill: true,
            retry: () {},
            builder: (_) => const Stack(
              children: [
                Positioned.fill(
                  key: ValueKey('document-page'),
                  child: ColoredBox(color: Color(0xFFFFFFFF)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(tester.takeException(), isNull);
    final page = tester.getSize(find.byKey(const ValueKey('document-page')));
    expect(page.height, greaterThan(0));
    expect(page.height, lessThan(10000));
  });

  test('the files desk merges the sources it can read offline', () async {
    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);

    // Approvals is the one source that was not saved on this device.
    api.offlinePaths = const {'/api/adm/approvals'};
    final merged = await repo.cases((
      desk: 'certifications',
      page: 1,
      q: '',
      filter: '',
    ));
    expect(merged.rows, isNotEmpty);
    expect(
      api.requests.where((r) => r.path == '/api/adm/referrals/all').length,
      2,
    );

    // Nothing saved at all: the desk still fails instead of claiming "empty".
    final offline = CoordinatorApi()..offlineReads = true;
    addTearDown(offline.dio.close);
    final blocked = CoordinatorRepository(offline);
    addTearDown(blocked.dispose);
    await expectLater(
      blocked.cases((desk: 'certifications', page: 1, q: '', filter: '')),
      throwsA(isA<ApiException>()),
    );

    // A real server answer is never silently swallowed while online.
    final failing = CoordinatorApi()..failReads = true;
    addTearDown(failing.dio.close);
    final broken = CoordinatorRepository(failing);
    addTearDown(broken.dispose);
    await expectLater(
      broken.cases((desk: 'certifications', page: 1, q: '', filter: '')),
      throwsA(isA<ApiException>()),
    );
  });

  testWidgets('the 20s poll pauses once the device is known to be offline', (
    tester,
  ) async {
    ConnectivityStatus.online = false;
    addTearDown(() => ConnectivityStatus.online = null);
    final api = CoordinatorApi();
    await mount(tester, api, const Scaffold(body: CoordinatorOverviewPage()));
    int dashboardGets() =>
        api.requests.where((r) => r.path == '/api/adm/dashboard').length;
    final initial = dashboardGets();
    await tester.pump(const Duration(seconds: 60));
    await settle(tester);
    expect(dashboardGets(), initial);

    // Back online: the desk resumes its normal polling.
    ConnectivityStatus.online = true;
    await tester.pump(const Duration(seconds: 20));
    await settle(tester);
    expect(dashboardGets(), initial + 1);
  });

  test('generated forms open offline and still refresh online', () async {
    const docBox = 'zentra.test.coordinator.docs';
    await Hive.box(docBox).clear();
    final docs = DocumentCache(
      indexBox: Hive.box(docBox),
      portalBox: Hive.box(AppConfig.portalBox),
      directory: Directory('${temp.path}/docs'),
    );
    DocumentCache.install(docs);
    addTearDown(() {
      DocumentCache.install(null);
      ConnectivityStatus.online = null;
    });
    await Hive.box(AppConfig.portalBox).put('userId', 'coordinator-1');
    await Hive.box(AppConfig.portalBox).put('role', 'adm_coordinator');
    final saved = Uint8List.fromList('%PDF saved'.codeUnits);
    await docs.write('/api/anecdotal/record-1/pdf', saved);
    await docs.write('/api/referrals/ref-9/gcform03.pdf', saved);

    final api = CoordinatorApi();
    addTearDown(api.dio.close);
    final repo = CoordinatorRepository(api);
    addTearDown(repo.dispose);

    // Known offline: the saved GCForm-01 paints with no network request.
    ConnectivityStatus.online = false;
    expect(await repo.anecdotalPdf('record-1'), saved);
    expect(api.requests.any((r) => r.path.endsWith('/pdf')), isFalse);

    // A repeat open online serves the recent copy instead of waiting on a new
    // server render.
    ConnectivityStatus.online = true;
    expect(await repo.anecdotalPdf('record-1'), saved);
    expect(api.requests.any((r) => r.path.endsWith('/pdf')), isFalse);

    // A write (edit) marks saved copies stale: the next open re-renders.
    docs.markAllStale();
    expect(
      await repo.anecdotalPdf('record-1'),
      Uint8List.fromList('%PDF fresh'.codeUnits),
    );

    // An unknown state (no connectivity answer yet) still tries the server and
    // falls back to the saved form when the request never gets through.
    api.offlineReads = true;
    expect(await repo.gcForm03Pdf('ref-9'), saved);
  });
}

class _RestoredCoordinatorApi extends CoordinatorApi {
  @override
  Future<String?> accessToken() async => 'test-token';
}

class _DeferredRestoreApi extends CoordinatorApi {
  final token = Completer<String?>();
  @override
  Future<String?> accessToken() => token.future;
  @override
  Future<void> logout() async {}
}
