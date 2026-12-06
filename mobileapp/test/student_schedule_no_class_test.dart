import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:zentra_mobile/features/student/student_portal_pages.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';

const _config = {
  'startTime': '07:30',
  'periodMins': 60,
  'lunch': {'afterPeriod': 4, 'mins': 90},
  'morningRecess': {'enabled': false, 'afterPeriod': 2, 'mins': 15},
  'afternoonRecess': {'enabled': false, 'afterPeriod': 6, 'mins': 15},
};

void main() {
  testWidgets('a declared no-class day replaces the class list with its reason', (
    tester,
  ) async {
    final now = DateTime.now().toUtc().add(const Duration(hours: 8));
    final today = DateTime.utc(now.year, now.month, now.day);
    final dateKey = DateFormat('yyyy-MM-dd').format(today);
    final term = PortalTerm(
      id: 'term-1',
      termNumber: 2,
      schoolYearId: 'year-1',
      schoolYearName: '2026–2027',
      startDate: today.subtract(const Duration(days: 30)).toIso8601String(),
      endDate: today.add(const Duration(days: 30)).toIso8601String(),
    );
    final schedule = PortalSchedule(
      term: term,
      sectionId: 'section-1',
      sectionName: 'G7-A',
      config: Map<String, dynamic>.from(_config),
      slots: [
        PortalScheduleSlot(
          id: 'slot-1',
          day: today.weekday,
          period: 0,
          status: 'APPROVED',
          subjectId: 'math',
          subjectName: 'Mathematics',
          subjectCode: 'MATH7',
        ),
      ],
      noClassDays: [
        PortalNoClassDay(
          date: dateKey,
          scope: 'whole_day',
          reason: 'Typhoon signal no. 2',
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          portalScopeProvider.overrideWith((ref) => AsyncValue.data(term)),
          studentMeProvider.overrideWith(
            (ref) async => PortalLearner(
              studentId: 'student-1',
              name: 'Juan Dela Cruz',
              lrn: '136130990001',
              gradeLevel: 'G7',
              sectionName: 'G7-A',
            ),
          ),
          studentScheduleProvider.overrideWith((ref) async => schedule),
        ],
        child: const MaterialApp(home: StudentSchedulePage()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('portal-no-class')), findsOneWidget);
    expect(find.text('No class'), findsOneWidget);
    expect(find.text('Typhoon signal no. 2'), findsOneWidget);
    expect(find.text('Mathematics'), findsNothing);
  });
}
