// Student "Needs attention" items.
//
// One list feeds both the Overview preview (first three rows) and the
// dedicated full-screen attention desk. Live referrals come from
// `PortalHome.referrals`; the existing module/attendance/grade summaries are
// built here so the two screens can never drift.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/adviser_navigation.dart';
import '../../design/desk_theme.dart';
import '../../design/status_palette.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';

enum PortalAttentionKind { referral, modules, attendance, grades }

class PortalAttentionItem {
  const PortalAttentionItem({
    required this.id,
    required this.kind,
    required this.icon,
    required this.title,
    required this.subtitle,
    this.details = const [],
    this.status,
    this.route,
    this.referral,
  });

  final String id;
  final PortalAttentionKind kind;
  final IconData icon;
  final String title;

  /// One-line description on the Overview row (and the full desk).
  final String subtitle;

  /// Every safe fact, shown on the dedicated attention desk/detail sheet.
  final List<String> details;

  /// Raw referral status; null for the aggregate rows.
  final String? status;

  /// Desk destination for module/attendance/grade rows.
  final String? route;

  /// Present only on referral rows.
  final PortalReferralAttention? referral;
}

String portalHumanize(String? value) {
  final text = (value ?? '').trim();
  if (text.isEmpty) return '—';
  return text
      .split('_')
      .where((word) => word.isNotEmpty)
      .map((word) => '${word[0].toUpperCase()}${word.substring(1)}')
      .join(' ');
}

String portalSessionLabel(String? value) => switch (value) {
  'parent_conference' => 'Parent conference',
  'home_visit' => 'Home visit',
  'individual' => 'Individual session',
  'group' => 'Group session',
  _ => portalHumanize(value),
};

String portalAttentionStatusLabel(String status) => switch (status) {
  'pending' => 'Pending',
  'in_progress' => 'In progress',
  'info_requested' => 'Info requested',
  'follow_up' => 'Follow up',
  'resolved' => 'Resolved',
  'dismissed' => 'Cancelled',
  'escalated' => 'Escalated',
  _ => portalHumanize(status),
};

IconData portalReferralIcon(String type) => switch (type) {
  'adm' => LucideIcons.handHeart,
  'clinic' => LucideIcons.stethoscope,
  'principal' => LucideIcons.shieldCheck,
  _ => LucideIcons.heartHandshake,
};

List<String> _referralDetails(PortalReferralAttention referral) {
  final session = referral.bookedSession;
  return [
    if (referral.referredAt != null)
      'Submitted: ${formatPortalDateTime(referral.referredAt)}',
    if ((referral.categoryLabel ?? '').trim().isNotEmpty)
      'Concern: ${referral.categoryLabel}',
    if (referral.currentDesk.trim().isNotEmpty)
      'Current desk: ${referral.currentDesk}',
    if (session == null)
      'No session booked yet.'
    else ...[
      'Session: ${portalSessionLabel(session.sessionType)}',
      'Scheduled: ${formatPortalDateTime(session.scheduledAt)}',
      'Venue: ${(session.venue ?? '').trim().isEmpty ? 'To be announced' : session.venue}',
    ],
  ];
}

/// Builds the ordered attention list: live referrals first (newest filing
/// first), then the existing module, attendance and grade summaries.
List<PortalAttentionItem> buildPortalAttentionItems(
  PortalHome home, {
  required String portal,
}) {
  final student = portal == 'student';
  final items = <PortalAttentionItem>[];

  final referrals = [...home.referrals]
    ..sort((a, b) => (b.referredAt ?? '').compareTo(a.referredAt ?? ''));
  for (final referral in referrals) {
    items.add(
      PortalAttentionItem(
        id: 'referral-${referral.id}',
        kind: PortalAttentionKind.referral,
        icon: portalReferralIcon(referral.type),
        title: referral.typeLabel.trim().isEmpty
            ? 'Referral'
            : referral.typeLabel,
        subtitle: referral.referredAt == null
            ? 'Submitted date not recorded'
            : 'Submitted ${formatPortalDateOnly(referral.referredAt)}',
        details: _referralDetails(referral),
        status: referral.status,
        referral: referral,
      ),
    );
  }

  if (home.moduleCounts.overdue > 0) {
    final count = home.moduleCounts.overdue;
    items.add(
      PortalAttentionItem(
        id: 'modules',
        kind: PortalAttentionKind.modules,
        icon: LucideIcons.folderOpen,
        title: '$count overdue module${count == 1 ? '' : 's'}',
        subtitle: student
            ? 'Past the due date — submit as soon as you can.'
            : 'Past the due date — follow up with your child.',
        route: '/$portal/modules',
      ),
    );
  }

  if (home.attendance.hasMarks && home.attendance.isRisk) {
    items.add(
      PortalAttentionItem(
        id: 'attendance',
        kind: PortalAttentionKind.attendance,
        icon: LucideIcons.clipboardCheck,
        title: 'Attendance below 80%',
        subtitle: student
            ? 'Your term attendance is ${home.attendance.percent}%.'
            : 'Term attendance is ${home.attendance.percent}%.',
        route: '/$portal/attendance',
      ),
    );
  }

  final inProgress = home.grades.where((grade) => !grade.isFinal).length;
  if (inProgress > 0) {
    items.add(
      PortalAttentionItem(
        id: 'grades',
        kind: PortalAttentionKind.grades,
        icon: LucideIcons.award,
        title: '$inProgress grade${inProgress == 1 ? '' : 's'} in progress',
        subtitle: student
            ? 'Waiting for your teacher to finalize them.'
            : 'Waiting for the teacher to finalize them.',
        route: '/$portal/grades',
      ),
    );
  }

  return items;
}

