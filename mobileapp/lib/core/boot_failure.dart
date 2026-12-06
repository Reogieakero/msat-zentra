// Zentra mobile — startup/server-rendering safety nets.
//
// Flutter release builds replace a failed widget with an invisible grey box,
// and an exception thrown while `main()` is still opening Hive boxes leaves the
// native splash on screen forever. Both look like an "all white" app with no
// way to recover, so this file renders a readable panel instead and offers the
// two recoveries that matter: retry the boot, or drop the local read cache.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const _canvas = Color(0xFFF6F8FB);
const _ink = Color(0xFF242B42);
const _muted = Color(0xFF5B6478);
const _line = Color(0xFFE5E8F0);
const _blue = Color(0xFF1A73E8);

/// Full-screen fallback shown when `main()` could not finish booting.
class ZentraBootFailure extends StatelessWidget {
  const ZentraBootFailure({
    super.key,
    required this.error,
    required this.onRetry,
    required this.onReset,
  });

  final Object error;
  final Future<void> Function() onRetry;
  final Future<void> Function() onReset;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Zentra',
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: _canvas,
        colorScheme: ColorScheme.fromSeed(seedColor: _blue),
        fontFamily: 'Inter',
      ),
      home: Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(22),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 460),
                child: Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: _line),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.error_outline,
                        color: Color(0xFFD93025),
                        size: 34,
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'Zentra couldn’t start',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          color: _ink,
                        ),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Your saved offline data is still on this device. Try again, or reset the local cache if the app keeps stopping here.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13, color: _muted),
                      ),
                      const SizedBox(height: 14),
                      Container(
                        constraints: const BoxConstraints(maxHeight: 180),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: _canvas,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: _line),
                        ),
                        child: SingleChildScrollView(
                          child: SelectableText(
                            '$error',
                            style: const TextStyle(
                              fontSize: 11,
                              height: 1.4,
                              color: _muted,
                              fontFamily: 'monospace',
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: onRetry,
                        style: FilledButton.styleFrom(
                          backgroundColor: _ink,
                          minimumSize: const Size.fromHeight(46),
                        ),
                        child: const Text('Try again'),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton(
                        onPressed: onReset,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(46),
                          foregroundColor: _ink,
                          side: const BorderSide(color: _line),
                        ),
                        child: const Text('Reset offline data & retry'),
                      ),
                      const SizedBox(height: 4),
                      TextButton(
                        onPressed: () => Clipboard.setData(
                          ClipboardData(text: '$error'),
                        ),
                        child: const Text('Copy details'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// `ErrorWidget.builder`: a failed screen in a release build normally becomes an
/// invisible grey rectangle. Render the failure instead so a blank app can be
/// reported (and reproduced) instead of looking like an empty page.
Widget releaseErrorPanel(FlutterErrorDetails details) {
  final message = details.exceptionAsString();
  final text = message.length > 900
      ? '${message.substring(0, 900)}…'
      : message;
  return Directionality(
    textDirection: TextDirection.ltr,
    child: ColoredBox(
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Center(
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.error_outline,
                  color: Color(0xFFD93025),
                  size: 28,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Something went wrong on this screen',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: _ink,
                  ),
                ),
                const SizedBox(height: 6),
                SelectableText(
                  text,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 11,
                    height: 1.35,
                    color: _muted,
                    fontFamily: 'monospace',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
