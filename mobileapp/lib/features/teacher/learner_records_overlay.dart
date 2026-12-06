import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/status_palette.dart';
import 'gradebook_data.dart';

/// Opens one learner's records in this subject as a bottom sheet: the live
/// grade and every assessment's score with a search field. Both the class list
/// and the gradebook screen use this so the two desks never drift apart.
void showLearnerRecordsOverlay(
  BuildContext context,
  ClassRecord record,
  RecordLearner learner,
) {
  // A signed ADM learner is graded from the ADM assessment pool; everyone else
  // from the regular pool. While a subject has no ADM rows the server grades
  // from the regular pool, so the sheet mirrors that fallback.
  final audience = learner.isAdm ? 'adm' : 'regular';
  final scoped = record.assessments
      .where((assessment) => assessment.audience == audience)
      .toList();
  final assessments = scoped.isEmpty ? record.assessments : scoped;
  final storedTransmuted = learner.finalGrade?['transmutedGrade'];
  final storedAverage = learner.finalGrade?['computedAverage'];
  final grade =
      liveSubjectGrade(record, learner) ??
      (storedTransmuted is num ? storedTransmuted : null) ??
      (storedAverage is num ? storedAverage : null);
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // Present on the root navigator so the sheet sits above the desk's bottom
    // tab bar instead of behind it (the tab bar belongs to a parent shell
    // route).
    useRootNavigator: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    barrierColor: Colors.black.withValues(alpha: 0.45),
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (context) => _LearnerRecordsSheet(
      learner: learner,
      assessments: assessments,
      grade: grade is num ? grade : null,
    ),
  );
}

class _LearnerRecordsSheet extends StatefulWidget {
  const _LearnerRecordsSheet({
    required this.learner,
    required this.assessments,
    required this.grade,
  });

  final RecordLearner learner;
  final List<RecordAssessment> assessments;
  final num? grade;

  @override
  State<_LearnerRecordsSheet> createState() => _LearnerRecordsSheetState();
}

class _LearnerRecordsSheetState extends State<_LearnerRecordsSheet> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final learner = widget.learner;
    final grade = widget.grade;
    final assessments = widget.assessments.where((assessment) {
      if (_query.isEmpty) return true;
      final type = assessmentTypesShort[assessment.type] ?? assessment.type;
      return assessment.title.toLowerCase().contains(_query) ||
          type.toLowerCase().contains(_query);
    }).toList();
    final media = MediaQuery.of(context);
    // Subtract the keyboard so the sheet (list included) always fits on screen;
    // past that the assessment list scrolls instead of overflowing.
    final maxHeight = (media.size.height - media.viewInsets.bottom) * 0.85;
    return Padding(
      // Keep the sheet above the keyboard while the search field is focused.
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      learner.displayName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.2,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    grade == null ? 'No grade' : gradeNumber(grade),
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: grade == null
                          ? colors.onSurfaceVariant
                          : colors.onSurface,
                    ),
                  ),
                  if (learner.locked) ...[
                    const SizedBox(width: 4),
                    Icon(
                      LucideIcons.lock,
                      size: 14,
                      color: statusColors(
                        StatusTone.green,
                        theme,
                      ).foreground,
                    ),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
              child: SizedBox(
                height: 40,
                child: TextField(
                  controller: _search,
                  textAlignVertical: TextAlignVertical.center,
                  style: const TextStyle(fontSize: 12),
                  decoration: InputDecoration(
                    hintText: 'Search assessments',
                    hintStyle: TextStyle(
                      fontSize: 12,
                      color: colors.onSurfaceVariant,
                    ),
                    prefixIcon: const Icon(Icons.search, size: 18),
                    suffixIcon: _search.text.isEmpty
                        ? null
                        : IconButton(
                            tooltip: 'Clear search',
                            icon: const Icon(Icons.close, size: 16),
                            onPressed: () => setState(() {
                              _search.clear();
                              _query = '';
                            }),
                          ),
                    suffixIconConstraints: const BoxConstraints(
                      minWidth: 36,
                      minHeight: 36,
                    ),
                    isDense: true,
                    filled: true,
                    fillColor: colors.surfaceContainerLow,
                    contentPadding: const EdgeInsets.symmetric(
                      vertical: 8,
                      horizontal: 12,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.primary),
                    ),
                  ),
                  onChanged: (text) =>
                      setState(() => _query = text.trim().toLowerCase()),
                ),
              ),
            ),
            const SizedBox(height: 8),
            Divider(height: 1, color: colors.outlineVariant),
            Flexible(
              child: assessments.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        _query.isEmpty
                            ? 'No assessments recorded in this subject yet.'
                            : 'No assessments match your search.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    )
                  : ListView.separated(
                      shrinkWrap: true,
                      physics: const ClampingScrollPhysics(),
                      padding: const EdgeInsets.only(bottom: 24),
                      itemCount: assessments.length,
                      separatorBuilder: (_, _) => Divider(
                        height: 1,
                        thickness: 1,
                        indent: 20,
                        endIndent: 20,
                        color: colors.outlineVariant.withValues(alpha: 0.6),
                      ),
                      itemBuilder: (context, index) {
                        final assessment = assessments[index];
                        final score = assessment.scores[learner.id];
                        final meta = [
                          assessmentTypesShort[assessment.type] ??
                              assessment.type,
                          if (assessment.dateGiven.isNotEmpty)
                            assessment.dateGiven,
                        ].join(' | ');
                        return Padding(
                          padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      assessment.title,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w500,
                                        color: colors.onSurface,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      meta,
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: colors.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 10),
                              Text(
                                score == null
                                    ? 'No grade'
                                    : '${gradeNumber(score)} / '
                                          '${gradeNumber(assessment.maxScore)}',
                                style: TextStyle(
                                  fontSize: score == null ? 10 : 12,
                                  fontWeight: FontWeight.w600,
                                  color: score == null
                                      ? colors.onSurfaceVariant
                                      : colors.onSurface,
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
