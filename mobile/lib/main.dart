// Zentra mobile entry — Adviser + Subject Teacher app.
// Reuses the SAME Express + Prisma API as the Next.js web app.
// Run: flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000

import 'dart:async';
import 'dart:io';
import 'dart:ui' show PlatformDispatcher;

import 'package:device_preview/device_preview.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:path_provider/path_provider.dart';

import 'core/api_client.dart';
import 'core/auto_sync.dart';
import 'core/boot_failure.dart';
import 'core/cache/cache_warmup.dart';
import 'core/cache/document_cache.dart';
import 'core/cache/query_cache.dart';
import 'core/config.dart';
import 'core/notifications.dart' show notificationsProvider;
import 'core/push_service.dart';
import 'core/session.dart' show authProvider, termProvider;
import 'core/sync_outbox.dart';
import 'design/theme.dart';
import 'design/splash_screen.dart';
import 'design/theme_mode.dart'
    show openThemeSettingsBox, themeSettingsProvider;
import 'dev_preview/device_preview_config.dart';
import 'features/app_router.dart';
import 'services/portal_service.dart' show selectPortalChild;

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  _installErrorReporting();
  try {
    await _bootstrap();
  } catch (error, stack) {
    debugPrint('Zentra startup failed: $error\n$stack');
    runApp(
      ZentraBootFailure(
        error: error,
        onRetry: _retryBootstrap,
        onReset: _resetOfflineData,
      ),
    );
    return;
  }
  _runZentraApp();
}

/// On Linux the app is mounted inside the device emulator so the phone/tablet
/// layout and frame can be inspected without a physical device. On every other
/// target this builds the app directly.
void _runZentraApp() {
  runApp(
    DevicePreview(
      enabled: devicePreviewEnabled,
      builder: (_) => const ProviderScope(child: ZentraApp()),
    ),
  );
}

/// Opens every local store the app needs before the first frame. Kept separate
/// so the failure screen can retry it without restarting the process.
Future<void> _bootstrap() async {
  await Hive.initFlutter();
  await Hive.openBox(AppConfig.termScopeBox);
  await Hive.openBox(AppConfig.portalBox);
  await Hive.openBox(AppConfig.outboxBox);
  await _openDisposableBox(AppConfig.cacheBox);
  await Hive.openBox(AppConfig.bamaBox);
  await Hive.openBox(AppConfig.saveHistoryBox);
  await _openDisposableBox(AppConfig.queryCacheBox);
  await _openDisposableBox(AppConfig.documentCacheBox);
  await openThemeSettingsBox();
  // Read cache: installed before runApp so every ApiClient built later adds
  // the interceptor. A cold start can then paint the landing screen from disk.
  final readCache = QueryCache(
    box: Hive.box(AppConfig.queryCacheBox),
    portalBox: Hive.box(AppConfig.portalBox),
    termBox: Hive.box(AppConfig.termScopeBox),
    schema: AppConfig.queryCacheSchema,
  );
  if (AppConfig.queryCacheEnabled) {
    await readCache.pruneOnBoot();
    QueryCache.install(readCache);
    await _installDocumentCache();
  }
  // Must be registered before runApp; the OS may deliver a background frame
  // as soon as the process starts.
  FirebaseMessaging.onBackgroundMessage(zentraPushBackgroundHandler);
}

/// Opens a disposable cache/draft box, rebuilding it when a previous crash or
/// pre-fix long key left a frame Hive cannot decode. Sessions, queued writes
/// and anecdote chats are deliberately opened normally: they must never be
/// discarded silently.
Future<void> _openDisposableBox(String name) async {
  try {
    await Hive.openBox(name);
  } catch (error) {
    debugPrint('[zentra] rebuilding unreadable $name: $error');
    // Hive's own deleteBoxFromDisk also removes the lock file and throws when
    // it is already gone. Only the box file matters: the failed open left no
    // registered box, so dropping it makes the next open start clean.
    try {
      final docs = await getApplicationDocumentsDirectory();
      final file = File('${docs.path}${Platform.pathSeparator}$name.hive');
      if (await file.exists()) await file.delete();
    } catch (_) {
      // Fall back to Hive's delete path if the direct file delete failed.
      try {
        await Hive.deleteBoxFromDisk(name);
      } catch (_) {}
    }
    await Hive.openBox(name);
  }
}

