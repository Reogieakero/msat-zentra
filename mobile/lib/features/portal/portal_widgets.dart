import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../design/adviser_navigation.dart';
import '../../design/desk_theme.dart';
import '../../design/card_chrome.dart';
import '../../design/status_palette.dart';
import '../../design/sheet_chrome.dart';
import '../../shared/identity_tile.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';
import '../adviser/schedule_timing.dart';

export '../../shared/no_class_notice.dart';

/// Shared learner-portal cards.
///
/// The student and parent workspaces read the same backend DTOs, so they render
/// the same widgets here instead of two drifting copies: a subject card for
/// Grades/Attendance/Schedule, the grade card, session rows, the "up next"
/// class block and the module card.

/// Subject card used by the learner's Class Schedule, Grades and Attendance
/// desks so the three lists read as one interface.
class PortalSubjectCard extends StatelessWidget {
  const PortalSubjectCard({
    super.key,
    required this.seed,
    required this.title,
    required this.subtitle,
    required this.trailing,
    this.footer = '',
    this.footerValue,
    this.footerChild,
    this.onTap,
    this.alignTrailingTop = false,
  });

  final String seed;
  final String title;
  final String subtitle;
  final Widget trailing;
  final String footer;
  final String? footerValue;

  /// Rich footer content; takes precedence over [footer]/[footerValue].
  final Widget? footerChild;
  final VoidCallback? onTap;

  /// Pins [trailing] to the top-right of the card content instead of centring
  /// it in the identity row (the Grades card keeps its grade in that corner).
  final bool alignTrailingTop;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final body = Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        children: [
          Row(
            crossAxisAlignment: alignTrailingTop
                ? CrossAxisAlignment.start
                : CrossAxisAlignment.center,
            children: [
              ZIdentityTile(name: title, seed: seed),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      subtitle,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              trailing,
            ],
          ),
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: Divider(height: 1),
          ),
          if (footerChild != null)
            Align(alignment: Alignment.centerLeft, child: footerChild)
          else if (footer.isNotEmpty)
            Align(
              alignment: Alignment.centerLeft,
              child: footerValue == null
                  ? Text(
                      footer,
                      style: TextStyle(
                        fontSize: 12,
                        color: theme.colorScheme.onSurface,
                      ),
                    )
                  : Row(
                      children: [
                        Expanded(
                          child: Text(
                            footer,
                            style: TextStyle(
                              fontSize: 12,
                              color: theme.colorScheme.onSurface,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          footerValue!,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      ],
                    ),
            ),
        ],
      ),
    );
    return Material(
      color: theme.cardTheme.color,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.72),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      elevation: 1,
      shadowColor: Colors.black.withValues(
        alpha: theme.brightness == Brightness.dark ? 0.4 : 0.06,
      ),
      child: onTap == null ? body : InkWell(onTap: onTap, child: body),
    );
  }
}

/// One subject's term grade on the Grades desk.
///
/// The top-right pill carries the grade itself (a locked final is official;
/// while a subject is open the unlocked transmuted value or computed average
/// is shown as the preview), and the footer names the term being viewed.
class PortalGradeCard extends StatelessWidget {
  final PortalGrade grade;

  /// Selected term number, rendered as the card's `Term N` footer.
  final int? termNumber;
  final VoidCallback? onTap;
  const PortalGradeCard({
    super.key,
    required this.grade,
    this.termNumber,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final transmuted = grade.transmutedGrade;
    final computed = grade.computedAverage;
    final official = grade.isFinal && transmuted != null;
    final value = transmuted ?? computed;
    final valueIsComputed = !official && transmuted == null && computed != null;
    final failed = grade.isFinal && transmuted != null && transmuted < 75;
    final passed = grade.isFinal && transmuted != null && transmuted >= 75;
    final tone = failed
        ? StatusTone.red
        : passed
        ? StatusTone.green
        : value != null
        ? StatusTone.blue
        : StatusTone.amber;
    final gradeLabel = value == null
        ? 'In progress'
        : valueIsComputed
        ? computed.toStringAsFixed(1)
        : value.toStringAsFixed(0);
    return PortalSubjectCard(
      seed: grade.subjectId,
      title: grade.subjectName,
      subtitle: grade.teacherName != null && grade.teacherName!.isNotEmpty
          ? grade.teacherName!
          : grade.subjectCode,
      trailing: ZStatusPill(
        text: gradeLabel,
        tone: tone,
        label: official
            ? 'Final grade'
            : value != null
            ? transmuted != null
                  ? 'Grade (not final)'
                  : 'Computed average'
            : 'Term grade',
      ),
      footer: termNumber == null ? 'Term' : 'Term $termNumber',
      alignTrailingTop: true,
      onTap: onTap,
    );
  }
}

/// "G7 · Rizal" scope pill shared by the learner/guardian Grades, Attendance
/// and Schedule headers. Renders nothing until a grade or section is known.
class PortalGradeSectionPill extends StatelessWidget {
  const PortalGradeSectionPill({super.key, this.gradeLevel, this.sectionName});

