// Student portal screens — redesigned to match adviser workspace visual design.
// Read-only, self-scoped via /api/student/*.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/desk_theme.dart';
import '../../design/overview_theme.dart';
import '../../design/screen_search.dart';
import '../../design/status_palette.dart';
import '../../features/student/module_submission.dart';
import '../../shared/date_strip_selector.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';
import '../../services/portal_service.dart';
import '../adviser/schedule_timing.dart';
import '../home/overview_components.dart';
import '../portal/portal_attention.dart';
import '../portal/portal_widgets.dart';

class StudentOverviewPage extends ConsumerStatefulWidget {
  const StudentOverviewPage({super.key});
  @override
  ConsumerState<StudentOverviewPage> createState() => _StudentOverviewState();
}

class _StudentOverviewState extends ConsumerState<StudentOverviewPage> {
  Future<void> _refresh() async {
    ref.invalidate(studentHomeProvider);
    ref.invalidate(studentRiskLevelProvider);
    try {
      await ref.read(studentHomeProvider.future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ref
              .watch(studentHomeProvider)
              .when(
                loading: () => const ScreenSkeleton(
                  layout: SkeletonLayout.overview,
                  label: 'Loading overview',
                ),
                error: (error, _) => ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  children: [
                    ErrorView(
                      message: error,
                      onRetry: () => ref.invalidate(studentHomeProvider),
                    ),
                  ],
                ),
                data: (home) => _body(context, home),
              ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context, PortalHome home) {
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    final now = philippineTime(DateTime.now());
    final dayConfig = SchoolDayConfig.tryFromJson(home.config);
    final slots = home.todaySlots
        .where(
          (s) => query.isEmpty || s.subjectName.toLowerCase().contains(query),
        )
        .toList();

    // The risk lookup always evaluates the active term, so only surface it
    // while the overview shows that same term (browsing history hides it).
    final activeTermId = ref
        .watch(portalTermsResultProvider)
        .asData
        ?.value
        .activeTermId;
    final riskLevel = ref
        .watch(studentRiskLevelProvider(home.learner.studentId))
        .asData
        ?.value;
    final showRisk =
        riskLevel != null &&
        activeTermId != null &&
        home.term.id == activeTermId;

    final attention = buildPortalAttentionItems(home, portal: 'student');
    final preview = attention.take(3).toList();

    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(
        16,
        16,
        16,
        112 + MediaQuery.paddingOf(context).bottom,
      ),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _welcome(home),
              if (showRisk) ...[
                const SizedBox(height: 12),
                _riskBanner(context, riskLevel),
              ],
              const SizedBox(height: 16),
              OverviewBoard(
                icon: LucideIcons.bell,
                title: 'Needs attention',
                titleFlex: 3,
                actionFlex: 2,
                action: attention.isEmpty ? null : 'See all',
                onAction: attention.isEmpty
                    ? null
                    : () => context.push('/student/attention'),
                child: attention.isEmpty
                    ? const OverviewAllClear(
                        text: 'Nothing needs your attention right now.',
                      )
                    : Column(
                        children: [
                          for (final item in preview)
                            OverviewAttentionRow(
                              icon: item.icon,
                              title: item.title,
                              subtitle: item.subtitle,
                              onTap: () => _openAttention(context, item),
                            ),
                        ],
                      ),
              ),
              const SizedBox(height: 16),
              OverviewBoard(
                icon: LucideIcons.clock,
                title: 'Up next',
                action: 'View schedule',
                onAction: () => context.go('/student/schedule'),
                child: _upNext(context, home, slots, dayConfig, now),
              ),
              const SizedBox(height: 16),
              OverviewBoard(
                icon: LucideIcons.activity,
                title: 'At a glance',
                child: OverviewStatsGrid(
                  columns: 2,
                  items: [
                    OverviewStatItem(
                      label: 'Average',
                      value: home.average?.round(),
                      path: '/student/grades',
                    ),
                    OverviewStatItem(
                      label: 'Attendance',
                      value: home.attendance.hasMarks
                          ? home.attendance.percent
                          : null,
                      path: '/student/attendance',
                    ),
                    OverviewStatItem(
                      label: 'Overdue',
                      value: home.moduleCounts.overdue,
                      path: '/student/modules',
                    ),
                    OverviewStatItem(
                      label: 'Classes',
                      value: home.classCount,
                      path: '/student/schedule',
                    ),
                  ],
                  onOpen: (path) => context.go(path),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openAttention(
    BuildContext context,
    PortalAttentionItem item,
  ) async {
    final referral = item.referral;
    if (referral != null) {
      await showPortalReferralAttention(context, ref, referral);
      return;
    }
    final route = item.route;
    if (route != null) context.go(route);
  }

  Widget _welcome(PortalHome home) {
    final theme = Theme.of(context);
    final learner = home.learner;
    final gradeSection = [
      if (learner.gradeLevel.isNotEmpty)
        learner.gradeLevel.replaceFirst(
          RegExp(r'^Grade\s*', caseSensitive: false),
          'G',
        ),
      if (learner.sectionName != null) learner.sectionName!,
    ].join(' · ');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          learner.name.trim().isEmpty
              ? 'Welcome back.'
              : 'Welcome back,\n${learner.name}.',
          style: theme.textTheme.headlineSmall?.copyWith(
            fontSize: 21,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.3,
          ),
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            ZScopePill(
              text: home.term.schoolYearName,
              kind: ScopePillKind.schoolYear,
              compact: true,
            ),
            ZScopePill(
              text: 'Term ${home.term.termNumber}',
              kind: ScopePillKind.term,
              compact: true,
            ),
            if (gradeSection.isNotEmpty)
              ZScopePill(
                text: gradeSection,
                kind: ScopePillKind.grade,
                label: 'Grade and section',
                compact: true,
              ),
          ],
        ),
      ],
    );
  }

  Widget _riskBanner(BuildContext context, String level) {
    final theme = Theme.of(context);
    final colors = statusColors(riskTone(level), theme);
    final normalized = level.toLowerCase();
    final low = normalized == 'low';
    final message = switch (normalized) {
      'high' => 'You need extra support right now. Your adviser or guidance counselor can help.',
      'moderate' => 'Some risk factors are flagged. Your adviser can help you get back on track.',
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

  Widget _upNext(
    BuildContext context,
    PortalHome home,
    List<PortalScheduleSlot> slots,
    SchoolDayConfig? config,
    DateTime now,
  ) {
    if (slots.isEmpty) {
      final weekday = DateFormat('EEEE').format(now);
      return ZEmpty(
        icon: LucideIcons.calendarDays,
        title: 'No classes',
        subtitle: home.todaySlots.isEmpty
            ? 'No scheduled classes on $weekday.'
            : 'No classes match your search.',
      );
    }
    final windows = <({PortalScheduleSlot slot, int start, int end})>[];
    if (config != null) {
      for (final slot in slots) {
        if (slot.period < 0 || slot.period >= config.periods.length) continue;
        final window = config.periods[slot.period];
        windows.add((slot: slot, start: window.start, end: window.end));
      }
    }
    windows.sort((a, b) => a.start.compareTo(b.start));
    if (windows.isEmpty) {
      // No timing config in the payload: still show the first class.
      return PortalUpNextClass(slot: slots.first, live: false);
    }
    final minutes = now.hour * 60 + now.minute;
    final next = windows.where((w) => w.end > minutes).firstOrNull;
    if (next == null) {
      return const OverviewBoardNote('No more scheduled classes today.');
    }
    return PortalUpNextClass(
      slot: next.slot,
      start: next.start,
      end: next.end,
      live: minutes >= next.start && minutes < next.end,
    );
  }
}

// ---------------------------------------------------------------------------
// Grades Page
// ---------------------------------------------------------------------------

class StudentGradesPage extends ConsumerStatefulWidget {
  const StudentGradesPage({super.key});
  @override
  ConsumerState<StudentGradesPage> createState() => _StudentGradesState();
}

class _StudentGradesState extends ConsumerState<StudentGradesPage> {
  String _lastQuery = '';
  String _lastTerm = '';
  bool _descending = false;

  Future<void> _refresh() async {
    ref.invalidate(studentGradesProvider);
    try {
      await ref.read(studentGradesProvider.future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: LayoutBuilder(
          builder: (context, constraints) =>
              _content(context, compact: constraints.maxHeight < 650),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool compact}) {
    final term = portalScopeTerm(ref);
    final termKey = '${term?.schoolYearId}:${term?.id}';
    if (_lastTerm != termKey) {
      _lastTerm = termKey;
    }
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (_lastQuery != query) {
      _lastQuery = query;
    }
    final gradesAsync = ref.watch(studentGradesProvider);
    return RefreshIndicator(
      onRefresh: _refresh,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
              child: _header(context, gradesAsync, compact: compact),
            ),
          ),
          gradesAsync.when(
            loading: () => const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ZSkeletonList(),
              ),
            ),
            error: (error, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: ErrorView(
                message: error,
                onRetry: () => ref.invalidate(studentGradesProvider),
              ),
            ),
            data: (data) => _list(context, data, query),
          ),
          SliverToBoxAdapter(
            child: SizedBox(height: 112 + MediaQuery.paddingOf(context).bottom),
          ),
        ],
      ),
    );
  }

  Widget _header(
    BuildContext context,
    AsyncValue<PortalGrades> gradesAsync, {
    required bool compact,
  }) {
    final term = portalScopeTerm(ref);
    final learner = ref.watch(studentMeProvider).asData?.value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          ZContentHeader(
            title: 'Grades',
            icon: Icons.grade_outlined,
            description: 'All your subjects this term. Tap one to see assessment scores.',
          ),
          const SizedBox(height: 12),
        ],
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
            PortalGradeSectionPill(
              gradeLevel: learner?.gradeLevel,
              sectionName: learner?.sectionName,
            ),
          ],
        ),
      ],
    );
  }

  Widget _list(BuildContext context, PortalGrades data, String query) {
    final theme = Theme.of(context);
    final termNumber =
        data.term?.termNumber ?? portalScopeTerm(ref)?.termNumber;
    final grades =
        data.grades
            .where(
              (g) =>
                  query.isEmpty || g.subjectName.toLowerCase().contains(query),
            )
            .toList()
          ..sort(
            (a, b) => _descending
                ? b.subjectName.toLowerCase().compareTo(
                    a.subjectName.toLowerCase(),
                  )
                : a.subjectName.toLowerCase().compareTo(
                    b.subjectName.toLowerCase(),
                  ),
          );
    return SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: PortalGradeSummaryCard(grades: data.grades),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Showing ${grades.length} subjects',
                    style: TextStyle(
                      fontSize: 12,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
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
                    foregroundColor: theme.colorScheme.onSurface,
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
          ),
        ),
        if (grades.isEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: ZEmpty(
                icon: Icons.grade_outlined,
                title: data.grades.isEmpty
                    ? 'No subjects yet'
                    : 'No subjects match',
                subtitle: data.grades.isEmpty
                    ? 'No published subjects for this term. Ask the school office to check your section schedule.'
                    : 'Try a different search.',
              ),
            ),
          )
        else
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
            sliver: SliverList.separated(
              itemCount: grades.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final grade = grades[index];
                return PortalGradeCard(
                  grade: grade,
                  termNumber: termNumber,
                  onTap: () => context.push(
                    '/student/grades/${Uri.encodeComponent(grade.subjectId)}',
                    extra: grade.subjectName,
                  ),
                );
              },
            ),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Attendance Page
