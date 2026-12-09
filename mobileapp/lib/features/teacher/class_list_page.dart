import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/api_client.dart';
import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../design/overview_theme.dart';
import '../../design/tokens.dart';
import '../../shared/success_pill.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import '../adviser/schedule_timing.dart';
import '../workspace/attendance_data.dart';
import '../workspace/attendance_sheet_page.dart';
import 'class_record_cards.dart';
import 'gradebook_data.dart';

final classListProvider = FutureProvider.autoDispose
    .family<ClassRecord, String>((ref, classId) {
      ref.watch(authProvider);
      ref.watch(termProvider);
      return GradebookService(ref.watch(apiClientProvider)).load(classId);
    });

/// The selected subject/section's roster, not the adviser's whole section.
///
/// Same material as the subject gradebook: one amber scope line, the 32px
/// action row, a 40px search field, then the learner list — so moving between
/// the class list and the gradebook is a seamless change of column set, not a
/// change of screen design.
class ClassListPage extends ConsumerStatefulWidget {
  const ClassListPage({super.key, required this.classId});
  final String classId;

  @override
  ConsumerState<ClassListPage> createState() => _ClassListState();
}

class _ClassListState extends ConsumerState<ClassListPage>
    with WidgetsBindingObserver {
  final _search = TextEditingController();
  Timer? _poll;
  String _query = '';
  bool _adm = false;
  bool _opening = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted &&
          ModalRoute.of(context)?.isCurrent == true &&
          TickerMode.valuesOf(context).enabled &&
          (WidgetsBinding.instance.lifecycleState == null ||
              WidgetsBinding.instance.lifecycleState ==
                  AppLifecycleState.resumed)) {
        ref.invalidate(classListProvider(widget.classId));
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        mounted &&
        ModalRoute.of(context)?.isCurrent == true) {
      ref.invalidate(classListProvider(widget.classId));
    }
  }

  @override
  void didUpdateWidget(ClassListPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.classId != widget.classId) {
      _search.clear();
      _query = '';
    }
  }

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _search.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    try {
      await ref
          .refresh(classListProvider(widget.classId).future)
          .then<void>((_) {});
    } catch (_) {
      // The provider renders the error and retry state.
    }
  }

  Future<void> _open(bool attendance) async {
    if (_opening) return;
    final classId = widget.classId;
    final parts = classId.split('|');
    if (attendance && (parts.length != 2 || parts.any((p) => p.isEmpty))) {
      return;
    }
    setState(() => _opening = true);
    try {
      if (attendance) {
        await _openAttendanceEdit(parts[1], parts[0]);
        return;
      }
      await context.push<void>(
        '/workspace/classes/${Uri.encodeComponent(classId)}',
      );
      if (mounted && widget.classId == classId) {
        ref.invalidate(classListProvider(classId));
      }
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  /// Attendance opens the subject's editing sheet directly — the same screen
  /// the Attendance desk pushes — instead of the read-only record page.
  Future<void> _openAttendanceEdit(String sectionId, String subjectId) async {
    final scope = ref.read(termProvider);
    try {
      final access = await AttendanceService(ref.read(apiClientProvider))
          .access();
      if (!mounted ||
          ref.read(termProvider)?.id != scope?.id ||
          ref.read(termProvider)?.schoolYearId != scope?.schoolYearId) {
        return;
      }
      final pair = access.pairs
          .where(
            (pair) =>
                pair.sectionId == sectionId && pair.subjectId == subjectId,
          )
          .firstOrNull;
      if (pair == null) {
        // No published load for this term — fall back to the record page so
        // the teacher can see why attendance is unavailable.
        await context.push<void>(
          '/workspace/attendance/records/${Uri.encodeComponent(sectionId)}/${Uri.encodeComponent(subjectId)}',
        );
        return;
      }
      final theme = overviewScreenTheme(Theme.of(context));
      var date = attendanceDay(
        philippineTime(ref.read(attendanceClockProvider)()),
      );
      if (scope?.startDate != null &&
          date.compareTo(attendanceDay(scope!.startDate!)) < 0) {
        date = attendanceDay(scope.startDate!);
      }
      if (scope?.endDate != null &&
          date.compareTo(attendanceDay(scope!.endDate!)) > 0) {
        date = attendanceDay(scope.endDate!);
      }
      final task = await Navigator.of(context, rootNavigator: true)
          .push<SaveTask?>(
            MaterialPageRoute<SaveTask?>(
              builder: (_) => Theme(
                data: theme,
                child: AttendanceSheetPage(
                  pair: pair,
                  access: access,
                  initialDate: date,
                ),
              ),
            ),
          );
      if (!mounted) return;
      await showSaveTaskPill(context, task, success: 'Attendance saved');
      if (!mounted) return;
      ref.invalidate(classListProvider(widget.classId));
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(userMessage(error))));
      }
    }
  }

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/workspace/classes');
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(termProvider, (_, _) {
      setState(() {
        _search.clear();
        _query = '';
      });
    });
    ref.listen(saveTasksProvider.select((tasks) => tasks.syncRevision), (
      previous,
      next,
    ) {
      if (previous == next || !mounted) return;
      ref.invalidate(classListProvider(widget.classId));
    });
    final roster = ref.watch(classListProvider(widget.classId));
    final desk = overviewScreenTheme(Theme.of(context));
    final subject = roster.valueOrNull?.assignment['subjectName']?.toString();
    return Theme(
      data: desk,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: desk.scaffoldBackgroundColor,
          surfaceTintColor: Colors.transparent,
          scrolledUnderElevation: 0,
          shape: Border(bottom: BorderSide(color: desk.colorScheme.outline)),
          centerTitle: true,
          leadingWidth: 64,
          title: Text(
            subject?.isNotEmpty == true ? subject! : 'Class List',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: desk.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
          ),
          leading: ZBackButton(
            tooltip: 'Back',
            icon: const Icon(Icons.chevron_left),
            onPressed: _back,
          ),
        ),
        body: roster.when(
          loading: () => const LoadingView(layout: SkeletonLayout.directory),
          error: (error, _) => ErrorView(
            message: error,
            onRetry: () => ref.invalidate(classListProvider(widget.classId)),
          ),
          data: _body,
        ),
      ),
    );
  }

  Widget _body(ClassRecord record) {
    final learners =
        record.learners
            .where((s) => s.isAdm == _adm)
            .where(
              (s) =>
                  _query.isEmpty ||
                  s.displayName.toLowerCase().contains(_query) ||
                  s.name.toLowerCase().contains(_query) ||
                  s.lrn.contains(_query),
            )
            .toList()
          // Always alphabetical by surname (displayName is surname-first).
          ..sort(
            (a, b) => a.displayName.toLowerCase().compareTo(
              b.displayName.toLowerCase(),
            ),
          );
    return RefreshIndicator(
      onRefresh: _refresh,
      notificationPredicate: (notification) => notification.depth <= 1,
      child: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) => [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _scopeLine(record),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.notebookPen,
                          label: 'Enter grades',
                          onTap: _opening ? null : () => _open(false),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.users,
                          label: _adm ? 'ADM' : 'Regular',
                          primary: true,
                          onTap: () => setState(() => _adm = !_adm),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.clipboardCheck,
                          label: 'Attendance',
                          onTap: _opening ? null : () => _open(true),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 40,
                    child: TextField(
                      controller: _search,
                      textAlignVertical: TextAlignVertical.center,
                      textInputAction: TextInputAction.search,
                      style: const TextStyle(fontSize: 12),
                      decoration: InputDecoration(
                        hintText: 'Search learner or LRN',
                        prefixIcon: const Icon(Icons.search, size: 20),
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
                        fillColor: Theme.of(context)
                            .colorScheme
                            .surfaceContainerLow,
                        contentPadding: const EdgeInsets.symmetric(
                          vertical: 8,
                          horizontal: 16,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: BorderSide(
                            color: Theme.of(context).colorScheme.outlineVariant,
                          ),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: BorderSide(
                            color: Theme.of(context).colorScheme.outlineVariant,
                          ),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: ZDesk.amber),
                        ),
                      ),
                      onChanged: (text) =>
                          setState(() => _query = text.trim().toLowerCase()),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        body: learners.isEmpty
            ? SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 120),
                child: ZEmpty(
                  icon: _query.isNotEmpty
                      ? LucideIcons.search
                      : LucideIcons.users,
                  title: _query.isNotEmpty
                      ? 'No learners match'
                      : _adm
                      ? 'No ADM learners'
                      : 'No learners yet',
                  subtitle: _query.isNotEmpty
                      ? 'Try another name or LRN.'
                      : 'Learners in this group will appear here.',
                ),
              )
            : ClassRecordCards(
                key: ValueKey('${widget.classId}:$_adm'),
                record: record,
                learners: learners,
                queued: const {},
              ),
      ),
    );
  }

  /// One inline scope line under the AppBar —
  /// `SY 2026-2027 | Term 2 | Grade 7 - Sampaguita` — so the class list reads
  /// exactly like the subject gradebook.
  Widget _scopeLine(ClassRecord data) {
    final a = data.assignment;
    String? gradeLabel(String raw) {
      final value = raw.trim();
      final match = RegExp(r'^G(\d+)$', caseSensitive: false).firstMatch(value);
      if (match != null) return 'Grade ${match.group(1)}';
      return value.isEmpty ? null : value;
    }

    final schoolYear = a['schoolYear']?.toString().trim() ?? '';
    final grade = a['gradeLevel'] == null
        ? null
        : gradeLabel(a['gradeLevel'].toString());
    final section = a['sectionName']?.toString().trim() ?? '';
    final parts = <String>[
      if (schoolYear.isNotEmpty)
        schoolYear.toUpperCase().startsWith('SY ')
            ? schoolYear
            : 'SY $schoolYear',
      if (a['termNumber'] != null) 'Term ${a['termNumber']}',
      if (grade != null || section.isNotEmpty)
        [
          grade,
          section,
        ].whereType<String>().where((value) => value.isNotEmpty).join(' - '),
    ];
    if (parts.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final accent = ZDesk.dataAccent(context);
    return Container(
      width: double.infinity,
      constraints: const BoxConstraints(minHeight: 32),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: dark ? accent.withValues(alpha: 0.12) : const Color(0xFFFFFBEB),
        border: Border.all(
          color: dark
              ? accent.withValues(alpha: 0.38)
              : const Color(0xFFFDE68A),
        ),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Align(
        alignment: Alignment.centerLeft,
        child: Text(
          parts.join(' | '),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.labelSmall?.copyWith(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: accent,
          ),
        ),
      ),
    );
  }

  /// Under-header actions share the gradebook's exact geometry: 32px tall,
  /// 8px radius, 12px semibold label, 14px icon, 12px side padding.
  Widget _actionButton({
    required IconData icon,
    required String label,
    required VoidCallback? onTap,
    bool primary = false,
  }) {
    final theme = Theme.of(context);
    final style = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(0, 32)),
      padding: const WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: 12),
      ),
      visualDensity: VisualDensity.compact,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      elevation: const WidgetStatePropertyAll(0),
      iconSize: const WidgetStatePropertyAll(14),
      textStyle: const WidgetStatePropertyAll(
        TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
      ),
      shape: const WidgetStatePropertyAll(
        RoundedRectangleBorder(
          borderRadius: BorderRadius.all(Radius.circular(8)),
        ),
      ),
      foregroundColor: WidgetStatePropertyAll(
        primary ? const Color(0xFF422006) : theme.colorScheme.onSurface,
      ),
      backgroundColor: primary
          ? const WidgetStatePropertyAll(Color(0xFFF59E0B))
          : null,
      side: primary
          ? null
          : WidgetStatePropertyAll(
              BorderSide(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.22),
              ),
            ),
    );
    final content = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon),
        const SizedBox(width: 6),
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(label, maxLines: 1, softWrap: false),
          ),
        ),
      ],
    );
    final button = primary
        ? FilledButton(onPressed: onTap, style: style, child: content)
        : OutlinedButton(onPressed: onTap, style: style, child: content);
    return SizedBox(height: 32, child: button);
  }
}
