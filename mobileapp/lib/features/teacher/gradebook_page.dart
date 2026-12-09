import 'dart:async';
import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:uuid/uuid.dart';

import '../../design/adviser_navigation.dart';
import '../../design/shell.dart' show staffNavigationHiddenProvider;
import '../../design/tokens.dart';

import 'package:hive_flutter/hive_flutter.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../core/sync_outbox.dart';
import '../../shared/models.dart';
import '../../shared/queued_banner.dart';
import '../../shared/success_pill.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import 'assessments_overlay.dart';
import 'class_record_cards.dart';
import 'gradebook_data.dart';
import 'assessment_score_page.dart';
import '../home/role_home.dart' show StaffShellScope;

class GradebookPage extends ConsumerStatefulWidget {
  const GradebookPage({super.key, required this.classId, required this.title});
  final String classId;
  final String title;
  @override
  ConsumerState<GradebookPage> createState() => _State();
}

class _State extends ConsumerState<GradebookPage> {
  ClassRecord? _data;
  bool _busy = true;
  bool _refreshing = false;
  // True only for a user pull-to-refresh so the record paints its shimmer twin
  // while the load reloads instead of keeping the previous rows.
  bool _pullRefreshing = false;
  bool _editorOpen = false;
  String? _error;
  String? _refreshError;
  String _query = '';
  String _audience = 'regular';
  int _generation = 0;
  int _scopeVersion = 0;
  final _search = TextEditingController();
  final Map<String, double> _queued = {};
  GradebookService get _service =>
      GradebookService(ref.read(apiClientProvider));

  /// AppBar title: the subject this record belongs to, never the generic
  /// "Gradebook"/"Grade Record". Falls back to the pushed title's subject half
  /// (the dashboard passes `Subject Â· Section`) while the record loads.
  String get _headerTitle {
    final subject = _data?.assignment['subjectName']?.toString().trim();
    if (subject != null && subject.isNotEmpty) return subject;
    final title = widget.title;
    final separator = title.indexOf(' Â· ');
    return separator > 0 ? title.substring(0, separator) : title;
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(GradebookPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.classId != widget.classId) _resetScope();
  }

  void _resetScope() {
    _scopeVersion++;
    _queued.clear();
    _search.clear();
    _query = '';
    _data = null;
    _load();
  }