// ---------------------------------------------------------------------------

class StudentAttendancePage extends ConsumerStatefulWidget {
  const StudentAttendancePage({super.key});
  @override
  ConsumerState<StudentAttendancePage> createState() =>
      _StudentAttendanceState();
}

class _StudentAttendanceState extends ConsumerState<StudentAttendancePage> {
  String _lastQuery = '';
  String _lastTerm = '';
  bool _descending = false;

  Future<void> _refresh() async {
    markPortalFresh();
    ref.invalidate(studentAttendanceProvider);
    try {
      await ref.read(studentAttendanceProvider.future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: LayoutBuilder(
          builder: (context, constraints) =>
              _content(context, compact: constraints.maxHeight < 650),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool compact}) {
    final term = portalScopeTerm(ref);
    final termKey = '${term?.schoolYearId}:${term?.id}';
    if (_lastTerm != termKey) {
      _lastTerm = termKey;
    }
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (_lastQuery != query) {
      _lastQuery = query;
    }
    final attendanceAsync = ref.watch(studentAttendanceProvider);
    return RefreshIndicator(
      onRefresh: _refresh,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
              child: _header(context, attendanceAsync, compact: compact),
            ),
          ),
          attendanceAsync.when(
            loading: () => const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ZSkeletonList(),
              ),
            ),
            error: (error, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: ErrorView(
                message: error,
                onRetry: () => ref.invalidate(studentAttendanceProvider),
              ),
            ),
            data: (data) => _list(context, data, query),
          ),
          SliverToBoxAdapter(
            child: SizedBox(height: 112 + MediaQuery.paddingOf(context).bottom),
          ),
        ],
      ),
    );
  }

  Widget _header(
    BuildContext context,
    AsyncValue<PortalAttendance> attendanceAsync, {
    required bool compact,
  }) {
    final term = portalScopeTerm(ref);
    final learner = ref.watch(studentMeProvider).asData?.value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          ZContentHeader(
            title: 'Attendance',
            icon: Icons.fact_check_outlined,
            description: 'Your attendance by class. Tap a class to see its log and heatmap.',
          ),
          const SizedBox(height: 12),
        ],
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
            PortalGradeSectionPill(
              gradeLevel: learner?.gradeLevel,
              sectionName: learner?.sectionName,
            ),
          ],
        ),
      ],
    );
  }

  Widget _list(BuildContext context, PortalAttendance data, String query) {
    final theme = Theme.of(context);
    final s = data.summary;
    final bySubject =
        data.bySubject
            .where(
              (sub) =>
                  query.isEmpty ||
                  sub.subjectName.toLowerCase().contains(query),
            )
            .toList()
          ..sort(
            (a, b) => _descending
                ? b.subjectName.toLowerCase().compareTo(
                    a.subjectName.toLowerCase(),
                  )
                : a.subjectName.toLowerCase().compareTo(
                    b.subjectName.toLowerCase(),
                  ),
          );

    return SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: PortalAttendanceRateCard(summary: s),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Showing ${bySubject.length} classes',
                    style: TextStyle(
                      fontSize: 12,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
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
                    foregroundColor: theme.colorScheme.onSurface,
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
          ),
        ),
        if (bySubject.isNotEmpty)
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
            sliver: SliverList.separated(
              itemCount: bySubject.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final sub = bySubject[index];
                return PortalSubjectCard(
                  seed: sub.subjectId,
                  title: sub.subjectName,
                  subtitle:
                      sub.teacherName != null && sub.teacherName!.isNotEmpty
                      ? sub.teacherName!
                      : sub.subjectCode,
                  trailing: ZStatusPill(
                    text: sub.hasMarks
                        ? '${attendancePercentLabel(sub.rate)}%'
                        : 'No marks',
                    tone: !sub.hasMarks
                        ? StatusTone.neutral
                        : sub.rate < 0.8
                        ? StatusTone.red
                        : StatusTone.green,
                    label: 'Present rate',
                  ),
                  footer: sub.hasMarks ? '' : 'No attendance marks yet',
                  footerChild: sub.hasMarks
                      ? PortalAttendanceBreakdown(
                          present: sub.present,
                          absent: sub.absent,
                          late: sub.late,
                          excused: sub.excused,
                        )
                      : null,
                  onTap: () => context.push(
                    '/student/attendance/${Uri.encodeComponent(sub.subjectId)}',
                    extra: sub.subjectName,
                  ),
                );
              },
            ),
          )
        else
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: ZEmpty(
                icon: Icons.calendar_month_outlined,
                title: data.bySubject.isEmpty
                    ? 'No classes yet'
                    : 'No matching classes',
                subtitle: data.bySubject.isEmpty
                    ? 'No published classes for this term. Ask the school office to check your section schedule.'
                    : 'Try a different search.',
              ),
            ),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Schedule Page
