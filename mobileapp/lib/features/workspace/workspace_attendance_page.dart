import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/connectivity.dart';
import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../core/sync_outbox.dart';
import '../../design/status_palette.dart';
import '../../design/tokens.dart';
import '../../design/overview_theme.dart';
import '../../shared/models.dart';
import '../../shared/queued_banner.dart';
import '../../shared/success_pill.dart';
import '../../shared/term_context_bar.dart';
import '../../shared/widgets.dart';
import '../../shared/zentra_date_picker.dart';
import '../adviser/schedule_timing.dart';
import '../auth/link_classes_card.dart';
import 'attendance_data.dart';
import 'attendance_sheet_page.dart';

/// Shared adviser/subject-teacher attendance entry, using web's teaching load.
class WorkspaceAttendancePage extends ConsumerStatefulWidget {
  const WorkspaceAttendancePage({super.key});
  @override
  ConsumerState<WorkspaceAttendancePage> createState() => _AttendanceState();
}

class _AttendanceState extends ConsumerState<WorkspaceAttendancePage>
    with WidgetsBindingObserver {
  AttendanceAccess? _access;
  Term? _term;
  late String _date;
  bool _datePicked = false;
  bool _pullRefreshing = false;
  Object? _error;
  bool _loading = true;
  bool _fetching = false;
  bool _opening = false;
  int _generation = 0;
  Timer? _timer;
  /// Attendance marks still sitting in the offline outbox for this desk's
  /// classes. Auto-sync drains them, so the banner is informational.
  int _queuedCount = 0;
  // One offline pre-fetch per teacher + term + day, started after the desk
  // has painted. It makes each class card's sheet open with no network.
  String? _warmedScope;
  bool _warming = false;

  @override
  void initState() {
    super.initState();
    _date = attendanceDay(philippineTime(ref.read(attendanceClockProvider)()));
    WidgetsBinding.instance.addObserver(this);
    _load();
    _timer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted &&
          ModalRoute.of(context)?.isCurrent == true &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        _load(silent: true);
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        ModalRoute.of(context)?.isCurrent == true) {
      _load(silent: true);
    }
  }

  Future<void> _load({bool silent = false}) async {
    if (_fetching) return;
    _fetching = true;
    final generation = ++_generation;
    setState(() {
      _loading = !silent || _access == null;
      _error = null;
    });
    try {
      final selected = ref.read(termProvider);
      if (selected == null) {
        throw ApiException('NO_TERM', 'Select a school year and term first.');
      }
      final access = await AttendanceService(ref.read(apiClientProvider))
          .access();
      if (!mounted || generation != _generation) return;
      Term? term;
      if (access.linked && access.entered) {
        // Resolve authoritative dates even when the saved term is an older
        // cache entry without date metadata. Never invent a live term window.
        final years = await ref.read(schoolYearsProvider.future);
        if (!mounted || generation != _generation) return;
        term = years
            .expand((y) => y.terms)
            .where(
              (t) =>
                  t.id == selected.id &&
                  t.schoolYearId == selected.schoolYearId,
            )
            .firstOrNull;
        if (term?.startDate == null ||
            term?.endDate == null ||
            term!.endDate!.isBefore(term.startDate!)) {
          throw ApiException(
            'NO_TERM',
            'The selected term dates are unavailable.',
          );
        }
      }
      setState(() {
        _access = access;
        _term = term;
        _queuedCount = _countQueued(term);
        if (term != null) {
          if (!_datePicked) {
            _date = attendanceDay(
              philippineTime(ref.read(attendanceClockProvider)()),
            );
          }
          // Keep the selected day inside the authoritative term, e.g. when an
          // older term is selected or the term rolled over while open.
          final first = attendanceDay(term.startDate!);
          final last = attendanceDay(term.endDate!);
          if (_date.compareTo(first) < 0) _date = first;
          if (_date.compareTo(last) > 0) _date = last;
        }
        _loading = false;
      });
      // Pre-fetch the roster, term days, subject offer and today's marks for
      // every visible class so the sheets open while offline. Background only:
      // the desk has already painted and a failure here is invisible.
      unawaited(_warmOffline(access, generation));
    } catch (error) {
      if (mounted && generation == _generation) {
        setState(() {
          _error = error;
          _loading = false;
        });
      }
    } finally {
      if (generation == _generation) _fetching = false;
    }
  }

  /// Downloads what a class sheet needs (roster, term days, subject offer and
  /// today's marks) plus the Attendance Record matrix, so every card and its
  /// record open from the read cache once the teacher is offline. Runs once per
  /// teacher + term + day and never blocks the desk.
  Future<void> _warmOffline(AttendanceAccess access, int generation) async {
    if (_warming || !access.linked || !access.entered || access.pairs.isEmpty) {
      return;
    }
    final selected = ref.read(termProvider);
    if (selected == null) return;
    final scope =
        '${access.teacherId}|${selected.schoolYearId}|${selected.id}|$_date';
    if (_warmedScope == scope) return;
    final online = await ref.read(connectivityCheckProvider)();
    if (!mounted || !online || generation != _generation || _warming) return;
    _warming = true;
    try {
      final api = ref.read(apiClientProvider);
      final service = AttendanceService(api);
      final now = ref.read(attendanceClockProvider)();
      final sections = <String>{};
      for (final pair in access.pairs) {
        if (!mounted) return;
        if (sections.add(pair.sectionId)) {
          await _quiet(
            () => api.dio.get(
              '/api/attendance/section-subject-matrix',
              queryParameters: {'sectionId': pair.sectionId},
            ),
          );
        }
        await _quiet(() => service.sheet(access, pair, _date, now));
      }
      _warmedScope = scope;
    } finally {
      _warming = false;
    }
  }

  Future<void> _quiet(Future<Object?> Function() run) async {
    try {
      await run();
    } catch (_) {
      // Best effort: the screen still loads its own data when online.
    }
  }

  Future<void> _open(AttendancePair pair) async {
    final access = _access;
    if (_opening || access == null || _error != null) return;
    _opening = true;
    try {
      // Take attendance directly for the day the desk is showing, like the
      // Class desk opens its gradebook for the picked date.
      final task = await Navigator.of(context, rootNavigator: true)
          .push<SaveTask?>(
            MaterialPageRoute<SaveTask?>(
              builder: (_) => Theme(
                data: overviewScreenTheme(Theme.of(context)),
                child: AttendanceSheetPage(
                  pair: pair,
                  access: access,
                  initialDate: _date,
                ),
              ),
            ),
          );
      if (!mounted) return;
      // Saving pops straight back here; acknowledge it with the same pill the
      // gradebook uses (queued work stays silent and auto-syncs) before the
      // desk reloads its teaching load.
      await showSaveTaskPill(context, task, success: 'Attendance saved');
      if (!mounted) return;
      await _load(silent: true);
    } finally {
      _opening = false;
    }
  }

  /// Queued attendance marks for the selected term. Each outbox op carries the
  /// term it was written under, so a term switch never shows the previous
  /// term's pending work.
  int _countQueued(Term? term) {
    if (term == null || !Hive.isBoxOpen(AppConfig.outboxBox)) return 0;
    var queued = 0;
    for (final op in ref.read(outboxProvider).pending) {
      if (op['path'] != '/api/attendance/bulk') continue;
      if (op['termId'] != null && op['termId'] != term.id) continue;
      final body = op['body'];
      final records = body is Map ? body['records'] : null;
      queued += records is List ? records.length : 1;
    }
    return queued;
  }

  /// A user pull repaints the shimmer twin, the same way the Class desk does,
  /// so the reload never looks like a dead drag.
  Future<void> _onPullRefresh() async {
    if (_pullRefreshing) return;
    setState(() => _pullRefreshing = true);
    try {
      await _load(silent: true);
    } finally {
      if (mounted) setState(() => _pullRefreshing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(termProvider, (_, _) {
      _generation++;
      _fetching = false;
      _access = null;
      _term = null;
      _date = attendanceDay(
        philippineTime(ref.read(attendanceClockProvider)()),
      );
      _load();
    });
    ref.listen(saveTasksProvider.select((tasks) => tasks.syncRevision), (
      previous,
      next,
    ) async {
      if (previous == next || !mounted) return;
      // Auto-sync acknowledged queued attendance: same pill as an online save,
      // then the reload drops the amber banner.
      final wasQueued = _queuedCount;
      await _load(silent: true);
      if (!context.mounted || wasQueued == 0 || _queuedCount > 0) return;
      showSuccessPill(context, 'Attendance synced');
    });
    final desk = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: desk,
      child: ColoredBox(
        color: desk.scaffoldBackgroundColor,
        child: Builder(builder: (context) => _content(context)),
      ),
    );
  }

  Widget _content(BuildContext context) {
    if (_error != null) return ErrorView(message: _error!, onRetry: _load);
    final access = _access;
    if (!_loading && access != null) {
      if (!access.linked) {
        return TeacherLinkPlaceholder(onLinked: () => _load());
      }
      if (!access.entered) {
        // The desk opens the term itself for a linked account (see _load).
        // This card only appears if that write did not take effect, so it
        // retries instead of asking for the code again.
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: ZCard(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.key_outlined, size: 28),
                    const SizedBox(height: 12),
                    Text(
                      'Opening this term',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Your code is already linked, so this term opens automatically. Tap retry if it did not load.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
                    FilledButton(onPressed: _load, child: const Text('Retry')),
                  ],
                ),
              ),
            ),
          ),
        );
      }
    }
    final now = ref.read(attendanceClockProvider)();
    final showSkeleton = _loading || _pullRefreshing || access == null;
    final pairs = <AttendancePair>[];
    final weekday = DateTime.parse(_date).weekday;
    final hasLoad = access?.pairs.isNotEmpty ?? false;
    if (!showSkeleton) {
      // The cards answer "which classes do I take on this date", so only the
      // classes whose published grid meets on that weekday are listed. A pair
      // with no grid data is kept: its schedule is simply unknown, not absent.
      pairs.addAll(
        access.pairs.where(
          (pair) =>
              pair.slots.isEmpty ||
              pair.slots.any((slot) => slot.day == weekday),
        ),
      );
      // Same reading order as the Class desk: live first, then upcoming, then
      // finished/read-only; alphabetical within a status.
      pairs.sort((a, b) {
        final rank =
            _cardState(a, access, now).rank - _cardState(b, access, now).rank;
        if (rank != 0) return rank;
        return '${a.subjectName} ${a.sectionName}'.toLowerCase().compareTo(
          '${b.subjectName} ${b.sectionName}'.toLowerCase(),
        );
      });
    }
    return RefreshIndicator(
      onRefresh: _onPullRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: EdgeInsets.fromLTRB(
          12,
          16,
          12,
          120 + MediaQuery.paddingOf(context).bottom,
        ),
        children: [
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: ZTermContextBar(
                    term: _term ?? ref.watch(termProvider),
                  ),
                ),
                const SizedBox(width: 8),
                _datePickerButton(context, attendanceDay(philippineTime(now))),
              ],
            ),
          ),
          const SizedBox(height: 8),
          if (_queuedCount > 0) ...[
            QueuedBanner(
              title: 'Queued attendance',
              message:
                  '$_queuedCount ${_queuedCount == 1 ? 'mark syncs' : 'marks sync'} automatically once you are online. Records remain server-confirmed.',
            ),
            const SizedBox(height: 8),
          ],
          if (showSkeleton)
            const _AttendanceCardSkeleton()
          else if (pairs.isEmpty)
            hasLoad
                ? ZEmpty(
                    icon: LucideIcons.calendarX,
                    title: 'No classes on this date',
                    subtitle:
                        'No published class meets on ${DateFormat('EEE, MMM d').format(DateTime.parse(_date))}. Pick another date to take attendance.',
                    actionLabel: 'Choose date',
                    onAction: _pickDate,
                  )
                : ZEmpty(
                    icon: LucideIcons.bookOpen,
                    title: 'No teaching load',
                    subtitle:
                        'Your teacher name is linked, but no published class lists it for '
                        '${_term == null ? 'this term' : 'Term ${(_term!.termNumber)}'}. '
                        'Ask the administrator to publish this term\'s schedule and assign '
                        'your teacher name to its slots.',
                    actionLabel: 'Check again',
                    onAction: _load,
                  )
          else
            for (final pair in pairs) ...[
              _classCard(context, pair, access, now),
              const SizedBox(height: 12),
            ],
        ],
      ),
    );
  }

  /// The same date picker as the Class desk: the pill opens a calendar and the
  /// chosen day drives the cards and the sheet the teacher opens.
  Future<void> _pickDate() async {
    final term = _term;
    final start = term?.startDate;
    final end = term?.endDate;
    final picked = await showZentraDatePicker(
      context: context,
      initialDate: DateTime.parse(_date),
      firstDate: start != null
          ? DateTime.utc(start.year, start.month, start.day)
          : DateTime.utc(2000),
      lastDate: end != null
          ? DateTime.utc(end.year, end.month, end.day)
          : DateTime.utc(2100, 12, 31),
      helpText: 'Choose attendance date',
    );
    if (picked == null || !mounted) return;
    setState(() {
      _datePicked = true;
      _date = attendanceDay(picked);
    });
  }

  Widget _datePickerButton(BuildContext context, String today) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final background = dark ? ZDark.primary : ZLight.primary;
    final foreground = dark ? ZDark.primaryFg : ZLight.primaryFg;
    final selected = DateTime.parse(_date);
    return FilledButton.icon(
      onPressed: _pickDate,
      icon: const Icon(LucideIcons.calendarDays, size: 14),
      label: Text(
        _date == today ? 'Today' : DateFormat('EEE, MMM d').format(selected),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
      ),
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 32),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 0),
        visualDensity: VisualDensity.compact,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        backgroundColor: background,
        foregroundColor: foreground,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
    );
  }

  /// The same card material as the Class desk: subject + status on top, then a
  /// Section / Schedule meta row split by a hairline.
  Widget _classCard(
    BuildContext context,
    AttendancePair pair,
    AttendanceAccess access,
    DateTime now,
  ) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final state = _cardState(pair, access, now);
    final section = pair.sectionName.trim();
    final grade = _gradeName(pair.gradeLevel);
    return Tooltip(
      message: state.message,
      child: Material(
        key: ValueKey('attendance-class-${pair.key}'),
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
          onTap: () => _open(pair),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        pair.subjectName,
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
                    const SizedBox(width: 10),
                    Text(
                      state.label,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.2,
                        color: statusColors(state.tone, theme).foreground,
                      ),
                    ),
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
                        value: _timing(pair, access),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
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

  /// The class's published meeting days only — the desk is about which day the
  /// class meets, so the period clock is left to the sheet itself.
  String _timing(AttendancePair pair, AttendanceAccess access) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    if (pair.slots.isNotEmpty) {
      final unique = pair.slots.map((slot) => slot.day).toSet().toList()
        ..sort();
      return unique
          .map((day) => day >= 1 && day <= 7 ? days[day - 1] : 'Day $day')
          .join(', ');
    }
    final lines = _scheduleLines(pair, access);
    return lines.isEmpty ? 'Schedule not published' : lines.first;
  }

  bool _scheduled(AttendancePair pair) =>
      _term?.startDate != null &&
      _term?.endDate != null &&
      _date.compareTo(attendanceDay(_term!.startDate!)) >= 0 &&
      _date.compareTo(attendanceDay(_term!.endDate!)) <= 0 &&
      DateTime.parse(_date).weekday <= 5 &&
      pair.slots.any((s) => s.day == DateTime.parse(_date).weekday);

  ({String label, String message, StatusTone tone, int rank}) _cardState(
    AttendancePair pair,
    AttendanceAccess access,
    DateTime now,
  ) {
    final gate = attendanceGate(
      pair,
      access.config,
      _date,
      attendanceDay(_term!.startDate!),
      attendanceDay(_term!.endDate!),
      now,
    );
    final today = attendanceDay(philippineTime(now));
    if (!access.canMark(pair) ||
        !_scheduled(pair) ||
        (_date.compareTo(today) <= 0 &&
            gate.locked &&
            !gate.message.startsWith('Opens at'))) {
      return (
        label: 'Read-only',
        message: !access.canMark(pair)
            ? 'Verify attendance access to mark this class.'
            : gate.message,
        tone: StatusTone.neutral,
        rank: 30000,
      );
    }
    final periods =
        pair.slots
            .where(
              (s) =>
                  s.day == DateTime.parse(_date).weekday &&
                  s.period >= 0 &&
                  s.period < (access.config?.periods.length ?? 0),
            )
            .toList()
          ..sort((a, b) => a.period.compareTo(b.period));
    final start = periods.isEmpty
        ? 0
        : access.config!.periods[periods.first.period].start;
    if (_date.compareTo(today) > 0 || gate.message.startsWith('Opens at')) {
      return (
        label: 'Upcoming',
        message: gate.message,
        tone: StatusTone.neutral,
        rank: start,
      );
    }
    if (gate.message.startsWith('Live')) {
      return (
        label: 'Live',
        message: gate.message,
        tone: StatusTone.green,
        rank: -1,
      );
    }
    return (
      label: 'Ended',
      message: gate.message,
      tone: StatusTone.amber,
      rank: 10000 + start,
    );
  }
}

