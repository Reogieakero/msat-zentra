import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/design/adviser_navigation.dart';
import 'package:zentra_mobile/features/portal/portal_views.dart';
import 'package:zentra_mobile/features/portal/portal_widgets.dart';
import 'package:zentra_mobile/features/student/module_submission.dart';
import 'package:zentra_mobile/features/student/student_portal_pages.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';

PortalModules fixture() => PortalModules.fromJson({
  'counts': {'all': 16, 'pending': 16},
  'page': 1, 'totalPages': 2,
  'data': [{
    'id': 'module', 'kind': 'adm',
    'moduleName': 'A long module title that should wrap on a narrow phone',
    'moduleUrl': 'https://example.com/module',
    'status': 'pending',
  }],
});

PortalModules admFixture() => PortalModules.fromJson({
  'counts': {'all': 1, 'submitted': 0, 'pending': 1, 'overdue': 0},
  'data': [{
    'id': 'module', 'kind': 'adm',
    'moduleName': 'Week 1 · English — Context Clues',
    'moduleUrl': 'https://example.com/module',
    'status': 'pending',
  }],
});

PortalModules submittedAdmFixture() => PortalModules.fromJson({
  'counts': {'all': 1, 'submitted': 1, 'pending': 0, 'overdue': 0},
  'data': [{
    'id': 'module', 'kind': 'adm',
    'moduleName': 'Week 1 · English — Context Clues',
    'moduleUrl': 'https://example.com/module',
    'status': 'submitted',
    'submitted': true,
    'submissionKind': 'link',
    'submissionUrl': 'https://example.com/answer',
    'submittedAt': '2026-10-02T00:00:00.000Z',
  }],
});

void main() {
  testWidgets('ADM modules desk opens the module record with its actions', (tester) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        portalTermIdProvider.overrideWith((ref) => null),
        portalTermsResultProvider.overrideWith(
          (ref) async => const PortalTermsResult(terms: []),
        ),
        studentModulesProvider.overrideWith((ref, kind) async => admFixture()),
      ],
      child: const MaterialApp(home: StudentModulesPage(kind: 'adm')),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Subjects'), findsNothing);
    expect(find.text('Posted modules'), findsNothing);
    expect(find.textContaining('All', findRichText: true), findsOneWidget);
    expect(find.textContaining('Submitted', findRichText: true), findsWidgets);
    expect(find.textContaining('Pending', findRichText: true), findsWidgets);
    expect(find.textContaining('Overdue', findRichText: true), findsWidgets);

    expect(find.byType(PortalModuleCard), findsOneWidget);
    expect(find.text('Week 1 · English — Context Clues'), findsOneWidget);
    expect(find.text('No answer yet'), findsOneWidget);
    // Actions live in the draggable record, not on the card.
    expect(find.text('Open module'), findsNothing);
    expect(find.text('Submit answer'), findsNothing);

    await tester.tap(find.byType(PortalModuleCard));
    await tester.pumpAndSettle();
    final container = ProviderScope.containerOf(
      tester.element(find.byType(StudentModulesPage)),
    );
    expect(container.read(portalNavigationHiddenProvider), isTrue);
    expect(find.text('ABOUT THIS MODULE'), findsOneWidget);
    expect(find.text('Answer on file'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Open module'),
      200,
      scrollable: find.descendant(
        of: find.byType(ModuleDetails),
        matching: find.byType(Scrollable),
      ),
    );
    expect(find.text('Open module'), findsOneWidget);
    expect(find.text('Submit answer'), findsOneWidget);
    await tester.tap(find.text('Submit answer'));
    await tester.pumpAndSettle();
    expect(find.byType(ModuleSubmissionSheet), findsOneWidget);
    // The record stays underneath the submission sheet, so the bar stays hidden.
    expect(container.read(portalNavigationHiddenProvider), isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('submitted ADM module shows its answer read-only without resubmit', (tester) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        portalTermIdProvider.overrideWith((ref) => null),
        portalTermsResultProvider.overrideWith(
          (ref) async => const PortalTermsResult(terms: []),
        ),
        studentModulesProvider.overrideWith((ref, kind) async => submittedAdmFixture()),
      ],
      child: const MaterialApp(home: StudentModulesPage(kind: 'adm')),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Answer on file'), findsOneWidget);
    await tester.tap(find.byType(PortalModuleCard));
    await tester.pumpAndSettle();
    final scrollable = find.descendant(
      of: find.byType(ModuleDetails),
      matching: find.byType(Scrollable),
    );
    await tester.scrollUntilVisible(
      find.text('Submitted link'),
      120,
      scrollable: scrollable,
    );
    expect(find.text('Submitted link'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Open module'),
      200,
      scrollable: scrollable,
    );
    expect(find.text('Open module'), findsOneWidget);
    expect(find.text('Submit answer'), findsNothing);
    expect(find.text('Update answer'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('parent module view is read-only and fits a narrow phone', (tester) async {
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(child: MaterialApp(home: Scaffold(
      body: PortalModulesBody(data: fixture()),
    ))));
    expect(find.text('Open module'), findsOneWidget);
    expect(find.text('Submit answer'), findsNothing);
    expect(find.text('1 / 2'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('student can open submission and must enter a valid answer link', (tester) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(child: MaterialApp(home: Scaffold(
      body: PortalModulesBody(data: fixture(), canSubmit: true),
    ))));
    await tester.tap(find.text('Submit answer'));
    await tester.pumpAndSettle();
    expect(find.byType(ModuleSubmissionSheet), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'invalid link');
    await tester.tap(find.widgetWithText(FilledButton, 'Submit answer'));
    await tester.pumpAndSettle();
    expect(find.text('Enter a valid http or https link.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