  final String? gradeLevel;
  final String? sectionName;

  @override
  Widget build(BuildContext context) {
    final grade = gradeLevel?.trim() ?? '';
    final section = sectionName?.trim() ?? '';
    final text = [
      if (grade.isNotEmpty)
        grade.replaceFirst(RegExp(r'^Grade\s*', caseSensitive: false), 'G'),
      if (section.isNotEmpty) section,
    ].join(' · ');
    if (text.isEmpty) return const SizedBox.shrink();
    return ZScopePill(
      text: text,
      kind: ScopePillKind.grade,
      label: 'Grade and section',
      compact: true,
    );
  }
}

/// Per-class Present / Absent / Late / Excused indicator for the Attendance
/// desk cards: a status dot, the count and its label, wrapping on narrow
/// screens.
class PortalAttendanceBreakdown extends StatelessWidget {
  const PortalAttendanceBreakdown({
    super.key,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
  });

  final int present;
  final int absent;
  final int late;
  final int excused;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 12,
      runSpacing: 6,
      children: [
        _item(context, 'Present', present, const Color(0xFF16A34A)),
        _item(context, 'Absent', absent, const Color(0xFFDC2626)),
        _item(context, 'Late', late, const Color(0xFFD97706)),
        _item(context, 'Excused', excused, const Color(0xFF2563EB)),
      ],
    );
  }

  Widget _item(BuildContext context, String label, int value, Color color) =>
      Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          const SizedBox(width: 5),
          Text(
            '$value',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: zInk(context),
            ),
          ),
          const SizedBox(width: 3),
          Text(
            label,
            style: TextStyle(fontSize: 11, color: zMutedInk(context)),
          ),
        ],
      );
}

/// Attendance labels use whole percentages: 2-of-57 reads `4%`.
String attendancePercentLabel(double rate) => (rate * 100).round().toString();

/// Attendance rate card: the present-rate headline, its progress bar and the
/// counter strip, shared by the Attendance desk and one subject's Attendance
/// Record so both read the same.
class PortalAttendanceRateCard extends StatelessWidget {
  const PortalAttendanceRateCard({super.key, required this.summary, this.note});

  final PortalAttendanceSummary summary;

