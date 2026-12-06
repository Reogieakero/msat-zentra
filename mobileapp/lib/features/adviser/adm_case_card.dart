// Shared ADM case card + 8-stage pipeline order.
// Web parity: frontend/src/app/teacher/advisory/adm-cases/components/
// adm-cases-data.ts (ADM_STAGES) + AdmCaseRail.tsx ("Stage N of 8").
// Status-only, never clinical detail.

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../shared/widgets.dart';
import '../../shared/identity_tile.dart';
import '../../design/status_palette.dart';
import '../../design/desk_theme.dart';

const admStageOrder = {
  'anecdotal': 1,
  'consultation': 2,
  'meeting_parents': 3,
  'home_visitation': 4,
  'certification': 5,
  'principal_approval': 6,
  'enrollment_monitoring': 7,
  'completion': 8,
};

int admOrderOf(String stage) => admStageOrder[stage] ?? 2;

class AdmCaseCard extends StatelessWidget {
  final Map<String, dynamic> caseData;
  final VoidCallback? onTap;

  /// Optional badge for the top-right corner; defaults to Approved/Pending.
  final Widget? topRight;

  /// Set false to hide the top-right status badge entirely.
  final bool showStatusPill;

  /// Optional custom footer row replacing stage/eligibility/modules.
  final Widget? footer;

  /// Set false when [topRight] already carries the module count.
  final bool showModulesInline;

  const AdmCaseCard({
    super.key,
    required this.caseData,
    this.onTap,
    this.topRight,
    this.showStatusPill = true,
    this.footer,
    this.showModulesInline = true,
  });

