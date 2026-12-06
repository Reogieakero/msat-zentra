// Zentra mobile — read-cache policy table.
//
// Every cacheable GET family gets one policy: how long the payload counts as
// fresh, what to do once it is stale, and whether the payload belongs in the
// small Hive disk tier. The table is an allowlist: a path that is not matched
// here is never cached, so documents, photos, exports and auth never land in
// the store by accident.
//
// `grace` mode is the default for interactive reads: the stale payload is
// served only after the network has been given [grace] to answer first, so a
// normal connection still paints live data while a slow one shows the cached
// screen instead of a spinner. `stale` serves the cached payload immediately
// and refreshes in the background (reference data). `blocking` never serves
// stale data while online; it is kept for endpoints that must not lag.

enum CacheMode { blocking, grace, stale }

class CachePolicy {
  const CachePolicy({
    required this.ttl,
    required this.mode,
    this.disk = false,
    this.maxStale = const Duration(days: 7),
    this.grace = const Duration(milliseconds: 250),
  });

  /// How long a stored payload is served without revalidating.
  final Duration ttl;

  /// Stale behaviour (see [CacheMode]).
  final CacheMode mode;

  /// Persist this endpoint in the Hive tier so a cold start can paint it.
  /// Keep this list small (landing screens and small reference payloads).
  final bool disk;

  /// Hard age cap for offline/stale serving. Older entries are discarded.
  final Duration maxStale;

  /// Time the network gets to answer before a stale payload is served.
  final Duration grace;

  CachePolicy copyWith({
    Duration? ttl,
    CacheMode? mode,
    bool? disk,
    Duration? maxStale,
    Duration? grace,
  }) => CachePolicy(
    ttl: ttl ?? this.ttl,
    mode: mode ?? this.mode,
    disk: disk ?? this.disk,
    maxStale: maxStale ?? this.maxStale,
    grace: grace ?? this.grace,
  );
}

/// How long a stored payload may still be served once the network is gone.
/// Long enough to survive a school closure or a long stretch of poor signal;
/// short enough that a returning user is never shown a stale term as current.
const _offlineWindow = Duration(days: 30);

const _liveDisk = CachePolicy(
  ttl: Duration(seconds: 15),
  mode: CacheMode.grace,
  disk: true,
  maxStale: _offlineWindow,
  grace: Duration(milliseconds: 300),
);

const _liveMemory = CachePolicy(
  ttl: Duration(seconds: 15),
  mode: CacheMode.grace,
  maxStale: _offlineWindow,
  grace: Duration(milliseconds: 300),
);

const _interactiveDisk = CachePolicy(
  ttl: Duration(seconds: 60),
  mode: CacheMode.grace,
  disk: true,
  maxStale: _offlineWindow,
);

const _detailDisk = CachePolicy(
  ttl: Duration(minutes: 5),
  mode: CacheMode.stale,
  disk: true,
  maxStale: _offlineWindow,
);

const _detailMemory = CachePolicy(
  ttl: Duration(minutes: 5),
  mode: CacheMode.stale,
  maxStale: _offlineWindow,
);

const _lookupDisk = CachePolicy(
  ttl: Duration(hours: 1),
  mode: CacheMode.stale,
  disk: true,
  maxStale: Duration(days: 30),
);

