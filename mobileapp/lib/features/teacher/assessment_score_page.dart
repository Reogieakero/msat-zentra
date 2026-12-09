import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:intl/intl.dart';

import '../../design/adviser_navigation.dart';
import '../../core/api_client.dart';
import '../../core/cache/hive_key.dart';
import '../../core/config.dart';
import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../core/sync_outbox.dart';
import '../../design/tokens.dart';
import '../../design/overview_theme.dart';
import '../../shared/models.dart';
import '../../shared/success_pill.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import '../../shared/term_context_bar.dart';
import 'gradebook_data.dart';
import 'score_saves.dart';

/// Dedicated assessment encoding, outside the staff shell. Only dirty rows
/// are submitted, using the same bulk endpoint and per-row results as web.
class AssessmentScorePage extends ConsumerStatefulWidget {
  const AssessmentScorePage({
    super.key,
    required this.classId,
    required this.assessmentId,
    this.reviewSaveId,
  });
  final String classId;
  final String assessmentId;
  final String? reviewSaveId;
  @override
  ConsumerState<AssessmentScorePage> createState() => _ScoreState();
}

class _SaveConfirmationDialog extends StatelessWidget {
  const _SaveConfirmationDialog({
    required this.theme,
    required this.assessment,
    required this.count,
  });
  final ThemeData theme;
  final RecordAssessment assessment;
  final int count;