  Future<void> _load({bool silent = false, bool fresh = false}) async {
    final generation = ++_generation;
    setState(() {
      _busy = !silent;
      _refreshing = silent;
      _error = null;
      _refreshError = null;
    });
    try {
      final data = await _service.load(widget.classId, fresh: fresh);
      if (!mounted || generation != _generation) return;
      final queued = <String, double>{};
      if (Hive.isBoxOpen(AppConfig.outboxBox)) {
        for (final op in ref.read(outboxProvider).pending) {
          final body = op['body'];
          if (body is! Map || body['rawScore'] is! num) continue;
          for (final assessment in data.assessments) {
            final path =
                '/api/grades/assessments/${Uri.encodeComponent(assessment.id)}/score';
            if (op['path'] == path &&
                data.learners.any((s) => s.id == body['studentId'])) {
              queued['${assessment.id}|${body['studentId']}'] =
                  (body['rawScore'] as num).toDouble();
            }
          }
        }
      }
      setState(() {
        _data = data;
        _queued
          ..clear()
          ..addAll(queued);
        _busy = false;
        _refreshing = false;
      });
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _busy = false;
        _refreshing = false;
        if (silent && _data != null) {
          _refreshError = userMessage(error);
        } else {
          _error = userMessage(error);
        }
      });
    }
  }

  void _checkScope(int version) {
    if (!mounted || version != _scopeVersion) {
      throw ApiException(
        'SCOPE_CHANGED',
        'The selected term changed. Close this form and try again.',
      );
    }
  }

  void _invalidate() {
    ref.invalidate(overviewProvider);
    ref.invalidate(overviewSecondaryProvider);
    ref.invalidate(overviewAttentionCountProvider);
  }

  Future<void> _onPullRefresh() async {
    if (_pullRefreshing) return;
    setState(() => _pullRefreshing = true);
    try {
      await _load(silent: true, fresh: true);
    } finally {
      if (mounted) setState(() => _pullRefreshing = false);
    }
  }

  Future<void> _openAssessment(String id) async {
    if (_editorOpen) return;
    _editorOpen = true;
    try {
      final router = GoRouter.maybeOf(context);
      if (router != null) {
        await router.push<bool>(
          '/workspace/classes/${Uri.encodeComponent(widget.classId)}'
          '/assessments/${Uri.encodeComponent(id)}',
        );
      } else {
        await Navigator.of(context).push<bool>(
          MaterialPageRoute(
            builder: (_) =>
                AssessmentScorePage(classId: widget.classId, assessmentId: id),
          ),
        );
      }
      if (mounted) await _load(silent: true);
    } finally {
      _editorOpen = false;
    }
  }

  Future<void> _openAssessments() async {
    final data = _data;
    if (data == null || _editorOpen) return;
    // Stay on the gradebook: the assessment list is an overlay, and a tapped
    // row hands off to the score entry screen once the sheet closes.
    showAssessmentsOverlay(
      context,
      record: data,
      audience: _audience,
      onOpen: _openAssessment,
      // The add icon opens the one add-assessment sheet (type cards + fields).
      onAdd: () => _add(),
    );
  }

  Future<void> _add([String? initialType]) async {
    if (_editorOpen) return;
    _editorOpen = true;
    final version = _scopeVersion;
    final audience = _audience;
    final classId = widget.classId;
    String? createdId;
    var savedOnline = false;
    final shellNavigation = ref.read(staffNavigationHiddenProvider.notifier);
    staffNavBarHidden.value = true;
    // Hide the shell's floating navigation too: it owns the save-task pill,
    // which must not float over the Add assessment sheet.
    shellNavigation.state = true;
    try {
      await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        backgroundColor: Theme.of(context).colorScheme.surface,
        barrierColor: const Color(0x660B1220),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        builder: (_) => AddAssessmentSheet(
          initialType: initialType ?? 'WRITTEN_WORK',
          audience: audience,
          onSave: (type, title, max, selectedAudience, dateGiven) async {
            _checkScope(version);
            // The temp id is local only: it links the queued create with the
            // scores entered against it while offline. The real server id wins
            // whenever it is known (online, or after a later sync).
            final assessmentId = const Uuid().v4();
            final knownIds = [
              for (final assessment
                  in _data?.assessments ?? const <RecordAssessment>[])
                assessment.id,
            ];
            final tasks = ref.read(saveTasksProvider);
            final outbox = ref.read(outboxProvider);
            final api = ref.read(apiClientProvider);
            final service = _service;
            final term = ref.read(termProvider);
            final expected = '${term?.schoolYearId}:${term?.id}';
            final body = <String, dynamic>{
              'componentType': type,
              'title': title,
              'maxScore': max,
              'audience': selectedAudience,
              'dateGiven': dateGiven.toUtc().toIso8601String(),
            };
            Map<String, dynamic>? liveAssessment;
            late final SaveTask task;
            task = tasks.submit(
              title: 'Assessment Â· $title',
              subtitle:
                  '${_data?.assignment['subjectName'] ?? 'Class Record'} Â· ${assessmentTypes[type] ?? type}',
              route:
                  '/workspace/classes/${Uri.encodeComponent(classId)}/assessments/${Uri.encodeComponent(assessmentId)}',
              recovery: {
                'scope': expected,
                'assessmentId': assessmentId,
                'classId': classId,
                'assessment': Map<String, dynamic>.from(body),
              },
              action: () async {
                // Hit the server first: no connectivity pre-flight round trip.
                // A client-side rejection is a form error; a lost connection or
                // a server 5xx may still have created the row, so those go to
                // the queue and are reconciled first.
                try {
                  liveAssessment = await service.add(
                    classId,
                    type: type,
                    title: title,
                    maxScore: max,
                    audience: selectedAudience,
                    dateGiven: dateGiven,
                  );
                  savedOnline = true;
                  return const SaveTaskResult(saved: 1);
                } on DioException catch (error) {
                  final status = error.response?.statusCode;
                  if (status != null && status < 500) {
                    throw api.toApiException(error);
                  }
                }
                final operationId = await outbox.enqueue(
                  method: 'POST',
                  path: Outbox.assessmentCreatePath(classId),
                  body: body,
                  meta: {
                    'assessmentId': assessmentId,
                    'classId': classId,
                    'knownAssessmentIds': knownIds,
                    // The online attempt may already have created the row.
                    'attempted': true,
                  },
                );
                await tasks.trackQueued(task, operationId, 1);
                return const SaveTaskResult(
                  queued: 1,
                  message: '1 assessment queued',
                );
              },
            );
            await task.finished;
            if (!mounted || version != _scopeVersion) return;
            if (task.status == SaveTaskStatus.failed) {
              throw ApiException(
                'SAVE_FAILED',
                task.error ?? 'The assessment could not be saved.',
              );
            }
            final finalId = liveAssessment?['id']?.toString() ?? assessmentId;
            if (liveAssessment != null) {
              // Use the server's own id so the score editor opens the real row.
              task.recovery['assessmentId'] = finalId;
              final assessment = task.recovery['assessment'];
              if (assessment is Map) assessment['id'] = finalId;
              task.route =
                  '/workspace/classes/${Uri.encodeComponent(classId)}'
                  '/assessments/${Uri.encodeComponent(finalId)}';
              tasks.checkpoint(task);
            }
            createdId = finalId;
            setState(() => _audience = selectedAudience);
            // The create response already carries the new row, so show it
            // immediately instead of refetching the whole workspace.
            final newAssessment =
                liveAssessment ??
                <String, dynamic>{
                  'id': finalId,
                  'title': title,
                  'maxScore': max,
                  'dateGiven': dateGiven.toUtc().toIso8601String(),
                  'audience': selectedAudience,
                  'scores': const <String, Object?>{},
                };
            _data?.assessments.add(RecordAssessment(newAssessment, type));
            setState(() {});
            _invalidate();
            // The inline success pill is the acknowledgement for an online add,
            // the same one the weights editor uses — drop the save-history row
            // so the Drive-style panel doesn't stack behind/duplicate it.
            if (savedOnline) tasks.dismiss(task.id);
          },
        ),
      );
    } finally {
      _editorOpen = false;
      staffNavBarHidden.value = false;
      shellNavigation.state = false;
    }
    if (mounted && version == _scopeVersion && createdId != null) {
      if (savedOnline) {
        // Let the sheet finish its exit transition, then show the same pill the
        // weights editor uses instead of the save-history panel.
        await Future<void>.delayed(const Duration(milliseconds: 180));
        if (!mounted) return;
        showSuccessPill(context, 'Assessment added');
      }
      await _openAssessment(createdId!);
    }
  }

  void _close() {
    final router = GoRouter.maybeOf(context);
    if (router != null && router.canPop()) {
      router.pop();
    } else if (router != null) {
      router.go('/workspace/classes');
    } else {
      Navigator.of(context).maybePop();
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(termProvider, (previous, next) {
      if (previous?.id != next?.id ||
          previous?.schoolYearId != next?.schoolYearId) {
        _resetScope();
      }
    });
    // A background sync turned queued rows into saved ones; repaint the record
    // so the queued assessment/score overlays disappear. When that flush is
    // what emptied this class's queue, acknowledge it with the same transient
    // pill an online save shows — auto-sync has no manual "Sync now" step.
    ref.listen(saveTasksProvider.select((tasks) => tasks.syncRevision), (
      previous,
      next,
    ) async {
      if (previous == next || !mounted || _editorOpen) return;
      final hadQueued = _queued.isNotEmpty;
      await _load(silent: true);
      if (!mounted || !hadQueued || _queued.isNotEmpty) return;
      if (_refreshError != null || !context.mounted) return;
      showSuccessPill(context, 'Scores saved');
    });
    final data = _data;
    final canPop = ModalRoute.of(context)?.canPop ?? false;
    // Production records share the shell's mounted navigation. Standalone
    // previews keep the same adviser destinations without duplicating them.
    final isAdviser = ref.read(authProvider).role == 'adviser';
    final ownNavigation = isAdviser && !StaffShellScope.contains(context);
    return Scaffold(
      // The adviser bar floats over the record exactly like Overview and
      // the rest of the shell; the learner list already reserves its lane.
      extendBody: ownNavigation,
      appBar: AppBar(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 0,
        shape: Border(
          bottom: BorderSide(color: Theme.of(context).colorScheme.outline),
        ),
        centerTitle: true,
        leadingWidth: 64,
        leading: ZBackButton(
          icon: const Icon(Icons.chevron_left),
          tooltip: canPop ? 'Back' : 'Close',
          padding: EdgeInsets.zero,
          onPressed: _close,
        ),
        title: Text(
          _headerTitle,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(context).textTheme.titleMedium
              ?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -0.2),
        ),
      ),
      bottomNavigationBar: ownNavigation
          ? AdviserBottomNavigation(
              selectedPath: '/workspace/classes',
              rerouteOnSelect: true,
              isAdviser: isAdviser,
            )
          : null,
      body: AdviserBamaAccess(
        child: Stack(
          children: [
            if (_busy)
              const SingleChildScrollView(
                physics: NeverScrollableScrollPhysics(),
                padding: EdgeInsets.fromLTRB(12, 16, 12, 24),
                child: _GradebookSkeleton(),
              )
            else if (_error != null)
              ErrorView(message: _error, onRetry: _load)
            else if (data != null)
              _record(data),
          ],
        ),
      ),
    );
  }

  Widget _record(ClassRecord data) {
    final theme = Theme.of(context);
    // A user pull swaps the record for its shimmer twin so the refresh reads
    // as a genuine reload, exactly like the overview board.
    if (_pullRefreshing) {
      return RefreshIndicator(
        onRefresh: _onPullRefresh,
        // The body scrollable sits inside NestedScrollView's outer viewport, so
        // its notifications arrive one viewport deep — accept that depth or
        // the drag is ignored.
        notificationPredicate: (notification) => notification.depth <= 1,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(12, 16, 12, 24),
          children: const [_GradebookSkeleton()],
        ),
      );
    }
    final learners =
        data.learners.where((learner) {
          return learner.isAdm == (_audience == 'adm') &&
              (_query.isEmpty ||
                  learner.name.toLowerCase().contains(_query) ||
                  learner.displayName.toLowerCase().contains(_query) ||
                  learner.lrn.contains(_query));
        }).toList()..sort((a, b) {
          // Always alphabetical by surname (displayName is surname-first).
          return a.displayName.toLowerCase().compareTo(
            b.displayName.toLowerCase(),
          );
        });
    return RefreshIndicator(
      onRefresh: _onPullRefresh,
      notificationPredicate: (notification) => notification.depth <= 1,
      child: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) => [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _scopeLine(data),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.slidersHorizontal,
                          label: 'Weights',
                          onTap: () => _openWeights(data),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.users,
                          label: _audience == 'adm' ? 'ADM' : 'Regular',
                          primary: true,
                          onTap: () => setState(() {
                            _audience = _audience == 'adm' ? 'regular' : 'adm';
                          }),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _actionButton(
                          icon: LucideIcons.clipboardList,
                          label: 'Assessments',
                          onTap: _openAssessments,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 3,
                        child: SizedBox(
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
                              fillColor: theme.colorScheme.surfaceContainerLow,
                              contentPadding: const EdgeInsets.symmetric(
                                vertical: 8,
                                horizontal: 16,
                              ),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(
                                  color: theme.colorScheme.outlineVariant,
                                ),
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(
                                  color: theme.colorScheme.outlineVariant,
                                ),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: const BorderSide(
                                  color: ZDesk.amber,
                                ),
                              ),
                            ),
                            onChanged: (text) => setState(
                              () => _query = text.trim().toLowerCase(),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (_queued.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    const QueuedBanner(
                      title: 'Queued scores',
                      message:
                          'They sync automatically once you are online. Grades remain server-confirmed.',
                    ),
                  ],
                  if (_refreshError != null)
                    TextButton.icon(
                      onPressed: () => _load(silent: true),
                      icon: const Icon(Icons.refresh, size: 16),
                      label: const Text('Could not refresh. Try again.'),
                    ),
                ],
              ),
            ),
          ),
          if (_refreshing)
            const SliverToBoxAdapter(
              child: LinearProgressIndicator(minHeight: 2),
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
                      : _audience == 'adm'
                      ? 'No ADM learners'
                      : 'No learners yet',
                  subtitle: _query.isNotEmpty
                      ? 'Try another name or LRN.'
                      : 'Learners in this group will appear here.',
                ),
              )
            : ClassRecordCards(
                key: ValueKey('${widget.classId}:$_scopeVersion:$_audience'),
                record: data,
                learners: learners,
                queued: _queued,
              ),
      ),
    );
  }

  /// One inline scope line under the AppBar â€” icon, then
  /// `SY 2026-2027 | Term 2 | Grade 7 - Sampaguita` â€” instead of separate pills
  /// so it reads as a single breadcrumb with no gutters.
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
    // Same amber confirmation pill the Class desk uses for its term bar.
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

  /// Under-header actions share the Class date-picker button's exact geometry:
  /// 32px tall, 8px radius, 12px semibold label, 14px icon, 12px side padding.
  /// Only the fill changes â€” the primary is the login screen's amber, the
  /// siblings use the outlined twin.
  Widget _actionButton({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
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
    // Pin the visual height to the term/SY pill's 32px lane; compact density
    // would otherwise shrink the button body below the style's minimumSize.
    return SizedBox(height: 32, child: button);
  }

  /// Weights open as a centered overlay: a live donut of the three component
  /// partitions plus steppers to edit them (the batch endpoint needs 100%).
  Future<void> _openWeights(ClassRecord data) async {
    final saved = await showGeneralDialog<Map<String, int>>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Grading weights',
      barrierColor: Colors.black.withValues(alpha: 0.45),
      transitionDuration: const Duration(milliseconds: 160),
      pageBuilder: (context, animation, secondaryAnimation) => _WeightsOverlay(
        initial: {
          for (final category in _weightCategories)
            category.$1: (data.weights[category.$1] ?? 0).round(),
        },
      ),
      transitionBuilder: (context, animation, secondaryAnimation, child) {
        final curved = CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
        );
        return FadeTransition(
          opacity: curved,
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.96, end: 1).animate(curved),
            child: child,
          ),
        );
      },
    );
    if (saved != null && mounted) {
      final previous = <String, double>{
        for (final entry in saved.entries)
          entry.key: data.weights[entry.key] ?? 0,
      };
      // Optimistic: paint the acknowledged weights now (the sheet is already
      // closed) and let the network write finish in the background.
      setState(() {
        for (final entry in saved.entries) {
          data.weights[entry.key] = entry.value.toDouble();
        }
      });
      // `showGeneralDialog` resolves when the route is popped, while its exit
      // transition is still playing. Let the card finish closing first so the
      // pill never overlaps the overlay.
      await Future<void>.delayed(const Duration(milliseconds: 180));
      if (!mounted) return;
      showSuccessPill(context, 'Grading weights saved');
      unawaited(
        GradebookService(ref.read(apiClientProvider))
            .saveWeights(widget.classId, saved)
            .then<void>((_) async {
              if (!mounted || _data != data) return;
              await _load(silent: true, fresh: true);
              _invalidate();
            })
            .catchError((Object error) {
              if (!mounted || _data != data) return;
              // The write was rejected: restore what the server still has and
              // say so, since the editor is already gone.
              setState(() {
                for (final entry in previous.entries) {
                  data.weights[entry.key] = entry.value;
                }
              });
              showErrorPill(context, userMessage(error));
            }),
      );
    }
  }
}

