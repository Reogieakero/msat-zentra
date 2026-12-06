import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/widget_previews.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/session.dart';
import '../../design/screen_search.dart';
import '../../design/theme.dart';
import '../../design/tokens.dart';
import '../../shared/term_context_bar.dart';
import '../../shared/widgets.dart';
import '../teacher/classes_data.dart';
import 'overview_components.dart';
import 'overview_data.dart';
import 'overview_insights.dart';

/// A compact staff landing page, not a second reporting dashboard.
///
/// Presentation follows the web teacher overview: amber figures and board
/// icons, monochrome ink for copy, bordered boards with a title row and a
/// counts/actions slot. Data sources are unchanged.
class OverviewPage extends ConsumerStatefulWidget {
  const OverviewPage({super.key});
  @override
  ConsumerState<OverviewPage> createState() => _OverviewPageState();
}

class _OverviewPageState extends ConsumerState<OverviewPage>
    with WidgetsBindingObserver {
  Timer? _timer;
  Future<void>? _refreshFlight;
  // True only for a user pull-to-refresh: the board swaps to its shimmer twin
  // while the data reloads, instead of repainting the previous snapshot.
  bool _pullRefreshing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (_visible) unawaited(_refresh());
    });
  }

  bool get _visible =>
      mounted &&
      (WidgetsBinding.instance.lifecycleState == null ||
          WidgetsBinding.instance.lifecycleState ==
              AppLifecycleState.resumed) &&
      ModalRoute.of(context)?.isCurrent == true &&
      TickerMode.valuesOf(context).enabled;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _visible) unawaited(_refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> _refresh() =>
      _refreshFlight ??= _reload().whenComplete(() => _refreshFlight = null);

  Future<void> _onPullRefresh() async {
    if (_pullRefreshing) return;
    setState(() => _pullRefreshing = true);
    try {
      await _refresh();
    } finally {
      if (mounted) setState(() => _pullRefreshing = false);
    }
  }

  Future<void> _reload() async {
    if (!mounted) return;
    // Share Class's published load and timing configuration.
    ref.invalidate(teachingWeekProvider);
    final futures = <Future<Object?>>[
      ref.refresh(overviewProvider.future),
      ref.refresh(overviewAttentionCountProvider.future),
      ref.refresh(overviewScheduleProvider.future),
      ref.refresh(overviewInsightsProvider.future),
    ];
    // Each section owns its error; keep the refresh indicator until all settle.
    await Future.wait(
      futures.map(
        (future) =>
            future.then<void>((_) {}, onError: (Object _, StackTrace _) {}),
      ),
    );
  }

  Future<void> _open(String path) async {
    await context.push(path);
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(overviewSummaryProvider);
    final attention = ref.watch(overviewAttentionProvider);
    final insights = ref.watch(overviewInsightsProvider);
    final term = ref.watch(termProvider);
    // The staff shell already names this screen in the header.
    final inShell = ScreenSearchScope.maybeOf(context) != null;
    final isAdviser = summary.asData?.value.isAdviser == true;
    final accent = ZDesk.dataAccent(context);
    return RefreshIndicator(
      onRefresh: _onPullRefresh,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        // The scaffold's extendBody already folds the floating tab bar into the
        // bottom inset, so 16 is exactly the gap above the bar.
        padding: EdgeInsets.fromLTRB(
          16,
          16,
          16,
          16 + MediaQuery.paddingOf(context).bottom,
        ),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!inShell) ...[
                  const ZContentHeader(
                    title: 'Overview',
                    icon: LucideIcons.layoutDashboard,
                  ),
                  const SizedBox(height: 14),
                ],
                ZTermContextBar(term: term),
                const SizedBox(height: 12),
                if (_pullRefreshing)
                  _OverviewPullSkeleton(accent: accent)
                else ...[
                  KeyedSubtree(
                    key: const ValueKey('overview-stats-panel'),
                    child: summary.when(
                      loading: () => const OverviewStatsSkeleton(),
                      error: (error, _) => OverviewStatDeck(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: OverviewInlineError(
                            error: error,
                            retry: () => ref.invalidate(overviewProvider),
                          ),
                        ),
                      ),
                      data: (data) =>
                          OverviewStats(summary: data, onOpen: _open),
                    ),
                  ),
                  const SizedBox(height: 18),
                  OverviewBoard(
                    accentColor: accent,
                    title: 'Needs attention',
                    child: _attention(summary, attention),
                  ),
                  const SizedBox(height: 18),
                  if (summary.isLoading)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: _riskMixBoard(insights)),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: OverviewBoard(
                            title: 'Risk factors',
                            child: OverviewDonutSkeleton(),
                          ),
                        ),
                      ],
                    )
                  else if (summary.asData?.value.hasRiskFactors == true)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: _riskMixBoard(insights)),
                        const SizedBox(width: 12),
                        Expanded(
                          child: OverviewBoard(
                            title: 'Risk factors',
                            child: OverviewRiskFactors(
                              academic:
                                  summary.asData?.value.factorAcademic ?? 0,
                              attendance:
                                  summary.asData?.value.factorAttendance ?? 0,
                              behavioral:
                                  summary.asData?.value.factorBehavioral ?? 0,
                              showBehavioral:
                                  summary.asData?.value.isAdviser == true,
                            ),
                          ),
                        ),
                      ],
                    )
                  else
                    _riskMixBoard(insights),
                  const SizedBox(height: 16),
                  OverviewBoard(
                    accentColor: accent,
                    title: 'Attendance, day by day',
                    trailing: Text(
                      'Last 5 school days',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w500,
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                    child: insights.when(
                      loading: () => const SkeletonBox(height: 180, radius: 16),
                      error: (error, _) => OverviewInlineError(
                        error: error,
                        retry: () => ref.invalidate(overviewInsightsProvider),
                      ),
                      data: (data) => OverviewDailyAttendance(insights: data),
                    ),
                  ),
                ],
                const SizedBox(height: 18),
                _sectionLabel('QUICK ACTIONS'),
                const SizedBox(height: 8),
                OverviewQuickActions(isAdviser: isAdviser, onOpen: _open),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Risk mix card: a donut plus legend, no header icon.
  Widget _riskMixBoard(AsyncValue<OverviewInsights> insights) => OverviewBoard(
    title: 'Risk mix',
    child: insights.when(
      loading: () => const OverviewDonutSkeleton(),
      error: (error, _) => OverviewInlineError(
        error: error,
        retry: () => ref.invalidate(overviewInsightsProvider),
      ),
      data: (data) => OverviewRiskMix(insights: data),
    ),
  );

  /// Small uppercase desk label above an unboxed section (quick actions).
  Widget _sectionLabel(String text) {
    final theme = Theme.of(context);
    return Row(
      children: [
        Container(
          width: 3,
          height: 12,
          decoration: BoxDecoration(
            color: ZDesk.dataAccent(context).withValues(alpha: 0.85),
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 8),
        Text(
          text,
          style: theme.textTheme.labelSmall?.copyWith(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.9,
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }

  Widget _attention(
    AsyncValue<OverviewSummary> summary,
    AsyncValue<OverviewAttention> attention,
  ) {
    final data = summary.asData?.value;
    final pending = attention.asData?.value.pendingAssessments;
    final support = data?.isAdviser == true ? data?.supportCount : null;
    final clear =
        pending == 0 && data != null && (!data.isAdviser || support == 0);
    // Two supported, actionable summaries. Never enumerate learners/history here.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        attention.when(
          loading: () => const Column(
            children: [
              OverviewAttentionSkeleton(),
              OverviewAttentionSkeleton(),
            ],
          ),
          error: (error, _) => OverviewInlineError(
            error: error,
            retry: () => ref.invalidate(overviewAttentionCountProvider),
          ),
          data: (data) {
            final count = data.pendingAssessments;
            if (count == null) {
              return OverviewActionRequired(
                message: 'Grading summary is unavailable.',
                action: 'Check Gradebook',
                onAction: () => _open('/workspace/gradebook'),
              );
            }
            if (count == 0) return const SizedBox.shrink();
            return OverviewAttentionRow(
              title:
                  '$count assessment${count == 1 ? '' : 's'} with missing scores',
              subtitle: 'Review and enter scores in Gradebook.',
              onTap: () => _open('/workspace/gradebook'),
            );
          },
        ),
        if (data?.isAdviser == true) ...[
          if (support == null)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text('Your advisory support summary is unavailable.'),
            ),
          if (support != null && support > 0)
            Padding(
              padding: EdgeInsets.only(
                top: pending != null && pending > 0 ? 8 : 0,
              ),
              child: OverviewAttentionRow(
                tone: OverviewAttentionTone.danger,
                title:
                    '$support learner${support == 1 ? '' : 's'} may need support',
                subtitle: 'Review your advisory list and risk indicators.',
                onTap: () => _open('/adviser/advisory'),
              ),
            ),
        ],
        if (data == null && summary.hasError)
          const Text(
            'Learner support checks are unavailable. Retry the overview summary above.',
          ),
        if (clear)
          OverviewAllClear(
            text: data.isAdviser
                ? 'No missing scores or advisory risk alerts from these checks.'
                : 'No missing scores from these checks.',
          ),
      ],
    );
  }
}