/// Opens the read-only referral record. The learner sees the desk, type,
/// filing time and booked session only — never the referral's confidential
/// reason or staff notes.
Future<void> showPortalReferralAttention(
  BuildContext context,
  WidgetRef ref,
  PortalReferralAttention referral,
) async {
  final navigation = ref.read(portalNavigationHiddenProvider.notifier);
  navigation.state = true;
  try {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.55,
      ),
      builder: (_) => SafeArea(
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.55,
          child: PortalReferralAttentionDetails(referral: referral),
        ),
      ),
    );
  } finally {
    navigation.state = false;
  }
}

/// The referral's draggable record: identity/status header, safe facts and the
/// booked session panel.
class PortalReferralAttentionDetails extends StatelessWidget {
  const PortalReferralAttentionDetails({super.key, required this.referral});

  final PortalReferralAttention referral;

  @override
  Widget build(BuildContext context) {
    final session = referral.bookedSession;
    final venue = session?.venue?.trim();
    return ColoredBox(
      color: zCard(context),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(
                    color: zLift(context, const Color(0xFF2563EB)),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    portalReferralIcon(referral.type),
                    size: 22,
                    color: zCard(context),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        referral.typeLabel.trim().isEmpty
                            ? 'Referral'
                            : referral.typeLabel,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 5),
                      ZStatusPill(
                        text: portalAttentionStatusLabel(referral.status),
                        tone: statusTone(referral.status),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  style: IconButton.styleFrom(
                    foregroundColor: zMutedInk(context),
                    side: BorderSide(color: zLine(context)),
                    minimumSize: const Size(42, 42),
                    shape: const CircleBorder(),
                  ),
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close, size: 20),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1, color: zLine(context)),
            ),
            _panel(
              context,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _fact(
                    context,
                    'Submitted',
                    referral.referredAt == null
                        ? 'Not recorded'
                        : formatPortalDateTime(referral.referredAt),
                  ),
                  _fact(
                    context,
                    'Current desk',
                    referral.currentDesk.trim().isEmpty
                        ? 'Not assigned'
                        : referral.currentDesk,
                  ),
                  _fact(
                    context,
                    'Concern',
                    referral.categoryLabel ?? 'Not recorded',
                  ),
                  _fact(
                    context,
                    'Status',
                    portalAttentionStatusLabel(referral.status),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            _panel(
              context,
              highlighted: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'BOOKED SESSION',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: zLift(context, const Color(0xFF1E3A8A)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (session == null)
                    Text(
                      'No session booked yet.',
                      style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                    )
                  else ...[
                    _fact(
                      context,
                      'Type',
                      portalSessionLabel(session.sessionType),
                    ),
                    _fact(
                      context,
                      'Scheduled',
                      formatPortalDateTime(session.scheduledAt),
                    ),
                    _fact(
                      context,
                      'Venue',
                      venue == null || venue.isEmpty
                          ? 'To be announced'
                          : venue,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _panel(
    BuildContext context, {
    required Widget child,
    bool highlighted = false,
  }) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: highlighted
          ? zWash(context, const Color(0xFFF3F9FF))
          : zCard(context),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(
        color: highlighted
            ? zWash(context, const Color(0xFFBFDBFE))
            : zLine(context),
      ),
    ),
    child: child,
  );

  Widget _fact(BuildContext context, String label, String value) => Padding(
    padding: const EdgeInsets.only(top: 6),
    child: Text(
      '$label\n$value',
      style: TextStyle(fontSize: 12, height: 1.45, color: zMutedInk(context)),
    ),
  );
}
