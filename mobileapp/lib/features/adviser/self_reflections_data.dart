import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/session.dart';
import '../../shared/models.dart';

Map<String, dynamic> selfReflectionMap(Object? value) =>
    value is Map ? Map<String, dynamic>.from(value) : {};

/// One advisee on the adviser Self Reflection board, with every entry they
/// wrote for the selected term.
class AdvisorySelfReflectionLearner {
  AdvisorySelfReflectionLearner(this.json);
  final Map<String, dynamic> json;

  String text(String key) => json[key]?.toString() ?? '';
  String get key => text('key');
  String get name => text('name');
  String get lrn => text('lrn');
  bool get submitted => json['submitted'] == true;
  bool get hasAccount => json['hasAccount'] == true;
  int get count => (json['count'] as num?)?.toInt() ?? 0;
  String? get latestSubmittedAt => json['latestSubmittedAt']?.toString();
  List<PortalSelfReflectionEntry> get reflections => [
    for (final item in json['reflections'] as List? ?? [])
      PortalSelfReflectionEntry.fromJson(
        Map<String, dynamic>.from(item as Map),
      ),
  ];
}

class AdvisorySelfReflections {
  AdvisorySelfReflections(this.rows, this.sections, this.section, this.counts);
  final List<AdvisorySelfReflectionLearner> rows;
  final List<Map<String, dynamic>> sections;
  final Map<String, dynamic> section;
  final Map<String, dynamic> counts;
}

/// Loads the whole selected section cohort (15-row API pages) so the adviser
/// desk can search, filter and sort locally without a pager.
final advisorySelfReflectionsProvider = FutureProvider.autoDispose
    .family<AdvisorySelfReflections, String>((ref, sectionId) async {
      final auth = ref.watch(authProvider);
      final term = ref.watch(termProvider);
      if (!auth.loggedIn || auth.role != 'adviser') {
        throw ApiException(
          'FORBIDDEN',
          'Self reflections are available to advisers only.',
        );
      }
      if (term == null) {
        throw ApiException('NO_TERM', 'Select a school year and term.');
      }
      final api = ref.watch(apiClientProvider);
      final cancel = CancelToken();
      ref.onDispose(() => cancel.cancel());

      try {
        Future<Map<String, dynamic>> page(int number) async =>
            selfReflectionMap(
              (await api.dio.get(
                '/api/teacher/advisory/self-reflections',
                queryParameters: {
                  'page': number,
                  'pageSize': 15,
                  if (sectionId.isNotEmpty) 'sectionId': sectionId,
                },
                cancelToken: cancel,
              )).data,
            );

        final first = await page(1);
        if (first['data'] is! List) {
          throw const FormatException('Invalid self-reflection board');
        }
        final pages = (first['totalPages'] as num?)?.toInt() ?? 1;
        final rows = <AdvisorySelfReflectionLearner>[];
        void collect(Map<String, dynamic> response) {
          if (response['data'] is! List) {
            throw const FormatException('Invalid self-reflection board');
          }
          for (final item in response['data'] as List) {
            rows.add(AdvisorySelfReflectionLearner(selfReflectionMap(item)));
          }
        }

        collect(first);
        for (var i = 2; i <= pages; i++) {
          collect(await page(i));
        }

        return AdvisorySelfReflections(
          rows,
          [
            for (final section in first['sections'] as List? ?? [])
              selfReflectionMap(section),
          ],
          selfReflectionMap(first['section']),
          selfReflectionMap(first['counts']),
        );
      } on DioException catch (error) {
        throw api.toApiException(error);
      }
    });
