import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/features/home/overview_components.dart';
import 'package:zentra_mobile/features/portal/portal_attention.dart';
import 'package:zentra_mobile/features/student/student_attention_page.dart';
import 'package:zentra_mobile/features/student/student_portal_pages.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';

PortalTerm termFixture() => PortalTerm.fromJson({
  'id': 'term-1',
  'termNumber': 2,
  'schoolYearId': 'sy-1',
  'schoolYearName': 'SY 2026-2027',
});

PortalHome attentionHome({bool withReferral = true}) => PortalHome.fromJson({
  'learner': {
    'studentId': 'student-1',
    'name': 'Maria Santos',
    'lrn': '136130990001',
    'gradeLevel': 'Grade 7',
    'sectionName': 'Rizal',
  },
  'term': {
    'id': 'term-1',
    'termNumber': 2,
    'schoolYearId': 'sy-1',
    'schoolYearName': 'SY 2026-2027',
  },
  'todaySlots': [],
  'attendance': {
    'rate': 0.7,
    'present': 7,
    'absent': 3,
    'late': 0,
    'excused': 0,
    'total': 10,
    'hasMarks': true,
    'isRisk': true,
  },
  'grades': [
    {
      'id': 'g1',
      'subjectId': 'sub-1',
      'subjectName': 'Mathematics',
      'subjectCode': 'MATH7',
      'lockStatus': 'unlocked',
      'isFinal': false,
    },
  ],
  'moduleCounts': {'all': 1, 'submitted': 0, 'pending': 0, 'overdue': 1},
  'upcomingSessions': [],
  'referrals': [
    if (withReferral)
      {
        'id': 'ref-1',
        'type': 'guidance',
        'typeLabel': 'Guidance referral',
        'category': 'behavioral',
        'categoryLabel': 'Behavioral concern',
        'status': 'in_progress',
        'currentDesk': 'Guidance Counselor',
        'referredAt': '2026-12-02T02:32:00.000Z',
        'bookedSession': {
          'kind': 'counseling',
          'sessionType': 'parent_conference',
          'scheduledAt': '2026-12-05T06:00:00.000Z',
          'venue': 'Guidance Office',
        },
      },
  ],
});

Widget wrapStudentHome(PortalHome home, {required Widget child}) =>
    ProviderScope(
      overrides: [
        portalTermIdProvider.overrideWith((ref) => null),
        portalTermsResultProvider.overrideWith(
          (ref) async =>
              PortalTermsResult(terms: [termFixture()], activeTermId: 'term-1'),
        ),
        studentHomeProvider.overrideWith((ref) async => home),
        studentRiskLevelProvider.overrideWith((ref, studentId) async => null),
      ],
      child: MaterialApp(home: child),
    );

void main() {
  test(
    'attention items put referrals first and keep the existing summaries',
    () {
      final home = attentionHome();
      final items = buildPortalAttentionItems(home, portal: 'student');

      expect(items, hasLength(4));
      expect(items.first.kind, PortalAttentionKind.referral);
      expect(items.first.title, 'Guidance referral');
      expect(items.first.subtitle, 'Submitted Dec 2, 2026');
      expect(
        items.first.details.join(' '),
        contains('Current desk: Guidance Counselor'),
      );
      expect(
        items.first.details.join(' '),
        contains('Session: Parent conference'),
      );
      expect(items.first.details.join(' '), contains('Guidance Office'));
      expect(items[1].kind, PortalAttentionKind.modules);
      expect(items[2].kind, PortalAttentionKind.attendance);
      expect(items[3].kind, PortalAttentionKind.grades);
    },
  );

  testWidgets('overview previews three attention rows and offers See all', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrapStudentHome(attentionHome(), child: const StudentOverviewPage()),
    );
    await tester.pumpAndSettle();

    expect(find.text('Guidance referral'), findsOneWidget);
    expect(find.text('Submitted Dec 2, 2026'), findsOneWidget);
    expect(find.textContaining('Handled by'), findsNothing);
    expect(find.textContaining('Session: Parent conference'), findsNothing);
    expect(find.text('Needs attention'), findsOneWidget);
    expect(find.text('See all'), findsOneWidget);
    expect(find.byType(OverviewAttentionRow), findsNWidgets(3));
    expect(find.text('1 grade in progress'), findsNothing);
    // The board no longer prints the total item count beside the title.
    expect(find.text('4'), findsNothing);
    // The status belongs to the full desk and referral record, not the
    // Overview preview.
    expect(find.text('In progress'), findsNothing);
  });

  testWidgets('the full attention desk lists every item and opens a referral', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrapStudentHome(attentionHome(), child: const StudentAttentionPage()),
    );
    await tester.pumpAndSettle();

    expect(find.text('Guidance referral'), findsOneWidget);
    expect(find.text('1 overdue module'), findsOneWidget);
    expect(find.text('Attendance below 80%'), findsOneWidget);
    expect(find.text('1 grade in progress'), findsOneWidget);
    expect(find.text('In progress'), findsOneWidget);
    expect(
      find.text('Current desk: Guidance Counselor'),
      findsOneWidget,
    );

    await tester.tap(
      find.byKey(const ValueKey('student-attention-referral-ref-1')),
    );
    await tester.pumpAndSettle();

    expect(find.text('BOOKED SESSION'), findsOneWidget);
    expect(find.text('In progress'), findsWidgets);
    expect(find.textContaining('Parent conference'), findsWidgets);
    expect(find.textContaining('Guidance Office'), findsWidgets);
    expect(find.textContaining('Guidance Counselor'), findsWidgets);
  });
}
