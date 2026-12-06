// Zentra mobile — background coordinator meeting writes.
//
// Booking / rescheduling a parent meeting is handed to the app-wide save queue
// (the same Drive-style pill the adviser desks use) so the coordinator returns
// to the ADM cases board immediately and the write runs behind it. Only a
// server acknowledgement counts as saved: the coordinator desks are
// online-only, so a transport/HTTP failure stays on the pill as "Not saved"
// with Retry instead of being queued silently.

import '../../core/save_tasks.dart';
import '../../shared/models.dart';
import 'coordinator_data.dart';
import 'coordinator_models.dart';

/// One meeting write: [meetingId] null books a new meeting, otherwise the
/// meeting is moved to [body]'s date/time/venue.
class CoordinatorMeetingSaveRequest {
  const CoordinatorMeetingSaveRequest({
    required this.detail,
    required this.body,
    this.meetingId,
  });

  final AdmCaseDetail detail;
  final AdmJson body;
  final String? meetingId;
}

Future<SaveTaskResult> runCoordinatorMeetingSave({
  required CoordinatorRepository repository,
  required CoordinatorMeetingSaveRequest request,
}) async {
  final meetingId = request.meetingId;
  if (meetingId == null) {
    await repository.book(request.detail, request.body);
    return const SaveTaskResult(
      saved: 1,
      message: 'Parent meeting booked',
    );
  }
  await repository.reschedule(meetingId, request.body);
  return const SaveTaskResult(
    saved: 1,
    message: 'Meeting rescheduled',
  );
}

/// Issues a device to a principal-approved learner. `issueDevice` rechecks the
/// approvals list against the server before writing, so a stale picker can
/// never issue to an ineligible case.
Future<SaveTaskResult> runCoordinatorIssueDevice({
  required CoordinatorRepository repository,
  required AdmCaseRow learner,
  required String type,
  required String serial,
  required String notes,
}) async {
  await repository.issueDevice(learner, type, serial, notes);
  return const SaveTaskResult(saved: 1, message: 'Device issued');
}

/// Records a device return against the school ledger.
///
/// A device that is already returned is the desired end state, not a failure:
/// the desk's cards can be a few seconds stale after another coordinator or an
/// earlier tap, and the server answers `ALREADY_RETURNED` (409) for it. Treat
/// that as a completed save so the pill never reports a queue error for a
/// return that is already on record.
Future<SaveTaskResult> runCoordinatorReturnDevice({
  required CoordinatorRepository repository,
  required String deviceId,
}) async {
  try {
    await repository.returnDevice(deviceId);
    return const SaveTaskResult(saved: 1, message: 'Device return recorded');
  } on ApiException catch (error) {
    if (error.code == 'ALREADY_RETURNED') {
      return const SaveTaskResult(
        saved: 1,
        message: 'Device was already returned',
      );
    }
    rethrow;
  }
}
