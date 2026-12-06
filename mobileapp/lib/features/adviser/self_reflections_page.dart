import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/session.dart';
import '../../design/desk_theme.dart';
import '../../design/overview_theme.dart';
import '../../design/screen_search.dart';
import '../../design/shell.dart';
import '../../design/status_palette.dart';
import '../../shared/identity_tile.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';
import '../portal/self_reflection_widgets.dart';
import 'self_reflections_data.dart';

/// Read-only adviser board for the self-reflection entries the section's
/// advisees wrote this term. Every advisee stays listed so the adviser can see
/// who has not submitted yet.
class SelfReflectionsPage extends ConsumerStatefulWidget {
  const SelfReflectionsPage({super.key});

  @override
  ConsumerState<SelfReflectionsPage> createState() =>
      _SelfReflectionsPageState();
}

class _SelfReflectionsPageState extends ConsumerState<SelfReflectionsPage>
    with WidgetsBindingObserver {
  Timer? _timer;
  String _status = '';
  String _sectionId = '';
  bool _descending = false;
  String _lastQuery = '';
  bool _refreshing = false;

  bool get _visible =>
      mounted &&
      WidgetsBinding.instance.lifecycleState != AppLifecycleState.paused &&
      (ModalRoute.of(context)?.isCurrent ?? true) &&
      TickerMode.valuesOf(context).enabled;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (_visible) unawaited(_refresh());
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _visible) unawaited(_refresh());
  }

  Future<void> _refresh() async {
    if (_refreshing) return;
    _refreshing = true;
    try {
      ref.invalidate(advisorySelfReflectionsProvider(_sectionId));
      await ref.read(advisorySelfReflectionsProvider(_sectionId).future);
    } catch (_) {
      // The provider exposes a retryable, user-safe error state.
    } finally {
      _refreshing = false;
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Widget _filter(
    BuildContext context,
    String label,
    String value,
    Map<String, String> options,
    ValueChanged<String> update, {
    bool primary = false,
  }) {
    final blue = statusColors(StatusTone.blue, Theme.of(context));
    final active = primary || value.isNotEmpty;
    final text = options[value]!;
    return PopupMenuButton<String>(
      tooltip: label,
      initialValue: value,
      onSelected: (next) => setState(() {
        update(next);
      }),
      itemBuilder: (_) => [
        for (final option in options.entries)
          PopupMenuItem(value: option.key, child: Text(option.value)),
      ],
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Center(
          widthFactor: 1,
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
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    text,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      color: active ? blue.foreground : zMutedInk(context),
                    ),
                  ),
                ),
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

  @override
  Widget build(BuildContext context) {
    ref.listen(termProvider, (previous, next) {
      if (previous?.id != next?.id && _sectionId.isNotEmpty) {
        setState(() => _sectionId = '');
      }
    });
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: Builder(builder: _content),
          ),
        ),
      ),
    );
  }

  Widget _content(BuildContext context) {
    final search = ScreenSearchScope.maybeOf(context);
    final query = (search?.query ?? '').trim().toLowerCase();
    if (query != _lastQuery) _lastQuery = query;
    final data = ref.watch(advisorySelfReflectionsProvider(_sectionId));
    final term = ref.watch(termProvider);
    return data.when(
      loading: () => const ZSkeletonList(),
      error: (error, _) => ErrorView(message: error, onRetry: _refresh),
      data: (board) {
        final rows =
            board.rows.where((row) {
              if (_status == 'submitted' && !row.submitted) return false;
              if (_status == 'unsubmitted' && row.submitted) return false;
              return '${row.name} ${row.lrn}'.toLowerCase().contains(query);
            }).toList()..sort(
              (a, b) => _descending
                  ? b.name.toLowerCase().compareTo(a.name.toLowerCase())
                  : a.name.toLowerCase().compareTo(b.name.toLowerCase()),
            );
        final sectionGrade = board.section['gradeLevel']?.toString() ?? '';
        final sectionName = board.section['name']?.toString() ?? '';
        final sectionLabel = [
          sectionGrade,
          sectionName,
        ].where((value) => value.isNotEmpty).join(' · ');
        final counts = board.counts;
        final submitted = (counts['submitted'] as num?)?.toInt() ?? 0;
        final unsubmitted = (counts['unsubmitted'] as num?)?.toInt() ?? 0;
        final learners = (counts['learners'] as num?)?.toInt() ?? 0;
        // An empty `_sectionId` asks the server for its first section; show
        // that section as the current choice instead of an "all sections"
        // option the API does not offer.
        final effectiveSectionId = _sectionId.isNotEmpty
            ? _sectionId
            : board.section['id']?.toString() ??
                  (board.sections.isNotEmpty
                      ? board.sections.first['id']?.toString() ?? ''
                      : '');

        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 120),
            children: [
              const ZContentHeader(
                title: 'Self Reflection',
                icon: LucideIcons.bookOpen,
                description:
                    'Reflections submitted by your advisees this term.',
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  if (term != null) ...[
                    ZScopePill(
                      text: term.schoolYearName,
                      kind: ScopePillKind.schoolYear,
                      compact: true,
                    ),
                    ZScopePill(
                      text: 'Term ${term.termNumber}',
                      kind: ScopePillKind.term,
                      compact: true,
                    ),
                  ],
                  if (sectionLabel.isNotEmpty)
                    ZScopePill(
                      text: sectionLabel,
                      kind: ScopePillKind.grade,
                      label: 'Grade and section',
                      compact: true,
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: zSoft(context),
                  border: Border.all(color: zLine(context)),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Expanded(child: _count(context, '$submitted', 'Submitted')),
                    const SizedBox(
                      height: 30,
                      child: VerticalDivider(width: 16),
                    ),
                    Expanded(
                      child: _count(context, '$unsubmitted', 'Not submitted'),
                    ),
                    const SizedBox(
                      height: 30,
                      child: VerticalDivider(width: 16),
                    ),
                    Expanded(child: _count(context, '$learners', 'Advisees')),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'FILTER ADVISEES',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.4,
                  color: zMutedInk(context),
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                children: [
                  _filter(
                    context,
                    'Status',
                    _status,
                    {
                      '': 'All statuses',
                      'submitted': 'Submitted',
                      'unsubmitted': 'Not submitted',
                    },
                    (value) => _status = value,
                    primary: true,
                  ),
                  if (board.sections.length > 1 &&
                      effectiveSectionId.isNotEmpty)
                    _filter(context, 'Section', effectiveSectionId, {
                      for (final section in board.sections)
                        section['id'].toString(): section['name'].toString(),
                    }, (value) => _sectionId = value),
                ],
              ),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Showing ${rows.length} records',
                      style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => setState(() => _descending = !_descending),
                    icon: const Icon(LucideIcons.listFilter, size: 14),
                    label: Text(
                      _descending ? 'Name (Z-A)' : 'Name (A-Z)',
                      style: const TextStyle(fontSize: 12),
                    ),
                    style: TextButton.styleFrom(
                      foregroundColor: zInk(context),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 0,
                      ),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      visualDensity: VisualDensity.compact,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (rows.isEmpty)
                ZEmpty(
                  icon: board.rows.isEmpty
                      ? LucideIcons.users
                      : LucideIcons.search,
                  title: board.rows.isEmpty
                      ? 'No advisees in this section'
                      : 'No matching advisees',
                  subtitle: board.rows.isEmpty
                      ? 'Assign learners to your advisory to see their reflections.'
                      : 'Adjust your search or filters to see more records.',
                )
              else
                for (final row in rows)
                  _SelfReflectionCaseCard(
                    key: ValueKey('self-reflection-${row.key}'),
                    row: row,
                    onTap: () => _openLearner(context, row.key),
                  ),
            ],
          ),
        );
      },
    );
  }

  Widget _count(BuildContext context, String value, String label) => Text.rich(
    TextSpan(
      text: value,
      style: TextStyle(fontWeight: FontWeight.w700, color: zInk(context)),
      children: [
        TextSpan(
          text: '\n$label',
          style: TextStyle(
            fontWeight: FontWeight.w400,
            color: zMutedInk(context),
          ),
        ),
      ],
    ),
    textAlign: TextAlign.center,
    style: const TextStyle(
      fontSize: 12,
      height: 1.6,
      fontWeight: FontWeight.w600,
    ),
  );

  Future<void> _openLearner(BuildContext context, String learnerKey) async {
    final navigation = ref.read(staffNavigationHiddenProvider.notifier);
    navigation.state = true;
    try {
      await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.6,
        ),
        builder: (_) => SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(context).height * 0.6,
            child: SelfReflectionLearnerSheet(
              learnerKey: learnerKey,
              sectionId: _sectionId,
            ),
          ),
        ),
      );
    } finally {
      navigation.state = false;
    }
  }
}

