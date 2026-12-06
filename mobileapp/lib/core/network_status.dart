// Zentra mobile — one triage point for "can the app reach the API, and how
// fast?".
//
// `Connectivity().checkConnectivity()` only says whether an interface exists
// (Wi-Fi joined, mobile data on). Captive portals, dead campus Wi-Fi and a
// sleeping API all report "connected" while every request hangs. So each poll
// also probes `GET /health`: a transport failure means offline, a reachable but
// slow answer means slow, a quick answer means online.
//
// The probe alone is not enough to catch the moment a user kills their data:
// Android keeps the Wi-Fi interface "up" for a while, and the poll may be up to
// 12s away. So the real API client reports here too (`NetworkSignal`): the first
// request that fails at the transport level flips the status to offline at
// once, and the first successful response flips it back through a re-check.
//
// The gate that shows the offline screen (`shared/offline_gate.dart`) watches
// this provider; the compact `OfflineNotice` pill and `AutoSync` keep working
// unchanged.

import 'dart:async';
import 'dart:io' show SocketException;

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'config.dart';

enum NetworkStatus { online, slow, offline }

/// Reachability reports from the real API client.
///
/// `ApiClient` emits a failure for every request that dies on the wire and a
/// reachable report for every answer that comes back. The status notifier folds
/// them in immediately, so the offline screen appears on the failing tap instead
/// of on the next 12s poll. Both are broadcast and carry no payload; a report
/// with no listener (signed out, no gate mounted) is a no-op.
abstract final class NetworkSignal {
  static final _failures = StreamController<void>.broadcast();
  static final _reachable = StreamController<void>.broadcast();

  static Stream<void> get failures => _failures.stream;
  static Stream<void> get reachable => _reachable.stream;

  /// The device could not reach the API at all (no socket, DNS, refused).
  static void reportFailure() {
    if (!_failures.isClosed) _failures.add(null);
  }

  /// The API answered. Folding this in re-checks a degraded status once.
  static void reportReachable() {
    if (!_reachable.isClosed) _reachable.add(null);
  }
}

/// Classifies a failed request. `null` means "the API answered", which is
/// never an offline signal (4xx/5xx are the server's business).
NetworkStatus? networkStatusForDioError(DioException error) {
  if (error.response != null) return null;
  final socket = error.error is SocketException;
  return switch (error.type) {
    DioExceptionType.connectionError => NetworkStatus.offline,
    DioExceptionType.connectionTimeout ||
    DioExceptionType.sendTimeout ||
    DioExceptionType.receiveTimeout => NetworkStatus.slow,
    DioExceptionType.unknown when socket => NetworkStatus.offline,
    _ => null,
  };
}

/// Polls every 12s (4s while degraded) plus immediately on a connectivity
/// change, an app resume and a reported transport failure. Auto-dispose keeps
/// the timer silent when no screen is listening.
final networkStatusProvider =
    StateNotifierProvider.autoDispose<NetworkStatusNotifier, NetworkStatus>(
      (ref) => NetworkStatusNotifier(),
    );

/// True while the teacher dismissed the full-screen offline screen ("Continue
/// with saved data"). The shell's offline bottom bar clears it to bring that
/// screen back; the gate clears it again on reconnect so a later outage shows
/// the screen by itself.
final offlineDeskDismissedProvider = StateProvider<bool>((ref) => false);

class NetworkStatusNotifier extends StateNotifier<NetworkStatus> {
  NetworkStatusNotifier({
    Duration? interval,
    Duration? degradedInterval,
    Duration? slowAfter,
    Duration probeTimeout = const Duration(seconds: 4),
    Dio? probe,
    bool startProbing = true,
  }) : _intervalOverride = interval,
       _degradedIntervalOverride = degradedInterval,
       _slowAfterOverride = slowAfter,
       _probe =
           probe ??
           Dio(
             BaseOptions(
               baseUrl: AppConfig.apiBaseUrl,
               connectTimeout: probeTimeout,
               receiveTimeout: probeTimeout,
               // Any HTTP answer proves the API is reachable; only a transport
               // failure means offline.
               validateStatus: (_) => true,
               headers: const {'Accept': 'application/json'},
             ),
           ),
       super(NetworkStatus.online) {
    _signals = [
      NetworkSignal.failures.listen((_) => _onFailure()),
      NetworkSignal.reachable.listen((_) => _onReachable()),
    ];
    _lifecycle = AppLifecycleListener(onResume: _check);
    // Tests and previews drive the state themselves; production always probes.
    if (startProbing) _start();
  }