const _weightCategories = [
  ('WRITTEN_WORK', 'Written', Color(0xFF355CEC)),
  ('PERFORMANCE_TASK', 'Performance', Color(0xFFB96C13)),
  ('EXAM', 'Exam', Color(0xFFC31850)),
];

/// Centered weights editor: donut partition of the three components plus
/// steppers. Saves only when the three weights total 100%.
class _WeightsOverlay extends StatefulWidget {
  const _WeightsOverlay({required this.initial});

  final Map<String, int> initial;

  @override
  State<_WeightsOverlay> createState() => _WeightsOverlayState();
}

class _WeightsOverlayState extends State<_WeightsOverlay> {
  late final Map<String, int> _weights = {
    for (final category in _weightCategories)
      category.$1: widget.initial[category.$1] ?? 0,
  };

  int get _total => _weights.values.fold(0, (sum, value) => sum + value);

  void _step(String type, int delta) {
    final next = (_weights[type] ?? 0) + delta;
    if (next < 0 || next > 100) return;
    setState(() => _weights[type] = next);
  }

  /// Closes immediately and hands the weights back: the caller applies them
  /// optimistically and writes them in the background, so the editor never
  /// waits on the network.
  void _save() {
    if (_total != 100) return;
    Navigator.of(context).pop(Map<String, int>.from(_weights));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final valid = _total == 100;
    final primaryStyle = FilledButton.styleFrom(
      minimumSize: const Size(0, 44),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      backgroundColor: const Color(0xFFF59E0B),
      foregroundColor: const Color(0xFF422006),
      disabledBackgroundColor: const Color(0xFFF59E0B).withValues(alpha: 0.45),
      disabledForegroundColor: const Color(0xFF422006).withValues(alpha: 0.6),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      textStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
    );
    final outlineStyle = OutlinedButton.styleFrom(
      minimumSize: const Size(0, 44),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      foregroundColor: theme.colorScheme.onSurface,
      side: BorderSide(
        color: theme.colorScheme.onSurface.withValues(alpha: 0.22),
      ),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      textStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
    );
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: 420,
            maxHeight: MediaQuery.sizeOf(context).height * 0.86,
          ),
          child: Material(
            color: theme.colorScheme.surface,
            elevation: 24,
            shadowColor: Colors.black.withValues(alpha: 0.35),
            borderRadius: BorderRadius.circular(20),
            clipBehavior: Clip.antiAlias,
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 18),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Grading weights',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.2,
                    ),
                  ),
                  const SizedBox(height: 4),
                  SizedBox(
                    height: 176,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        CustomPaint(
                          size: const Size(168, 168),
                          painter: _WeightDonutPainter(
                            values: [
                              for (final category in _weightCategories)
                                _weights[category.$1] ?? 0,
                            ],
                            colors: [
                              for (final category in _weightCategories)
                                category.$3,
                            ],
                            track: theme.colorScheme.outlineVariant.withValues(
                              alpha: 0.5,
                            ),
                          ),
                        ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '$_total%',
                              style: theme.textTheme.headlineSmall?.copyWith(
                                fontWeight: FontWeight.w800,
                                color: valid
                                    ? theme.colorScheme.onSurface
                                    : theme.colorScheme.error,
                              ),
                            ),
                            Text(
                              'total',
                              style: TextStyle(
                                fontSize: 11,
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  for (final category in _weightCategories) ...[
                    _WeightRow(
                      label: category.$2,
                      color: category.$3,
                      value: _weights[category.$1] ?? 0,
                      onDecrease: () => _step(category.$1, -5),
                      onIncrease: () => _step(category.$1, 5),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Text(
                    valid
                        ? 'Weights total 100%.'
                        : 'Weights must total 100% (currently $_total%).',
                    style: TextStyle(
                      fontSize: 12,
                      color: valid
                          ? theme.colorScheme.onSurfaceVariant
                          : theme.colorScheme.error,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.of(context).pop(),
                          style: outlineStyle,
                          child: const Text('Cancel'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed: valid ? _save : null,
                          style: primaryStyle,
                          child: const Text('Save weights'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _WeightRow extends StatelessWidget {
  const _WeightRow({
    required this.label,
    required this.color,
    required this.value,
    required this.onDecrease,
    required this.onIncrease,
  });

  final String label;
  final Color color;
  final int value;
  final VoidCallback onDecrease;
  final VoidCallback onIncrease;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
          ),
        ),
        _StepButton(icon: Icons.remove, onPressed: onDecrease),
        SizedBox(
          width: 44,
          child: Text(
            '$value%',
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
          ),
        ),
        _StepButton(icon: Icons.add, onPressed: onIncrease),
      ],
    );
  }
}

class _StepButton extends StatelessWidget {
  const _StepButton({required this.icon, required this.onPressed});

  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SizedBox(
      width: 30,
      height: 30,
      child: IconButton(
        padding: EdgeInsets.zero,
        visualDensity: VisualDensity.compact,
        iconSize: 16,
        onPressed: onPressed,
        style: IconButton.styleFrom(
          foregroundColor: theme.colorScheme.onSurface,
          side: BorderSide(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.22),
          ),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        icon: Icon(icon),
      ),
    );
  }
}

class _WeightDonutPainter extends CustomPainter {
  _WeightDonutPainter({
    required this.values,
    required this.colors,
    required this.track,
  });

  final List<int> values;
  final List<Color> colors;
  final Color track;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 22.0;
    final center = size.center(Offset.zero);
    final radius = (math.min(size.width, size.height) - stroke) / 2;
    final arcRect = Rect.fromCircle(center: center, radius: radius);
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..color = track,
    );
    final total = values.fold<int>(0, (sum, value) => sum + value);
    if (total <= 0) return;
    const gap = 0.06;
    var start = -math.pi / 2;
    for (var i = 0; i < values.length; i++) {
      final share = values[i] / total;
      final sweep = share * math.pi * 2;
      if (values[i] > 0) {
        canvas.drawArc(
          arcRect,
          start + gap / 2,
          math.max(0, sweep - gap),
          false,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = stroke
            ..strokeCap = StrokeCap.round
            ..color = colors[i],
        );
      }
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _WeightDonutPainter oldDelegate) {
    return !listEquals(oldDelegate.values, values) ||
        !listEquals(oldDelegate.colors, colors) ||
        oldDelegate.track != track;
  }
}

/// Shimmer twin of the gradebook record: the scope line, the three action
/// buttons, the search field, the learner column header and its flat rows —
/// the same geometry the loaded content paints.
class _GradebookSkeleton extends StatelessWidget {
  const _GradebookSkeleton();

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SkeletonBox(height: 32, radius: 8),
        const SizedBox(height: 10),
        Row(
          children: [
            for (var i = 0; i < 3; i++) ...[
              if (i > 0) const SizedBox(width: 8),
              const Expanded(
                child: SkeletonBox(
                  width: double.infinity,
                  height: 32,
                  radius: 8,
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 12),
        const SkeletonBox(height: 40, radius: 8),
        const SizedBox(height: 12),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 6, 16, 6),
          child: Row(
            children: [
              SkeletonBox(width: 78, height: 11),
              Spacer(),
              SkeletonBox(width: 34, height: 11),
            ],
          ),
        ),
        for (var i = 0; i < 8; i++) const _SkeletonLearnerRow(),
      ],
    );
  }
}

class _SkeletonLearnerRow extends StatelessWidget {
  const _SkeletonLearnerRow();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      child: Row(
        children: const [
          Expanded(
            child: FractionallySizedBox(
              alignment: Alignment.centerLeft,
              widthFactor: 0.55,
              child: SkeletonBox(height: 14),
            ),
          ),
          SizedBox(width: 8),
          SkeletonBox(width: 26, height: 14),
        ],
      ),
    );
  }
}
