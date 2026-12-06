// Zentra mobile — background referral send.
//
// The composer hands the referral to the app-wide save queue and closes, so
// the teacher can leave the Referrals desk while the write runs. Only a server
// acknowledgement counts as sent; offline sends go to the existing outbox and
// stay visibly queued, exactly like attendance and score saves.

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';

import '../../core/api_client.dart';
import '../../core/save_tasks.dart';
import '../../core/sync_outbox.dart';
import '../../shared/models.dart';

class ReferralSendRequest {
  ReferralSendRequest({required this.recordId, required this.body});

  final String recordId;
  final Map<String, dynamic> body;
}

Future<SaveTaskResult> runReferralSend({
  required ApiClient api,
  required Outbox outbox,
  required ReferralSendRequest request,
  required bool Function() termIsCurrent,
  Future<void> Function(String id, int count)? onQueued,
  void Function()? onProgress,
}) async {
  if (!termIsCurrent()) {
    throw ApiException(
      'SCOPE_CHANGED',
      'The selected term changed. Return to the Referrals desk and send again.',
    );
  }
  final path = '/api/anecdotal/${Uri.encodeComponent(request.recordId)}/refer';
  final connectivity = await Connectivity().checkConnectivity();
  final offline = connectivity.contains(ConnectivityResult.none);
  if (!offline) {
    try {
      await api.dio.post(path, data: request.body);
      return const SaveTaskResult(saved: 1, message: 'Referral sent');
    } on DioException catch (error) {
      // A real HTTP error (duplicate case, validation) belongs on the pill;
      // a lost connection may still be accepted, so it joins the outbox.
      if (error.response != null) throw api.toApiException(error);
    }
  }
  final operationId = await outbox.enqueue(
    method: 'POST',
    path: path,
    body: request.body,
  );
  await onQueued?.call(operationId, 1);
  onProgress?.call();
  return const SaveTaskResult(
    queued: 1,
    message: 'Referral queued — waiting to sync',
  );
}
