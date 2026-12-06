// Zentra mobile — the one offline indicator.
//
// Shown as a floating pill under the staff/coordinator shell header (or above
// the floating bottom navigation on headerless record pages) while the device
// has no usable connection. It is display-only; screens keep rendering their
// last cached payload and writes keep queuing through the outbox.
//
// This stays on the cheap connectivity check (no HTTP probe) so it can render
// instantly and in widget tests. The full-screen gate in `offline_gate.dart`
// performs the deeper reachability/latency probe.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/connectivity.dart';

class OfflineNotice extends ConsumerStatefulWidget {
  const OfflineNotice({super.key});

  @override
  ConsumerState<OfflineNotice> createState() => _OfflineNoticeState();
}

class _OfflineNoticeState extends ConsumerState<OfflineNotice>
    with WidgetsBindingObserver {
  bool _offline = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _check();
    // A slow poll (plus the resume check) is how a reconnected device clears
    // the banner. Cancelled in dispose so widget tests end with no timer.
    _timer = Timer.periodic(const Duration(seconds: 10), (_) => _check());
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  Future<void> _check() async {
    final online = await ref.read(connectivityCheckProvider)();
    if (!mounted) return;
    final offline = !online;
    if (offline != _offline) setState(() => _offline = offline);
  }

  @override
  Widget build(BuildContext context) {
    if (!_offline) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Container(
      key: const ValueKey('offline-notice'),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: theme.colorScheme.inverseSurface,
        borderRadius: BorderRadius.circular(999),
        boxShadow: const [
          BoxShadow(
            color: Color(0x1F000000),
            blurRadius: 10,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.cloud_off_outlined,
            size: 14,
            color: theme.colorScheme.onInverseSurface,
          ),
          const SizedBox(width: 6),
          Text(
            'No internet · showing saved data',
            style: theme.textTheme.labelSmall?.copyWith(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: theme.colorScheme.onInverseSurface,
            ),
          ),
        ],
      ),
    );
  }
}