Future<void> _retryBootstrap() async {
  try {
    await _bootstrap();
    _runZentraApp();
  } catch (error, stack) {
    debugPrint('Zentra retry failed: $error\n$stack');
    runApp(
      ZentraBootFailure(
        error: error,
        onRetry: _retryBootstrap,
        onReset: _resetOfflineData,
      ),
    );
  }
}

/// Last-resort repair for a corrupt read cache or PDF store. The session,
/// outbox and save history are deliberately kept: offline writes must not be
/// discarded just because a cached payload could not be opened.
Future<void> _resetOfflineData() async {
  for (final name in [
    AppConfig.queryCacheBox,
    AppConfig.documentCacheBox,
  ]) {
    try {
      if (Hive.isBoxOpen(name)) await Hive.box(name).close();
      await Hive.deleteBoxFromDisk(name);
    } catch (_) {
      // Hive may not have initialized; the retry below reports the next error.
    }
  }
  try {
    final support = await getApplicationSupportDirectory();
    final docs = Directory(
      '${support.path}${Platform.pathSeparator}zentra-docs',
    );
    if (await docs.exists()) await docs.delete(recursive: true);
  } catch (_) {
    // A missing/unreadable document directory is already an online-only state.
  }
  await _retryBootstrap();
}

/// Release crashes used to render as an invisible grey box (or, for errors
/// during boot, as a permanently white native splash). Log everything and make
/// on-screen failures readable.
void _installErrorReporting() {
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    debugPrint(
      '[zentra] ${details.exceptionAsString()}\n${details.stack ?? ''}',
    );
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    debugPrint('[zentra] uncaught: $error\n$stack');
    return true;
  };
  // Keep Flutter's red error screen in debug; release gets the readable panel.
  if (kReleaseMode) ErrorWidget.builder = releaseErrorPanel;
}

/// Opens the offline PDF store. A missing support directory or a filesystem
/// failure leaves documents online-only instead of blocking startup.
Future<void> _installDocumentCache() async {
  try {
    final support = await getApplicationSupportDirectory();
    final directory = Directory(
      '${support.path}${Platform.pathSeparator}zentra-docs',
    );
    final documents = DocumentCache(
      indexBox: Hive.box(AppConfig.documentCacheBox),
      portalBox: Hive.box(AppConfig.portalBox),
      directory: directory,
      schema: AppConfig.documentCacheSchema,
    );
    await documents.prune();
    DocumentCache.install(documents);
  } catch (_) {
    DocumentCache.install(null);
  }
}

class ZentraApp extends ConsumerStatefulWidget {
  const ZentraApp({super.key});

  @override
  ConsumerState<ZentraApp> createState() => _ZentraAppState();
}

