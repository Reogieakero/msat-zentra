import 'package:flutter/foundation.dart';

/// The emulator is a Linux desktop development affordance. A phone already
/// shows the real screen, so the preview stays inert there, and release builds
/// never ship the toolbar. Opt out with `--dart-define=DEVICE_PREVIEW=false`.
bool get devicePreviewEnabled =>
    !kReleaseMode &&
    !kIsWeb &&
    defaultTargetPlatform == TargetPlatform.linux &&
    const bool.fromEnvironment('DEVICE_PREVIEW', defaultValue: true);