String _gradeName(String? raw) {
  final value = (raw ?? '').trim();
  final match = RegExp(r'^G(\d+)$', caseSensitive: false).firstMatch(value);
  if (match != null) return 'Grade ${match.group(1)}';
  return value.isEmpty ? 'Grade' : value;
}

/// Shimmer twin of the attendance cards: the same subject + status line and
/// Section / Schedule meta row the Class desk paints while it loads.
class _AttendanceCardSkeleton extends StatelessWidget {
  const _AttendanceCardSkeleton();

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

List<String> _scheduleLines(AttendancePair pair, AttendanceAccess access) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  final periods = access.config?.periods;
  final grouped =
      <String, ({int? start, int? end, int period, Set<int> days})>{};
  for (final slot in pair.slots) {
    final known =
        periods != null && slot.period >= 0 && slot.period < periods.length;
    final key = known
        ? '${periods[slot.period].start}|${periods[slot.period].end}'
        : 'p${slot.period}';
    final existing = grouped[key];
    if (existing != null) {
      existing.days.add(slot.day);
    } else {
      grouped[key] = (
        start: known ? periods[slot.period].start : null,
        end: known ? periods[slot.period].end : null,
        period: slot.period,
        days: {slot.day},
      );
    }
  }
  final sorted = grouped.values.toList()
    ..sort((a, b) {
      if (a.start != null && b.start != null && a.start != b.start) {
        return a.start!.compareTo(b.start!);
      }
      if (a.start == null && b.start != null) return 1;
      if (a.start != null && b.start == null) return -1;
      return a.period.compareTo(b.period);
    });
  return sorted.map((group) {
    final slots = group.days.toList()..sort();
    final label = slots
        .map((day) => day >= 1 && day <= 7 ? days[day - 1] : 'Day $day')
        .join(', ');
    final time = group.start != null && group.end != null
        ? _clockRange(group.start!, group.end!)
        : 'Period ${group.period + 1}';
    return '$label · $time';
  }).toList();
}

String _clockRange(int start, int end) {
  final from = _clockTime(start);
  final to = _clockTime(end);
  // Only repeat the meridiem when the range crosses noon/midnight.
  return from.$2 == to.$2
      ? '${from.$1}–${to.$1} ${from.$2}'
      : '${from.$1} ${from.$2}–${to.$1} ${to.$2}';
}

(String, String) _clockTime(int minutes) {
  final hour24 = (minutes ~/ 60) % 24;
  final minute = (minutes % 60).toString().padLeft(2, '0');
  final hour = hour24 % 12 == 0 ? 12 : hour24 % 12;
  return ('$hour:$minute', hour24 < 12 ? 'AM' : 'PM');
}