// ---------------------------------------------------------------------------

class StudentSchedulePage extends ConsumerStatefulWidget {
  const StudentSchedulePage({super.key});
  @override
  ConsumerState<StudentSchedulePage> createState() => _StudentScheduleState();
}

class _StudentScheduleState extends ConsumerState<StudentSchedulePage> {
  String _lastQuery = '';
  String _lastTerm = '';
  late final DateTime _dateAnchor;
  late DateTime _selectedDate;
  String _classFilter = 'All';

  @override
  void initState() {
    super.initState();
    // The administrator can declare a no-class day at any time; ask the server
    // on entry instead of replaying the 10-minute schedule cache. Offline still
    // falls back to the saved copy.
    markPortalFresh();
    final now = philippineTime(DateTime.now());
    _dateAnchor = DateTime.utc(now.year, now.month, now.day);
    _selectedDate = _dateAnchor;
    _lastTerm = '';
  }

  (DateTime, DateTime) _bounds(PortalTerm? term) {
    var first = _dateAnchor.subtract(const Duration(days: 10000));
    var last = DateTime.utc(9999, 12, 31);
    final start = term?.startDate;
    final end = term?.endDate;
    if (start != null) {
      final parsed = DateTime.tryParse(start);
      if (parsed != null) {
        first = DateTime.utc(parsed.year, parsed.month, parsed.day);
      }
    }
    if (end != null) {
      final parsed = DateTime.tryParse(end);
      if (parsed != null) {
        last = DateTime.utc(parsed.year, parsed.month, parsed.day);
      }
    }
    return (first, last);
  }