  /// Shown under the counters while no mark exists yet.
  final String? note;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final atRisk = summary.hasMarks && summary.isRisk;
    return ZCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Present rate',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      summary.hasMarks
                          ? (atRisk
                                ? 'Below the 80% attendance target'
                                : 'On track this term')
                          : 'Nothing recorded yet',
                      style: TextStyle(
                        fontSize: 11,
                        color: atRisk
                            ? theme.colorScheme.error
                            : theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Text(
                summary.hasMarks
                    ? '${attendancePercentLabel(summary.rate)}%'
                    : '—',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 28,
                  height: 1,
                  color: atRisk
                      ? theme.colorScheme.error
                      : summary.hasMarks
                      ? null
                      : theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: summary.hasMarks ? summary.rate.clamp(0, 1) : 0,
              minHeight: 8,
              color: atRisk
                  ? theme.colorScheme.error
                  : theme.colorScheme.primary,
            ),
          ),
          const SizedBox(height: 12),
          PortalAttendanceCounters(summary: summary),
          if (!summary.hasMarks && note != null) ...[
            const SizedBox(height: 10),
            Text(
              note!,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11,
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Attendance counter strip for the learner and guardian Attendance desks.
///
/// Mirrors the adviser Interventions counter strip: one soft bordered block of
/// equal counters (value above label, hairline dividers). No rate row — the
/// rate headline belongs to [PortalAttendanceRateCard].
class PortalAttendanceCounters extends StatelessWidget {
  const PortalAttendanceCounters({super.key, required this.summary});

  final PortalAttendanceSummary summary;

  @override
  Widget build(BuildContext context) {
    return PortalCounterStrip(
      labels: const ['Present', 'Absent', 'Late', 'Excused'],
      values: [summary.present, summary.absent, summary.late, summary.excused],
    );
  }
}

/// Grades summary card for the learner and guardian Grades desks: the same
/// card as [PortalAttendanceRateCard] — headline, progress and the shared
/// counter strip — applied to term grades.
class PortalGradeSummaryCard extends StatelessWidget {
  const PortalGradeSummaryCard({super.key, required this.grades});

  final List<PortalGrade> grades;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final finalized = grades
        .where((g) => g.isFinal && g.transmutedGrade != null)
        .map((g) => g.transmutedGrade!)
        .toList();
    // While no subject is finalized, read the same preview the cards show
    // (the unlocked transmuted grade, else the computed average) — the values
    // the adviser's Student Profile already reads.
    final preview = grades
        .where(
          (g) => !g.isFinal && (g.transmutedGrade ?? g.computedAverage) != null,
        )
        .map((g) => (g.transmutedGrade ?? g.computedAverage)!)
        .toList();
    final usingFinal = finalized.isNotEmpty;
    final values = usingFinal ? finalized : preview;
    final average = values.isEmpty
        ? null
        : values.reduce((a, b) => a + b) / values.length;
    final failing = values.where((g) => g < 75).length;
    final ratio = grades.isEmpty ? 0.0 : values.length / grades.length;
    final below = average != null && average < 75;
    final label = average == null
        ? '—'
        : average.toStringAsFixed(average == average.roundToDouble() ? 0 : 1);
    final title = usingFinal
        ? 'Term average'
        : preview.isNotEmpty
        ? 'Average so far'
        : 'Term average';
    final caption = usingFinal
        ? '${finalized.length} of ${grades.length} subjects finalized'
        : preview.isNotEmpty
        ? '${preview.length} of ${grades.length} subjects graded · finals not yet locked'
        : 'Nothing finalized yet';
    return ZCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      caption,
                      style: TextStyle(
                        fontSize: 11,
                        color: below
                            ? theme.colorScheme.error
                            : theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Text(
                label,
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 28,
                  height: 1,
                  color: below
                      ? theme.colorScheme.error
                      : average == null
                      ? theme.colorScheme.onSurfaceVariant
                      : null,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: ratio.clamp(0, 1),
              minHeight: 8,
              color: below
                  ? theme.colorScheme.error
                  : theme.colorScheme.primary,
            ),
          ),
          const SizedBox(height: 12),
          PortalCounterStrip(
            labels: [
              'Subjects',
              usingFinal ? 'Final' : 'Graded',
              'In progress',
              'Below 75',
            ],
            values: [
              grades.length,
              values.length,
              grades.length - values.length,
              failing,
            ],
          ),
        ],
      ),
    );
  }
}

/// The shared soft, bordered counter strip used by the portal desks.
class PortalCounterStrip extends StatelessWidget {
  const PortalCounterStrip({
    super.key,
    required this.labels,
    required this.values,
  }) : assert(labels.length == values.length);

  final List<String> labels;
  final List<int> values;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: zSoft(context),
        border: Border.all(color: zLine(context)),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          for (var i = 0; i < labels.length; i += 1) ...[
            if (i > 0) const _CounterDivider(),
            _counter(context, labels[i], values[i]),
          ],
        ],
      ),
    );
  }

  Widget _counter(BuildContext context, String label, int value) => Expanded(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          '$value',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 12,
            height: 1.6,
            fontWeight: FontWeight.w700,
            color: zInk(context),
          ),
        ),
        // Long labels ("In progress") scale down instead of wrapping, so a
        // counter always keeps its value-over-label shape.
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            label,
            maxLines: 1,
            softWrap: false,
            style: TextStyle(
              fontSize: 12,
              height: 1.3,
              fontWeight: FontWeight.w400,
              color: zMutedInk(context),
            ),
          ),
        ),
      ],
    ),
  );
}

class _CounterDivider extends StatelessWidget {
  const _CounterDivider();