class _SelfReflectionCaseCard extends StatelessWidget {
  const _SelfReflectionCaseCard({
    super.key,
    required this.row,
    required this.onTap,
  });

  final AdvisorySelfReflectionLearner row;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final latest = row.latestSubmittedAt == null
        ? 'No reflection yet'
        : 'Latest ${formatPortalDateTime(row.latestSubmittedAt)}';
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
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ZIdentityTile(name: row.name, seed: row.key),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          row.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          row.lrn.isEmpty ? '' : 'LRN ${row.lrn}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: zMutedInk(context),
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: ZStatusPill(
                      text: row.submitted ? 'Submitted' : 'Not submitted',
                      tone: row.submitted
                          ? StatusTone.green
                          : StatusTone.neutral,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  ZStatusPill(
                    text: row.count == 1 ? '1 entry' : '${row.count} entries',
                    tone: StatusTone.blue,
                  ),
                  if (!row.hasAccount)
                    const ZStatusPill(
                      text: 'No account',
                      tone: StatusTone.neutral,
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
                      latest,
                      style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                    ),
                  ),
                  Icon(
                    LucideIcons.chevronRight,
                    size: 16,
                    color: zMutedInk(context),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Read-only record of one advisee's reflection entries.
class SelfReflectionLearnerSheet extends ConsumerWidget {
  const SelfReflectionLearnerSheet({
    super.key,
    required this.learnerKey,
    required this.sectionId,
  });

  final String learnerKey;
  final String sectionId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final board = ref.watch(advisorySelfReflectionsProvider(sectionId));
    return board.when(
      loading: () => const LoadingView(layout: SkeletonLayout.profile),
      error: (error, _) => ErrorView(
        message: error,
        onRetry: () =>
            ref.invalidate(advisorySelfReflectionsProvider(sectionId)),
      ),
      data: (data) {
        final row = data.rows
            .where((item) => item.key == learnerKey)
            .firstOrNull;
        if (row == null) {
          return const Center(
            child: Text('This learner is no longer in the selected term.'),
          );
        }
        final reflections = row.reflections;
        return ColoredBox(
          color: zCard(context),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            children: [
              Row(
                children: [
                  ZIdentityTile(name: row.name, seed: row.key),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          row.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: zInk(context),
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          row.lrn.isEmpty ? 'No LRN' : 'LRN ${row.lrn}',
                          style: TextStyle(
                            fontSize: 12,
                            color: zMutedInk(context),
                          ),
                        ),
                      ],
                    ),
                  ),
                  ZCloseButton(onPressed: () => Navigator.of(context).pop()),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  ZStatusPill(
                    text: row.submitted ? 'Submitted' : 'Not submitted',
                    tone: row.submitted ? StatusTone.green : StatusTone.neutral,
                  ),
                  ZStatusPill(
                    text: reflections.length == 1
                        ? '1 entry'
                        : '${reflections.length} entries',
                    tone: StatusTone.blue,
                  ),
                  if (!row.hasAccount)
                    const ZStatusPill(
                      text: 'No account',
                      tone: StatusTone.neutral,
                    ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Divider(height: 1, color: zSoft(context)),
              ),
              if (reflections.isEmpty)
                ZEmpty(
                  icon: LucideIcons.bookOpen,
                  title: row.hasAccount
                      ? 'No reflection entries yet'
                      : 'No Zentra account yet',
                  subtitle: row.hasAccount
                      ? 'This learner has not submitted a reflection for the selected term.'
                      : 'This learner cannot submit a reflection until their account is activated.',
                  compact: true,
                )
              else
                for (final entry in reflections)
                  SelfReflectionEntryTile(
                    key: ValueKey('adviser-reflection-${entry.id}'),
                    entry: entry,
                  ),
            ],
          ),
        );
      },
    );
  }
}
