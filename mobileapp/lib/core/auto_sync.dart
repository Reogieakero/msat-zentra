// Zentra mobile — automatic outbox sync.
//
// Queued attendance, scores and offline assessment creates are only useful if
// they drain by themselves. This listens for a restored connection, app resume,
// sign-in and term changes, and also retries every minute while work is
// pending. It never runs while offline or signed out; the server still
// revalidates every operation.

import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'connectivity.dart';
import 'save_tasks.dart';
import 'session.dart';
import 'sync_outbox.dart';

class AutoSync extends ConsumerStatefulWidget {
  const AutoSync({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<AutoSync> createState() => _AutoSyncState();
}

class _AutoSyncState extends ConsumerState<AutoSync>
    with WidgetsBindingObserver {
  Timer? _timer;
  StreamSubscription<List<ConnectivityResult>>? _subscription;
  bool _running = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    try {
      _subscription = Connectivity().onConnectivityChanged.listen((results) {
        if (!results.contains(ConnectivityResult.none)) _maybeSync();
      });
    } catch (_) {
      // A platform without the stream still gets the timer and resume checks.
    }
    _timer = Timer.periodic(const Duration(seconds: 60), (_) => _maybeSync());
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeSync());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _subscription?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _maybeSync();
  }

  Future<void> _maybeSync() async {
    if (_running || !mounted) return;
    if (!ref.read(authProvider).loggedIn) return;
    final tasks = ref.read(saveTasksProvider);
    final outbox = ref.read(outboxProvider);
    if (outbox.pendingCount == 0 && tasks.queuedCount == 0) return;
    final online = await ref.read(connectivityCheckProvider)();
    if (!mounted || !online) return;
    _running = true;
    try {
      await tasks.syncPending();
    } finally {
      _running = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    // Sign-in and a term change are good moments to drain anything left from
    // a previous session for this account.
    ref.listen(authProvider.select((state) => state.loggedIn), (_, next) {
      if (next) _maybeSync();
    });
    ref.listen(termProvider.select((term) => term?.id), (_, next) {
      if (next != null) _maybeSync();
    });
    return widget.child;
  }
}