  @override
  Widget build(BuildContext context) =>
      const SizedBox(height: 30, child: VerticalDivider(width: 16));
}

/// The live risk-level banner shared by the student and parent Overview desks.
///
/// [level] comes from [learnerRiskLevelProvider]; [guardian] switches the copy
/// from "you" to "your child" so the parent desk reads naturally.
class PortalRiskBanner extends StatelessWidget {
  const PortalRiskBanner({
    super.key,
    required this.level,
    this.guardian = false,
  });

  final String level;
  final bool guardian;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = statusColors(riskTone(level), theme);
    final normalized = level.toLowerCase();
    final low = normalized == 'low';
    final message = guardian
        ? switch (normalized) {
            'high' =>
              'Your child needs extra support right now. Their adviser or guidance counselor can help.',
            'moderate' =>
              'Some risk factors are flagged for your child. Their adviser can help them get back on track.',
            _ =>
              'No risk factors are flagged for your child right now. Keep it up.',
          }
        : switch (normalized) {
            'high' =>
              'You need extra support right now. Your adviser or guidance counselor can help.',
            'moderate' =>
              'Some risk factors are flagged. Your adviser can help you get back on track.',
            _ => 'No risk factors are flagged right now. Keep it up.',
          };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.foreground.withValues(alpha: 0.24)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 40,
            height: 40,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: colors.foreground.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              low ? LucideIcons.shieldCheck : LucideIcons.triangleAlert,
              size: 20,
              color: colors.foreground,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Risk level',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 0.4,
                          color: zMutedInk(context),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    RiskBadge(level: level),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  message,
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.4,
                    color: zInk(context),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class PortalSessionRow extends StatelessWidget {
  const PortalSessionRow({
    super.key,
    required this.session,
    required this.onTap,
  });

  final PortalSession session;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final title = session.track == 'ADM'
        ? 'Parent conference'
        : session.sessionType.replaceAll('_', ' ');
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            Icon(
              session.track == 'ADM'
                  ? Icons.family_restroom
                  : Icons.support_agent,
              size: 20,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Text(
                    '${formatPortalDate(session.scheduledAt)} · ${session.venue.isEmpty ? 'Venue TBA' : session.venue}',
                    style: theme.textTheme.labelSmall,
                  ),
                ],
              ),
            ),
            Icon(
              LucideIcons.chevronRight,
              size: 18,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ],
        ),
      ),
    );
  }
}

/// Overview "Up next" class block.
class PortalUpNextClass extends StatelessWidget {
  const PortalUpNextClass({
    super.key,
    required this.slot,
    this.start,
    this.end,
    required this.live,
  });

