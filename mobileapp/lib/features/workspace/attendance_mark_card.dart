import 'package:flutter/material.dart';

import '../../design/status_palette.dart';
import 'attendance_data.dart';
import '../../design/desk_theme.dart';

/// One flat learner row on the Edit Record sheet.
///
/// Same material as the gradebook's Edit Scores rows: the learner name on the
/// left and the marking control on the right, separated by the amber hairline
/// the two encoders share — no card, avatar, LRN or badge.
class AttendanceMarkCard extends StatelessWidget {
  const AttendanceMarkCard({
    super.key,
    required this.learner,
    required this.value,
    required this.recordState,
    required this.enabled,
    required this.onSelect,
  });

  final AttendanceLearner learner;
  final String? value;
  final String recordState;
  final bool enabled;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final pending = recordState == 'Unsaved' || recordState == 'Queued';
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(
              learner.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w500,
                color: colors.onSurface,
              ),
            ),
          ),
          const SizedBox(width: 12),
          if (learner.exempt)
            Text(
              'ADM exempt',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: zMutedInk(context),
              ),
            )
          else
            _marks(context, pending: pending),
        ],
      ),
    );
  }

  /// Four letter segments in the place the score field sits on the gradebook,
  /// so a mark is still one tap and the rows keep the same height.
  Widget _marks(BuildContext context, {required bool pending}) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      height: 40,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: pending
              ? zLift(context, const Color(0xFFF59E0B))
              : colors.outlineVariant,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final entry in attendanceLabels.entries)
            _segment(context, entry.key, entry.value),
        ],
      ),
    );
  }

  Widget _segment(BuildContext context, String status, String label) {
    final selected = value == status;
    final selectedColor = switch (status) {
      'absent' => const Color(0xFFEF5E68),
      'late' => const Color(0xFFB7791F),
      'excused' => const Color(0xFF6386EF),
      _ => const Color(0xFF4C9C45),
    };
    final colors = statusColors(switch (status) {
      'absent' => StatusTone.red,
      'late' => StatusTone.amber,
      'excused' => StatusTone.blue,
      _ => StatusTone.green,
    }, Theme.of(context));
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      label: '${learner.name}, $label',
      selected: selected,
      button: true,
      child: Tooltip(
        message: label,
        child: Material(
          color: selected ? selectedColor : scheme.surfaceContainerLow,
          child: InkWell(
            key: ValueKey('attendance-${learner.id}-$status'),
            onTap: enabled ? () => onSelect(status) : null,
            child: Container(
              width: 32,
              height: 38,
              alignment: Alignment.center,
              child: Text(
                label.characters.first,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                  color: selected ? Colors.white : colors.foreground,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