class OverviewQuickActions extends StatelessWidget {
  const OverviewQuickActions({
    super.key,
    required this.isAdviser,
    required this.onOpen,
  });
  final bool isAdviser;
  final ValueChanged<String> onOpen;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      // Two tiles per row, each carrying its own one-line caption.
      const gap = 10.0;
      final tileWidth = math.max(0.0, (constraints.maxWidth - gap) / 2);
      final actions = [
        (
          label: 'Chat with Bama',
          subtitle: 'Ask about your advisees',
          icon: LucideIcons.messageCircle,
          path: '/adviser/bama',
          enabled: isAdviser,
        ),
        (
          label: 'Enter grades',
          subtitle: 'Record scores in the gradebook',
          icon: LucideIcons.notebookPen,
          path: '/workspace/gradebook',
          enabled: true,
        ),
        (
          label: 'Take attendance',
          subtitle: 'Mark today\'s classes',
          icon: LucideIcons.clipboardCheck,
          path: '/workspace/attendance',
          enabled: true,
        ),
        (
          label: 'My schedule',
          subtitle: 'Check your class',
          icon: LucideIcons.calendarClock,
          path: '/workspace/schedule',
          enabled: true,
        ),
      ];
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final action in actions)
            SizedBox(
              width: tileWidth,
              child: _OverviewActionTile(
                label: action.label,
                subtitle: action.subtitle,
                icon: action.icon,
                onTap: action.enabled ? () => onOpen(action.path) : null,
              ),
            ),
        ],
      );
    },
  );
}

