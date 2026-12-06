import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/cache/cache_interceptor.dart';
import 'package:zentra_mobile/core/cache/query_cache.dart';
import 'package:zentra_mobile/core/config.dart';

const _storeBox = 'zentra.test.interceptor.query';

class FakeAdapter implements HttpClientAdapter {
  int calls = 0;
  Object? body = {'students': <Object>[]};
  int status = 200;
  Duration delay = Duration.zero;
  bool offline = false;
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls++;
    paths.add(options.path);
    if (delay > Duration.zero) {
      await Future<void>.delayed(delay);
    }
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

QueryCache makeCache() {
  final portal = Hive.box(AppConfig.portalBox);
  final term = Hive.box(AppConfig.termScopeBox);
  portal.put('userId', 'user-1');
  portal.put('role', 'adviser');
  term.put('schoolYearId', 'year-1');
  term.put('termId', 'term-1');
  return QueryCache(
    box: Hive.box(_storeBox),
    portalBox: portal,
    termBox: term,
    schema: 1,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late QueryCache cache;
  late ApiClient api;
  late FakeAdapter adapter;

  setUpAll(() async {
    await Hive.openBox(_storeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(_storeBox).clear();
    cache = makeCache();
    api = ApiClient();
    api.dio.interceptors.clear();
    api.dio.interceptors.add(CacheInterceptor(cache, api.dio));
    adapter = FakeAdapter();
    api.dio.httpClientAdapter = adapter;
  });

  tearDownAll(() async {
    await Hive.close();
  });

  test(
    'an ApiClient built after install carries the cache interceptor',
    () async {
      QueryCache.install(cache);
      addTearDown(() => QueryCache.install(null));
      final installed = ApiClient();
      expect(
        installed.dio.interceptors.whereType<CacheInterceptor>().length,
        1,
      );
      installed.dio.close();
    },
  );

  test('the adviser interventions board is cached on repeat reads', () async {
    final query = {'page': 1, 'pageSize': 16};
    await api.dio.get(
      '/api/teacher/advisory/interventions',
      queryParameters: query,
    );
    final cached = await api.dio.get(
      '/api/teacher/advisory/interventions',
      queryParameters: query,
    );
    expect(adapter.calls, 1);
    expect(cached.headers.value('x-zentra-cache'), 'hit');

    // A caller that explicitly needs the live server view still bypasses.
    await api.dio.get(
      '/api/teacher/advisory/interventions',
      queryParameters: query,
      options: Options(headers: {'x-zentra-fresh': '1'}),
    );
    expect(adapter.calls, 2);
  });

  test(
    'a response started before a write cannot repopulate the cache',
    () async {
      adapter.delay = const Duration(milliseconds: 500);
      final pending = api.dio.get('/api/teacher/advisory/students');
      await Future<void>.delayed(const Duration(milliseconds: 50));
      adapter.delay = Duration.zero;
      await api.dio.post('/api/anecdotal', data: {'title': 'x'});
      await pending;

      await api.dio.get('/api/teacher/advisory/students');
      expect(adapter.calls, 3, reason: 'the pre-write GET must not be cached');
    },
  );

  test('a repeated read is served from the cache without a request', () async {
    final first = await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 1);
    expect(first.data, {'students': <Object>[]});

    final second = await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 1, reason: 'second read must not hit the network');
    expect(second.headers.value('x-zentra-cache'), 'hit');
    expect(second.data, {'students': <Object>[]});
  });

  test('query parameters are part of the key', () async {
    await api.dio.get(
      '/api/teacher/advisory/students',
      queryParameters: {'q': 'a'},
    );
    await api.dio.get(
      '/api/teacher/advisory/students',
      queryParameters: {'q': 'b'},
    );
    expect(adapter.calls, 2);
    await api.dio.get(
      '/api/teacher/advisory/students',
      queryParameters: {'q': 'b'},
    );
    expect(adapter.calls, 2);
  });

  test('a successful write drops the read cache', () async {
    await api.dio.get('/api/teacher/advisory/students');
    await api.dio.post('/api/anecdotal', data: {'title': 'x'});
    await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 3);
  });

  test('a write keeps payloads readable when the network is gone', () async {
    await api.dio.get('/api/teacher/advisory/students');
    await api.dio.post('/api/anecdotal', data: {'title': 'x'});

    // Offline-first: the write revalidated the read, but did not delete it.
    adapter.offline = true;
    final offline = await api.dio.get('/api/teacher/advisory/students');
    expect(offline.data, {'students': <Object>[]});
    expect(offline.headers.value('x-zentra-cache'), isNotNull);
  });

  test('a notification receipt only drops the inbox', () async {
    await api.dio.get('/api/teacher/advisory/students');
    await api.dio.get('/api/notifications/');
    await api.dio.post('/api/notifications/read/abc');

    await api.dio.get('/api/notifications/');
    expect(adapter.calls, 4);

    await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 4, reason: 'students read stayed warm');
  });

  test('a dropped connection falls back to the last payload', () async {
    await api.dio.get('/api/teacher/advisory/students');
    cache.markResumed();
    adapter.offline = true;

    final offline = await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 2);
    expect(offline.data, {'students': <Object>[]});
    expect(offline.headers.value('x-zentra-cache'), 'stale');
    expect(adapter.paths.last, '/api/teacher/advisory/students');
  });

  test('a slow read paints stale and refreshes in the background', () async {
    await api.dio.get('/api/teacher/advisory/students');
    cache.markResumed();
    adapter.delay = const Duration(milliseconds: 700);
    adapter.body = {
      'students': ['fresh'],
    };

    final stale = await api.dio.get('/api/teacher/advisory/students');
    expect(stale.headers.value('x-zentra-cache'), 'stale');
    expect(stale.data, {'students': <Object>[]});

    await Future<void>.delayed(const Duration(milliseconds: 900));
    expect(adapter.calls, 2);
    final warmed = await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 2);
    expect(warmed.data, {
      'students': ['fresh'],
    });
  });

  test(
    'the always-fresh header bypasses the read but refreshes the store',
    () async {
      await api.dio.get('/api/teacher/advisory/interventions');
      final network = await api.dio.get(
        '/api/teacher/advisory/interventions',
        options: Options(headers: {'x-zentra-fresh': '1'}),
      );
      expect(adapter.calls, 2);
      expect(network.headers.value('x-zentra-cache'), isNull);

      final cached = await api.dio.get('/api/teacher/advisory/interventions');
      expect(adapter.calls, 2);
      expect(cached.headers.value('x-zentra-cache'), 'hit');
    },
  );

  test('unlisted endpoints and a missing identity are never cached', () async {
    await api.dio.get('/api/teacher/settings/photo');
    await api.dio.get('/api/teacher/settings/photo');
    expect(adapter.calls, 2);

    Hive.box(AppConfig.portalBox).delete('userId');
    await api.dio.get('/api/teacher/advisory/students');
    await api.dio.get('/api/teacher/advisory/students');
    expect(adapter.calls, 4);
  });
}
