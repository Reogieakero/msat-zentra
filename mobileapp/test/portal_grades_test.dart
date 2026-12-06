import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/features/portal/portal_widgets.dart';
import 'package:zentra_mobile/shared/models.dart';

PortalGrade grade({
  String id = 'grade-1',
  String subject = 'Mathematics',
  bool isFinal = false,
  double? computedAverage,
  double? transmutedGrade,
  String? remarks,
}) => PortalGrade(
  id: id,
  subjectId: 'subject-$id',
  subjectName: subject,
  subjectCode: 'MATH7',
  teacherName: 'Ms. Cruz',
  computedAverage: computedAverage,
  transmutedGrade: transmutedGrade,
  remarks: remarks,
  lockStatus: isFinal ? 'locked' : 'unlocked',
  isFinal: isFinal,
);

Widget host(Widget child) => MaterialApp(home: Scaffold(body: child));

void main() {
  testWidgets('grade card puts the computed grade top-right and Term 2 below', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(PortalGradeCard(grade: grade(computedAverage: 88.5), termNumber: 2)),
    );

    expect(find.text('88.5'), findsOneWidget);
    expect(find.text('Term 2'), findsOneWidget);
    expect(find.byTooltip('Computed average'), findsOneWidget);
    expect(find.text('In progress'), findsNothing);
  });

  testWidgets('an unlocked subject shows the preview grade top-right', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(
        PortalGradeCard(
          grade: grade(computedAverage: 88.5, transmutedGrade: 92),
          termNumber: 2,
        ),
      ),
    );

    expect(find.text('92'), findsOneWidget);
    expect(find.text('Term 2'), findsOneWidget);
    expect(find.text('88.5'), findsNothing);
    expect(find.byTooltip('Grade (not final)'), findsOneWidget);
  });

  testWidgets('a locked final shows the official grade top-right', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(
        PortalGradeCard(
          grade: grade(
            isFinal: true,
            computedAverage: 88.5,
            transmutedGrade: 92,
            remarks: 'Passed',
          ),
          termNumber: 2,
        ),
      ),
    );

    expect(find.text('92'), findsOneWidget);
    expect(find.text('Term 2'), findsOneWidget);
    expect(find.text('88.5'), findsNothing);
    expect(find.text('Passed'), findsNothing);
    expect(find.byTooltip('Final grade'), findsOneWidget);
  });

  testWidgets('a failed final still reads only its grade', (tester) async {
    await tester.pumpWidget(
      host(
        PortalGradeCard(
          grade: grade(isFinal: true, transmutedGrade: 68, remarks: 'Failed'),
          termNumber: 2,
        ),
      ),
    );

    expect(find.text('68'), findsOneWidget);
    expect(find.text('Term 2'), findsOneWidget);
    expect(find.text('Failed'), findsNothing);
  });

  testWidgets('with no grades yet the card keeps the in-progress state', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(PortalGradeCard(grade: grade(), termNumber: 2)),
    );

    expect(find.text('In progress'), findsOneWidget);
    expect(find.text('Term 2'), findsOneWidget);
    expect(find.text('—'), findsNothing);
  });

  testWidgets('summary uses preview grades while no final is locked', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(
        PortalGradeSummaryCard(
          grades: [
            grade(id: 'a', computedAverage: 88.5),
            grade(id: 'b', subject: 'Science', computedAverage: 74.5),
          ],
        ),
      ),
    );

    expect(find.text('Average so far'), findsOneWidget);
    expect(
      find.text('2 of 2 subjects graded · finals not yet locked'),
      findsOneWidget,
    );
    expect(find.text('81.5'), findsOneWidget);
    expect(find.text('Graded'), findsOneWidget);
  });

  testWidgets('summary stays on official finals once one is locked', (
    tester,
  ) async {
    await tester.pumpWidget(
      host(
        PortalGradeSummaryCard(
          grades: [
            grade(
              id: 'a',
              isFinal: true,
              computedAverage: 88.5,
              transmutedGrade: 92,
            ),
            grade(id: 'b', subject: 'Science', computedAverage: 74.5),
          ],
        ),
      ),
    );

    expect(find.text('Term average'), findsOneWidget);
    expect(find.text('1 of 2 subjects finalized'), findsOneWidget);
    expect(find.text('Final'), findsOneWidget);
  });
}
