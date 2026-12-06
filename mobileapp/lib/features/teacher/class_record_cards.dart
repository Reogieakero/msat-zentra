import 'package:flutter/material.dart';

import '../../design/status_palette.dart';
import 'gradebook_data.dart';
import 'learner_records_overlay.dart';
import 'learner_tile.dart';

/// The gradebook screen's learner list: flat Messenger-style tiles with the
/// learner's name and live subject grade. The WW/PT/Exam breakdown lives in the
/// learner overlay (tap a tile), not in the list.
class ClassRecordCards extends StatelessWidget {
  const ClassRecordCards({
    super.key,
    required this.record,
    required this.learners,
    required this.queued,
  });

  final ClassRecord record;
  final List<RecordLearner> learners;
  final Map<String, double> queued;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final amberDivider = statusColors(
      StatusTone.amber,
      theme,
    ).foreground.withValues(alpha: 0.45);
    return Column(
      children: [
        const LearnerColumnHeader(),
        Expanded(
          child: ListView.separated(
            key: const ValueKey('class-record-cards'),
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 168),
            itemCount: learners.length,
            separatorBuilder: (_, _) => Divider(
              height: 1,
              thickness: 1,
              indent: 16,
              endIndent: 16,
              color: amberDivider,
            ),
            itemBuilder: (context, index) {
              final learner = learners[index];
              return LearnerTile(
                record: record,
                learner: learner,
                queued: queued,
                onTap: () => showLearnerRecordsOverlay(context, record, learner),
              );
            },
          ),
        ),
      ],
    );
  }
}
