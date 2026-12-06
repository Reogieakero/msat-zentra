import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:zentra_mobile/features/portal/portal_term_select_page.dart';
import 'package:zentra_mobile/services/portal_service.dart';
import 'package:zentra_mobile/shared/models.dart';
import 'package:zentra_mobile/shared/widgets.dart' show ZCloseButton;

void main() {
  testWidgets('portal term picker closes with the circled X', (tester) async {
    final router = GoRouter(
      initialLocation: '/student/overview',
      routes: [
        GoRoute(
          path: '/student/overview',
          builder: (context, _) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () => context.push('/portal/term'),
                child: const Text('Open term'),
              ),
            ),
          ),
        ),
        GoRoute(
          path: '/portal/term',
          builder: (_, _) => const PortalTermSelectPage(),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          portalTermIdProvider.overrideWith((ref) => null),
          portalTermsResultProvider.overrideWith(
            (ref) async => PortalTermsResult(
              terms: [
                PortalTerm(
                  id: 't1',
                  termNumber: 1,
                  schoolYearId: 'y1',
                  schoolYearName: 'SY 2026-2027',
                ),
              ],
              activeTermId: 't1',
            ),
          ),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open term'));
    await tester.pumpAndSettle();
    expect(find.text('Select term'), findsOneWidget);
    expect(find.byType(ZCloseButton), findsOneWidget);
    await tester.tap(find.byType(ZCloseButton));
    await tester.pumpAndSettle();
    expect(find.text('Open term'), findsOneWidget);
    expect(find.text('Select term'), findsNothing);
  });
}
