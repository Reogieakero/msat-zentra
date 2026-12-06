import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/features/student/student_portal_pages.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';

PortalTerm termFixture() => PortalTerm.fromJson({
  'id': 'term-1',
  'termNumber': 1,
  'schoolYearId': 'sy-1',
  'schoolYearName': 'SY 2026-2027',
});

PortalHome homeFixture() => PortalHome.fromJson({
  'learner': {
    'studentId': 'student-1',
    'name': 'Maria Santos',
    'lrn': '136130990001',
    'gradeLevel': 'Grade 7',
    'sectionName': 'Rizal',
  },
  'term': {
    'id': 'term-1',
    'termNumber': 1,
    'schoolYearId': 'sy-1',
    'schoolYearName': 'SY 2026-2027',
  },
  'todaySlots': [],
  'attendance': {
    'rate': 0.9,
    'present': 9,
    'absent': 1,
    'late': 0,
    'excused': 0,
    'total': 10,
    'hasMarks': true,
  },
  'grades': [],
  'average': 88.0,
  'moduleCounts': {'all': 0, 'submitted': 0, 'pending': 0, 'overdue': 0},
  'upcomingSessions': [],
});

Widget overview({
  required String riskLevel,
  String activeTermId = 'term-1',
}) => ProviderScope(
  overrides: [
    portalTermIdProvider.overrideWith((ref) => null),
    portalTermsResultProvider.overrideWith(
      (ref) async =>
          PortalTermsResult(terms: [termFixture()], activeTermId: activeTermId),
    ),
    studentHomeProvider.overrideWith((ref) async => homeFixture()),
    studentRiskLevelProvider.overrideWith((ref, studentId) async => riskLevel),
  ],
  child: const MaterialApp(home: StudentOverviewPage()),
);

void main() {
  testWidgets('overview shows the learner risk level from the risk engine', (
    tester,
  ) async {
    await tester.pumpWidget(overview(riskLevel: 'High'));
    await tester.pumpAndSettle();

    expect(find.text('Risk level'), findsOneWidget);
    expect(find.text('High'), findsOneWidget);
    expect(
      find.text(
        'You need extra support right now. Your adviser or guidance counselor can help.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('risk banner follows the reported level tone', (tester) async {
    await tester.pumpWidget(overview(riskLevel: 'Moderate'));
    await tester.pumpAndSettle();

    expect(find.text('Risk level'), findsOneWidget);
    expect(find.text('Moderate'), findsOneWidget);
    expect(
      find.textContaining('Some risk factors are flagged'),
      findsOneWidget,
    );
  });

  testWidgets('risk banner is hidden while a previous term is browsed', (
    tester,
  ) async {
    await tester.pumpWidget(
      overview(riskLevel: 'High', activeTermId: 'term-2'),
    );
    await tester.pumpAndSettle();

    expect(find.text('Risk level'), findsNothing);
    expect(find.text('High'), findsNothing);
  });
}