  final PortalScheduleSlot slot;
  final int? start;
  final int? end;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accent = theme.colorScheme.primary;
    final parts = start == null
        ? const <String>[]
        : clockLabel(start!).split(' ');
    return Row(
      children: [
        if (parts.isNotEmpty) ...[
          Container(
            constraints: const BoxConstraints(minWidth: 66, minHeight: 64),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: accent.withValues(alpha: 0.30)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  parts.first,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: accent,
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  live ? 'Now' : (parts.length > 1 ? parts[1] : ''),
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: accent,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    height: 1.1,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                slot.subjectName,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                [
                  if (slot.teacherName != null) slot.teacherName!,
                  'Period ${slot.period + 1}',
                  if (start != null && end != null)
                    '${clockLabel(start!)} – ${clockLabel(end!)}',
                ].join(' · '),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Module card shared by the student (with answer submission) and the parent
/// (read-only) desks. `onSubmit` is only wired for the student workspace.
/// The card follows the adviser Interventions card: identity tile + title +
/// status pill, metadata pills, a hairline divider and a dated footer.
class PortalModuleCard extends ConsumerWidget {
  final PortalModule module;
  final VoidCallback? onSubmit;
  const PortalModuleCard({super.key, required this.module, this.onSubmit});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final (statusLabel, statusTone) = switch (module.status) {
      'submitted' => ('Submitted', StatusTone.green),
      'overdue' => ('Overdue', StatusTone.red),
      'pending' => ('Pending', StatusTone.amber),
      _ => ('Posted', StatusTone.neutral),
    };
    final description = module.description?.trim() ?? '';
    final dateLabel = module.tracked
        ? (module.dueDate == null
              ? 'No due date'
              : 'Due ${formatPortalDate(module.dueDate)}')
        : module.releaseDate == null
        ? 'Posted'
        : 'Posted ${formatPortalDate(module.releaseDate)}';
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 1,
      shadowColor: Colors.black.withValues(
        alpha: theme.brightness == Brightness.dark ? 0.4 : 0.06,
      ),
      color: zCard(context),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.72),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => _openDetails(context, ref),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ZIdentityTile(name: module.moduleName, seed: module.id),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          module.moduleName,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        if (description.isNotEmpty) ...[
                          const SizedBox(height: 3),
                          Text(
                            description,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: zMutedInk(context),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: ZStatusPill(text: statusLabel, tone: statusTone),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (module.tracked)
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    const ZStatusPill(
                      text: 'ADM',
                      tone: StatusTone.violet,
                      label: 'Module type',
                    ),
                    ZStatusPill(
                      text: module.submitted
                          ? 'Answer on file'
                          : 'No answer yet',
                      tone: module.submitted
                          ? StatusTone.green
                          : StatusTone.neutral,
                    ),
                  ],
                ),
              const SizedBox(height: 10),
              Divider(height: 1, color: zLine(context)),
              const SizedBox(height: 10),
              Row(
                children: [
                  Icon(
                    LucideIcons.calendar,
                    size: 13,
                    color: zMutedInk(context),
                  ),
                  const SizedBox(width: 5),
                  Expanded(
                    child: Text(
                      dateLabel,
                      style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                    ),
                  ),
                  if (module.submitted && module.submittedAt != null) ...[
                    const SizedBox(width: 8),
                    Icon(
                      LucideIcons.checkCircle2,
                      size: 13,
                      color: zMutedInk(context),
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Text(
                        'Submitted ${formatPortalDate(module.submittedAt)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          color: zMutedInk(context),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Same draggable half-height record as InterventionDetails. The portal
  /// bottom bar is removed while it is open (the shell Navigator sits below
  /// the Scaffold's bottomNavigationBar).
  Future<void> _openDetails(BuildContext context, WidgetRef ref) async {
    final navigation = ref.read(portalNavigationHiddenProvider.notifier);
    navigation.state = true;
    try {
      await showZDetailSheet<void>(
        context,
        heightFactor: 0.5,
        builder: (_) => ModuleDetails(module: module, onSubmit: onSubmit),
      );
    } finally {
      navigation.state = false;
    }
  }
}

/// The module's draggable record: identity header, status/factor pills, a
/// highlighted summary panel and the module's own facts, followed by the
/// actions (Open module / Submit answer) that used to sit on the card.
class ModuleDetails extends StatelessWidget {
  const ModuleDetails({super.key, required this.module, this.onSubmit});

  final PortalModule module;
  final VoidCallback? onSubmit;

  @override
  Widget build(BuildContext context) {
    final (statusLabel, statusTone) = switch (module.status) {
      'submitted' => ('Submitted', StatusTone.green),
      'overdue' => ('Overdue', StatusTone.red),
      'pending' => ('Pending', StatusTone.amber),
      _ => ('Posted', StatusTone.neutral),
    };
    final description = module.description?.trim() ?? '';
    Widget panel(Widget child, {bool highlighted = false}) => Container(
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
    Widget fact(String label, Object? value) => Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(
        '$label\n${value == null || value.toString().isEmpty ? 'Not recorded' : value}',
        style: TextStyle(fontSize: 12, height: 1.45, color: zMutedInk(context)),
      ),
    );
    final canSubmit =
        onSubmit != null &&
        module.tracked &&
        module.moduleUrl != null &&
        !module.submitted;
    return ColoredBox(
      color: Colors.transparent,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          ZBrandIdentityPanel(
            child: Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: zLift(context, const Color(0xFF2563EB)),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Text(
                    zInitials(module.moduleName),
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: zCard(context),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        module.moduleName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 4),
                      ZStatusPill(text: statusLabel, tone: statusTone),
                      const SizedBox(height: 4),
                      Text(
                        module.dueDate == null
                            ? 'No due date'
                            : 'Due ${formatPortalDate(module.dueDate)}',
                        style: TextStyle(
                          fontSize: 12,
                          color: zMutedInk(context),
                        ),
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
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Divider(height: 1, color: zSoft(context)),
          ),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              if (module.tracked)
                const ZStatusPill(
                  text: 'ADM',
                  tone: StatusTone.violet,
                  label: 'Module type',
                ),
              ZStatusPill(
                text: module.submitted ? 'Answer on file' : 'No answer yet',
                tone: module.submitted ? StatusTone.green : StatusTone.neutral,
              ),
            ],
          ),
          const SizedBox(height: 12),
          panel(
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: zLift(context, const Color(0xFF2563EB)),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    LucideIcons.info,
                    color: zCard(context),
                    size: 16,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'ABOUT THIS MODULE',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: zLift(context, const Color(0xFF1E3A8A)),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        description.isEmpty
                            ? 'No description provided.'
                            : description,
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.45,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        module.dueDate == null
                            ? 'No due date'
                            : 'Due ${formatPortalDate(module.dueDate)}',
                        style: TextStyle(
                          fontSize: 12,
                          color: zLift(context, const Color(0xFF2563EB)),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            highlighted: true,
          ),
          const SizedBox(height: 12),
          panel(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                fact(
                  'Released',
                  module.releaseDate == null
                      ? null
                      : formatPortalDate(module.releaseDate),
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Divider(height: 1, color: zSoft(context)),
                ),
                Wrap(
                  spacing: 20,
                  runSpacing: 8,
                  children: [
                    fact(
                      'Due',
                      module.dueDate == null
                          ? null
                          : formatPortalDate(module.dueDate),
                    ),
                    fact(
                      'Status',
                      module.status.isEmpty
                          ? 'Posted'
                          : module.status[0].toUpperCase() +
                                module.status.substring(1),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          panel(
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                fact(
                  'Submission',
                  module.submitted ? 'Answer on file' : 'Not yet submitted',
                ),
                if (module.submitted) ...[
                  fact(
                    'Method',
                    switch (module.submissionKind) {
                      'link' => 'Link',
                      'file' => 'File',
                      'physical' => 'Passed in person',
                      _ => null,
                    },
                  ),
                  fact(
                    'Submitted',
                    module.submittedAt == null
                        ? null
                        : formatPortalDate(module.submittedAt),
                  ),
                  if (module.submissionKind == 'link' &&
                      (module.submissionUrl?.trim().isNotEmpty ?? false))
                    _submissionLink(
                      context,
                      'Submitted link',
                      module.submissionUrl!,
                    ),
                  if (module.submissionKind == 'file' &&
                      (module.fileUrl?.trim().isNotEmpty ?? false))
                    _submissionLink(
                      context,
                      module.fileName?.trim().isNotEmpty == true
                          ? module.fileName!
                          : 'Submitted file',
                      module.fileUrl!,
                    ),
                  if (module.submissionKind == 'physical' &&
                      (module.fileUrl?.trim().isNotEmpty ?? false))
                    _submissionLink(context, 'View proof', module.fileUrl!),
                ],
                if (module.remarks != null &&
                    module.remarks!.trim().isNotEmpty)
                  fact('Remarks', module.remarks),
              ],
            ),
          ),
          if (module.moduleUrl != null || canSubmit) ...[
            const SizedBox(height: 16),
            if (module.moduleUrl != null)
              OutlinedButton.icon(
                onPressed: () => _open(module.moduleUrl!),
                style: OutlinedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: const Color(0xFF2563EB),
                  side: const BorderSide(color: Color(0xFF2563EB)),
                  minimumSize: const Size.fromHeight(46),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                icon: const Icon(Icons.open_in_new, size: 18),
                label: const Text('Open module'),
              ),
            if (canSubmit) ...[
              const SizedBox(height: 8),
              FilledButton.icon(
                // Keep the record open underneath the submission sheet, so the
                // portal navigation stays hidden for both modal screens.
                onPressed: onSubmit,
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFF2563EB),
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(46),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                icon: const Icon(Icons.upload_outlined, size: 18),
                label: const Text('Submit answer'),
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _submissionLink(BuildContext context, String label, String url) =>
      Padding(
        padding: const EdgeInsets.only(top: 6),
        child: InkWell(
          onTap: () => _open(url),
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(
              children: [
                Icon(
                  Icons.open_in_new,
                  size: 14,
                  color: zLift(context, const Color(0xFF2563EB)),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: zLift(context, const Color(0xFF2563EB)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );

  Future<void> _open(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }
}