  void _syncTerm(PortalTerm? term) {
    final (first, last) = _bounds(term);
    var target = _dateAnchor;
    if (target.isBefore(first)) target = first;
    if (target.isAfter(last)) target = last;
    _selectedDate = target;
  }

  Future<void> _refresh() async {
    // A no-class declaration changes this payload; ask the server instead of
    // replaying the cached schedule.
    markPortalFresh();
    ref.invalidate(studentScheduleProvider);
    try {
      await ref.read(studentScheduleProvider.future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: LayoutBuilder(
          builder: (context, constraints) =>
              _content(context, compact: constraints.maxHeight < 650),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool compact}) {
    final term = portalScopeTerm(ref);
    final termKey = '${term?.schoolYearId}:${term?.id}';
    if (_lastTerm != termKey) {
      _lastTerm = termKey;
      _syncTerm(term);
      _classFilter = 'All';
    }
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (_lastQuery != query) {
      _lastQuery = query;
    }
    final scheduleAsync = ref.watch(studentScheduleProvider);
    return RefreshIndicator(
      onRefresh: _refresh,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
              child: _header(context, scheduleAsync, compact: compact),
            ),
          ),
          scheduleAsync.when(
            loading: () => const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ZSkeletonList(),
              ),
            ),
            error: (error, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: ErrorView(
                message: error,
                onRetry: () => ref.invalidate(studentScheduleProvider),
              ),
            ),
            data: (data) => _list(context, data, query),
          ),
          SliverToBoxAdapter(
            child: SizedBox(height: 112 + MediaQuery.paddingOf(context).bottom),
          ),
        ],
      ),
    );
  }

  Widget _header(
    BuildContext context,
    AsyncValue<PortalSchedule> scheduleAsync, {
    required bool compact,
  }) {
    final term = portalScopeTerm(ref);
    final learner = ref.watch(studentMeProvider).asData?.value;
    final sectionName = scheduleAsync.asData?.value.sectionName;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          ZContentHeader(
            title: 'Class Schedule',
            icon: LucideIcons.bookOpen,
            description: 'Your classes and weekly schedule.',
          ),
          const SizedBox(height: 12),
        ],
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
            PortalGradeSectionPill(
              gradeLevel: learner?.gradeLevel,
              sectionName: sectionName ?? learner?.sectionName,
            ),
          ],
        ),
      ],
    );
  }

  Widget _list(BuildContext context, PortalSchedule data, String query) {
    final theme = Theme.of(context);
    final today = _dateAnchor;
    final now = philippineTime(DateTime.now());
    final nowMinute = now.hour * 60 + now.minute;
    final day = _selectedDate.weekday;
    final config = SchoolDayConfig.tryFromJson(data.config);
    final (first, last) = _bounds(portalScopeTerm(ref));
    final noClass = data.noClassOn(_selectedDate);

    final searchMatches = data.slots
        .where(
          (s) => query.isEmpty || s.subjectName.toLowerCase().contains(query),
        )
        .toList();
    final daySlots = searchMatches.where((s) => s.day == day).toList()
      ..sort((a, b) => a.period.compareTo(b.period));
    // A cancelled meetup is not a class on this date. A whole-day declaration
    // removes all of them; an AM/PM one only removes that half.
    final openSlots = [
      for (final slot in daySlots)
        if (!(noClass?.blocksPeriod(
              slot.period,
              config?.lunchAfterPeriod,
            ) ??
            false))
          slot,
    ];

    bool completed(PortalScheduleSlot slot) {
      final window =
          config != null &&
              slot.period >= 0 &&
              slot.period < config.periods.length
          ? config.periods[slot.period]
          : null;
      if (window == null) return _selectedDate.isBefore(today);
      if (_selectedDate.isBefore(today)) return true;
      return _selectedDate.isAtSameMomentAs(today) && nowMinute >= window.end;
    }

    final filtered = openSlots.where((slot) {
      if (_classFilter == 'All') return true;
      final done = completed(slot);
      return _classFilter == 'Completed' ? done : !done;
    }).toList();
    final count = filtered.length;
    // The date itself is cancelled for every class that day (whole-day, or an
    // AM/PM half that holds all of the day's meets).
    final cancelledDay = noClass != null && openSlots.isEmpty ? noClass : null;

    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DateStripSelector(
              selectedDate: _selectedDate,
              today: today,
              firstDate: first,
              lastDate: last,
              stripKey: const ValueKey('student-class-date-selector'),
              pickerHelpText: 'Choose class date',
              hasEvent: (date) =>
                  data.noClassOn(date)?.isWholeDay != true &&
                  data.slots.any((slot) => slot.day == date.weekday),
              onChanged: (date) => setState(
                () => _selectedDate = DateTime.utc(
                  date.year,
                  date.month,
                  date.day,
                ),
              ),
            ),
            const SizedBox(height: 8),
            if (cancelledDay != null)
              PortalNoClassPlaceholder(day: cancelledDay)
            else ...[
              if (noClass != null) ...[
                PortalNoClassNotice(day: noClass),
                const SizedBox(height: 8),
              ],
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Showing $count ${count == 1 ? 'class' : 'classes'}',
                      style: TextStyle(
                        fontSize: 12,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => setState(() {
                      const options = ['All', 'Completed', 'Pending'];
                      _classFilter =
                          options[(options.indexOf(_classFilter) + 1) %
                              options.length];
                    }),
                    icon: const Icon(LucideIcons.listFilter, size: 14),
                    label: Text(
                      _classFilter,
                      style: const TextStyle(fontSize: 12),
                    ),
                    style: TextButton.styleFrom(
                      foregroundColor: theme.colorScheme.onSurface,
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
              if (count == 0)
                ZEmpty(
                  icon: LucideIcons.calendarDays,
                  title: data.slots.isEmpty
                      ? 'No classes yet'
                      : query.isNotEmpty
                      ? 'No classes match'
                      : _classFilter == 'All'
                      ? 'No classes'
                      : 'No ${_classFilter.toLowerCase()} classes',
                  subtitle: data.slots.isEmpty
                      ? 'No published classes for this term. Ask the school office to check your section schedule.'
                      : query.isNotEmpty
                      ? 'Try a different search.'
                      : _classFilter != 'All'
                      ? 'No ${_classFilter.toLowerCase()} classes for this date.'
                      : 'No scheduled classes on ${const ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][day - 1]}.',
                )
              else
                for (final slot in filtered) ...[
                  _classCard(context, slot, config),
                  const SizedBox(height: 12),
                ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _classCard(
    BuildContext context,
    PortalScheduleSlot slot,
    SchoolDayConfig? config,
  ) {
    final window =
        config != null &&
            slot.period >= 0 &&
            slot.period < config.periods.length
        ? config.periods[slot.period]
        : null;
    final timing = window == null
        ? 'Time not configured'
        : '${clockLabel(window.start)} – ${clockLabel(window.end)}';
    return PortalSubjectCard(
      seed: slot.subjectId,
      title: slot.subjectName,
      subtitle: slot.teacherName ?? slot.subjectCode,
      trailing: ZStatusPill(
        text: 'P${slot.period + 1}',
        tone: StatusTone.blue,
        label: 'Period',
      ),
      footer: timing,
    );
  }
}

// ---------------------------------------------------------------------------
// Modules Page
// ---------------------------------------------------------------------------

class StudentModulesPage extends ConsumerStatefulWidget {
  const StudentModulesPage({super.key, this.kind});

  /// `adm` opens the ADM Modules desk (ADM learners only).
  final String? kind;
  @override
  ConsumerState<StudentModulesPage> createState() => _StudentModulesState();
}

class _StudentModulesState extends ConsumerState<StudentModulesPage> {
  String _lastQuery = '';
  String _lastTerm = '';
  bool _descending = false;

  bool get _admOnly => widget.kind == 'adm';

  Future<void> _refresh() async {
    ref.invalidate(studentModulesProvider);
    try {
      await ref.read(studentModulesProvider(widget.kind).future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: LayoutBuilder(
          builder: (context, constraints) =>
              _content(context, compact: constraints.maxHeight < 650),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool compact}) {
    final term = portalScopeTerm(ref);
    final termKey = '${term?.schoolYearId}:${term?.id}';
    if (_lastTerm != termKey) {
      _lastTerm = termKey;
    }
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (_lastQuery != query) {
      _lastQuery = query;
    }
    final modulesAsync = ref.watch(studentModulesProvider(widget.kind));
    return RefreshIndicator(
      onRefresh: _refresh,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
              child: _header(context, modulesAsync, compact: compact),
            ),
          ),
          modulesAsync.when(
            loading: () => const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ZSkeletonList(),
              ),
            ),
            error: (error, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: ErrorView(
                message: error,
                onRetry: () =>
                    ref.invalidate(studentModulesProvider(widget.kind)),
              ),
            ),
            data: (data) => _list(context, data, query),
          ),
          SliverToBoxAdapter(
            child: SizedBox(height: 112 + MediaQuery.paddingOf(context).bottom),
          ),
        ],
      ),
    );
  }

  Widget _header(
    BuildContext context,
    AsyncValue<PortalModules> modulesAsync, {
    required bool compact,
  }) {
    final term = portalScopeTerm(ref);
    final generalOnly = widget.kind == 'general';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          ZContentHeader(
            title: _admOnly
                ? 'ADM Modules'
                : generalOnly
                ? 'General Post'
                : 'Modules',
            icon: generalOnly
                ? Icons.campaign_outlined
                : Icons.folder_shared_outlined,
            description: _admOnly
                ? 'Your ADM learning modules for this term.'
                : generalOnly
                ? 'Posts from your adviser for this term.'
                : 'Your learning modules for this term.',
          ),
          const SizedBox(height: 12),
        ],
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
          ],
        ),
        const SizedBox(height: 12),
        modulesAsync.when(
          data: (data) => _counterStrip(context, data.counts),
          loading: () => const SizedBox(),
          error: (_, _) => const SizedBox(),
        ),
      ],
    );
  }

  /// Same strip as the adviser Interventions desk: one soft card with the
  /// figures above their labels and hairline dividers between them.
  Widget _counterStrip(BuildContext context, PortalModuleCounts counts) {
    final entries = [
      ('${counts.all}', 'All'),
      ('${counts.submitted}', 'Submitted'),
      ('${counts.pending}', 'Pending'),
      ('${counts.overdue}', 'Overdue'),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: zSoft(context),
        border: Border.all(color: zLine(context)),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          for (final (index, entry) in entries.indexed) ...[
            if (index > 0)
              const SizedBox(height: 30, child: VerticalDivider(width: 16)),
            Expanded(child: _count(entry.$1, entry.$2)),
          ],
        ],
      ),
    );
  }

  Widget _count(String value, String label) => Text.rich(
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

  Widget _list(BuildContext context, PortalModules data, String query) {
    final theme = Theme.of(context);
    final activeTermId = ref
        .watch(portalTermsResultProvider)
        .asData
        ?.value
        .activeTermId;
    final selectedTermId = ref.watch(portalTermIdProvider);
    // Historical terms stay read-only; answers only belong to the open term.
    final canSubmit = selectedTermId == null || selectedTermId == activeTermId;
    final generalOnly = widget.kind == 'general';
    final modules = data.modules
        .where(
          (m) => query.isEmpty || m.moduleName.toLowerCase().contains(query),
        )
        .toList()
      ..sort(
        (a, b) => _descending
            ? b.moduleName.toLowerCase().compareTo(a.moduleName.toLowerCase())
            : a.moduleName.toLowerCase().compareTo(b.moduleName.toLowerCase()),
      );
    final noun = generalOnly ? 'post' : 'module';
    return SliverMainAxisGroup(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Showing ${modules.length} $noun${modules.length == 1 ? '' : 's'}',
                    style: TextStyle(
                      fontSize: 12,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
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
                    foregroundColor: theme.colorScheme.onSurface,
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
          ),
        ),
        if (modules.isEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: ZEmpty(
                icon: Icons.folder_shared_outlined,
                title: data.modules.isEmpty
                    ? (_admOnly
                          ? 'No ADM modules released yet'
                          : generalOnly
                          ? 'No general posts yet'
                          : 'No modules released yet')
                    : generalOnly
                    ? 'No posts match'
                    : 'No modules match',
                subtitle: data.modules.isEmpty
                    ? null
                    : 'Try a different search.',
              ),
            ),
          )
        else ...[
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
            sliver: SliverList.separated(
              itemCount: modules.length,
              separatorBuilder: (_, _) => const SizedBox.shrink(),
              itemBuilder: (context, index) {
                final m = modules[index];
                return PortalModuleCard(
                  module: m,
                  onSubmit: canSubmit
                      ? () => showModalBottomSheet(
                          context: context,
                          isScrollControlled: true,
                          showDragHandle: true,
                          builder: (_) => ModuleSubmissionSheet(module: m),
                        )
                      : null,
                );
              },
            ),
          ),
          if (data.totalPages > 1)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    IconButton(
                      tooltip: 'Previous page',
                      onPressed: data.page > 1
                          ? () =>
                                ref
                                        .read(portalModulePageProvider.notifier)
                                        .state =
                                    data.page - 1
                          : null,
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Text('${data.page} / ${data.totalPages}'),
                    IconButton(
                      tooltip: 'Next page',
                      onPressed: data.page < data.totalPages
                          ? () =>
                                ref
                                        .read(portalModulePageProvider.notifier)
                                        .state =
                                    data.page + 1
                          : null,
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Sessions Page
// ---------------------------------------------------------------------------

class StudentSessionsPage extends ConsumerStatefulWidget {
  const StudentSessionsPage({super.key});
  @override
  ConsumerState<StudentSessionsPage> createState() => _StudentSessionsState();
}

class _StudentSessionsState extends ConsumerState<StudentSessionsPage> {
  String _lastQuery = '';
  String _lastTerm = '';

  Future<void> _refresh() async {
    ref.invalidate(studentSessionsProvider);
    try {
      await ref.read(studentSessionsProvider.future);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: theme,
      child: ColoredBox(
        color: theme.scaffoldBackgroundColor,
        child: LayoutBuilder(
          builder: (context, constraints) =>
              _content(context, compact: constraints.maxHeight < 650),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool compact}) {
    final term = portalScopeTerm(ref);
    final termKey = '${term?.schoolYearId}:${term?.id}';
    if (_lastTerm != termKey) {
      _lastTerm = termKey;
    }
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (_lastQuery != query) {
      _lastQuery = query;
    }
    final sessionsAsync = ref.watch(studentSessionsProvider);
    return RefreshIndicator(
      onRefresh: _refresh,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
              child: _header(context, sessionsAsync, compact: compact),
            ),
          ),
          sessionsAsync.when(
            loading: () => const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: ZSkeletonList(),
              ),
            ),
            error: (error, _) => SliverFillRemaining(
              hasScrollBody: false,
              child: ErrorView(
                message: error,
                onRetry: () => ref.invalidate(studentSessionsProvider),
              ),
            ),
            data: (sessions) => _list(context, sessions, query),
          ),
          SliverToBoxAdapter(
            child: SizedBox(height: 112 + MediaQuery.paddingOf(context).bottom),
          ),
        ],
      ),
    );
  }

  Widget _header(
    BuildContext context,
    AsyncValue<List<PortalSession>> sessionsAsync, {
    required bool compact,
  }) {
    final term = portalScopeTerm(ref);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          ZContentHeader(
            title: 'Sessions',
            icon: Icons.event_available_outlined,
            description: 'Your upcoming sessions.',
          ),
          const SizedBox(height: 12),
        ],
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
          ],
        ),
      ],
    );
  }

  Widget _list(
    BuildContext context,
    List<PortalSession> sessions,
    String query,
  ) {
    final filtered = sessions
        .where(
          (s) => query.isEmpty || s.sessionType.toLowerCase().contains(query),
        )
        .toList();
    if (filtered.isEmpty) {
      return SliverFillRemaining(
        hasScrollBody: false,
        child: Center(
          child: ZEmpty(
            icon: Icons.event_available_outlined,
            title: sessions.isNotEmpty
                ? 'No sessions match'
                : 'No upcoming sessions',
            subtitle: sessions.isNotEmpty ? 'Try a different search.' : null,
          ),
        ),
      );
    }
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      sliver: SliverList.separated(
        itemCount: filtered.length,
        separatorBuilder: (_, _) => const SizedBox(height: 8),
        itemBuilder: (context, index) {
          final s = filtered[index];
          final theme = Theme.of(context);
          return ZCard(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Icon(
                  s.track == 'ADM'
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
                        s.track == 'ADM'
                            ? 'Parent conference'
                            : s.sessionType.replaceAll('_', ' '),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Text(
                        '${formatPortalDate(s.scheduledAt)} · ${s.venue.isEmpty ? 'Venue TBA' : s.venue}',
                        style: theme.textTheme.labelSmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
