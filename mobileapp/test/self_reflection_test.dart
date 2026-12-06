import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/design/screen_search.dart';
import 'package:zentra_mobile/design/theme.dart';
import 'package:zentra_mobile/features/adviser/self_reflections_data.dart';
import 'package:zentra_mobile/features/adviser/self_reflections_page.dart';
import 'package:zentra_mobile/features/portal/self_reflection_widgets.dart';
import 'package:zentra_mobile/features/student/student_self_reflection_page.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';

final term = PortalTerm(
  id: 'term-1',
  termNumber: 1,
  schoolYearId: 'sy-1',
  schoolYearName: '2026–2027',
);

final staffTerm = Term(
  id: 'term-1',
  schoolYearId: 'sy-1',
  schoolYearName: '2026–2027',
  termNumber: 1,
);

class TestTermNotifier extends TermNotifier {
  TestTermNotifier() {
    state = staffTerm;
  }

  @override
  Future<void> select(Term value) async {
    state = value;
  }
}

PortalSelfReflectionEntry entry({
  String id = 'entry-1',
  String kind = 'link',
  String? remarks,
  String? fileName,
}) => PortalSelfReflectionEntry(
  id: id,
  submissionKind: kind,
  submissionUrl: kind == 'link' ? 'https://docs.example/reflection' : null,
  fileUrl: kind == 'file' ? 'https://cdn.example/reflection.pdf' : null,
  fileName: fileName ?? (kind == 'file' ? 'reflection.pdf' : null),
  submittedAt: '2026-12-01T02:00:00Z',
  remarks: remarks,
);

PortalSelfReflectionFeed feed({
  bool canSubmit = true,
  List<PortalSelfReflectionEntry>? entries,
}) => PortalSelfReflectionFeed(
  term: term,
  canSubmit: canSubmit,
  reflections: entries ?? [entry(remarks: 'Week 1 reflection')],
);

AdvisorySelfReflectionLearner learner(
  String key, {
  required bool submitted,
  bool hasAccount = true,
  List<PortalSelfReflectionEntry> entries = const [],
}) => AdvisorySelfReflectionLearner({
  'key': key,
  'studentId': hasAccount ? key : null,
  'rosterId': hasAccount ? null : 'roster-$key',
  'name': key,
  'lrn': '123456789012',
  'hasAccount': hasAccount,
  'submitted': submitted,
  'count': entries.length,
  'latestSubmittedAt': entries.isEmpty ? null : entries.first.submittedAt,
  'reflections': [
    for (final item in entries)
      {
        'id': item.id,
        'submissionKind': item.submissionKind,
        'submissionUrl': item.submissionUrl,
        'fileUrl': item.fileUrl,
        'fileName': item.fileName,
        'submittedAt': item.submittedAt,
        'remarks': item.remarks,
      },
  ],
});

AdvisorySelfReflections board() => AdvisorySelfReflections(
  [
    learner('Maria Santos', submitted: true, entries: [entry()]),
    learner('Pedro Reyes', submitted: false, hasAccount: false),
  ],
  [
    {'id': 'sec-1', 'name': 'G7-A', 'gradeLevel': 'G7'},
  ],
  {'id': 'sec-1', 'name': 'G7-A', 'gradeLevel': 'G7'},
  {'learners': 2, 'submitted': 1, 'unsubmitted': 1},
);

