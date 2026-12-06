import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';

final bamaServiceProvider = Provider(
  (ref) => BamaService(ref.watch(apiClientProvider)),
);

/// Same REST contracts as web services/anecdotal/records.service.ts.
/// The historically named grade-flags endpoint supplies anecdotal options too.
class BamaService {
  const BamaService(this.api);
  final ApiClient api;

  Future<Map<String, dynamic>> fetchOptions() async {
    // `scope=advisory`: Bama only files GCForm-01 for the teacher's own
    // advisees, so the picker must not offer learners from sections the
    // teacher merely teaches.
    final response = await api.dio.get(
      '/api/teacher/grade-flags/options',
      queryParameters: const {'scope': 'advisory'},
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  Future<Map<String, dynamic>> createRecord(
    Map<String, dynamic> payload,
  ) async {
    final response = await api.dio.post('/api/anecdotal', data: payload);
    return Map<String, dynamic>.from(response.data as Map);
  }
}