// Ordered: the first match wins, so list specific paths before their parents.
final _policies = <(RegExp, CachePolicy)>[
  // ---- Staff: landing + shared reads -------------------------------------
  (RegExp(r'^/api/teacher/overview/insights$'), _interactiveDisk),
  (
    RegExp(r'^/api/teacher/overview$'),
    _interactiveDisk.copyWith(ttl: const Duration(seconds: 30)),
  ),
  (
    RegExp(r'^/api/teacher/my-load$'),
    _interactiveDisk.copyWith(ttl: const Duration(seconds: 30)),
  ),
  (RegExp(r'^/api/notifications/?$'), _liveDisk),

  // ---- Staff: daily teaching desks ---------------------------------------
  // Class Record / Class List / assessment lists are what the teacher reopens
  // most, so they survive a cold start: memory first, disk for a fully offline
  // launch. Writes revalidate them (see CacheInterceptor._afterWrite).
  // Score editor: one assessment + its scores. Same 2-minute interactive
  // policy as the Class Record, so reopening an assessment (or opening it
  // offline) paints its learners and marks without a fresh network round trip.
  (
    RegExp(r'^/api/teacher/grading/classes/[^/]+/assessments/[^/]+$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/teacher/grading/classes/[^/]+/assessments$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/teacher/grading/classes/[^/]+$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(
      r'^/api/teacher/advisory/students/[^/]+/(academic|anecdotal|attendance)$',
    ),
    _detailMemory,
  ),
  (RegExp(r'^/api/teacher/advisory/students/[^/]+$'), _detailMemory),
  (RegExp(r'^/api/teacher/advisory/students$'), _interactiveDisk),
  (RegExp(r'^/api/teacher/advisory/roster(?:/[^/]+)?$'), _liveMemory),
  // The marking sheet reads existing marks from here. Keep it live online but
  // on disk for a few days so the roster + marks still paint when a teacher
  // opens the class with no signal; offline marks queue through the outbox.
  (
    RegExp(r'^/api/teacher/advisory/attendance$'),
    _liveDisk.copyWith(maxStale: const Duration(days: 3)),
  ),
  (RegExp(r'^/api/teacher/advisory/interventions$'), _liveDisk),
  (RegExp(r'^/api/teacher/advisory/self-reflections$'), _liveDisk),
  (RegExp(r'^/api/teacher/advisory/archived$'), _detailMemory),
  (RegExp(r'^/api/teacher/advisory/sections$'), _detailDisk),
  (RegExp(r'^/api/teacher/schedule/config$'), _detailDisk),
  (RegExp(r'^/api/teacher/schedule/my-slots$'), _detailMemory),
  (RegExp(r'^/api/teacher/schedule$'), _detailDisk),
  (RegExp(r'^/api/teacher/schedule/teachers/me$'), _interactiveDisk),
  (RegExp(r'^/api/teacher/settings/profile$'), _lookupDisk),
  (RegExp(r'^/api/teacher/settings/adviser-sections$'), _detailDisk),
  (RegExp(r'^/api/teacher/settings/master-teacher$'), _detailMemory),
  (RegExp(r'^/api/teacher/grade-flags/options$'), _detailDisk),

  // ---- Staff: anecdotal ---------------------------------------------------
  (RegExp(r'^/api/anecdotal/signature$'), _detailMemory),
  (RegExp(r'^/api/anecdotal/folders$'), _detailDisk),
  (RegExp(r'^/api/anecdotal/referable$'), _detailMemory),
  (RegExp(r'^/api/anecdotal/mine$'), _detailMemory),
  (RegExp(r'^/api/anecdotal/[^/]+/detail$'), _detailMemory),

  // ---- Staff: referrals / attendance -------------------------------------
  (RegExp(r'^/api/referrals/mine$'), _liveDisk),
  // The record/history desks are analytics reads, and reopening either should
  // not re-download the section matrix and every mark. The marking sheet
  // forces its own roster reload (see AttendanceService.sheet) and keeps the
  // live marks endpoint on a 15s TTL, so caching these for a minute does not
  // make attendance taking stale.
  (RegExp(r'^/api/attendance/section-roster$'), _interactiveDisk),
  (RegExp(r'^/api/attendance/section-subject-matrix$'), _interactiveDisk),
  (RegExp(r'^/api/attendance/subjects$'), _interactiveDisk),
  (RegExp(r'^/api/attendance/subject-days$'), _interactiveDisk),

  // ---- ADM desks ----------------------------------------------------------
  // The coordinator works a live case file offline: the dashboard, the desk
  // cohorts, each learner's case/student file and its history all live on the
  // disk tier so a cold launch with no signal still opens the record. Writes
  // stay online-only — these are reads.
  (RegExp(r'^/api/adm/dashboard$'), _liveDisk),
  (RegExp(r'^/api/adm/referrals/all$'), _interactiveDisk),
  (RegExp(r'^/api/adm/approvals$'), _interactiveDisk),
  (RegExp(r'^/api/adm/devices$'), _interactiveDisk),
  (RegExp(r'^/api/adm/devices/[^/]+$'), _detailDisk),
  (RegExp(r'^/api/adm/my-cases$'), _detailDisk),
  (RegExp(r'^/api/adm/my-cases/[^/]+$'), _detailMemory),
  (RegExp(r'^/api/adm/cases/[^/]+$'), _detailDisk),
  (RegExp(r'^/api/adm/case/[^/]+$'), _detailDisk),
  (RegExp(r'^/api/adm/history$'), _detailDisk),
  (RegExp(r'^/api/adm/meetings/[^/]+$'), _detailDisk),
  (RegExp(r'^/api/adm/referral/[^/]+/meetings$'), _detailDisk),
  (RegExp(r'^/api/adm/[^/]+/meetings$'), _detailDisk),
  (RegExp(r'^/api/adm/staff$'), _lookupDisk),
  (RegExp(r'^/api/adm/settings/profile$'), _lookupDisk),

  // ---- Shared catalog -----------------------------------------------------
  (RegExp(r'^/api/academics/school-years$'), _lookupDisk),

  // ---- Student portal -----------------------------------------------------
  (RegExp(r'^/api/student/me$'), _lookupDisk),
  (RegExp(r'^/api/student/terms$'), _lookupDisk),
  (RegExp(r'^/api/student/home$'), _interactiveDisk),
  (
    RegExp(r'^/api/student/grades$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/student/attendance$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/student/schedule$'),
    _detailDisk.copyWith(ttl: const Duration(minutes: 10)),
  ),
  (
    RegExp(r'^/api/student/modules$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (RegExp(r'^/api/student/self-reflection$'), _interactiveDisk),
  (
    RegExp(r'^/api/student/sessions$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  // Grade Record / Attendance Record are the two detail screens a learner
  // reopens most, and both are the most useful thing to have with no signal.
  // Disk-backed so they survive an app kill; the list desks above are already
  // disk-backed, so navigation to these details works offline too.
  (RegExp(r'^/api/student/subjects/[^/]+/record$'), _interactiveDisk),
  (RegExp(r'^/api/student/subjects/[^/]+/attendance$'), _interactiveDisk),

  // ---- Parent portal ------------------------------------------------------
  (RegExp(r'^/api/parent/me$'), _lookupDisk),
  // The guardian link prompt polls this every 15s while it waits for the
  // admin to approve a learner; a 60s TTL would hide that approval for a
  // minute. Keep it live.
  (RegExp(r'^/api/parent/children$'), _liveDisk),
  (RegExp(r'^/api/parent/link-requests$'), _liveMemory),
  (RegExp(r'^/api/parent/children/[^/]+/terms$'), _lookupDisk),
  (RegExp(r'^/api/parent/children/[^/]+/home$'), _interactiveDisk),
  (
    RegExp(r'^/api/parent/children/[^/]+/grades$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/attendance$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/schedule$'),
    _detailDisk.copyWith(ttl: const Duration(minutes: 10)),
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/modules$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/sessions$'),
    _interactiveDisk.copyWith(ttl: const Duration(minutes: 2)),
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/subjects/[^/]+/record$'),
    _interactiveDisk,
  ),
  (
    RegExp(r'^/api/parent/children/[^/]+/subjects/[^/]+/attendance$'),
    _interactiveDisk,
  ),
];

/// Returns the policy for a cacheable read path, or null when the response
/// must never be stored. Normalises one trailing slash.
CachePolicy? cachePolicyForGet(String path) {
  var normal = path;
  if (normal.length > 1 && normal.endsWith('/')) {
    normal = normal.substring(0, normal.length - 1);
  }
  for (final (pattern, policy) in _policies) {
    if (pattern.hasMatch(normal)) return policy;
  }
  return null;
}

/// The cache-only prefix used by notification writes (read/read-all) so they
/// refresh the inbox without discarding the rest of the user's warm cache.
const notificationPathPrefix = '/api/notifications';

/// Writes that must never purge the read cache. Device registration happens on
/// every resume; read receipts only change the inbox.
bool isHousekeepingWrite(String path) =>
    path.startsWith('/api/notifications/read') ||
    path.startsWith('/api/notifications/device-token') ||
    path.startsWith('/api/auth/');