/// Pull-to-refresh twin of the overview boards: the same section rhythm the
/// loaded board paints, so a manual reload shows shimmer placeholders instead
/// of the stale numbers. Static by design (the surrounding boards own motion).
class _OverviewPullSkeleton extends StatelessWidget {
  const _OverviewPullSkeleton({required this.accent});
  final Color accent;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const OverviewStatsSkeleton(),
      const SizedBox(height: 18),
      OverviewBoard(
        accentColor: accent,
        title: 'Needs attention',
        child: const Column(
          children: [OverviewAttentionSkeleton(), OverviewAttentionSkeleton()],
        ),
      ),
      const SizedBox(height: 18),
      const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: OverviewBoard(
              title: 'Risk mix',
              child: OverviewDonutSkeleton(),
            ),
          ),
          SizedBox(width: 12),
          Expanded(
            child: OverviewBoard(
              title: 'Risk factors',
              child: OverviewDonutSkeleton(),
            ),
          ),
        ],
      ),
      const SizedBox(height: 16),
      OverviewBoard(
        accentColor: accent,
        title: 'Attendance, day by day',
        trailing: const SkeletonBox(width: 84, height: 10, radius: 3),
        child: const SkeletonBox(height: 180, radius: 16),
      ),
    ],
  );
}

class OverviewStats extends StatelessWidget {
  const OverviewStats({super.key, required this.summary, required this.onOpen});
  final OverviewSummary summary;
  final ValueChanged<String> onOpen;

