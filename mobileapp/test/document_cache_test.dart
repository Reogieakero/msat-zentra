import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/cache/document_cache.dart';
import 'package:zentra_mobile/core/config.dart';

const _indexBox = 'zentra.test.documents';

Uint8List bytesOf(String value) => Uint8List.fromList(value.codeUnits);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory temp;
  late Directory directory;

  setUpAll(() async {
    temp = await Directory.systemTemp.createTemp('zentra-documents-');
    Hive.init(temp.path);
    await Hive.openBox(_indexBox);
    await Hive.openBox(AppConfig.portalBox);
  });

  setUp(() async {
    await Hive.box(_indexBox).clear();
    await Hive.box(AppConfig.portalBox).clear();
    Hive.box(AppConfig.portalBox).put('userId', 'user-1');
    Hive.box(AppConfig.portalBox).put('role', 'adm_coordinator');
    directory = Directory('${temp.path}/docs');
    if (await directory.exists()) await directory.delete(recursive: true);
  });

  tearDownAll(() async {
    await Hive.close();
    await temp.delete(recursive: true);
  });

  DocumentCache makeCache({
    int maxEntries = 40,
    int maxBytes = 40 * 1024 * 1024,
    int maxEntryBytes = 16 * 1024 * 1024,
    Duration maxStale = const Duration(days: 30),
  }) => DocumentCache(
    indexBox: Hive.box(_indexBox),
    portalBox: Hive.box(AppConfig.portalBox),
    directory: directory,
    maxEntries: maxEntries,
    maxBytes: maxBytes,
    maxEntryBytes: maxEntryBytes,
    maxStale: maxStale,
  );

  test(
    'a fetched form reads back byte-for-byte from the offline store',
    () async {
      final cache = makeCache();
      const path = '/api/anecdotal/record-1/pdf';
      final payload = bytesOf('%PDF-1.4 coordinator form');

      expect(await cache.read(path), isNull);
      await cache.write(path, payload);
      expect(await cache.read(path), payload);

      // The payload is a real file, not an index blob.
      final files = await directory.list().toList();
      expect(files, hasLength(1));
      expect((files.single as File).readAsBytesSync(), payload);
    },
  );

  test('another account can never read a saved document', () async {
    final cache = makeCache();
    const path = '/api/referrals/ref-1/gcform03.pdf';
    await cache.write(path, bytesOf('%PDF other'));
    expect(await cache.read(path), isNotNull);

    Hive.box(AppConfig.portalBox).put('userId', 'user-2');
    expect(await cache.read(path), isNull);

    // Purge on hand-off removes the previous account's copy.
    Hive.box(AppConfig.portalBox).put('userId', 'user-1');
    await cache.purgeCurrentUser();
    expect(await cache.read(path), isNull);
    expect(await directory.list().toList(), isEmpty);
  });

  test('stale and oversized documents are not served', () async {
    final stale = makeCache(maxStale: const Duration(milliseconds: -1));
    const path = '/api/anecdotal/record-2/pdf';
    await stale.write(path, bytesOf('%PDF stale'));
    expect(await stale.read(path), isNull);

    final capped = makeCache(maxEntryBytes: 4);
    await capped.write(path, bytesOf('%PDF too large'));
    expect(await capped.read(path), isNull);
  });

  test('a recent copy is served without waiting; a write marks it stale', () async {
    final cache = makeCache();
    const path = '/api/referrals/ref-1/gcform03.pdf';
    await cache.write(path, bytesOf('%PDF v1'));

    // A plain repeat open inside the freshness window.
    expect(
      await cache.read(path, maxAge: const Duration(minutes: 2)),
      bytesOf('%PDF v1'),
    );

    // A write marks saved copies stale for the online path only.
    cache.markAllStale();
    expect(await cache.read(path, maxAge: const Duration(minutes: 2)), isNull);
    expect(await cache.read(path), bytesOf('%PDF v1'));

    // An old copy also misses the freshness window without being deleted.
    final old = makeCache();
    await old.write('/api/anecdotal/old/pdf', bytesOf('%PDF old'));
    await Future<void>.delayed(const Duration(milliseconds: 5));
    expect(
      await old.read(
        '/api/anecdotal/old/pdf',
        maxAge: const Duration(milliseconds: 1),
      ),
      isNull,
    );
    expect(await old.read('/api/anecdotal/old/pdf'), bytesOf('%PDF old'));
  });

  test('the oldest document is evicted when the store is full', () async {
    final cache = makeCache(maxEntries: 2);
    await cache.write('/api/anecdotal/a/pdf', bytesOf('%PDF a'));
    await Future<void>.delayed(const Duration(milliseconds: 5));
    await cache.write('/api/anecdotal/b/pdf', bytesOf('%PDF b'));
    await Future<void>.delayed(const Duration(milliseconds: 5));
    await cache.write('/api/anecdotal/c/pdf', bytesOf('%PDF c'));

    expect(await cache.read('/api/anecdotal/a/pdf'), isNull);
    expect(await cache.read('/api/anecdotal/b/pdf'), isNotNull);
    expect(await cache.read('/api/anecdotal/c/pdf'), isNotNull);
  });

  test('sign-out clears every saved document and its files', () async {
    final cache = makeCache();
    await cache.write('/api/anecdotal/a/pdf', bytesOf('%PDF a'));
    await cache.write('/api/referrals/r/gcform03.pdf', bytesOf('%PDF r'));

    await cache.purgeAll();

    expect(Hive.box(_indexBox), isEmpty);
    expect(await directory.exists(), isFalse);
    expect(await cache.read('/api/anecdotal/a/pdf'), isNull);
  });

  test('prune drops entries whose file disappeared', () async {
    final cache = makeCache();
    const path = '/api/anecdotal/record-3/pdf';
    await cache.write(path, bytesOf('%PDF gone'));
    for (final file in await directory.list().toList()) {
      await file.delete();
    }

    await cache.prune();

    expect(Hive.box(_indexBox), isEmpty);
    expect(await cache.read(path), isNull);
  });

  test('no identity means nothing is stored', () async {
    await Hive.box(AppConfig.portalBox).clear();
    final cache = makeCache();
    await cache.write('/api/anecdotal/a/pdf', bytesOf('%PDF a'));
    expect(cache.keyFor('/api/anecdotal/a/pdf'), isNull);
    expect(await cache.read('/api/anecdotal/a/pdf'), isNull);
    expect(await directory.exists(), isFalse);
  });
}
