// Zentra mobile — automatic outbox sync.
//
// Queued attendance, scores and offline assessment creates are only useful if
// they drain by themselves. This listens for a restored connection, app resume,
// sign-in and term changes, wakes within seconds of a write landing in the
// outbox, and also retries every minute while work is pending. There is no
// manual sync action. It never runs while offline or signed out; the server
// still revalidates every operation.

import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';

import 'config.dart';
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
  Timer? _soon;
  StreamSubscription<List<ConnectivityResult>>? _subscription;
  StreamSubscription<BoxEvent>? _outboxWatch;
  DateTime? _lastAttempt;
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
    // A queued write — a save whose online attempt hit a 5xx, or offline work —
    // drains itself as soon as the device has internet. There is no manual
    // "Sync now": the outbox and save queue both wake this listener.
    if (Hive.isBoxOpen(AppConfig.outboxBox)) {
      _outboxWatch = Hive.box(
        AppConfig.outboxBox,
      ).watch().listen((_) => _scheduleSoon());
    }
    _timer = Timer.periodic(const Duration(seconds: 60), (_) => _maybeSync());
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeSync());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _soon?.cancel();
    _subscription?.cancel();
    _outboxWatch?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _maybeSync();
  }

  /// Debounced nudge after work lands in the queue. A tight retry loop is
  /// pointless (the FIFO stops at the first failure), so keep at least
  /// [_retryFloor] between automatic attempts.
  static const _retryFloor = Duration(seconds: 12);

  void _scheduleSoon() {
    if (!mounted) return;
    _soon?.cancel();
    var delay = const Duration(seconds: 3);
    final last = _lastAttempt;
    if (last != null) {
      final since = DateTime.now().difference(last);
      if (since < _retryFloor) delay = _retryFloor - since;
    }
    _soon = Timer(delay, _maybeSync);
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
    _lastAttempt = DateTime.now();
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
    // A save that had to queue (offline, or a transient 5xx while online)
    // retries on its own — the gradebook never shows a manual sync action.
    ref.listen(saveTasksProvider.select((tasks) => tasks.queuedCount), (
      _,
      next,
    ) {
      if (next > 0) _scheduleSoon();
    });
    return widget.child;
  }
}
