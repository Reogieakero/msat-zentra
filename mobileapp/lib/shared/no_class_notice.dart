import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../design/desk_theme.dart';
import 'models.dart';
import 'widgets.dart';

/// No-class UI shared by the student/parent schedule and the adviser Class desk.
/// Both read the administrator's declarations through the same
/// [PortalNoClassDay] payload.

/// Placeholder for a date the administrator declared no class. Mirrors the
/// admin no-class desk: a whole-day suspension shows the reason, an AM/PM one
/// names the cancelled half.
class PortalNoClassPlaceholder extends StatelessWidget {
  const PortalNoClassPlaceholder({super.key, required this.day});

  final PortalNoClassDay day;

  @override
  Widget build(BuildContext context) {
    final reason = day.reason.trim();
    final subtitle = day.isWholeDay
        ? (reason.isEmpty ? 'Classes are suspended on this date.' : reason)
        : '${day.scopeLabel} classes are cancelled'
              '${reason.isEmpty ? '.' : ' — $reason'}';
    return ZEmpty(
      key: const ValueKey('portal-no-class'),
      icon: LucideIcons.calendarOff,
      title: 'No class',
      subtitle: subtitle,
    );
  }
}

/// Inline note above a day that still has classes: the administrator cancelled
/// only one half of it.
class PortalNoClassNotice extends StatelessWidget {
  const PortalNoClassNotice({super.key, required this.day});

  final PortalNoClassDay day;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final reason = day.reason.trim();
    final ink = zLift(context, const Color(0xFFB45309));
    return Container(
      key: const ValueKey('portal-no-class-notice'),
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: zWash(context, const Color(0xFFFFFAEF)),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: zWash(context, const Color(0xFFF7E5B8))),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(LucideIcons.calendarOff, size: 16, color: ink),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              '${day.scopeLabel} classes are cancelled'
              '${reason.isEmpty ? '.' : ' — $reason'}',
              style: theme.textTheme.bodySmall?.copyWith(color: ink),
            ),
          ),
        ],
      ),
    );
  }
}
