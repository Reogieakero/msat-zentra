// Zentra mobile — Dio read-cache interceptor.
//
// Sits first in the interceptor chain so a cache hit never waits on the
// secure-storage token read. Reads are served from memory/disk; stale reads
// race a short grace timer so a normal connection still paints live data,
// while a slow one shows the cached screen instead of a spinner. Successful
// writes mark the current user's reads stale (never delete them, so an offline
// teacher keeps her data; read receipts only touch the inbox), and a network
// failure falls back to the last good payload.

import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';

import 'cache_policy.dart';
import 'document_cache.dart';
import 'query_cache.dart';

class CacheInterceptor extends Interceptor {
  CacheInterceptor(this.cache, this.dio);

  final QueryCache cache;
  final Dio dio;

  static const bypassKey = 'zentraCacheBypass';
  static const _key = 'zentraCacheKey';
  static const _epoch = 'zentraCacheEpoch';

  final _refreshing = <String, Future<CacheEntry?>>{};

  @override
  void onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final policy = _storePolicy(options);
    if (policy == null) {
      handler.next(options);
      return;
    }
    if (options.cancelToken?.isCancelled == true) {
      handler.next(options);
      return;
    }
    final key = cache.keyFor(options);
    if (key == null) {
      // No authenticated identity in this process yet (cold start before the
      // session is restored). Never cache under an unknown account.
      handler.next(options);
      return;
    }
    options.extra[_key] = key;
    options.extra[_epoch] = cache.epoch;

    if (_readBypassed(options)) {
      handler.next(options);
      return;
    }

    final entry = cache.read(key, policy);
    if (entry == null) {
      cache.noteMiss();
      handler.next(options);
      return;
    }

    if (cache.isFresh(entry, policy)) {
      final response = _response(options, entry, 'hit');
      if (response != null) {
        cache.noteHit(stale: false);
        handler.resolve(response);
        return;
      }
      cache.remove(key);
    }

    final stale = _response(options, entry, 'stale');
    if (stale == null) {
      cache.remove(key);
      handler.next(options);
      return;
    }

    switch (policy.mode) {
      case CacheMode.blocking:
        // Wait for the network; onError may still fall back to the entry.
        handler.next(options);
        return;
      case CacheMode.stale:
        unawaited(_refresh(options, key, policy));
        handler.resolve(stale);
        return;
      case CacheMode.grace:
        final refresh = _refresh(options, key, policy);
        final winner = await Future.any<CacheEntry?>([
          refresh,
          Future<CacheEntry?>.delayed(policy.grace, () => null),
        ]);
        // The screen may have been disposed (and its request cancelled) while
        // the grace timer was running. Dio has already completed the future;
        // resolving again would throw.
        if (options.cancelToken?.isCancelled == true) return;
        if (winner != null) {
          final fresh = _response(options, winner, 'hit');
          if (fresh != null) {
            cache.noteHit(stale: false);
            handler.resolve(fresh);
            return;
          }
        }
        cache.noteHit(stale: true);
        handler.resolve(stale);
        return;
    }
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    final options = response.requestOptions;
    if (options.extra[bypassKey] == true) {
      handler.next(response);
      return;
    }

    final status = response.statusCode ?? 0;
    final method = options.method.toUpperCase();
    if (method != 'GET') {
      if (status >= 200 && status < 300) _afterWrite(options.path);
      handler.next(response);
      return;
    }

