import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/core/connectivity.dart';
import 'package:zentra_mobile/shared/offline_notice.dart';

Widget _host({required bool online}) => ProviderScope(
  overrides: [connectivityCheckProvider.overrideWithValue(() async => online)],
  child: const MaterialApp(home: Scaffold(body: OfflineNotice())),
);

void main() {
  testWidgets('shows the banner only with no usable connection', (
    tester,
  ) async {
    await tester.pumpWidget(_host(online: false));
    await tester.pump();
    expect(find.text('No internet · showing saved data'), findsOneWidget);

    // Dispose the periodic poll instead of leaving a timer at test end.
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('stays hidden while connected', (tester) async {
    await tester.pumpWidget(_host(online: true));
    await tester.pump();
    expect(find.text('No internet · showing saved data'), findsNothing);

    await tester.pumpWidget(const SizedBox());
  });
}
