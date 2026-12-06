import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/status_palette.dart';
import 'gradebook_data.dart';

/// Column labels for the learner lists: student name on the left, grade on the
/// right. Shared so both desks keep the same header.
class LearnerColumnHeader extends StatelessWidget {
  const LearnerColumnHeader({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final style = TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w500,
      color: colors.onSurfaceVariant,
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
      child: Row(
        children: [
          Expanded(child: Text('Student name', style: style)),
          Text('Grade', style: style),
        ],
      ),
    );
  }
}

/// One learner row, styled like a Messenger contact tile: flat row (no card
/// border), avatar + 12px name on the left and the live subject grade on the
/// right. Tapping opens the learner's records overlay.
class LearnerTile extends StatelessWidget {
  const LearnerTile({
    super.key,
    required this.record,
    required this.learner,
    this.queued = const <String, double>{},
    required this.onTap,
  });

  final ClassRecord record;
  final RecordLearner learner;
  final Map<String, double> queued;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(
          children: [
            Expanded(
              child: Text(
                learner.displayName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: colors.onSurface,
                ),
              ),
            ),
            const SizedBox(width: 8),
            _Grade(record: record, learner: learner, queued: queued),
          ],
        ),
      ),
    );
  }
}

/// Live subject grade: recomputed from encoded scores (including queued
/// offline edits), falling back to the stored final when nothing is encoded.
class _Grade extends StatelessWidget {
  const _Grade({
    required this.record,
    required this.learner,
    required this.queued,
  });

  final ClassRecord record;
  final RecordLearner learner;
  final Map<String, double> queued;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final storedTransmuted = learner.finalGrade?['transmutedGrade'];
    final storedAverage = learner.finalGrade?['computedAverage'];
    final value =
        liveSubjectGrade(record, learner, overrides: queued) ??
        (storedTransmuted is num ? storedTransmuted : null) ??
        (storedAverage is num ? storedAverage : null);
    if (value is! num) {
      return Text(
        'No grade',
        style: TextStyle(fontSize: 12, color: colors.onSurfaceVariant),
      );
    }
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          gradeNumber(value),
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w500,
            color: colors.onSurface,
          ),
        ),
        if (learner.locked) ...[
          const SizedBox(width: 4),
          Icon(
            LucideIcons.lock,
            size: 12,
            color: statusColors(StatusTone.green, theme).foreground,
          ),
        ],
      ],
    );
  }
}