class _ZentraAppState extends ConsumerState<ZentraApp>
    with WidgetsBindingObserver {
  Timer? _warmTimer;
  DateTime? _pausedAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _bootPush();
      _scheduleWarmup();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _warmTimer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _pausedAt = DateTime.now();
      return;
    }
    if (state != AppLifecycleState.resumed) return;
    final pausedAt = _pausedAt;
    _pausedAt = null;
    // A quick app switch should not throw away a screen that was just loaded.
    // After a real pause, every entry revalidates when it is next read.
    if (pausedAt == null ||
        DateTime.now().difference(pausedAt) > const Duration(seconds: 15)) {
      QueryCache.active?.markResumed();
      // The inbox is the one read that can change while the app is closed;
      // refresh the badge even when no push was delivered.
      ref.invalidate(notificationsProvider);
    }
    _scheduleWarmup();
  }

  /// Debounced so a login + term selection + lazy role restore only warms the
  /// final scope once.
  void _scheduleWarmup() {
    _warmTimer?.cancel();
    _warmTimer = Timer(const Duration(milliseconds: 900), () {
      if (mounted) unawaited(_warmCache());
    });
  }

  Future<void> _warmCache() async {
    final auth = ref.read(authProvider);
    if (!auth.loggedIn) return;
    final portal = auth.portal ?? 'staff';
    final term = portal == 'staff' ? ref.read(termProvider) : null;
    if (portal == 'staff' && auth.role != 'adm_coordinator' && term == null) {
      return;
    }
    final box = Hive.box(AppConfig.portalBox);
    await CacheWarmup.run(
      api: ref.read(apiClientProvider),
      userId: QueryCache.active?.userId,
      role: auth.role,
      portal: portal,
      termId: portal == 'staff' ? term?.id : box.get('termId')?.toString(),
      childId: box.get('childId')?.toString(),
    );
  }

  /// Boots FCM after the router exists, then replays a tap that cold-started
  /// the app (deep link into the exact screen the notification points at).
  Future<void> _bootPush() async {
    void applyLearner(String? learnerId) {
      if (learnerId == null) return;
      final storedPortal = Hive.isBoxOpen(AppConfig.portalBox)
          ? Hive.box(AppConfig.portalBox).get('portal') as String?
          : null;
      final portal = ref.read(authProvider).portal ?? storedPortal;
      if (portal == 'parent') selectPortalChild(ref, learnerId);
    }

    PushService.instance.attach(
      api: ref.read(apiClientProvider),
      navigate: (route) {
        if (!mounted) return;
        applyLearner(PushService.instance.takePendingLearnerId());
        ref.read(routerProvider).go(route);
      },
      onNotification: (_) {
        // The push payload invalidated the read cache; drop the mounted inbox
        // query too so the unread badge updates without waiting for a refetch.
        if (!mounted) return;
        ref.invalidate(notificationsProvider);
      },
    );
    await PushService.instance.start();
    final initial = await PushService.instance.takeInitialRoute();
    if (initial != null && mounted) {
      applyLearner(PushService.instance.takePendingLearnerId());
      ref.read(routerProvider).go(initial);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Signing in (or restoring a session) registers this device for pushes.
    ref.listen(authProvider, (previous, next) {
      if (next.loggedIn && next.role != null) {
        PushService.instance.register();
      }
      if (next.loggedIn) _scheduleWarmup();
    });
    ref.listen(termProvider, (previous, next) {
      if (next != null) _scheduleWarmup();
    });
    final router = ref.watch(routerProvider);
    final mode = ref.watch(themeSettingsProvider.select((s) => s.mode));
    final pending = Hive.box(AppConfig.outboxBox).listenable();
    return ValueListenableBuilder(
      valueListenable: pending,
      builder: (context, _, _) => MaterialApp.router(
        title: 'Zentra',
        debugShowCheckedModeBanner: false,
        // device_preview asserts this even though current Flutter ignores the
        // flag and always inherits the simulated MediaQuery.
        // ignore: deprecated_member_use
        useInheritedMediaQuery: true,
        // Follow the emulator's chosen device locale/theme. Both calls are
        // inert when the Linux-only preview is disabled.
        locale: DevicePreview.locale(context),
        // Web palette in both modes; the dark desk keeps the teacher shell
        // canvas (#050807) the web uses behind every staff board.
        theme: zLightTheme(),
        darkTheme: zDarkTheme(deskCanvas: true),
        themeMode: mode,
        routerConfig: router,
        builder: (context, child) {
          // The notice must live inside the app frame (and inside device
          // preview), otherwise it is positioned against the window and
          // spills past the screen edges, over the bottom navigation.
          final app = DevicePreview.appBuilder(
            context,
            child ?? const SizedBox.shrink(),
          );
          // Facebook-style opening: the mark settles in while the first frame
          // is built underneath, then dissolves into the app. AutoSync drains
          // queued offline work as soon as the connection returns.
          return SplashGate(child: AutoSync(child: app));
        },
      ),
    );
  }
}

// Sync banner host — call Outbox.flush() on reconnect from a connectivity
// listener in Phase 5 (connectivity_plus). Kept here so Phase 0 compiles.
Future<int> flushPending(WidgetRef ref) => ref.read(outboxProvider).flush();