  @override
  Widget build(BuildContext context) {
    final stage = caseData['stage']?.toString() ?? '';
    final stageLabel = caseData['stageLabel']?.toString() ?? stage;
    final eligibility = caseData['eligibilityStatus']?.toString() ?? 'pending';
    final modulesSub = caseData['modulesSubmitted']?.toString() ?? '0';
    final modulesTotal = caseData['modulesTotal']?.toString() ?? '0';
    final approved = caseData['approved'] == true;
    final name = caseData['studentName']?.toString() ?? '';
    final lrn = caseData['lrn']?.toString() ?? '';
    final modulesDone = int.tryParse(modulesSub) ?? 0;
    final modulesCount = int.tryParse(modulesTotal) ?? 0;
    final eligibilityTone = switch (eligibility) {
      'eligible' => StatusTone.green,
      'ineligible' => StatusTone.red,
      _ => StatusTone.amber,
    };
    String pretty(String value) => value
        .split('_')
        .map(
          (word) => word.isEmpty
              ? word
              : '${word[0].toUpperCase()}${word.substring(1)}',
        )
        .join(' ');
    return Material(
      color: zCard(context),
      elevation: 1,
      shadowColor: Colors.black.withValues(
        alpha: Theme.of(context).brightness == Brightness.dark ? 0.4 : 0.06,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: Theme.of(context).colorScheme.outline.withValues(alpha: 0.72),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ZIdentityTile(
                    key: const ValueKey('adm-avatar'),
                    name: name,
                    seed: lrn.isEmpty ? name : lrn,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name.isEmpty ? 'ADM case' : name,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'LRN ${lrn.isEmpty ? '—' : lrn}',
                          style: TextStyle(
                            fontSize: 12,
                            color: zMutedInk(context),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (showStatusPill) ...[
                    const SizedBox(width: 8),
                    // Status stays pinned to the card's top-right rather than
                    // floating at the row's vertical centre.
                    Flexible(
                      child: Padding(
                        padding: const EdgeInsets.only(top: 1),
                        child: Align(
                          alignment: Alignment.topRight,
                          heightFactor: 1,
                          child:
                              topRight ??
                              ZStatusPill(
                                text: approved ? 'Approved' : 'Pending',
                                tone: approved
                                    ? StatusTone.green
                                    : StatusTone.amber,
                              ),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              Padding(
                padding: EdgeInsets.symmetric(vertical: 10),
                child: Divider(height: 1, color: zLine(context)),
              ),
              footer ??
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _AdmFactRow(
                        label: 'Stage',
                        value: stageLabel.isEmpty
                            ? 'Stage ${admOrderOf(stage)} of 8'
                            : stageLabel,
                      ),
                      const SizedBox(height: 6),
                      _AdmFactRow(
                        label: 'Eligibility',
                        value: pretty(eligibility),
                        tone: eligibilityTone,
                      ),
                      if (showModulesInline) ...[
                        const SizedBox(height: 6),
                        _AdmFactRow(
                          label: 'Modules',
                          value: '$modulesDone/$modulesCount',
                        ),
                        if (modulesCount > 0) ...[
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: LinearProgressIndicator(
                              value: (modulesDone / modulesCount).clamp(0, 1),
                              minHeight: 4,
                              color: statusColors(
                                StatusTone.blue,
                                Theme.of(context),
                              ).foreground,
                              backgroundColor: zSoft(context),
                            ),
                          ),
                        ],
                      ],
                    ],
                  ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One label/value line inside an ADM case card footer.
class _AdmFactRow extends StatelessWidget {
  const _AdmFactRow({required this.label, required this.value, this.tone});
  final String label;
  final String value;
  final StatusTone? tone;

  @override
  Widget build(BuildContext context) {
    final colors = tone == null ? null : statusColors(tone!, Theme.of(context));
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(fontSize: 12, color: zMutedInk(context)),
          ),
        ),
        const SizedBox(width: 12),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: colors?.foreground ?? zInk(context),
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
      ],
    );
  }
}

/// The adviser ADM Cases counters strip: three centred figures over labels.
class AdmCaseCounters extends StatelessWidget {
  const AdmCaseCounters({super.key, required this.counts});
  final List<(String, int)> counts;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    decoration: BoxDecoration(
      color: zSoft(context),
      border: Border.all(color: zLine(context)),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Row(
      children: [
        for (var i = 0; i < counts.length; i++) ...[
          if (i > 0)
            const SizedBox(height: 30, child: VerticalDivider(width: 16)),
          Expanded(
            child: Text.rich(
              TextSpan(
                text: '${counts[i].$2}',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: zInk(context),
                ),
                children: [
                  TextSpan(
                    text: '\n${counts[i].$1}',
                    style: TextStyle(
                      fontWeight: FontWeight.w400,
                      color: zMutedInk(context),
                    ),
                  ),
                ],
              ),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, height: 1.6),
            ),
          ),
        ],
      ],
    ),
  );
}

/// Blue pill dropdown used by the ADM Cases filter row.
class AdmCaseFilterPill extends StatelessWidget {
  const AdmCaseFilterPill({
    super.key,
    required this.label,
    required this.value,
    required this.options,
    required this.update,
    this.primary = false,
    this.fitContent = false,
  });

  final String label;
  final String value;
  final Map<String, String> options;
  final ValueChanged<String> update;
  final bool primary;

  /// Size to the current label instead of filling the available width.
  final bool fitContent;

  String _pretty(String value) => value
      .split('_')
      .map(
        (word) => word.isEmpty
            ? word
            : '${word[0].toUpperCase()}${word.substring(1)}',
      )
      .join(' ');

  @override
  Widget build(BuildContext context) {
    final blue = statusColors(StatusTone.blue, Theme.of(context));
    final active = primary || value.isNotEmpty;
    final text = Text(
      label == 'Stage'
          ? options[value] ?? _pretty(value)
          : '$label: ${options[value] ?? _pretty(value)}',
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        fontSize: 12,
        color: active ? blue.foreground : zMutedInk(context),
      ),
    );
    return PopupMenuButton<String>(
      tooltip: label,
      initialValue: value,
      onSelected: update,
      itemBuilder: (_) => [
        for (final entry in options.entries)
          PopupMenuItem(value: entry.key, child: Text(entry.value)),
      ],
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
              color: active ? blue.background : zCard(context),
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: active
                    ? blue.foreground.withValues(alpha: 0.25)
                    : zLine(context),
              ),
            ),
            child: Row(
              mainAxisSize: fitContent ? MainAxisSize.min : MainAxisSize.max,
              children: [
                if (fitContent)
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 220),
                    child: text,
                  )
                else
                  Expanded(child: text),
                const SizedBox(width: 6),
                Icon(
                  LucideIcons.chevronDown,
                  size: 12,
                  color: active ? blue.foreground : zMutedInk(context),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class AdmCaseDetails extends StatelessWidget {
  const AdmCaseDetails({super.key, required this.caseData});
  final Map<String, dynamic> caseData;

  @override
  Widget build(BuildContext context) {
    final name = caseData['studentName']?.toString() ?? '';
    final approved = caseData['approved'] == true;
    final timeline = caseData['timeline'] as List? ?? [];
    Widget panel(
      String title,
      List<Widget> children, {
      bool highlighted = false,
    }) => Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 12),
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: zLift(context, Color(0xFF1E3A8A)),
            ),
          ),
          const SizedBox(height: 8),
          ...children,
        ],
      ),
    );
    return ColoredBox(
      color: zCard(context),
      child: DefaultTextStyle(
        style: TextStyle(fontSize: 12, height: 1.45, color: zMutedInk(context)),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ZIdentityTile(
                  name: name,
                  seed: (caseData['lrn']?.toString().isNotEmpty ?? false)
                      ? caseData['lrn'].toString()
                      : name,
                  size: 46,
                  fontSize: 15,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name.isEmpty ? 'ADM case' : name,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 4),
                      ZStatusPill(
                        text: approved ? 'Approved' : 'Pending',
                        tone: approved ? StatusTone.green : StatusTone.amber,
                      ),
                      const SizedBox(height: 4),
                      Text('LRN ${caseData['lrn'] ?? '—'}'),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Close ADM details',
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
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1, color: zSoft(context)),
            ),
            panel('ADM status', [
              Text(
                'Stage ${admOrderOf(caseData['stage']?.toString() ?? '')} of 8',
              ),
              Text(
                (caseData['stageLabel'] ?? caseData['stage'] ?? 'Not recorded')
                    .toString(),
              ),
              const SizedBox(height: 6),
              Text(
                'Eligibility: ${caseData['eligibilityStatus'] ?? 'Not recorded'}',
              ),
            ], highlighted: true),
            panel('Modules', [
              Text(
                'Submitted ${caseData['modulesSubmitted'] ?? 0} / ${caseData['modulesTotal'] ?? 0}',
              ),
            ]),
            panel('Timeline (${timeline.length})', [
              if (timeline.isEmpty)
                const ZEmpty(
                  compact: true,
                  icon: Icons.history,
                  title: 'No timeline entries yet.',
                )
              else
                for (final entry in timeline)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          (entry as Map)['label']?.toString() ?? '',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Text('${entry['date'] ?? entry['at'] ?? ''}'),
                        if (entry['detail']?.toString().isNotEmpty ?? false)
                          Text(entry['detail'].toString()),
                      ],
                    ),
                  ),
            ]),
          ],
        ),
      ),
    );
  }
}
