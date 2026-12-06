import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/session.dart';
import '../../design/overview_theme.dart';
import '../../design/tokens.dart';
import '../../shared/widgets.dart';
import '../../shared/term_context_bar.dart';
import '../adviser/schedule_timing.dart';
import '../auth/link_classes_card.dart';
import 'classes_data.dart';

class ClassesPage extends ConsumerStatefulWidget {
  const ClassesPage({super.key});

  @override
  ConsumerState<ClassesPage> createState() => _ClassesPageState();
}

class _ClassesPageState extends ConsumerState<ClassesPage>
    with WidgetsBindingObserver {
  Timer? _poll;
  bool _refreshing = false;
  // True only for a user pull-to-refresh so the board paints the shimmer twin
  // while the load reloads instead of keeping the previous cards.
  bool _pullRefreshing = false;

  static DateTime _todayDate() {
    final now = philippineTime(DateTime.now());
    return DateTime.utc(now.year, now.month, now.day);
  }

  bool get _visible => mounted && (ModalRoute.of(context)?.isCurrent ?? true);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(const Duration(seconds: 20), (_) {
      final lifecycle = WidgetsBinding.instance.lifecycleState;
      if (_visible &&
          (lifecycle == null || lifecycle == AppLifecycleState.resumed)) {
        unawaited(_refresh());
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _visible) unawaited(_refresh());
  }

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> _refresh() async {
    if (_refreshing) return;
    _refreshing = true;
    try {
      ref.invalidate(teachingWeekProvider);
      await ref.read(teachingWeekProvider.future);
    } catch (_) {
      // The provider displays a retryable, user-safe error.
    } finally {
      _refreshing = false;
    }
  }

  Future<void> _onPullRefresh() async {
    if (_pullRefreshing) return;
    setState(() => _pullRefreshing = true);
    try {
      await _refresh();
    } finally {
      if (mounted) setState(() => _pullRefreshing = false);
    }
  }

  String _time(int minute) {
    final hour = minute ~/ 60;
    return '${hour % 12 == 0 ? 12 : hour % 12}:${(minute % 60).toString().padLeft(2, '0')} ${hour < 12 ? 'AM' : 'PM'}';
  }

  /// Every published slot of one class, grouped by its time so a class that
  /// meets twice a week reads as `Mon, Wed · 8:00 AM – 9:00 AM`.
  String _timingFor(TeachingWeek week, TeachingClass entry) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final slots = week.periods
        .where((slot) => slot.classId == entry.id)
        .toList();
    if (slots.isEmpty) return 'Schedule not published';
    final groups = <String, ({int start, int end, Set<int> days})>{};
    for (final slot in slots) {
      final period = week.config.periods[slot.period];
      final key = '${period.start}|${period.end}';
      final group = groups[key];
      if (group != null) {
        group.days.add(slot.day);
      } else {
        groups[key] = (start: period.start, end: period.end, days: {slot.day});
      }
    }
    final sorted = groups.values.toList()
      ..sort((a, b) => a.start.compareTo(b.start));
    return sorted
        .map((group) {
          final labels = (group.days.toList()..sort())
              .map((day) => day >= 1 && day <= 7 ? days[day - 1] : 'Day $day')
              .join(', ');
          return '$labels · ${_time(group.start)} – ${_time(group.end)}';
        })
        .join('\n');
  }

  /// Live / Upcoming / Done for today only; a class that doesn't meet today has
  /// no status (it is simply listed with its weekly schedule).
  String? _statusForToday(TeachingWeek week, TeachingClass entry) {
    final today = _todayDate();
    final slots = week.periods
        .where((slot) => slot.classId == entry.id && slot.day == today.weekday)
        .toList();
    if (slots.isEmpty) return null;
    final now = philippineTime(DateTime.now());
    final minutes = now.hour * 60 + now.minute;
    var upcoming = false;
    for (final slot in slots) {
      final period = week.config.periods[slot.period];
      if (minutes >= period.start && minutes <= period.end) return 'Live';
      if (minutes < period.start) upcoming = true;
    }
    return upcoming ? 'Upcoming' : 'Done';
  }

  @override
  Widget build(BuildContext context) {
    final desk = overviewScreenTheme(Theme.of(context));
    final week = ref.watch(teachingWeekProvider);
    final term = ref.watch(termProvider);
    return Theme(
      data: desk,
      child: ColoredBox(
        color: desk.scaffoldBackgroundColor,
        child: Builder(
          builder: (context) {
            if (week.valueOrNull?.linked == false) {
              return TeacherLinkPlaceholder(
                onLinked: () async {
                  ref.invalidate(teachingWeekProvider);
                  try {
                    await ref.read(teachingWeekProvider.future);
                  } catch (_) {
                    // The desk renders its own retryable error.
                  }
                },
              );
            }
            return LayoutBuilder(
              builder: (context, constraints) {
                // Centers the empty state in the visible body instead of
                // leaving it under the header (header ≈ 60px + paddings).
                final emptyHeight = math.max(
                  240.0,
                  constraints.maxHeight - 150,
                );
                return RefreshIndicator(
                  onRefresh: _onPullRefresh,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: EdgeInsets.fromLTRB(
                      12,
                      16,
                      12,
                      120 + MediaQuery.paddingOf(context).bottom,
                    ),
                    children: [
                      ZTermContextBar(term: term),
                      const SizedBox(height: 8),
                      if (_pullRefreshing)
                        const _ClassCardSkeleton()
                      else
                        week.when(
                          loading: () => const _ClassCardSkeleton(),
                          error: (error, _) =>
                              ErrorView(message: error, onRetry: _refresh),
                          data: (week) {
                            // Every class assigned to the teacher for the term,
                            // with no date filter. Alphabetical by subject.
                            final classes = [...week.classes]
                              ..sort(
                                (a, b) => a.subject.toLowerCase().compareTo(
                                  b.subject.toLowerCase(),
                                ),
                              );
                            if (classes.isEmpty) {
                              return SizedBox(
                                height: emptyHeight,
                                child: Center(
                                  child: ZEmpty(
                                    icon: LucideIcons.calendarDays,
                                    title: 'No classes',
                                    subtitle: week.periods.isEmpty
                                        ? (term == null
                                              ? 'No published classes for the selected term. Ask the school office to check your teaching load.'
                                              : 'No published classes for Term ${term.termNumber}, ${term.schoolYearName}. Ask the school office to check your teaching load or link your teacher name.')
                                        : 'Your classes have no published time slots yet. Ask the school office to publish the timetable.',
                                    actionLabel: 'Check again',
                                    onAction: _refresh,
                                  ),
                                ),
                              );
                            }
                            return Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                for (final entry in classes) ...[
                                  _classCard(
                                    context,
                                    entry,
                                    _timingFor(week, entry),
                                    _statusForToday(week, entry),
                                  ),
                                  const SizedBox(height: 12),
                                ],
                              ],
                            );
                          },
                        ),
                    ],
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }

  static Color _statusColor(ThemeData theme, String status) => switch (status) {
    'Live' || 'Done' =>
      theme.brightness == Brightness.dark
          ? const Color(0xFF05DF72)
          : const Color(0xFF008236),
    _ => theme.colorScheme.onSurfaceVariant,
  };

  Widget _classCard(
    BuildContext context,
    TeachingClass entry,
    String timing,
    String? status,
  ) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final section = entry.section.trim();
    final grade = _gradeLabel(entry.grade);

    return Material(
      color: theme.cardTheme.color,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(ZTokens.radiusXl + 3),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.7),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      elevation: 3,
      shadowColor: Colors.black.withValues(alpha: dark ? 0.55 : 0.12),
      child: InkWell(
        onTap: () async {
          await context.push(
            '/workspace/classes/${Uri.encodeComponent(entry.id)}/list',
          );
          if (mounted) unawaited(_refresh());
        },
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Header copy; the card surface itself provides the background.
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      entry.subject,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        height: 1.2,
                        letterSpacing: -0.1,
                      ),
                    ),
                  ),
                  if (status != null) ...[
                    const SizedBox(width: 10),
                    Text(
                      status,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.2,
                        color: _statusColor(theme, status),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    flex: 5,
                    child: _classMeta(
                      context,
                      icon: LucideIcons.users,
                      label: 'Section',
                      value: '$grade | ${section.isEmpty ? '—' : section}',
                      italic: true,
                    ),
                  ),
                  Container(
                    width: 1,
                    height: 32,
                    margin: const EdgeInsets.symmetric(horizontal: 12),
                    color: theme.colorScheme.outline.withValues(alpha: 0.7),
                  ),
                  Expanded(
                    flex: 5,
                    child: _classMeta(
                      context,
                      icon: LucideIcons.clock,
                      label: 'Schedule',
                      value: timing,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  static Widget _classMeta(
    BuildContext context, {
    required IconData icon,
    required String label,
    required String value,
    bool italic = false,
  }) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurfaceVariant;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, size: 13, color: muted),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                label.toUpperCase(),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  height: 1.2,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                  color: muted,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 3),
        Text(
          value,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12.5,
            height: 1.3,
            fontWeight: italic ? FontWeight.w400 : FontWeight.w600,
            fontStyle: italic ? FontStyle.italic : null,
            color: theme.colorScheme.onSurface,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
      ],
    );
  }
}

/// `G7` → `Grade 7`; anything already human-readable is left alone.
String _gradeLabel(String raw) {
  final value = raw.trim();
  final match = RegExp(r'^G(\d+)$', caseSensitive: false).firstMatch(value);
  if (match != null) return 'Grade ${match.group(1)}';
  return value.isEmpty ? 'Grade' : value;
}

/// Shimmer placeholders that mirror a class card: subject line + status, then
/// the Section/Schedule meta row, so the loading state has the same rhythm as
/// the loaded board.
class _ClassCardSkeleton extends StatelessWidget {
  const _ClassCardSkeleton();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < 4; i++) ...[
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: theme.cardTheme.color,
              borderRadius: BorderRadius.circular(ZTokens.radiusXl + 3),
              border: Border.all(
                color: theme.colorScheme.outline.withValues(alpha: 0.7),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: 0.62,
                        child: SkeletonBox(height: 16),
                      ),
                    ),
                    const SizedBox(width: 12),
                    const SkeletonBox(width: 44, height: 10),
                  ],
                ),
                const SizedBox(height: 18),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Expanded(child: _SkeletonMeta()),
                    Container(
                      width: 1,
                      height: 32,
                      margin: const EdgeInsets.symmetric(horizontal: 12),
                      color: theme.colorScheme.outline.withValues(alpha: 0.7),
                    ),
                    const Expanded(child: _SkeletonMeta()),
                  ],
                ),
              ],
            ),
          ),
          if (i < 3) const SizedBox(height: 12),
        ],
      ],
    );
  }
}

class _SkeletonMeta extends StatelessWidget {
  const _SkeletonMeta();

  @override
  Widget build(BuildContext context) => const Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      FractionallySizedBox(
        alignment: Alignment.centerLeft,
        widthFactor: 0.55,
        child: SkeletonBox(height: 9),
      ),
      SizedBox(height: 8),
      FractionallySizedBox(
        alignment: Alignment.centerLeft,
        widthFactor: 0.9,
        child: SkeletonBox(height: 12),
      ),
    ],
  );
}
