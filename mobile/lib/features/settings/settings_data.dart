// Teacher settings data — web parity with
// frontend/src/app/teacher/settings (ProfileCard, Appearance, PasswordCard)
// and backend teacher.routes.ts /api/teacher/settings/*.
// Endpoints: GET+PATCH profile, POST photo, POST change-password. Advisory
// claim/release and the Master Teacher toggle stay web-only.

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/session.dart';
import '../../shared/models.dart' show ApiException;

class TeacherProfile {
  final String fullName;
  final String? photoUrl;
  final String? primaryColor;
  final String? secondaryColor;
  const TeacherProfile({required this.fullName, this.photoUrl, this.primaryColor, this.secondaryColor});
  factory TeacherProfile.fromJson(Map<String, dynamic> j) => TeacherProfile(
        fullName: j['fullName']?.toString() ?? '',
        photoUrl: j['photoUrl']?.toString(),
        primaryColor: j['primaryColor']?.toString(),
        secondaryColor: j['secondaryColor']?.toString(),
      );
}

final teacherProfileProvider = FutureProvider<TeacherProfile>((ref) async {
  final session = ref.watch(authProvider.select((state) => (state.loggedIn, state.portal)));
  if (!session.$1 || session.$2 != 'staff') throw ApiException('UNAUTHORIZED', 'Sign in to view your workspace profile.');
  final api = ref.watch(apiClientProvider);
  try {
    final res = await api.dio.get('/api/teacher/settings/profile');
    return TeacherProfile.fromJson(Map<String, dynamic>.from(res.data as Map));
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
});

void _refreshSettings(WidgetRef ref) {
  if (!ref.context.mounted) return;
  ref.invalidate(teacherProfileProvider);
  // The Overview welcome greets the teacher by name.
  ref.invalidate(overviewProvider);
}

Future<void> patchTeacherProfile(WidgetRef ref, Map<String, dynamic> body) async {
  final api = ref.read(apiClientProvider);
  try {
    await api.dio.patch('/api/teacher/settings/profile', data: body);
  } on DioException catch (e) {
    api.throwApi(e);
  }
  _refreshSettings(ref);
}

Future<void> uploadTeacherPhoto(WidgetRef ref, String dataUrl) async {
  final api = ref.read(apiClientProvider);
  try {
    await api.dio.post('/api/teacher/settings/photo', data: {'photoUrl': dataUrl});
  } on DioException catch (e) {
    api.throwApi(e);
  }
  _refreshSettings(ref);
}

Future<void> changePassword(WidgetRef ref, {required String currentPassword, required String newPassword}) async {
  final api = ref.read(apiClientProvider);
  try {
    await api.dio.post('/api/auth/change-password', data: {'currentPassword': currentPassword, 'newPassword': newPassword});
  } on DioException catch (e) {
    api.throwApi(e);
  }
}