    final policy = _storePolicy(options);
    final key = options.extra[_key] as String?;
    if (policy != null && key != null && status >= 200 && status < 300) {
      cache.write(
        key,
        options.path,
        response.data,
        policy,
        expectedEpoch: options.extra[_epoch] as int?,
      );
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final options = err.requestOptions;
    if (options.extra[bypassKey] == true ||
        err.type == DioExceptionType.cancel) {
      handler.next(err);
      return;
    }
    final key = options.extra[_key] as String?;
    final policy = _storePolicy(options);
    if (key == null || policy == null || !_offlineLike(err)) {
      handler.next(err);
      return;
    }
    // A dropped connection must not blank a screen that already has data.
    // Never mask authentication/validation answers (401/403/404/409/422).
    final entry = cache.read(key, policy);
    final response = entry == null
        ? null
        : _response(options, entry, 'offline');
    if (response == null) {
      handler.next(err);
      return;
    }
    cache.noteHit(stale: true);
    handler.resolve(response);
  }

  void _afterWrite(String path) {
    if (isHousekeepingWrite(path)) {
      if (path.startsWith('/api/notifications/read')) {
        cache.invalidatePath(notificationPathPrefix);
      }
      return;
    }
    // Offline-first: a write must never throw away the reads a teacher needs
    // while offline (Overview, Class, Gradebook, Attendance). Marking them
    // stale still forces every online refetch to hit the server, and the
    // epoch bump keeps a pre-write response from repopulating the store.
    cache.markAllStale();
    // A saved PDF may be built from what just changed: re-render it next time
    // instead of serving the copy from before the write (offline keeps it).
    DocumentCache.active?.markAllStale();
  }

  bool _readBypassed(RequestOptions options) {
    if (options.extra[bypassKey] == true) return true;
    if (options.extra['cache'] == 'reload' ||
        options.extra['cache'] == 'no-store') {
      return true;
    }
    if (options.extra['outboxScope'] == true ||
        options.extra['saveOwner'] != null) {
      return true;
    }
    return options.headers['x-zentra-fresh'] == '1';
  }

  CachePolicy? _storePolicy(RequestOptions options) {
    if (options.method.toUpperCase() != 'GET') return null;
    if (options.extra[bypassKey] == true) return null;
    if (options.extra['cache'] == 'no-store') return null;
    if (options.extra['outboxScope'] == true) return null;
    if (options.extra['saveOwner'] != null) return null;
    if (options.responseType == ResponseType.bytes ||
        options.responseType == ResponseType.stream) {
      return null;
    }
    return cachePolicyForGet(options.path.split('?').first);
  }

  Future<CacheEntry?> _refresh(
    RequestOptions options,
    String key,
    CachePolicy policy,
  ) {
    final pending = _refreshing[key];
    if (pending != null) return pending;
    final future = _doRefresh(
      options,
      key,
      policy,
    ).whenComplete(() => _refreshing.remove(key));
    _refreshing[key] = future;
    return future;
  }

  Future<CacheEntry?> _doRefresh(
    RequestOptions options,
    String key,
    CachePolicy policy,
  ) async {
    try {
      final copy = options.copyWith(
        cancelToken: CancelToken(),
        extra: {...options.extra, bypassKey: true},
      );
      final response = await dio.fetch<dynamic>(copy);
      final status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) return null;
      return cache.write(
        key,
        options.path,
        response.data,
        policy,
        expectedEpoch: options.extra[_epoch] as int?,
      );
    } catch (_) {
      return null;
    }
  }

  bool _offlineLike(DioException err) {
    final status = err.response?.statusCode;
    if (status != null) return status >= 500;
    switch (err.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
      case DioExceptionType.badCertificate:
      case DioExceptionType.transformTimeout:
      case DioExceptionType.unknown:
        return true;
      case DioExceptionType.badResponse:
      case DioExceptionType.cancel:
        return false;
    }
  }

  Response<dynamic>? _response(
    RequestOptions options,
    CacheEntry entry,
    String state,
  ) {
    final Object? data;
    try {
      data = jsonDecode(entry.body);
    } catch (_) {
      return null;
    }
    return Response<dynamic>(
      requestOptions: options,
      statusCode: 200,
      data: data,
      headers: Headers.fromMap({
        Headers.contentTypeHeader: ['application/json'],
        'x-zentra-cache': [state],
      }),
    );
  }
}