  @override
  Widget build(BuildContext context) => OverviewStatsGrid(
    carded: true,
    items: [
      OverviewStatItem(
        label: 'Classes',
        value: summary.classCount,
        path: '/workspace/classes',
      ),
      OverviewStatItem(
        label: summary.isAdviser ? 'Advisees' : 'Learners',
        value: summary.learnerCount,
        path: summary.isAdviser ? '/adviser/advisory' : '/workspace/classes',
      ),
      if (summary.isAdviser)
        OverviewStatItem(
          label: 'Need support',
          value: summary.supportCount,
          path: '/adviser/advisory',
        ),
    ],
    onOpen: onOpen,
  );
}

class _OverviewActionTile extends StatelessWidget {
  const _OverviewActionTile({
    required this.label,
    required this.subtitle,
    required this.icon,
    this.onTap,
  });
  final String label;
  final String subtitle;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final enabled = onTap != null;
    final accent = ZDesk.dataAccent(context);
    final iconColor = enabled ? accent : theme.colorScheme.onSurfaceVariant;
    final chip = Container(
      width: 30,
      height: 30,
      decoration: BoxDecoration(
        color: enabled
            ? accent.withValues(alpha: 0.12)
            : theme.colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(ZTokens.radiusMd),
      ),
      child: Icon(icon, size: 17, color: iconColor),
    );
    return OutlinedButton(
      onPressed: onTap,
      style: ButtonStyle(
        alignment: Alignment.centerLeft,
        minimumSize: const WidgetStatePropertyAll(Size(48, 92)),
        padding: const WidgetStatePropertyAll(EdgeInsets.all(12)),
        animationDuration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : ZTokens.micro,
        shape: WidgetStatePropertyAll(
          RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(ZTokens.radiusXl),
          ),
        ),
        foregroundColor: WidgetStateProperty.resolveWith(
          (states) => states.contains(WidgetState.disabled)
              ? theme.colorScheme.onSurfaceVariant
              : theme.colorScheme.onSurface,
        ),
        backgroundColor: WidgetStatePropertyAll(
          theme.cardTheme.color ?? theme.colorScheme.surface,
        ),
        side: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.disabled)) {
            return BorderSide(
              color: theme.colorScheme.outline.withValues(alpha: 0.8),
            );
          }
          if (states.contains(WidgetState.focused)) {
            return BorderSide(color: accent, width: 1.5);
          }
          if (states.contains(WidgetState.pressed) ||
              states.contains(WidgetState.hovered)) {
            return BorderSide(color: accent.withValues(alpha: 0.65));
          }
          return BorderSide(color: accent.withValues(alpha: 0.30));
        }),
        overlayColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.focused) ||
              states.contains(WidgetState.pressed)) {
            return accent.withValues(alpha: 0.10);
          }
          if (states.contains(WidgetState.hovered)) {
            return accent.withValues(alpha: 0.05);
          }
          return Colors.transparent;
        }),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              chip,
              const Spacer(),
              if (enabled)
                Icon(
                  LucideIcons.chevronRight,
                  size: 18,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleSmall,
          ),
          const SizedBox(height: 2),
          Text(
            enabled ? subtitle : 'Advisers only',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodySmall?.copyWith(
              fontSize: 11,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

@Preview(
  name: 'Compact Overview actions',
  group: 'Overview',
  size: Size(390, 280),
)
Widget overviewQuickActionsPreview() => MaterialApp(
  theme: zDarkTheme(deskCanvas: true),
  home: Scaffold(
    body: Padding(
      padding: const EdgeInsets.all(16),
      child: OverviewQuickActions(isAdviser: true, onOpen: (_) {}),
    ),
  ),
);

@Preview(
  name: 'Overview actions · subject teacher',
  group: 'Overview',
  size: Size(390, 280),
)
Widget overviewTeacherActionsPreview() => MaterialApp(
  theme: zDarkTheme(deskCanvas: true),
  home: Scaffold(
    body: Padding(
      padding: const EdgeInsets.all(16),
      child: OverviewQuickActions(isAdviser: false, onOpen: (_) {}),
    ),
  ),
);
