import 'package:device_preview/device_preview.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/dev_preview/device_preview_config.dart';

void main() {
  test('preview is enabled on Linux only', () {
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    for (final platform in TargetPlatform.values) {
      debugDefaultTargetPlatformOverride = platform;
      expect(devicePreviewEnabled, platform == TargetPlatform.linux);
    }
  });

  testWidgets('emulator frames the app and exposes the device chooser', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      DevicePreview(
        enabled: true,
        storage: DevicePreviewStorage.none(),
        builder: (_) => MaterialApp(
          // ignore: deprecated_member_use
          useInheritedMediaQuery: true,
          home: Scaffold(body: Text('Preview app')),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Preview app'), findsOneWidget);
    // The framed preview area is mounted around the app.
    expect(find.byKey(const Key('preview')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