  @override
  Widget build(BuildContext context) {
    final ink = theme.colorScheme.onSurface;
    final muted = theme.colorScheme.onSurfaceVariant;
    final line = theme.colorScheme.outline;
    const amber = Color(0xFFF59E0B);
    const amberInk = Color(0xFF422006);
    return Theme(
      data: theme,
      child: Dialog(
        backgroundColor: theme.colorScheme.surface,
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: line),
        ),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 380),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Save scores?',
                      style: TextStyle(
                        fontSize: 18,
                        height: 1.25,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.2,
                        color: ink,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: '$count',
                            style: TextStyle(
                              color: ink,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          TextSpan(
                            text:
                                ' learner${count == 1 ? '' : 's'} will be '
                                'saved to ',
                            style: TextStyle(color: muted),
                          ),
                          TextSpan(
                            text: assessment.title,
                            style: TextStyle(
                              color: ink,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const TextSpan(text: '.'),
                        ],
                      ),
                      style: const TextStyle(fontSize: 13, height: 1.5),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Divider(height: 1, thickness: 1, color: line),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      style: TextButton.styleFrom(
                        foregroundColor: muted,
                        minimumSize: const Size(48, 40),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel'),
                    ),
                    const SizedBox(width: 6),
                    FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: amber,
                        foregroundColor: amberInk,
                        minimumSize: const Size(48, 40),
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                        textStyle: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Save scores'),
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
}

class _ScoreState extends ConsumerState<AssessmentScorePage> {
  ClassRecord? _record;
  RecordAssessment? _assessment;
  final _controllers = <String, TextEditingController>{};
  final _focus = <String, FocusNode>{};
  final _search = TextEditingController();
  final _saved = <String, double>{};
  final _queued = <String, double>{};
  final _rowErrors = <String, String>{};
  String _query = '';
  String? _error;
  String? _notice;
  bool _busy = true;
  bool _saving = false;
  bool _reviewing = false;
  bool _stale = false;
  bool _allowPop = false;
  bool _confirmingLeave = false;
  bool _restoreAnnounced = false;
  int _generation = 0;
  late String _scope;

  /// Sequential draft writes so a burst of keystrokes can never interleave a
  /// stale snapshot over a newer one in Hive.
  Future<void> _draftWrites = Future.value();
  GradebookService get _service =>
      GradebookService(ref.read(apiClientProvider));
  String get _currentScope {
    final term = ref.read(termProvider);
    return '${term?.schoolYearId}:${term?.id}';
  }

  List<RecordLearner> get _learners =>
      _record?.learners
          .where((s) => s.isAdm == (_assessment?.audience == 'adm'))
          .toList() ??
      [];

  /// Account + term + assessment scoped draft key. The account comes from the
  /// portal box (persisted at sign-in) so another teacher's draft can never be
  /// restored on this device.
  String get _draftKey {
    final userId = Hive.isBoxOpen(AppConfig.portalBox)
        ? Hive.box(AppConfig.portalBox).get('userId')?.toString()
        : null;
    return boundedHiveKey(
      'score.draft.${userId ?? 'unknown'}.$_scope.${widget.assessmentId}',
    );
  }

  /// The local draft store is not opened at startup, so open it on demand.
  Future<Box> _draftBox() async => Hive.isBoxOpen(AppConfig.cacheBox)
      ? Hive.box(AppConfig.cacheBox)
      : Hive.openBox(AppConfig.cacheBox);

  /// Only rows that differ from the server/queued baseline are worth keeping:
  /// the rest can always be rebuilt from the API.
  Map<String, String> get _draftDelta => {
    for (final learner in _learners)
      if (_changed(learner))
        learner.id: _controllers[learner.id]?.text.trim() ?? '',
  };

  /// Stores the unsaved scores on every keystroke so leaving the screen, a
  /// crash or an app kill never loses what the teacher already typed.
  Future<void> _persistDraft() async {
    final key = _draftKey;
    final delta = Map<String, String>.from(_draftDelta);
    _draftWrites = _draftWrites.catchError((_) {}).then((_) async {
      final box = await _draftBox();
      if (delta.isEmpty) {
        await box.delete(key);
      } else {
        await box.put(key, delta);
      }
    });
    await _draftWrites;
  }

  Future<Map<String, String>> _readDraft() async {
    try {
      final box = await _draftBox();
      final raw = box.get(_draftKey);
      if (raw is Map) {
        return {
          for (final entry in raw.entries)
            if (entry.key is String && entry.value is String)
              entry.key as String: entry.value as String,
        };
      }
    } catch (_) {
      // A broken draft store must never block the editor.
    }
    return const {};
  }

  @override
  void initState() {
    super.initState();
    _scope = _currentScope;
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    for (final node in _focus.values) {
      node.dispose();
    }
    super.dispose();
  }

  Future<void> _load({bool fresh = false}) async {
    final generation = ++_generation;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final record = await _service.loadAssessment(
        widget.classId,
        widget.assessmentId,
        fresh: fresh,
      );
      if (!mounted || generation != _generation) return;
      final assessment = record.assessments
          .where((a) => a.id == widget.assessmentId)
          .firstOrNull;
      if (assessment == null) {
        throw ApiException(
          'ASSESSMENT_UNAVAILABLE',
          'This assessment is no longer available in this class and term.',
        );
      }
      _record = record;
      _assessment = assessment;
      _saved
        ..clear()
        ..addAll(assessment.scores);
      _queued.clear();
      _rowErrors.clear();
      if (Hive.isBoxOpen(AppConfig.outboxBox)) {
        final path =
            '/api/grades/assessments/${Uri.encodeComponent(assessment.id)}/score';
        for (final operation in ref.read(outboxProvider).pending) {
          final body = operation['body'];
          if (operation['path'] == path &&
              body is Map &&
              body['studentId'] is String &&
              body['rawScore'] is num) {
            _queued[body['studentId'] as String] = (body['rawScore'] as num)
                .toDouble();
          }
        }
      }
      for (final learner in _learners) {
        final value = _queued[learner.id] ?? _saved[learner.id];
        (_controllers[learner.id] ??= TextEditingController()).text =
            value == null ? '' : gradeNumber(value);
        _focus.putIfAbsent(learner.id, FocusNode.new);
      }
      // Restore anything typed on this device but never acknowledged. A draft
      // row that now equals the server value is stale and is skipped.
      var restored = 0;
      final draft = await _readDraft();
      if (!mounted || generation != _generation) return;
      for (final entry in draft.entries) {
        final controller = _controllers[entry.key];
        if (controller == null) continue;
        final baseline = _queued[entry.key] ?? _saved[entry.key];
        final text = entry.value.trim();
        final same = text.isEmpty
            ? baseline == null
            : double.tryParse(text) == baseline;
        if (same) continue;
        controller.text = text;
        restored++;
      }
      if (widget.reviewSaveId != null) {
        final tasks = ref.read(saveTasksProvider);
        await tasks.ready;
        if (!mounted || generation != _generation) return;
        final task = tasks.tasks
            .where((t) => t.id == widget.reviewSaveId)
            .firstOrNull;
        if (task != null &&
            task.failed &&
            task.recovery['scope'] == _currentScope) {
          for (final row in task.recovery['scores'] as List? ?? []) {
            if (row is! Map) continue;
            final id = row['studentId'];
            final score = row['rawScore'];
            if (id is String && score is num && !_queued.containsKey(id)) {
              _controllers[id]?.text = gradeNumber(score);
            }
          }
        }
      }
      setState(() {
        _busy = false;
        _notice = null;
      });
      // The restore notice borrows the weights success pill (same lane above
      // the primary action) and lingers 1.5s. Only the first load of this
      // screen announces it; a pull-to-refresh that re-reads the same draft
      // must not repeat it.
      if (restored > 0 && !_restoreAnnounced && mounted) {
        _restoreAnnounced = true;
        final message =
            '$restored unsaved score${restored == 1 ? '' : 's'} restored'
            ' from this device';
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          showSuccessPill(
            context,
            message,
            visible: const Duration(milliseconds: 1500),
          );
        });
      }
    } catch (error) {
      if (mounted && generation == _generation) {
        setState(() {
          _busy = false;
          _error = userMessage(error);
        });
      }
    }
  }

  bool _changed(RecordLearner learner) {
    // A locked final is only the SF10 auto-fill basis: it does not freeze the
    // assessment scores, so locked learners stay editable like everyone else.
    final raw = _controllers[learner.id]?.text.trim() ?? '';
    final baseline = _queued[learner.id] ?? _saved[learner.id];
    if (raw.isEmpty && baseline == null) return false;
    final number = double.tryParse(raw);
    return number == null || !number.isFinite || number != baseline;
  }

  List<RecordLearner> get _dirty => _learners.where(_changed).toList();

  Future<void> _save() async {
    if (_saving || _reviewing || _stale || _dirty.isEmpty) return;
    final dirty = _dirty;
    final jobs = <Map<String, dynamic>>[];
    _rowErrors.clear();
    for (final learner in dirty) {
      final number = double.tryParse(_controllers[learner.id]!.text.trim());
      if (number == null ||
          !number.isFinite ||
          number < 0 ||
          number > _assessment!.maxScore) {
        _rowErrors[learner.id] =
            'Enter a score from 0 to ${gradeNumber(_assessment!.maxScore)}.';
      } else {
        jobs.add({'studentId': learner.id, 'rawScore': number});
      }
    }
    if (_rowErrors.isNotEmpty) {
      _search.clear();
      setState(() {
        _query = '';
        _error = 'Check the highlighted scores before saving.';
      });
      return;
    }
    final owner = ref.read(authProvider);
    final generation = _generation;
    final scope = _scope;
    setState(() => _reviewing = true);
    bool? confirmed;
    try {
      confirmed = await showDialog<bool>(
        context: context,
        builder: (_) => _SaveConfirmationDialog(
          theme: overviewScreenTheme(Theme.of(context)),
          assessment: _assessment!,
          count: dirty.length,
        ),
      );
    } finally {
      if (mounted) setState(() => _reviewing = false);
    }
    if (!mounted ||
        confirmed != true ||
        _stale ||
        _currentScope != scope ||
        generation != _generation ||
        !identical(owner, ref.read(authProvider))) {
      return;
    }
    final tasks = ref.read(saveTasksProvider);
    final term = ref.read(termProvider);
    final expected = '${term?.schoolYearId}:${term?.id}';
    final api = ref.read(apiClientProvider);
    final outbox = ref.read(outboxProvider);
    final request = ScoreSaveRequest(
      assessmentId: widget.assessmentId,
      jobs: List<Map<String, dynamic>>.from(jobs),
      queuedIds: _queued.keys.toSet(),
      // The assessment create is still queued: scores must follow it.
      queuedAssessment: outbox.hasPendingAssessmentCreate(widget.assessmentId),
    );
    final service = _service;
    ScoreSaveOutcome? outcome;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    // The write runs in the app-wide queue: this page is free to leave while
    // the pill above the navigation reports progress, and only a server
    // acknowledgement counts as saved.
    late final SaveTask task;
    task = tasks.submit(
      title: 'Scores · ${_assessment!.title}',
      onSettled: (task) => _afterSave(task, outcome),
      route:
          '/workspace/classes/${Uri.encodeComponent(widget.classId)}'
          '/assessments/${Uri.encodeComponent(widget.assessmentId)}',
      recovery: {
        'scope': expected,
        'assessmentId': widget.assessmentId,
        'scores': List<Map<String, dynamic>>.from(jobs),
      },
      subtitle:
          '${_record?.assignment['subjectName'] ?? 'Grade Record'} · ${jobs.length} ${jobs.length == 1 ? 'learner' : 'learners'}',
      action: () async {
        final result = await runScoreSave(
          api: api,
          outbox: outbox,
          service: service,
          request: request,
          termIsCurrent: () => tasks.termIsCurrent(expected),
          onQueued: (id, count) => tasks.trackQueued(task, id, count),
          onProgress: () {
            task.saved = request.savedScores.length;
            task.queued = request.queuedScores.length;
            task.recovery['scores'] = List<Map<String, dynamic>>.from(
              request.jobs,
            );
            tasks.checkpoint(task);
          },
        );
        outcome = result;
        return SaveTaskResult(
          saved: result.saved,
          queued: result.queued,
          failed: result.errors.length,
          message: [
            if (result.saved > 0) '${result.saved} saved',
            if (result.queued > 0) '${result.queued} queued offline',
            if (result.errors.isNotEmpty)
              '${result.errors.length} need${result.errors.length == 1 ? 's' : ''} attention',
          ].join(' · '),
        );
      },
    );
  }

  void _afterSave(SaveTask task, ScoreSaveOutcome? outcome) {
    if (!mounted || _scope != _currentScope) return;
    final assessment = _assessment;
    var savedCount = 0;
    setState(() {
      _saving = false;
      if (outcome != null) {
        outcome.savedScores.forEach((id, score) {
          _saved[id] = score;
          assessment?.scores[id] = score;
          _rowErrors.remove(id);
        });
        outcome.queuedScores.forEach((id, score) => _queued[id] = score);
        _rowErrors.addAll(outcome.errors);
        savedCount = outcome.saved;
      }
      _error = task.failed
          ? (task.error ?? 'Scores could not be saved. Your edits are kept.')
          : _rowErrors.isEmpty
          ? null
          : 'Some scores were not saved. Your edits are kept for retry.';
      _notice = outcome == null
          ? null
          : [
              if (outcome.saved > 0) '${outcome.saved} saved',
              if (outcome.queued > 0) '${outcome.queued} queued offline',
            ].join(' · ');
    });
    if (savedCount > 0) {
      ref.invalidate(overviewProvider);
      ref.invalidate(overviewSecondaryProvider);
      ref.invalidate(overviewAttentionCountProvider);
    }
    // Everything reached the server in this save: the acknowledgement is the
    // same transient pill the weights editor and Add assessment use, and the
    // save-history row is dropped so the Drive-style panel never stacks behind
    // it. Queued (offline/5xx) work keeps its history row and confirms itself
    // through the gradebook's auto-sync pill instead. The overlay entry lives
    // on the root overlay, so it survives the pop below.
    final savedOnline =
        !task.failed &&
        outcome != null &&
        outcome.queued == 0 &&
        outcome.errors.isEmpty &&
        task.status == SaveTaskStatus.done;
    if (savedOnline) {
      ref.read(saveTasksProvider).dismiss(task.id);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        showSuccessPill(context, 'Scores saved');
      });
    }
    // Acknowledged rows have a server baseline now; rewriting the delta drops
    // them (and removes the key entirely when nothing is left).
    unawaited(_persistDraft());
    // Everything the user asked to save was acknowledged or safely queued:
    // return straight to the Grade Record (a queued offline save is no longer
    // a reason to keep the editor open). Never discard a newer edit.
    if (!task.failed &&
        !_stale &&
        _currentScope == _scope &&
        _rowErrors.isEmpty &&
        _error == null &&
        _dirty.isEmpty) {
      setState(() => _allowPop = true);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final router = GoRouter.maybeOf(context);
        if (router != null && router.canPop()) {
          router.pop(true);
        } else if (router != null) {
          router.go(
            '/workspace/classes/${Uri.encodeComponent(widget.classId)}',
          );
        } else {
          Navigator.of(context).pop(true);
        }
      });
    }
  }

  Future<void> _leave() async {
    if (_confirmingLeave) return;
    _confirmingLeave = true;
    try {
      // Unsaved scores live in the on-device draft, so leaving never loses
      // them and never needs a keep/discard question.
      setState(() => _allowPop = true);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final router = GoRouter.maybeOf(context);
        if (router != null && router.canPop()) {
          router.pop();
        } else if (router != null) {
          router.go(
            '/workspace/classes/${Uri.encodeComponent(widget.classId)}',
          );
        } else {
          Navigator.of(context).maybePop();
        }
      });
    } finally {
      _confirmingLeave = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(termProvider, (_, _) {
      if (_currentScope != _scope) setState(() => _stale = true);
    });
    // A background sync acknowledged queued rows; reload so the queued badge
    // becomes Saved — never over unsaved edits the teacher is typing.
    ref.listen(saveTasksProvider.select((tasks) => tasks.syncRevision), (
      previous,
      next,
    ) {
      if (previous == next || !mounted) return;
      if (_saving || _reviewing || _dirty.isNotEmpty) return;
      _load();
    });
    final assessment = _assessment;
    final canPop =
        GoRouter.maybeOf(context)?.canPop() ??
        (ModalRoute.of(context)?.canPop ?? false);
    final desk = overviewScreenTheme(Theme.of(context));
    return Theme(
      data: desk,
      child: PopScope(
        canPop: !_saving && (_dirty.isEmpty || _allowPop),
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) _leave();
        },
        child: Scaffold(
          backgroundColor: desk.scaffoldBackgroundColor,
          appBar: AppBar(
            shape: Border(bottom: BorderSide(color: desk.colorScheme.outline)),
            backgroundColor: desk.scaffoldBackgroundColor,
            surfaceTintColor: Colors.transparent,
            scrolledUnderElevation: 0,
            centerTitle: true,
            leadingWidth: 64,
            leading: ZBackButton(
              tooltip: canPop ? 'Back' : 'Close',
              onPressed: _leave,
              icon: const Icon(Icons.chevron_left),
            ),
            title: assessment == null
                ? const Text('Edit Scores')
                : Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        assessment.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: desk.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.2,
                          color: desk.colorScheme.onSurface,
                        ),
                      ),
                      Text(
                        [
                              _record?.assignment['subjectName']
                                  ?.toString()
                                  .trim(),
                              'Max ${gradeNumber(assessment.maxScore)}',
                            ]
                            .whereType<String>()
                            .where((s) => s.isNotEmpty)
                            .join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: desk.textTheme.bodySmall?.copyWith(
                          fontSize: 12,
                          color: desk.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
          ),
          body: AdviserBamaAccess(
            busy: _saving,
            // Any load — first open or a pull-to-refresh — paints the shimmer
            // twin so the fetch is always visibly in flight.
            child: _busy
                ? const _ScoresSkeleton()
                : assessment == null
                ? ErrorView(
                    message: _error ?? 'This assessment is unavailable.',
                    onRetry: _load,
                  )
                : _body(assessment),
          ),
          bottomNavigationBar: _busy || assessment == null
              ? null
              : Padding(
                  padding: EdgeInsets.only(
                    bottom: MediaQuery.viewInsetsOf(context).bottom,
                  ),
                  child: SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 8,
                      ),
                      child: SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFFF59E0B),
                            foregroundColor: const Color(0xFF422006),
                            disabledBackgroundColor: const Color(0xFFF59E0B)
                                .withValues(alpha: 0.45),
                            disabledForegroundColor: const Color(0xFF422006)
                                .withValues(alpha: 0.6),
                            minimumSize: const Size.fromHeight(46),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 11,
                            ),
                            elevation: 0,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                            textStyle: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          onPressed:
                              _saving || _reviewing || _stale || _dirty.isEmpty
                              ? null
                              : _save,
                          child: Text(_saving ? 'Saving…' : 'Save scores'),
                        ),
                      ),
                    ),
                  ),
                ),
        ),
      ),
    );
  }

  Widget _body(RecordAssessment assessment) {
    final givenDate = DateTime.tryParse(assessment.dateGiven);
    final shown =
        _learners.where((learner) {
          return _query.isEmpty ||
              learner.displayName.toLowerCase().contains(_query) ||
              learner.name.toLowerCase().contains(_query) ||
              learner.lrn.contains(_query);
        }).toList()..sort(
          // Always alphabetical by surname (displayName is surname-first).
          (a, b) => a.displayName.toLowerCase().compareTo(
            b.displayName.toLowerCase(),
          ),
        );
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 760),
        child: RefreshIndicator(
          onRefresh: () => _load(fresh: true),
          child: CustomScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 16, 12, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Expanded(
                              child: ZTermContextBar(
                                term: ref.watch(termProvider),
                              ),
                            ),
                            const SizedBox(width: 8),
                            _givenDatePill(
                              context,
                              givenDate,
                              assessment.dateGiven,
                            ),
                          ],
                        ),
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
                                color: Theme.of(context)
                                    .colorScheme
                                    .outlineVariant,
                              ),
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(8),
                              borderSide: BorderSide(
                                color: Theme.of(context)
                                    .colorScheme
                                    .outlineVariant,
                              ),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(8),
                              borderSide: const BorderSide(color: ZDesk.amber),
                            ),
                          ),
                          onChanged: (text) => setState(
                            () => _query = text.trim().toLowerCase(),
                          ),
                        ),
                      ),
                      if (_stale)
                        Text(
                          'The selected term changed. Return to the Grade Record before saving.',
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      if (_error != null)
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            _error!,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      if (_notice?.isNotEmpty == true)
                        Semantics(liveRegion: true, child: Text(_notice!)),
                    ],
                  ),
                ),
              ),
              if (shown.isEmpty)
                const SliverFillRemaining(
                  hasScrollBody: false,
                  child: Center(
                    child: ZEmpty(
                      icon: Icons.group_outlined,
                      title: 'No learners match',
                      subtitle: 'Try a different search.',
                    ),
                  ),
                )
              else
                SliverPadding(
                  padding: const EdgeInsets.only(bottom: 16),
                  sliver: SliverList.separated(
                    itemCount: shown.length,
                    separatorBuilder: (_, _) => Divider(
                      height: 1,
                      thickness: 1,
                      indent: 16,
                      endIndent: 16,
                      color: ZDesk.amber.withValues(alpha: 0.45),
                    ),
                    itemBuilder: (_, index) => _row(
                      shown[index],
                      assessment,
                      nextId: index + 1 < shown.length
                          ? shown[index + 1].id
                          : null,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// The assessment's given date in the same 32px filled pill the Class desk
  /// uses for its date picker (calendar icon + short date), sitting beside the
  /// amber term bar.
  Widget _givenDatePill(BuildContext context, DateTime? givenDate, String raw) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final background = dark ? ZDark.primary : ZLight.primary;
    final foreground = dark ? ZDark.primaryFg : ZLight.primaryFg;
    return Container(
      height: 32,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.calendar_today_outlined, size: 14, color: foreground),
          const SizedBox(width: 6),
          Text(
            givenDate == null
                ? (raw.isEmpty ? 'No date' : raw)
                : DateFormat('EEE, MMM d').format(givenDate),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: foreground,
            ),
          ),
        ],
      ),
    );
  }

  /// One flat learner row, matched to the gradebook's tiles: student name on
  /// the left and the score input on the right. No card, avatar, LRN or status
  /// pill — the gradebook list only ever shows the name and the value.
  Widget _row(
    RecordLearner learner,
    RecordAssessment assessment, {
    String? nextId,
  }) {
    final colors = Theme.of(context).colorScheme;
    final error = _rowErrors[learner.id];
    final focus = _focus.putIfAbsent(learner.id, FocusNode.new);
    // An acknowledged score reads green so the teacher can see the row is
    // already on the server; typing over it returns the field to normal ink.
    final isSaved =
        _saved.containsKey(learner.id) &&
        !_changed(learner) &&
        !_queued.containsKey(learner.id);
    final savedGreen = Theme.of(context).brightness == Brightness.dark
        ? const Color(0xFF4ADE80)
        : const Color(0xFF15803D);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(
              learner.displayName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w500,
                color: colors.onSurface,
              ),
            ),
          ),
          const SizedBox(width: 12),
          SizedBox(
            width: 72,
            height: 40,
            child: TextField(
              key: ValueKey('assessment-score-${learner.id}'),
              controller: _controllers[learner.id],
              focusNode: focus,
              enabled: !_saving && !_reviewing && !_stale,
              textAlign: TextAlign.center,
              textAlignVertical: TextAlignVertical.center,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w500,
                color: isSaved ? savedGreen : colors.onSurface,
              ),
              decoration: InputDecoration(
                hintText: '—',
                errorText: error,
                isDense: true,
                filled: true,
                fillColor: colors.surfaceContainerLow,
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 8,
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
                  borderSide: const BorderSide(color: ZDesk.amber),
                ),
                errorBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(8),
                  borderSide: BorderSide(color: colors.error),
                ),
                focusedErrorBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(8),
                  borderSide: BorderSide(color: colors.error, width: 1.5),
                ),
              ),
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              textInputAction: nextId == null
                  ? TextInputAction.done
                  : TextInputAction.next,
              onSubmitted: (_) {
                if (nextId == null) {
                  focus.unfocus();
                  return;
                }
                final next = _focus.putIfAbsent(nextId, FocusNode.new);
                next.requestFocus();
              },
              onChanged: (_) {
                setState(() {
                  _rowErrors.remove(learner.id);
                  _notice = null;
                });
                unawaited(_persistDraft());
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Shimmer twin of the score screen: the term + date row, the search field and
/// the flat name/score rows with their amber dividers — the same geometry the
/// loaded record paints.
class _ScoresSkeleton extends StatelessWidget {
  const _ScoresSkeleton();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 760),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.only(bottom: 16),
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(12, 16, 12, 8),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(child: SkeletonBox(height: 32, radius: 8)),
                      SizedBox(width: 8),
                      SkeletonBox(width: 112, height: 32, radius: 8),
                    ],
                  ),
                  SizedBox(height: 12),
                  SkeletonBox(height: 40, radius: 8),
                ],
              ),
            ),
            for (var i = 0; i < 8; i++) ...[
              if (i > 0)
                Divider(
                  height: 1,
                  thickness: 1,
                  indent: 16,
                  endIndent: 16,
                  color: ZDesk.amber.withValues(alpha: 0.45),
                ),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: Row(
                  children: [
                    Expanded(
                      child: FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: 0.55,
                        child: SkeletonBox(height: 14),
                      ),
                    ),
                    SizedBox(width: 12),
                    SkeletonBox(width: 72, height: 40, radius: 8),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
