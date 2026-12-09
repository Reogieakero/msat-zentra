// Zentra mobile — transient success notice.
//
// A one-line stadium pill that floats just above the bottom tab bar, the same
// lane the save-task panel uses, and removes itself a second after it lands.
// It is for writes that finish inline (weights, quick confirmations) where the
// Drive-style save history would be more chrome than the action deserves.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/save_tasks.dart';

const _green = Color(0xFF1E8E3E);
const _red = Color(0xFFD93025);

/// Waits for a submitted [SaveTask] to settle and acknowledges it the same way
/// everywhere: green when the server took the write, red when it rejected it.
/// Queued work stays silent — the amber queued banner explains it and auto-sync
/// reports back with [`showSuccessPill`] once the queue drains.
Future<void> showSaveTaskPill(
  BuildContext context,
  SaveTask? task, {
  String success = 'Saved',
}) async {
  if (task == null) return;
  await task.finished;
  if (!context.mounted) return;
  if (task.status == SaveTaskStatus.failed) {
    showErrorPill(context, task.error ?? 'The changes could not be saved.');
  } else if (task.queued == 0 && task.saved > 0) {
    showSuccessPill(context, success);
  }
}

/// Shows [message] above the bottom navigation, then fades it out.
///
/// The pill stays fully visible for [visible] (1s by default) after its 100ms
/// fade in, then fades out over 150ms before the overlay entry is removed.
/// Call it after a save acknowledgement, not on the tap.
void showSuccessPill(
  BuildContext context,
  String message, {
  Duration visible = const Duration(seconds: 1),
}) => _showPill(
  context,
  message,
  icon: LucideIcons.check,
  tone: _green,
  visible: visible,
);

/// The same pill in a failure tone, for an optimistic write that the server
/// later rejected after the editor already closed.
void showErrorPill(
  BuildContext context,
  String message, {
  Duration visible = const Duration(seconds: 2),
}) => _showPill(
  context,
  message,
  icon: LucideIcons.circleAlert,
  tone: _red,
  visible: visible,
);

void _showPill(
  BuildContext context,
  String message, {
  required IconData icon,
  required Color tone,
  required Duration visible,
}) {
  final media = MediaQuery.of(context);
  final overlay = Overlay.of(context, rootOverlay: true);
  late final OverlayEntry entry;
  entry = OverlayEntry(
    builder: (context) => _SuccessPillHost(
      message: message,
      icon: icon,
      tone: tone,
      bottom:
          media.viewPadding.bottom.clamp(12.0, double.infinity) +
          60 +
          8 +
          media.viewInsets.bottom,
      visible: visible,
      onDone: () {
        if (entry.mounted) entry.remove();
      },
    ),
  );
  overlay.insert(entry);
}

class _SuccessPillHost extends StatefulWidget {
  const _SuccessPillHost({
    required this.message,
    required this.icon,
    required this.tone,
    required this.bottom,
    required this.visible,
    required this.onDone,
  });

  final String message;
  final IconData icon;
  final Color tone;
  final double bottom;
  final Duration visible;
  final VoidCallback onDone;

  @override
  State<_SuccessPillHost> createState() => _SuccessPillHostState();
}

class _SuccessPillHostState extends State<_SuccessPillHost>
    with SingleTickerProviderStateMixin {
  static const _fadeIn = Duration(milliseconds: 100);
  static const _fadeOut = Duration(milliseconds: 150);

  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: _fadeIn,
    reverseDuration: _fadeOut,
  );
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _controller.forward();
    _timer = Timer(widget.visible, () async {
      if (!mounted) return;
      await _controller.reverse();
      if (mounted) widget.onDone();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final curve = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeOut,
      reverseCurve: Curves.easeIn,
    );
    final pill = Material(
      key: const ValueKey('success-pill'),
      color: colors.surface,
      elevation: 3,
      shadowColor: Colors.black.withValues(alpha: 0.16),
      shape: StadiumBorder(side: BorderSide(color: colors.outlineVariant)),
      clipBehavior: Clip.antiAlias,
      child: Container(
        height: 42,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 24,
              height: 24,
              decoration: BoxDecoration(
                color: widget.tone.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: Icon(widget.icon, size: 15, color: widget.tone),
            ),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                widget.message,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.2,
                  color: colors.onSurface,
                ),
              ),
            ),
          ],
        ),
      ),
    );
    return Positioned(
      left: 16,
      right: 16,
      bottom: widget.bottom,
      child: IgnorePointer(
        child: Align(
          alignment: Alignment.bottomCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Semantics(
              liveRegion: true,
              label: widget.message,
              child: reduceMotion
                  ? pill
                  : AnimatedBuilder(
                      animation: curve,
                      builder: (context, child) => Opacity(
                        opacity: curve.value,
                        child: Transform.translate(
                          offset: Offset(0, 12 * (1 - curve.value)),
                          child: child,
                        ),
                      ),
                      child: pill,
                    ),
            ),
          ),
        ),
      ),
    );
  }
}