  // Nullable overrides with getter defaults rather than non-nullable fields: an
  // instance that was alive before a hot reload keeps the fields a reload adds
  // as null, and a non-nullable `Duration` getter would then throw mid-poll.
  final Duration? _intervalOverride;
  final Duration? _degradedIntervalOverride;
  final Duration? _slowAfterOverride;
  final Dio _probe;

  Duration get _interval =>
      _intervalOverride ?? const Duration(seconds: 12);
  Duration get _degradedInterval =>
      _degradedIntervalOverride ?? const Duration(seconds: 4);
  Duration get _slowAfter =>
      _slowAfterOverride ?? const Duration(milliseconds: 1500);

  Timer? _timer;
  StreamSubscription<List<ConnectivityResult>>? _changes;
  List<StreamSubscription<void>> _signals = const [];
  AppLifecycleListener? _lifecycle;
  bool _checking = false;
  bool _disposed = false;

  void _start() {
    try {
      _changes = Connectivity().onConnectivityChanged.listen((results) {
        if (results.contains(ConnectivityResult.none)) {
          _onFailure();
        } else {
          _check();
        }
      });
    } catch (_) {
      // A platform without the stream still gets the timer.
    }
    _check();
  }

  /// Manual re-check, used when the gate is shown.
  Future<void> refresh() => _check();

  void _onFailure() {
    _set(NetworkStatus.offline);
    // Retry soon: the gate should clear a few seconds after data comes back.
    _schedule(_degradedInterval);
  }

  void _onReachable() {
    // Only a degraded state needs the network again; while online a report per
    // response would turn into a probe per response.
    if (state != NetworkStatus.online) _check();
  }

  Future<void> _check() async {
    if (_checking || _disposed) return;
    _checking = true;
    try {
      var online = true;
      try {
        final results = await Connectivity().checkConnectivity();
        online = !results.contains(ConnectivityResult.none);
      } catch (_) {
        online = true; // No plugin answer: let the probe decide.
      }
      if (!online) {
        _set(NetworkStatus.offline);
        return;
      }
      final stopwatch = Stopwatch()..start();
      try {
        await _probe.get<dynamic>('/health');
        stopwatch.stop();
        _set(
          stopwatch.elapsed > _slowAfter
              ? NetworkStatus.slow
              : NetworkStatus.online,
        );
      } on DioException catch (error) {
        stopwatch.stop();
        // A timeout means the server is reachable but too slow to use; a
        // refused/unreachable socket is a real offline state. An HTTP error is
        // still a reachable API, so it counts as online. Android reports "no
        // internet" as a generic `unknown` wrapped around a SocketException,
        // so the underlying error decides too.
        _set(networkStatusForDioError(error) ?? NetworkStatus.online);
      } catch (_) {
        // Any non-Dio failure is a probe problem, not proof of an outage:
        // keep the last known state so the gate cannot flap on a plugin error.
      }
    } finally {
      _checking = false;
      if (!_disposed) {
        _schedule(
          state == NetworkStatus.online ? _interval : _degradedInterval,
        );
      }
    }
  }

  void _schedule(Duration delay) {
    _timer?.cancel();
    if (_disposed) return;
    _timer = Timer(delay, _check);
  }

  void _set(NetworkStatus next) {
    if (_disposed || state == next) return;
    state = next;
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    _changes?.cancel();
    _lifecycle?.dispose();
    for (final signal in _signals) {
      signal.cancel();
    }
    super.dispose();
  }
}