Future<ScreenSearchController> mountStudent(
  WidgetTester tester, {
  required PortalSelfReflectionFeed data,
  double width = 390,
  double scale = 1,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 1000);
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final search = ScreenSearchController();
  addTearDown(search.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        portalTermIdProvider.overrideWith((ref) => null),
        portalTermsResultProvider.overrideWith(
          (ref) async =>
              PortalTermsResult(terms: [term], activeTermId: 'term-1'),
        ),
        studentSelfReflectionsProvider.overrideWith((ref) async => data),
      ],
      child: MaterialApp(
        theme: zWorkspaceTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: ScreenSearchScope(
          controller: search,
          child: const Scaffold(body: StudentSelfReflectionPage()),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return search;
}

Future<ScreenSearchController> mountAdviser(
  WidgetTester tester, {
  required AdvisorySelfReflections data,
  double width = 390,
  double scale = 1,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 1000);
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final search = ScreenSearchController();
  addTearDown(search.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        termProvider.overrideWith((ref) => TestTermNotifier()),
        advisorySelfReflectionsProvider.overrideWith(
          (ref, sectionId) async => data,
        ),
      ],
      child: MaterialApp(
        theme: zWorkspaceTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: ScreenSearchScope(
          controller: search,
          child: const Scaffold(body: SelfReflectionsPage()),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return search;
}

void main() {
  late Directory cache;
  setUpAll(() async {
    cache = await Directory.systemTemp.createTemp('zentra-self-reflection-');
    Hive.init(cache.path);
    await Hive.openBox(AppConfig.termScopeBox);
  });
  tearDownAll(() async {
    await Hive.close();
    await cache.delete(recursive: true);
  });

  testWidgets('learner sees entries, can add one, and can search them', (
    tester,
  ) async {
    final search = await mountStudent(tester, data: feed());

    expect(find.text('Self Reflection'), findsOneWidget);
    expect(find.text('1\nEntries'), findsOneWidget);
    expect(find.text('0\nFiles'), findsOneWidget);
    expect(find.text('1\nLinks'), findsOneWidget);
    expect(find.text('Week 1 reflection'), findsOneWidget);
    expect(find.text('Link'), findsOneWidget);
    expect(find.byTooltip('New reflection'), findsOneWidget);
    expect(find.byType(FloatingActionButton), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'New reflection'), findsNothing);

    search.setQuery('week 1');
    await tester.pumpAndSettle();
    expect(find.byType(SelfReflectionEntryTile), findsOneWidget);

    search.setQuery('nothing matches');
    await tester.pumpAndSettle();
    expect(find.text('No reflections match'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('empty placeholder relies on the floating add button', (
    tester,
  ) async {
    await mountStudent(tester, data: feed(entries: []));
    expect(find.text('No reflections yet'), findsOneWidget);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byTooltip('New reflection'), findsOneWidget);
  });

  testWidgets('historical term stays readable but cannot submit', (
    tester,
  ) async {
    await mountStudent(tester, data: feed(canSubmit: false));

    expect(find.textContaining('This term is closed'), findsOneWidget);
    expect(find.byTooltip('New reflection'), findsNothing);
    expect(find.byType(SelfReflectionEntryTile), findsOneWidget);
  });

  testWidgets('composer validates a reflection link', (tester) async {
    await mountStudent(tester, data: feed());
    await tester.tap(find.byTooltip('New reflection'));
    await tester.pumpAndSettle();

    expect(find.byType(SelfReflectionComposerSheet), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'invalid link');
    await tester.scrollUntilVisible(
      find.widgetWithText(FilledButton, 'Submit reflection'),
      200,
      scrollable: find
          .descendant(
            of: find.byType(SelfReflectionComposerSheet),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Submit reflection'));
    await tester.pumpAndSettle();
    expect(find.text('Enter a valid http or https link.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('composer accepts a document attachment', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: Scaffold(
            body: SelfReflectionComposerSheet(
              pickFile: () async => SelfReflectionPickedFile(
                name: 'reflection.pdf',
                bytes: [1, 2, 3],
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('File'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Choose file (PDF, Word, photo)'));
    await tester.pumpAndSettle();
    expect(find.text('reflection.pdf'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('adviser sees submitted and unsubmitted advisees', (
    tester,
  ) async {
    await mountAdviser(tester, data: board());

    expect(find.text('Self Reflection'), findsOneWidget);
    expect(find.text('1\nSubmitted'), findsOneWidget);
    expect(find.text('1\nNot submitted'), findsOneWidget);
    expect(find.text('2\nAdvisees'), findsOneWidget);
    expect(find.text('Maria Santos'), findsOneWidget);
    expect(find.text('Pedro Reyes'), findsOneWidget);
    expect(find.text('No account'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('learner desk fits a narrow phone with large text', (
    tester,
  ) async {
    await mountStudent(
      tester,
      data: feed(
        entries: [
          entry(remarks: 'A long reflection note that should wrap safely.'),
          entry(id: 'entry-2', kind: 'file', fileName: 'long-reflection.pdf'),
        ],
      ),
      width: 320,
      scale: 1.5,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('adviser desk fits a narrow phone with large text', (
    tester,
  ) async {
    await mountAdviser(tester, data: board(), width: 320, scale: 1.5);
    expect(tester.takeException(), isNull);
  });

  testWidgets('adviser search and learner record', (tester) async {
    final search = await mountAdviser(tester, data: board());

    search.setQuery('Pedro');
    await tester.pumpAndSettle();
    expect(find.text('Maria Santos'), findsNothing);
    expect(find.text('Pedro Reyes'), findsOneWidget);

    search.setQuery('');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Maria Santos'));
    await tester.pumpAndSettle();
    expect(find.byType(SelfReflectionLearnerSheet), findsOneWidget);
    expect(find.text('Open link'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
