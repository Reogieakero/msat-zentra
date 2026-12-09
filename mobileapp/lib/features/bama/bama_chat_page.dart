// Chat with Bama — full web messaging parity (adviser-only filing surface).
// Anecdotal-only guided threads, welcome cards,
// inline picker cards, datetime sheet, preview card, confirm sheet, staged
// filing progress, filed cards, ended bar, delete flow, Hive persistence.
// Ports: BamaChat.tsx, BamaThread, BamaSidebar, BamaComposer, BamaFlowDialogs,
// useAnecdotalFlow.ts, bama-conversations.ts. No record preview (toast only).

import 'dart:async';
import 'dart:math' show Random;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../shared/user_messages.dart';
import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../core/sync_outbox.dart';
import '../../design/bama_mascot.dart';
import '../../design/status_palette.dart';
import '../../shared/queued_banner.dart';
import '../../shared/success_pill.dart';
import '../../shared/models.dart' show ApiException;
import '../../shared/widgets.dart';
import '../adviser/advisory_list_page.dart'
    show advisoryProvider, archivedAdvisoryProvider;
import '../referral/referral_page.dart'
    show referralsProvider, referableProvider;
import '../anecdotal/anecdotal_data.dart'
    show anecdotalCategoryColor, anecdotalMineProvider, MyAnecdotalRecord;
import '../anecdotal/anecdotal_saves.dart';
import '../anecdotal/record_preview_page.dart';
import 'bama_conversations.dart';
import 'bama_flow.dart';
import 'bama_service.dart';
import 'bama_writing_indicator.dart';
import '../../design/desk_theme.dart';

/// The primary amber accent shared by the chat bubble, the send button and
/// every in-flow action button.
const _amber = Color(0xFFF59E0B);
const _amberInk = Color(0xFF422006);

/// Two messages from the same sender within this window form one visual group
/// (one avatar, one timestamp, tighter spacing) like a real chat thread.
const _groupWindow = Duration(minutes: 5);

class BamaChatPage extends ConsumerStatefulWidget {
  /// When true (e.g. opened via `/adviser/bama?new=1`), land on the welcome
  /// cards with no active thread — mirrors web `?new` deep-links. Threads
  /// are preserved in Chats.
  final bool freshEntry;

  /// Non-null only on the full-screen route, outside the staff shell.
  final String? conversationId;
  final bool newConversation;
  const BamaChatPage({
    super.key,
    this.freshEntry = false,
    this.conversationId,
    this.newConversation = false,
  });
  @override
  ConsumerState<BamaChatPage> createState() => _State();
}

class _State extends ConsumerState<BamaChatPage> {
  List<BamaConversation> _convos = [];
  List<BamaConversation> _legacyConvos = [];
  String? _activeId;
  // Ephemeral draft: a freshly opened thread that is NOT recorded until its
  // commit point (student picked). Never enters _convos, never persisted — leaving without
  // committing discards it silently.
  BamaConversation? _pending;
  bool _hydrated = false;
  int _nextMsgId = 1;
  Map<String, FlowSnapshot> _flows = {};

  final _draft = TextEditingController();
  final _studentQ = TextEditingController();
  final _scroll = ScrollController();
  /// Owns the composer's focus so a step that swaps the visible card (picker →
  /// picker → question) can hand focus back and keep the keyboard up. Without
  /// it the disposed search field took the keyboard down with it.
  final _composerFocus = FocusNode();
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _classes = [];
  bool _optionsPending = true;
  String? _optionsError;

  bool _sending = false;
  bool _filing = false;
  int _fileProgress = 0;
  String _fileStage = '';
  String? _flowError;
  String _dateInput = '';
  String _timeInput = '';
  Timer? _replyTimer;
  Timer? _progressTimer;
  int _progressValue = 0;
  int? _writingMessageId;
  int _optionsGeneration = 0;
  bool _openingConversation = false;
  /// Anecdotal records still in the outbox for the selected term. Auto-sync
  /// drains them; the amber banner explains why the desk is not empty yet.
  int _queuedAnecdotal = 0;
  StreamSubscription<BoxEvent>? _storeChanges;
  bool _storeRefreshQueued = false;
  bool get _dedicated => widget.conversationId != null;

  @override
  void initState() {
    super.initState();
    _hydrate();
    _queuedAnecdotal = _countQueuedAnecdotal();
    if (_dedicated) {
      _activeId = widget.conversationId;
      if (_active == null &&
          widget.newConversation &&
          !_legacyConvos.any((c) => c.id == _activeId)) {
        _startDraft('anecdotal', id: widget.conversationId);
      }
      final flow = _flows[_activeId];
      _dateInput =
          flow?.observationDate ??
          (flow?.tier == null
              ? ''
              : DateTime.now().toIso8601String().split('T').first);
      _timeInput = flow?.observationTime ?? '';
      _loadOptions();
    } else {
      _activeId = null;
      // Route replacement (Start new chat) completes the old push future
      // early. Keep the landing snapshot current across those replacements too.
      _storeChanges = Hive.box(AppConfig.bamaBox).watch().listen((_) {
        if (_storeRefreshQueued) return;
        _storeRefreshQueued = true;
        scheduleMicrotask(() {
          _storeRefreshQueued = false;
          if (!mounted) return;
          // A thread started in place owns the screen while it is open; the
          // refresh below only exists to keep the welcome copy current.
          if (_active != null) return;
          _hydrate();
          setState(() => _activeId = null);
        });
      });
    }
  }

  @override
  void dispose() {
    _storeChanges?.cancel();
    _replyTimer?.cancel();
    _progressTimer?.cancel();
    _draft.dispose();
    _studentQ.dispose();
    _scroll.dispose();
    _composerFocus.dispose();
    super.dispose();
  }

  // --- persistence (keys mirror web localStorage) ---

  void _hydrate() {
    final box = Hive.box(AppConfig.bamaBox);
    final rawConvos = box.get('conversations');
    final flows = box.get('flows');
    final convos = <BamaConversation>[];
    if (rawConvos is List) {
      for (final c in rawConvos) {
        // Skip corrupt entries instead of killing the screen (Hive reads
        // maps as Map<dynamic, dynamic>; stale shapes must never crash).
        try {
          if (c is Map) {
            convos.add(BamaConversation.fromJson(Map<String, dynamic>.from(c)));
          }
        } catch (_) {}
      }
      convos.sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    }
    final parsedFlows = <String, FlowSnapshot>{};
    if (flows is Map) {
      for (final e in flows.entries) {
        try {
          if (e.value is Map) {
            parsedFlows[e.key.toString()] = FlowSnapshot.fromJson(
              Map<String, dynamic>.from(e.value as Map),
            );
          }
        } catch (_) {}
      }
    }
    setState(() {
      _convos = convos.where((c) => c.type == 'anecdotal').toList();
      // Keep old unsupported chats on disk, but never expose/resume them.
      _legacyConvos = convos.where((c) => c.type != 'anecdotal').toList();
      _activeId = box.get('activeId') as String?;
      if (_activeId != null && _convos.every((c) => c.id != _activeId)) {
        _activeId = null;
      }
      _nextMsgId = (box.get('nextId') as int?) ?? 1;
      _flows = parsedFlows;
      _hydrated = true;
    });
  }

  void _save() {
    if (!_hydrated) return;
    Hive.box(AppConfig.bamaBox).putAll({
      'conversations': [
        for (final c in [..._convos.take(50), ..._legacyConvos]) c.toJson(),
      ],
      'activeId': _activeId,
      'nextId': _nextMsgId,
      'flows': {for (final e in _flows.entries) e.key: e.value.toJson()},
    });
  }

  // --- selectors ---

  BamaConversation? get _active {
    if (_pending != null && _pending!.id == _activeId) return _pending;
    for (final c in _convos) {
      if (c.id == _activeId) return c;
    }
    return null;
  }

  bool _isPending(BamaConversation c) => _pending?.id == c.id;

  /// Record a draft thread: insert into the list and persist from now on.
  void _commitPending(BamaConversation c) {
    if (!_isPending(c)) return;
    _pending = null;
    _convos.removeWhere((e) => e.id == c.id);
    _convos.insert(0, c);
    while (_convos.length > 50) {
      _convos.removeLast();
    }
  }

  void _discardPending() {
    final pending = _pending;
    if (pending == null) return;
    _flows.remove(pending.id);
    _pending = null;
    if (_activeId == pending.id) _activeId = null;
  }

  bool get _anecMode => _active?.type == 'anecdotal';

  FlowSnapshot _flow() =>
      _flows.putIfAbsent(_activeId ?? '', () => FlowSnapshot());

  Map<String, String> get _sectionNames {
    final map = <String, String>{};
    for (final c in _classes) {
      final sid = c['sectionId']?.toString() ?? '';
      if (sid.isNotEmpty) map[sid] = c['sectionName']?.toString() ?? '';
    }
    return map;
  }

  Map<String, dynamic>? _studentById(String id) {
    for (final s in _students) {
      if (s['id']?.toString() == id) return s;
    }
    return null;
  }

  List<Map<String, dynamic>> get _studentMatches {
    final needle = _studentQ.text.trim().toLowerCase();
    final names = _sectionNames;
    final matches = _students.where((s) {
      if (needle.isEmpty) return true;
      return (s['name']?.toString() ?? '').toLowerCase().contains(needle) ||
          (s['lrn']?.toString() ?? '').contains(needle) ||
          (names[s['sectionId']?.toString()] ?? '').toLowerCase().contains(
            needle,
          );
    }).toList();
    return matches.take(60).toList();
  }

  List<Map<String, dynamic>> _classesFor(String? sectionId) {
    if (sectionId == null) return _classes;
    return _classes
        .where((c) => c['sectionId']?.toString() == sectionId)
        .toList();
  }

  Map<String, dynamic>? _selectedClass(FlowSnapshot f) {
    for (final c in _classes) {
      if ('${c['subjectId']}|${c['sectionId']}|${c['termId']}' == f.classKey) {
        return c;
      }
    }
    return null;
  }

  bool _canFile(FlowSnapshot f) =>
      f.incident.trim().isNotEmpty &&
      f.studentId.isNotEmpty &&
      _selectedClass(f) != null &&
      f.category != null &&
      f.tier != null &&
      f.observationDate != null &&
      !_filing;

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      _scroll.jumpTo(0);
    });
  }

  void _touch(BamaConversation c) {
    if (c.messages.length > 200) {
      c.messages.removeRange(0, c.messages.length - 200);
    }
    if (_isPending(c)) return;
    _bump(c);
  }

  void _bump(BamaConversation c) {
    _convos.removeWhere((e) => e.id == c.id);
    _convos.insert(0, c);
    while (_convos.length > 50) {
      _convos.removeLast();
    }
  }

  int _mid() => _nextMsgId++;

  int _countQueuedAnecdotal() {
    final term = ref.read(termProvider);
    return queuedAnecdotalCount(ref.read(outboxProvider), termId: term?.id);
  }

  /// A queued file drained: the local chat still says "Queued", so flip its
  /// title after auto-sync put the record on the server.
  void _markQueuedConversationsFiled() {
    const suffix = '· Queued';
    var changed = false;
    for (final conversation in _convos) {
      if (!conversation.title.endsWith(suffix)) continue;
      conversation.title =
          '${conversation.title.substring(0, conversation.title.length - suffix.length)}· Filed';
      changed = true;
    }
    if (changed) {
      _save();
      setState(() {});
    }
  }

  // --- options ---

  Future<void> _loadOptions() async {
    final generation = ++_optionsGeneration;
    try {
      // Same source web uses (fetchAnecdotalOptions): students + classes +
      // sectionClasses scoped to the teacher's sections and active term.
      final data = await ref.read(bamaServiceProvider).fetchOptions();
      if (!mounted || generation != _optionsGeneration) return;
      setState(() {
        _students = [
          for (final s in (data['students'] as List? ?? []))
            Map<String, dynamic>.from(s as Map),
        ];
        _classes = [
          for (final c in (data['sectionClasses'] as List? ?? []))
            Map<String, dynamic>.from(c as Map),
        ];
        _optionsPending = false;
        _optionsError = null;
      });
    } on DioException catch (e) {
      if (!mounted || generation != _optionsGeneration) return;
      final msg = userMessage(
        e,
        fallback: 'We couldn’t load your learners. Please try again.',
      );
      setState(() {
        _optionsPending = false;
        _optionsError = msg;
      });
    } catch (_) {
      if (!mounted || generation != _optionsGeneration) return;
      setState(() {
        _optionsPending = false;
        _optionsError = 'Couldn\'t load students. Check your connection.';
      });
    }
  }

  // --- threads ---

  void _startDraft(String type, {String? id}) {
    _cancelReply();
    _discardPending();
    final now = DateTime.now().millisecondsSinceEpoch;
    id ??= bamaNewId();
    _flows.remove(id);
    final convo = BamaConversation(
      id: id,
      type: type,
      title: 'New chat',
      messages: [],
      updatedAt: now,
    );
    setState(() {
      _pending = convo;
      _activeId = convo.id;
      _draft.clear();
      _studentQ.clear();
      _flowError = null;
      _dateInput = '';
      _timeInput = '';
    });
    _pushAssistant(bamaGreetings['anecdotal']!);
    _scrollToBottom();
  }

  void _startAnecdotalChat() {
    if (_sending || _filing) return;
    // On a saved conversation route a new chat replaces the page; on the
    // welcome screen the thread starts in place so the teacher never leaves
    // the Chat with Bama screen.
    if (_dedicated) {
      _openConversation(bamaNewId(), create: true);
      return;
    }
    _startDraft('anecdotal');
    if (_optionsPending) _loadOptions();
  }

  Future<void> _openConversation(String id, {bool create = false}) async {
    if (_openingConversation) return;
    final location =
        '/adviser/bama/conversation/${Uri.encodeComponent(id)}'
        '${create ? '?new=1' : ''}';
    if (_dedicated) {
      if (_filing) return;
      _cancelReply();
      context.pushReplacement(location);
      return;
    }
    _openingConversation = true;
    try {
      await context.push<void>(location);
      if (!mounted) return;
      // The child owns writes while open. Reload instead of saving the landing
      // screen's old snapshot over the child's latest answers or filed state.
      _hydrate();
      setState(() => _activeId = null);
    } finally {
      _openingConversation = false;
    }
  }

  void _backToWelcome() {
    if (_filing) return;
    final hadThread = _activeId != null;
    _cancelReply();
    _discardPending();
    setState(() {
      if (!_dedicated) _activeId = null;
      _draft.clear();
      _flowError = null;
    });
    _save();
    if (_dedicated) {
      final router = GoRouter.of(context);
      if (router.canPop()) {
        router.pop();
      } else {
        router.go('/adviser/bama?new=1');
      }
      return;
    }
    // At the welcome list there is nothing left to close, so Back leaves the
    // full-screen chat and returns to the desk it was opened from.
    if (!hadThread) {
      final router = GoRouter.of(context);
      if (router.canPop()) {
        router.pop();
      } else {
        router.go('/workspace/overview');
      }
    }
  }

  /// Reset the flow back to [step] (student|class|category|tier|datetime),
  /// clearing that step and everything after it, then re-ask conversationally.
  /// Filed threads never reach here (composer/ended bar block edits).
  void _resetToStep(String step) {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed || active.type != 'anecdotal') return;
    final f = _flow();
    resetFlowTo(f, step);
    if (step == 'student') _studentQ.clear();
    if (step == 'datetime') {
      _dateInput = DateTime.now().toIso8601String().split('T').first;
      _timeInput = '';
    }
    setState(() {
      _flowError = null;
    });
    const prompts = {
      'student':
          'No problem — who is this report for? Pick a student to start over.',
      'class': 'No problem — which class is this report for?',
      'category': 'What is the category for this report?',
      'tier': 'What is the confidentiality tier?',
      'datetime': 'When did this happen? Pick the date of the incident below.',
    };
    _pushAssistant(prompts[step]!);
    _keepKeyboard();
  }

  // --- anecdotal guided flow (mirrors useAnecdotalFlow) ---

  void _pushAssistant(String text, {Map<String, dynamic>? preview}) {
    final active = _active;
    if (active == null) return;
    _cancelReply();
    final message = BamaMessage(
      id: _mid(),
      fromUser: false,
      text: text,
      at: DateTime.now().millisecondsSinceEpoch,
      preview: preview,
    );
    active.messages.add(message);
    _touch(active);
    setState(() {
      _sending = true;
      _writingMessageId = message.id;
    });
    // Persist the prompt with the advanced flow immediately. If interrupted,
    // resuming shows the saved prompt rather than losing a question.
    _replyTimer = Timer(const Duration(milliseconds: 600), () {
      if (!mounted || _activeId != active.id) return;
      setState(() {
        _sending = false;
        _writingMessageId = null;
      });
      _scrollToBottom();
    });
    _save();
    _scrollToBottom();
  }

  void _cancelReply() {
    _replyTimer?.cancel();
    _replyTimer = null;
    _sending = false;
    _writingMessageId = null;
  }

  void _pushUser(String text) {
    final active = _active;
    if (active == null) return;
    if (active.title == 'New chat') {
      active.title = bamaTitleOf(text);
    }
    active.messages.add(
      BamaMessage(
        id: _mid(),
        fromUser: true,
        text: text,
        at: DateTime.now().millisecondsSinceEpoch,
      ),
    );
    _touch(active);
    setState(() {});
    _save();
    _scrollToBottom();
  }


  /// Moves focus to the composer after a step advances when the software
  /// keyboard was already up. The keyboard must stay until the user dismisses
  /// it themselves — never because a picker field was unmounted. Requesting
  /// focus synchronously hands the IME over before the old field is disposed,
  /// so nothing flickers; the post-frame call covers a rebuild race.
  void _keepKeyboard() {
    if (!mounted || MediaQuery.viewInsetsOf(context).bottom <= 0) return;
    _composerFocus.requestFocus();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _composerFocus.requestFocus();
    });
  }

  void _handleStudentPick(String id) {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed) return;
    final f = _flow();
    if (f.studentId.isNotEmpty) return;
    final picked = _studentById(id);
    if (picked == null) return;
    final sectionClasses = _classesFor(picked['sectionId']?.toString());
    if (sectionClasses.isEmpty) {
      setState(
        () => _flowError =
            'No classes found for that student — pick another student.',
      );
      return;
    }
    _commitPending(active);
    setState(() {
      _flowError = null;
      _studentQ.clear();
    });
    f.studentId = id;
    if (active.title == 'New chat') {
      active.title = (picked['name']?.toString() ?? 'New chat');
    }
    _pushUser(picked['name']?.toString() ?? id);
    _pushAssistant('Which class is this report for?');
    _save();
    _keepKeyboard();
  }

  void _handleClassPick(String key) {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed) return;
    final f = _flow();
    if (f.classKey.isNotEmpty) return;
    f.classKey = key;
    f.askedCategory = true;
    final picked = _selectedClass(f);
    _pushUser(picked == null ? key : '${picked['subjectName']}');
    _pushAssistant('What is the category for this report?');
    _save();
    _keepKeyboard();
  }

  void _handleCategoryPick(String value) {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed) return;
    final f = _flow();
    if (f.category != null) return;
    f.category = value;
    f.askedTier = true;
    _pushUser(anecdotalCategoryLabels[value] ?? value);
    _pushAssistant('What is the confidentiality tier?');
    _save();
    _keepKeyboard();
  }

  void _handleTierPick(String value) {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed) return;
    final f = _flow();
    if (f.tier != null) return;
    f.tier = value;
    f.askedDatetime = true;
    _dateInput = DateTime.now().toIso8601String().split('T').first;
    _timeInput = '';
    _pushUser(anecdotalTierLabels[value] ?? value);
    _pushAssistant(
      'When did this happen? Pick the date of the incident below.',
    );
    _save();
    _keepKeyboard();
  }

  void _setTimeParts(String? hour, String? minute, String? ampm) {
    var h12 = 8;
    var min = '00';
    var ap = 'AM';
    final match = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(_timeInput);
    if (match != null) {
      final h24 = int.parse(match.group(1)!);
      h12 = h24 % 12 == 0 ? 12 : h24 % 12;
      min = match.group(2)!;
      ap = h24 < 12 ? 'AM' : 'PM';
    }
    if (hour != null) h12 = int.parse(hour);
    if (minute != null) min = minute;
    if (ampm != null) ap = ampm;
    final h24 = ap == 'AM' ? h12 % 12 : (h12 % 12) + 12;
    setState(() => _timeInput = '${h24.toString().padLeft(2, '0')}:$min');
  }

  void _handleDatetimeConfirm() {
    if (_sending || _filing) return;
    final active = _active;
    if (active == null || active.filed) return;
    final f = _flow();
    if (_dateInput.isEmpty || f.observationDate != null) return;
    f.observationDate = _dateInput;
    f.observationTime = _timeInput;
    final when = _timeInput.length >= 5
        ? '$_dateInput at $_timeInput'
        : _dateInput;
    _pushUser(when);
    f.textQuestion = TextQuestion.incident;
    _pushAssistant(textQuestionLabels[TextQuestion.incident]!);
    _save();
    _keepKeyboard();
  }

  void _handleAnecSend() {
    final active = _active;
    if (active == null || active.filed || _filing || _sending) return;
    final f = _flow();
    if (f.textQuestion != null) {
      final value = _draft.text.trim();
      final student = _studentById(f.studentId);
      if (value.isEmpty || student == null) return;
      switch (f.textQuestion!) {
        case TextQuestion.incident:
          f.incident = value;
          break;
        case TextQuestion.location:
          f.location = value;
          break;
        case TextQuestion.notes:
          f.notes = value;
          break;
        case TextQuestion.classPerformance:
          f.classPerf = value;
          break;
        case TextQuestion.attendance:
          f.attendance = value;
          break;
      }
      _pushUser(value);
      _draft.clear();
      f.textQuestion = nextQuestion[f.textQuestion];
      if (f.textQuestion != null) {
        _pushAssistant(textQuestionLabels[f.textQuestion]!);
      } else if (!f.previewShown &&
          _selectedClass(f) != null &&
          f.category != null &&
          f.tier != null &&
          f.observationDate != null) {
        f.previewShown = true;
        _pushAssistant(
          'Review the complete record before filing:',
          preview: _previewOf(f),
        );
      }
      _save();
      _keepKeyboard();
      return;
    }
    if (_canFile(f)) _askConfirmFile();
  }

  Future<void> _askConfirmFile() async {
    if (_sending || _filing) return;
    _cancelReply();
    final filed = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: zCard(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => _ConfirmSheet(
        flow: _flow(),
        onKeep: () => Navigator.pop(ctx, false),
        onFile: () => Navigator.pop(ctx, true),
      ),
    );
    if (filed == true && mounted) await _fileRecord();
  }

  Map<String, dynamic> _previewOf(FlowSnapshot f) {
    final student = _studentById(f.studentId);
    final cls = _selectedClass(f);
    final obs = f.observationTime.length >= 5
        ? '${f.observationDate} ${f.observationTime}'
        : '${f.observationDate}';
    return {
      'studentName': student?['name']?.toString() ?? '',
      'lrn': student?['lrn']?.toString() ?? '',
      'section': _sectionNames[student?['sectionId']?.toString()] ?? '—',
      'category': anecdotalCategoryLabels[f.category] ?? '',
      'tier': anecdotalTierLabels[f.tier] ?? '',
      'location': f.location.isEmpty ? 'Classroom' : f.location,
      'incident': f.incident,
      'notes': f.notes,
      'classPerformance': f.classPerf,
      'attendanceSummary': f.attendance,
      'observationDateTime': obs,
      'filedOn': DateFormat('MMM d, y').format(DateTime.now()),
      'subjectName': cls?['subjectName']?.toString() ?? '',
    };
  }

  Future<void> _fileRecord() async {
    final active = _active;
    if (active == null || active.filed || _filing || _sending) return;
    final f = _flow();
    final student = _studentById(f.studentId);
    if (student == null) {
      setState(() => _flowError = 'Pick a student first.');
      return;
    }
    if (f.category == null || f.tier == null) {
      setState(
        () => _flowError =
            'Answer the category and confidentiality questions above.',
      );
      return;
    }
    final cls = _selectedClass(f);
    if (cls == null) {
      setState(() => _flowError = 'Pick a class for this report.');
      return;
    }
    if (f.observationDate == null) {
      setState(() => _flowError = 'Confirm the observation date and time.');
      return;
    }
    if (f.incident.trim().isEmpty) {
      setState(() => _flowError = 'Describe the incident first.');
      return;
    }
    final note = f.incident.trim();
    final body = buildAnecdotalBody(
      studentId: f.studentId,
      sectionId: cls['sectionId']?.toString() ?? '',
      termId: cls['termId']?.toString() ?? '',
      observationDate: f.observationDate!,
      observationTime: f.observationTime,
      incident: note,
      location: f.location,
      notes: f.notes,
      classPerformance: f.classPerf,
      attendanceSummary: f.attendance,
      category: f.category!,
      tier: f.tier ?? 'restricted',
    );
    setState(() {
      _filing = true;
      _flowError = null;
      _fileProgress = 4;
      _fileStage = filingStageFor(4);
    });
    _progressValue = 4;
    _progressTimer?.cancel();
    _progressTimer = Timer.periodic(const Duration(milliseconds: 220), (_) {
      _progressValue = (_progressValue + 4 + Random().nextInt(9)).clamp(0, 97);
      if (!mounted) return;
      setState(() {
        _fileProgress = _progressValue;
        _fileStage = filingStageFor(_progressValue);
      });
    });
    final tasks = ref.read(saveTasksProvider);
    final api = ref.read(apiClientProvider);
    final outbox = ref.read(outboxProvider);
    final term = ref.read(termProvider);
    final expected = '${term?.schoolYearId}:${term?.id}';
    String? recordId;
    try {
      late final SaveTask task;
      task = tasks.submit(
        title: 'Anecdotal record · ${student['name']}',
        subtitle:
            '${anecdotalCategoryLabels[f.category] ?? ''} · ${cls['sectionName'] ?? ''}',
        recovery: {'scope': expected, 'conversationId': active.id},
        action: () async {
          final outcome = await runAnecdotalFile(
            api: api,
            outbox: outbox,
            body: body,
            termIsCurrent: () => tasks.termIsCurrent(expected),
            onQueued: (id, count) => tasks.trackQueued(task, id, count),
          );
          recordId = outcome.recordId;
          return SaveTaskResult(
            saved: outcome.saved,
            queued: outcome.queued,
            message: outcome.queued > 0
                ? 'Anecdotal record queued'
                : 'Anecdotal record filed',
          );
        },
      );
      await task.finished;
      if (!mounted) return;
      if (task.failed) {
        throw ApiException(
          'SAVE_FAILED',
          task.error ?? 'The anecdotal record could not be filed.',
        );
      }
      final queued = task.queued > 0;
      _progressTimer?.cancel();
      setState(() {
        _fileProgress = 100;
        _fileStage = queued
            ? 'Saved offline — will file when you reconnect.'
            : 'Done — GCForm-01 ready.';
      });
      _recordFiledLocally(active, f, student, recordId, queued: queued);
      setState(() => _queuedAnecdotal = _countQueuedAnecdotal());
      // The amber banner confirms the queued case; only a server-acknowledged
      // filing gets the same green pill an online save shows.
      if (!queued && mounted) {
        showSuccessPill(
          context,
          'Anecdotal record filed · ${student['name']} · '
          '${anecdotalCategoryLabels[f.category] ?? ''}',
        );
      }
    } on DioException catch (e) {
      final msg = userMessage(
        e,
        fallback: 'We couldn’t file this record. Please try again.',
      );
      if (!mounted) return;
      setState(() {
        _flowError = msg;
        _fileProgress = 0;
        _fileStage = '';
      });
      if (mounted) {
        showErrorPill(context, msg);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _flowError = userMessage(
          error,
          fallback: 'We couldn’t file this record. Please try again.',
        );
        _fileProgress = 0;
        _fileStage = '';
      });
    } finally {
      _progressTimer?.cancel();
      if (mounted) setState(() => _filing = false);
    }
  }

  /// Closes the thread once the record is filed locally. A queued record is
  /// still "filed" here so a second tap cannot create a duplicate — the amber
  /// banner and the queued title carry the pending state until auto-sync drains.
  void _recordFiledLocally(
    BamaConversation active,
    FlowSnapshot f,
    Map<String, dynamic> student,
    String? recordId, {
    required bool queued,
  }) {
    final categoryLabel = anecdotalCategoryLabels[f.category] ?? '';
    final detail = _previewOf(f)
      ..['recordFiled'] = true
      ..['recordId'] = recordId;
    final name = student['name']?.toString() ?? '';
    active.messages.add(
      BamaMessage(
        id: _mid(),
        fromUser: true,
        text: '$categoryLabel — ${f.incident.trim()}',
        at: DateTime.now().millisecondsSinceEpoch,
        detail: detail,
      ),
    );
    active.messages.add(
      BamaMessage(
        id: _mid(),
        fromUser: false,
        text: queued
            ? 'Saved offline — will file when you reconnect.'
            : 'Anecdotal record filed.',
        at: DateTime.now().millisecondsSinceEpoch,
        detail: detail,
      ),
    );
    active.title = queued
        ? '$name · $categoryLabel · Queued'
        : '$name · $categoryLabel · Filed';
    _touch(
      BamaConversation(
        id: active.id,
        type: 'anecdotal',
        title: active.title,
        messages: active.messages,
        updatedAt: DateTime.now().millisecondsSinceEpoch,
        filed: true,
      ),
    );
    _flows.remove(active.id);
    setState(() {});
    _save();
    _scrollToBottom();
    ref.invalidate(advisoryProvider);
    ref.invalidate(archivedAdvisoryProvider);
    ref.invalidate(referralsProvider);
    ref.invalidate(referableProvider);
    ref.invalidate(anecdotalMineProvider);
  }

  /// Opens the filed record's GCForm-01 in a near-full-height overlay, the
  /// mobile twin of the web chat's OcForm01PreviewDialog. A record that is
  /// still queued has no server copy yet, so it gets a plain message instead.
  Future<void> _openFiledRecord(String? recordId) async {
    if (recordId == null || recordId.isEmpty) {
      if (mounted) {
        showErrorPill(
          context,
          'This record is still queued. Open it once it has synced.',
        );
      }
      return;
    }
    MyAnecdotalRecord? record;
    final cached = ref.read(anecdotalMineProvider).asData?.value;
    if (cached != null) {
      for (final r in cached) {
        if (r.id == recordId) {
          record = r;
          break;
        }
      }
    }
    if (record == null) {
      try {
        final list = await ref.refresh(anecdotalMineProvider.future);
        for (final r in list) {
          if (r.id == recordId) {
            record = r;
            break;
          }
        }
      } catch (error) {
        if (mounted) {
          showErrorPill(
            context,
            userMessage(
              error,
              fallback: 'We couldn’t open this record. Please try again.',
            ),
          );
        }
        return;
      }
    }
    if (record == null) {
      if (mounted) {
        showErrorPill(
          context,
          'This record is not on this desk anymore. Open Anecdotal records to view it.',
        );
      }
      return;
    }
    if (!mounted) return;
    final height = MediaQuery.sizeOf(context).height * 0.92;
    final theme = Theme.of(context);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      useRootNavigator: true,
      // Same material as the gradebook's assessment overlay.
      backgroundColor: theme.colorScheme.surface,
      barrierColor: Colors.black.withValues(alpha: 0.45),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => SizedBox(
        height: height,
        child: RecordPreviewPage(record: record!, overlay: true),
      ),
    );
  }

  void _handleSend() {
    if (_anecMode && !_sending) _handleAnecSend();
  }

  @override
  Widget build(BuildContext context) {
    if (_dedicated) {
      ref.listen(termProvider, (previous, next) {
        if (previous?.id == next?.id &&
            previous?.schoolYearId == next?.schoolYearId) {
          return;
        }
        _backToWelcome();
        setState(() {
          _students = [];
          _classes = [];
          _optionsPending = true;
          _optionsError = null;
        });
        _loadOptions();
      });
    }
    // Auto-sync drained a queued anecdotal record: drop the amber banner and
    // confirm the filing with the same pill an online save shows.
    ref.listen(saveTasksProvider.select((tasks) => tasks.syncRevision), (
      previous,
      next,
    ) {
      if (previous == next || !mounted) return;
      final wasQueued = _queuedAnecdotal;
      final queued = _countQueuedAnecdotal();
      if (queued != _queuedAnecdotal) {
        setState(() => _queuedAnecdotal = queued);
      }
      if (wasQueued == 0 || queued > 0) return;
      ref.invalidate(anecdotalMineProvider);
      _markQueuedConversationsFiled();
      if (mounted) showSuccessPill(context, 'Anecdotal record filed');
    });
    // Adviser gate (mirrors web TeacherChatPage): subject teachers see notice.
    final overview = ref.watch(overviewProvider);
    final notAdviser = overview.maybeWhen(
      data: (d) => d['isAdviser'] == false,
      orElse: () => false,
    );
    if (notAdviser) {
      return _frame(
        const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'Chat with Bama is available to class advisers.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      );
    }
    if (!_hydrated) {
      return _frame(
        ScreenSkeleton(
          layout: _dedicated
              ? SkeletonLayout.conversation
              : SkeletonLayout.list,
          label: 'Loading Bama',
        ),
      );
    }
    // The thread is shown whenever one is active, including a draft started
    // in place from the welcome screen's Start chat button.
    final active = _active;
    if (_dedicated && active == null) {
      return _frame(
        ZEmptyPage(
          icon: Icons.chat_bubble_outline,
          title: 'Conversation unavailable',
          subtitle: 'This saved anecdotal chat could not be found.',
          actionLabel: 'Back to Bama',
          onAction: _backToWelcome,
        ),
      );
    }
    return _frame(
      Stack(
        children: [
          Column(
            children: [
              Expanded(
                child: active == null
                    ? _Welcome(onStartAnecdotal: _startAnecdotalChat)
                    : _ThreadView(
                        key: ValueKey(active.id),
                        active: active,
                        sending: _sending,
                        writingMessageId: _writingMessageId,
                        filing: _filing,
                        flow: _anecMode ? _flow() : null,
                        flowError: _flowError,
                        students: _students,
                        matches: _studentMatches,
                        studentQ: _studentQ,
                        onQueryChanged: () => setState(() {}),
                        sectionNames: _sectionNames,
                        classesFor: _classesFor,
                        optionsPending: _optionsPending,
                        optionsError: _optionsError,
                        onOptionsRetry: () {
                          setState(() {
                            _optionsPending = true;
                            _optionsError = null;
                          });
                          _loadOptions();
                        },
                        dateInput: _dateInput,
                        timeInput: _timeInput,
                        onStudentPick: _handleStudentPick,
                        onClassPick: _handleClassPick,
                        onCategoryPick: _handleCategoryPick,
                        onTierPick: _handleTierPick,
                        onDateChanged: (v) => setState(() => _dateInput = v),
                        onTimeParts: _setTimeParts,
                        onDatetimeConfirm: _handleDatetimeConfirm,
                        onFileRequest: _askConfirmFile,
                        onEditStep: _resetToStep,
                        onOpenRecord: _openFiledRecord,
                        scroll: _scroll,
                      ),
              ),
              if (_queuedAnecdotal > 0 && !_filing)
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                  child: QueuedBanner(
                    title: 'Queued anecdotal records',
                    message:
                        '$_queuedAnecdotal ${_queuedAnecdotal == 1 ? 'record files' : 'records file'} automatically once you are online.',
                  ),
                ),
              if (active != null && active.filed)
                _EndedBar(onNew: _startAnecdotalChat)
              else if (active != null)
                _Composer(
                  draft: _draft,
                  focusNode: _composerFocus,
                  active: active,
                  anecMode: _anecMode,
                  sending: _sending,
                  filing: _filing,
                  flow: _anecMode ? _flow() : null,
                  canFile: _anecMode ? _canFile(_flow()) : false,
                  onSend: _handleSend,
                  onChanged: (_) => setState(() {}),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _frame(Widget body) {
    return PopScope(
      canPop: !_filing && (_dedicated || _activeId == null),
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) {
          _cancelReply();
          _discardPending();
          return;
        }
        // Back from an open thread returns to the welcome list first.
        _backToWelcome();
      },
      // The filing overlay sits above the Scaffold (not inside its body) so the
      // progress sheet and its scrim cover the header too — nothing on screen
      // stays tappable while the record is being written.
      child: Stack(
        children: [
          Scaffold(
            resizeToAvoidBottomInset: true,
            appBar: _ChatHeader(
              subtitle: 'Anecdotal Record Fillup',
              onBack: _backToWelcome,
              onHistory: _openHistory,
              busy: _filing,
            ),
            body: SafeArea(
              top: false,
              // Pull down anywhere to refresh the learner/class options (and
              // the saved chats when the welcome copy is showing).
              child: RefreshIndicator(
                onRefresh: _refresh,
                color: _amber,
                backgroundColor: zCard(context),
                child: body,
              ),
            ),
          ),
          if (_filing)
            _FilingOverlay(progress: _fileProgress, stage: _fileStage),
        ],
      ),
    );
  }

  Future<void> _refresh() async {
    if (_sending || _filing) return;
    await _loadOptions();
    if (!mounted) return;
    if (_active == null) _hydrate();
  }

  /// Opens the anecdotal logs (all saved Bama chats) with live callbacks, so a
  /// resumed chat reflects edits made in this screen and a deleted one leaves
  /// Hive immediately. Mirrors the welcome log deep link on the website.
  Future<void> _openHistory() async {
    if (_filing) return;
    await context.push<void>(
      '/adviser/bama/history',
      extra: <String, dynamic>{
        'conversations': [..._convos],
        'onResume': (String id) async {
          await _openConversation(id);
        },
        'onDelete': _deleteConversation,
      },
    );
    if (!mounted) return;
    _hydrate();
    setState(() => _activeId = null);
  }

  void _deleteConversation(BamaConversation conversation) {
    setState(() {
      _convos.removeWhere((c) => c.id == conversation.id);
      _flows.remove(conversation.id);
      if (_pending?.id == conversation.id) _pending = null;
      if (_activeId == conversation.id) _activeId = null;
    });
    _save();
  }
}

// --- in-chat header (message-style) ---

class _ChatHeader extends StatelessWidget implements PreferredSizeWidget {
  final String subtitle;
  final VoidCallback onBack;
  final VoidCallback onHistory;
  final bool busy;
  const _ChatHeader({
    required this.subtitle,
    required this.onBack,
    required this.onHistory,
    required this.busy,
  });

  @override
  Size get preferredSize => const Size.fromHeight(73);

  @override
  Widget build(BuildContext context) {
    return AppBar(
      toolbarHeight: 72,
      backgroundColor: zCard(context),
      foregroundColor: zInk(context),
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      leading: ZBackButton(
        icon: const Icon(Icons.chevron_left, size: 20),
        tooltip: 'Back',
        onPressed: busy ? null : onBack,
      ),
      title: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Bama',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: zInk(context),
            ),
          ),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodySmall
                ?.copyWith(color: zMutedInk(context)),
          ),
        ],
      ),
      bottom: PreferredSize(
        preferredSize: const Size.fromHeight(1),
        child: Divider(height: 1, color: zLine(context)),
      ),
      actions: [
        IconButton(
          tooltip: 'Chat history',
          onPressed: busy ? null : onHistory,
          icon: Icon(Icons.history_rounded, size: 22, color: zInk(context)),
        ),
      ],
    );
  }
}

// --- welcome ---

class _Welcome extends StatelessWidget {
  final VoidCallback onStartAnecdotal;
  const _Welcome({required this.onStartAnecdotal});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      top: false,
      child: Column(
        children: [
          // Hero copy scrolls; the Start chat action stays pinned at the
          // bottom of the screen like a primary call to action.
          Expanded(
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 28, 16, 16),
              children: [
                const Center(child: BamaMascot(size: 92)),
                const SizedBox(height: 14),
                Center(
                  child: Text(
                    'Chat with Bama',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                ),
                const SizedBox(height: 2),
                Center(
                  child: Text(
                    'Anecdotal Record Fillup',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: zMutedInk(context),
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Center(
                  child: SizedBox(
                    width: 340,
                    child: Text(
                      'File anecdotal records by chatting — Bama walks you through the student, class, details, and review, then files the record.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: zMutedInk(context),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: Center(
              child: SizedBox(
                width: 340,
                child: FilledButton(
                  onPressed: onStartAnecdotal,
                  // Same primary action design as the login form's Sign in
                  // button.
                  style: FilledButton.styleFrom(
                    backgroundColor: _amber,
                    foregroundColor: _amberInk,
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
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('Start chat'),
                      SizedBox(width: 6),
                      Icon(Icons.arrow_outward, size: 15),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// --- thread ---

class _ThreadView extends StatelessWidget {
  final BamaConversation active;
  final bool sending;
  final int? writingMessageId;
  final bool filing;
  final FlowSnapshot? flow;
  final String? flowError;
  final List<Map<String, dynamic>> students;
  final List<Map<String, dynamic>> matches;
  final TextEditingController studentQ;
  final VoidCallback onQueryChanged;
  final Map<String, String> sectionNames;
  final List<Map<String, dynamic>> Function(String?) classesFor;
  final bool optionsPending;
  final String? optionsError;
  final VoidCallback onOptionsRetry;
  final String dateInput;
  final String timeInput;
  final ValueChanged<String> onStudentPick;
  final ValueChanged<String> onClassPick;
  final ValueChanged<String> onCategoryPick;
  final ValueChanged<String> onTierPick;
  final ValueChanged<String> onDateChanged;
  final void Function(String?, String?, String?) onTimeParts;
  final VoidCallback onDatetimeConfirm;
  final VoidCallback onFileRequest;
  final ValueChanged<String> onEditStep;
  final ValueChanged<String?> onOpenRecord;
  final ScrollController scroll;
  const _ThreadView({
    super.key,
    required this.active,
    required this.sending,
    required this.writingMessageId,
    required this.filing,
    required this.flow,
    required this.flowError,
    required this.students,
    required this.matches,
    required this.studentQ,
    required this.onQueryChanged,
    required this.sectionNames,
    required this.classesFor,
    required this.optionsPending,
    required this.optionsError,
    required this.onOptionsRetry,
    required this.dateInput,
    required this.timeInput,
    required this.onStudentPick,
    required this.onClassPick,
    required this.onCategoryPick,
    required this.onTierPick,
    required this.onDateChanged,
    required this.onTimeParts,
    required this.onDatetimeConfirm,
    required this.onFileRequest,
    required this.onEditStep,
    required this.onOpenRecord,
    required this.scroll,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final f = flow;
    final anecOpen = active.type == 'anecdotal' && !active.filed && f != null;
    final messages = active.messages;
    final canvas = Color.alphaBlend(
      _amber.withValues(
        alpha: theme.brightness == Brightness.dark ? 0.025 : 0.035,
      ),
      theme.colorScheme.surface,
    );
    return ColoredBox(
      color: canvas,
      child: LayoutBuilder(
        builder: (context, constraints) => ListView(
          controller: scroll,
          reverse: true,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: (constraints.maxHeight - 20).clamp(
                  0.0,
                  double.infinity,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < messages.length; i++)
                    if (messages[i].id != writingMessageId) ...[
                      if (!_sameChatDay(i - 1, i))
                        _DayDivider(at: messages[i].at),
                      _Bubble(
                        message: messages[i],
                        firstInGroup: !_continuesGroup(i - 1, i),
                        lastInGroup: !_continuesGroup(i, i + 1),
                        onOpenRecord: onOpenRecord,
                      ),
                    ],
                  if (sending || filing) const BamaWritingIndicator(),
                  if (anecOpen && !sending && !filing) ...[
                    const SizedBox(height: 4),
                    if (f.studentId.isEmpty)
                      _StudentPicker(
                        pending: optionsPending,
                        onQueryChanged: onQueryChanged,
                        loadError: optionsError,
                        onRetry: onOptionsRetry,
                        matches: matches,
                        total: students.length,
                        query: studentQ,
                        onPick: onStudentPick,
                      )
                    else if (f.classKey.isEmpty)
                      _ClassPicker(
                        classes: classesFor(_studentSection(f)),
                        onPick: onClassPick,
                      )
                    else if (f.category == null)
                      _CategoryPicker(onPick: onCategoryPick)
                    else if (f.tier == null)
                      _TierPicker(onPick: onTierPick)
                    else if (f.observationDate == null)
                      _DatetimeCard(
                        dateInput: dateInput,
                        timeInput: timeInput,
                        onDateChanged: onDateChanged,
                        onTimeParts: onTimeParts,
                        onConfirm: onDatetimeConfirm,
                      )
                    else if (f.previewShown && f.textQuestion == null)
                      _PreviewCard(
                        flow: f,
                        sectionNames: sectionNames,
                        students: students,
                        onFile: onFileRequest,
                        filing: filing,
                        onEditStep: onEditStep,
                      ),
                  ],
                  if (flowError != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        flowError!,
                        style: TextStyle(
                          color: theme.colorScheme.error,
                          fontSize: 13,
                        ),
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

  bool _sameChatDay(int a, int b) {
    if (a < 0 || b >= active.messages.length) return false;
    return _sameDay(active.messages[a].at, active.messages[b].at);
  }

  /// True when message [j] visually continues the group ending at [i].
  bool _continuesGroup(int i, int j) {
    if (i < 0 || j >= active.messages.length) return false;
    final previous = active.messages[i];
    final next = active.messages[j];
    return previous.fromUser == next.fromUser &&
        _sameDay(previous.at, next.at) &&
        next.at - previous.at <= _groupWindow.inMilliseconds;
  }

  String? _studentSection(FlowSnapshot f) {
    for (final s in students) {
      if (s['id']?.toString() == f.studentId) return s['sectionId']?.toString();
    }
    return null;
  }
}

bool _sameDay(int a, int b) {
  final left = DateTime.fromMillisecondsSinceEpoch(a);
  final right = DateTime.fromMillisecondsSinceEpoch(b);
  return left.year == right.year &&
      left.month == right.month &&
      left.day == right.day;
}

String _clock(int at) =>
    DateFormat('h:mm a').format(DateTime.fromMillisecondsSinceEpoch(at));

class _DayDivider extends StatelessWidget {
  final int at;
  const _DayDivider({required this.at});

  @override
  Widget build(BuildContext context) {
    final date = DateTime.fromMillisecondsSinceEpoch(at);
    final now = DateTime.now();
    final days = DateTime(
      now.year,
      now.month,
      now.day,
    ).difference(DateTime(date.year, date.month, date.day)).inDays;
    final label = days == 0
        ? 'Today'
        : days == 1
        ? 'Yesterday'
        : DateFormat('EEEE, MMM d').format(date);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Center(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
            color: zSoft(context),
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: zLine(context)),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: zMutedInk(context),
            ),
          ),
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  final BamaMessage message;
  final bool firstInGroup;
  final bool lastInGroup;
  final ValueChanged<String?> onOpenRecord;
  const _Bubble({
    required this.message,
    required this.firstInGroup,
    required this.lastInGroup,
    required this.onOpenRecord,
  });

  @override
  Widget build(BuildContext context) {
    final user = message.fromUser;
    const radius = Radius.circular(18);
    final tail = Radius.circular(lastInGroup ? 4 : 18);
    final bubble = Container(
      constraints: BoxConstraints(
        maxWidth: (MediaQuery.sizeOf(context).width - 104).clamp(160.0, 520.0),
      ),
      padding: const EdgeInsets.fromLTRB(14, 9, 14, 9),
      decoration: BoxDecoration(
        color: user ? _amber : zSoft(context),
        borderRadius: BorderRadius.only(
          topLeft: radius,
          topRight: radius,
          bottomLeft: user ? radius : tail,
          bottomRight: user ? tail : radius,
        ),
        border: user ? null : Border.all(color: zLine(context)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            message.text,
            style: TextStyle(
              fontSize: 14,
              height: 1.45,
              color: user ? _amberInk : zInk(context),
            ),
          ),
          if (message.preview != null)
            _InlinePreview(preview: message.preview!, onAccent: user),
          if (message.detail != null && !user)
            _FiledFolderCard(
              detail: message.detail!,
              onOpen: onOpenRecord,
            ),
        ],
      ),
    );
    final row = Row(
      mainAxisAlignment: user ? MainAxisAlignment.end : MainAxisAlignment.start,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Flexible(child: bubble),
      ],
    );
    return Padding(
      padding: EdgeInsets.only(
        top: firstInGroup ? 8 : 0,
        bottom: lastInGroup ? 4 : 0,
      ),
      child: Column(
        crossAxisAlignment: user
            ? CrossAxisAlignment.end
            : CrossAxisAlignment.start,
        children: [
          row,
          if (lastInGroup)
            Padding(
              padding: EdgeInsets.only(
                top: 3,
                left: user ? 0 : 36,
                right: user ? 2 : 0,
              ),
              child: Text(
                _clock(message.at),
                style: TextStyle(
                  fontSize: 10,
                  color: zMutedInk(context),
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _InlinePreview extends StatelessWidget {
  final Map<String, dynamic> preview;
  final bool onAccent;
  const _InlinePreview({required this.preview, required this.onAccent});

  @override
  Widget build(BuildContext context) {
    final labelInk = onAccent
        ? _amberInk.withValues(alpha: 0.7)
        : zMutedInk(context);
    final valueInk = onAccent ? _amberInk : zInk(context);
    Widget row(String label, String value) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 68,
            child: Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: labelInk,
              ),
            ),
          ),
          Expanded(
            child: Text(value, style: TextStyle(fontSize: 12, color: valueInk)),
          ),
        ],
      ),
    );
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: onAccent
            ? _amberInk.withValues(alpha: 0.08)
            : zCard(context),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: onAccent
              ? _amberInk.withValues(alpha: 0.22)
              : zLine(context),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          row('Student', '${preview['studentName']} · ${preview['lrn']}'),
          row('Section', '${preview['section']}'),
          row('Category', '${preview['category']}'),
          row('Observed', '${preview['observationDateTime']}'),
        ],
      ),
    );
  }
}

/// The filed-record folder card in the thread — a small twin of the web
/// `FolderCard`: a category-coloured folder with the GCForm-01 slip peeking out
/// and a one-file counter. Tapping it opens the record overlay.
class _FiledFolderCard extends StatelessWidget {
  final Map<String, dynamic> detail;
  final ValueChanged<String?> onOpen;
  const _FiledFolderCard({required this.detail, required this.onOpen});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final category = detail['category']?.toString() ?? '';
    final color = anecdotalCategoryColor(category);
    final student = detail['studentName']?.toString() ?? '';
    final observed = detail['observationDateTime']?.toString() ?? '';
    final recordId = detail['recordId']?.toString();
    final filed = recordId != null && recordId.isNotEmpty;
    final slip = theme.colorScheme.surface;

    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Material(
            color: Colors.transparent,
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => onOpen(recordId),
              child: SizedBox(
                width: 228,
                height: 116,
                child: Stack(
                  children: [
                    // Folder back + tab.
                    Positioned(
                      left: 0,
                      top: 0,
                      child: Container(
                        width: 88,
                        height: 26,
                        decoration: BoxDecoration(
                          color: Color.alphaBlend(
                            Colors.black.withValues(alpha: 0.08),
                            color,
                          ),
                          borderRadius: const BorderRadius.vertical(
                            top: Radius.circular(10),
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 0,
                      right: 0,
                      top: 16,
                      bottom: 0,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: Color.alphaBlend(
                            Colors.white.withValues(alpha: 0.10),
                            color,
                          ),
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                    ),
                    // GCForm-01 slip.
                    Positioned(
                      left: 14,
                      right: 14,
                      top: 24,
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
                        decoration: BoxDecoration(
                          color: slip,
                          borderRadius: BorderRadius.circular(9),
                          border: Border.all(color: zLine(context)),
                          boxShadow: const [
                            BoxShadow(
                              color: Color(0x22000000),
                              blurRadius: 6,
                              offset: Offset(0, 3),
                            ),
                          ],
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.description_outlined,
                              size: 18,
                              color: color,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'GCForm-01',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: theme.colorScheme.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    category,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w600,
                                      color: color,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    // Folder front panel.
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 58,
                      child: Container(
                        decoration: BoxDecoration(
                          color: color,
                          borderRadius: BorderRadius.circular(14),
                          border: Border(
                            top: BorderSide(
                              color: Colors.white.withValues(alpha: 0.25),
                            ),
                          ),
                        ),
                        child: Stack(
                          children: [
                            Positioned(
                              left: 12,
                              top: 10,
                              child: Container(
                                width: 46,
                                height: 5,
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.35),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                              ),
                            ),
                            Positioned(
                              left: 12,
                              bottom: 10,
                              child: Text(
                                filed ? '1 file' : 'Queued',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: Colors.white.withValues(alpha: 0.92),
                                ),
                              ),
                            ),
                            Positioned(
                              right: 12,
                              bottom: 10,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '01',
                                  style: TextStyle(
                                    fontSize: 9.5,
                                    fontWeight: FontWeight.w700,
                                    color: Colors.white.withValues(alpha: 0.92),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 7),
          Row(
            children: [
              Icon(
                filed
                    ? Icons.check_circle_rounded
                    : Icons.cloud_upload_outlined,
                size: 13,
                color: filed ? zSuccessText(theme) : _amber,
              ),
              const SizedBox(width: 4),
              Text(
                filed ? 'Filed' : 'Queued',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: filed ? zSuccessText(theme) : _amberInk,
                ),
              ),
              if (student.isNotEmpty) ...[
                Text(
                  ' · ',
                  style: TextStyle(fontSize: 11, color: zMutedInk(context)),
                ),
                Flexible(
                  child: Text(
                    student,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: zInk(context),
                    ),
                  ),
                ),
              ],
            ],
          ),
          if (observed.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                category.isEmpty ? observed : '$category · $observed',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 10.5, color: zMutedInk(context)),
              ),
            ),
        ],
      ),
    );
  }
}

class _ClassPicker extends StatefulWidget {
  final List<Map<String, dynamic>> classes;
  final ValueChanged<String> onPick;
  const _ClassPicker({required this.classes, required this.onPick});

  @override
  State<_ClassPicker> createState() => _ClassPickerState();
}

class _ClassPickerState extends State<_ClassPicker> {
  final _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _matches {
    final needle = _query.text.trim().toLowerCase();
    if (needle.isEmpty) return const [];
    return widget.classes
        .where(
          (c) => (c['subjectName'] ?? 'Class')
              .toString()
              .toLowerCase()
              .contains(needle),
        )
        .take(60)
        .toList();
  }

  Widget _row(BuildContext context, Map<String, dynamic> c) {
    final muted = zMutedInk(context);
    final subject = (c['subjectName'] ?? 'Class').toString();
    final key = '${c['subjectId']}|${c['sectionId']}|${c['termId']}';
    return InkWell(
      onTap: () => widget.onPick(key),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        child: Row(
          children: [
            Expanded(
              child: Text(
                subject,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: zInk(context),
                ),
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.chevron_right_rounded, size: 18, color: muted),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    final matches = _matches;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: zCard(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: zLine(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Which class is this report for?',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'Pick the class where it happened.',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: _PickerSearchField(
              controller: _query,
              hint: 'Search class…',
              onChanged: () => setState(() {}),
            ),
          ),
          if (widget.classes.isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Text(
                'No classes found for this student’s section.',
                style: TextStyle(fontSize: 12, color: muted),
              ),
            )
          else if (_query.text.trim().isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Text(
                'Start typing a class name to see matching classes.',
                style: TextStyle(fontSize: 12, color: muted),
              ),
            )
          else if (matches.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: ZEmpty(
                compact: true,
                icon: Icons.search_off_rounded,
                title: 'No classes match',
                subtitle: 'Try a different class name.',
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
              child: Container(
                constraints: const BoxConstraints(maxHeight: 300),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: zLine(context)),
                ),
                clipBehavior: Clip.antiAlias,
                child: ListView.separated(
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  itemCount: matches.length,
                  separatorBuilder: (context, _) =>
                      Divider(height: 1, color: zLine(context), indent: 12),
                  itemBuilder: (context, i) => _row(context, matches[i]),
                ),
              ),
            ),
          const SizedBox(height: 10),
        ],
      ),
    );
  }
}

class _CategoryPicker extends StatelessWidget {
  final ValueChanged<String> onPick;
  const _CategoryPicker({required this.onPick});

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: zCard(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: zLine(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'What is the category for this report?',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'Choose the one that fits best.',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: LayoutBuilder(
              builder: (context, constraints) {
                const gap = 8.0;
                final width = (constraints.maxWidth - gap) / 2;
                return Wrap(
                  spacing: gap,
                  runSpacing: gap,
                  children: [
                    for (final value in anecdotalCategories)
                      SizedBox(
                        width: width,
                        child: _CategoryTile(
                          value: value,
                          onTap: () => onPick(value),
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _CategoryTile extends StatelessWidget {
  final String value;
  final VoidCallback onTap;
  const _CategoryTile({required this.value, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final accent = anecdotalCategoryColor(value);
    return Material(
      color: zWash(context, accent.withValues(alpha: 0.13)),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 11),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: zLine(context)),
          ),
          child: Text(
            anecdotalCategoryLabels[value]!,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: zInk(context),
            ),
          ),
        ),
      ),
    );
  }
}

class _TierPicker extends StatelessWidget {
  final ValueChanged<String> onPick;
  const _TierPicker({required this.onPick});

  static const _copy = {
    'restricted': (hint: 'Default handling for most records.'),
    'confidential': (hint: 'Flag this record as sensitive.'),
  };

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: zCard(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: zLine(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'What is the confidentiality tier?',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'This marks how sensitive the record is.',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  for (var i = 0; i < anecdotalTiers.length; i++) ...[
                    if (i > 0)
                      Divider(height: 1, color: zLine(context), indent: 12),
                    _TierTile(
                      value: anecdotalTiers[i],
                      onTap: () => onPick(anecdotalTiers[i]),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TierTile extends StatelessWidget {
  final String value;
  final VoidCallback onTap;
  const _TierTile({required this.value, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    final copy = _TierPicker._copy[value];
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    anecdotalTierLabels[value]!,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: zInk(context),
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    copy?.hint ?? '',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11, color: muted),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.chevron_right_rounded, size: 18, color: muted),
          ],
        ),
      ),
    );
  }
}

class _StudentPicker extends StatelessWidget {
  final bool pending;
  final String? loadError;
  final VoidCallback onRetry;
  final List<Map<String, dynamic>> matches;
  final int total;
  final TextEditingController query;
  final VoidCallback onQueryChanged;
  final ValueChanged<String> onPick;
  const _StudentPicker({
    required this.pending,
    required this.loadError,
    required this.onRetry,
    required this.matches,
    required this.total,
    required this.query,
    required this.onQueryChanged,
    required this.onPick,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = zMutedInk(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: zCard(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: zLine(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Pick a student',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'Search name, LRN, or section',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: _PickerSearchField(
              controller: query,
              onChanged: onQueryChanged,
            ),
          ),
          if (pending)
            const Padding(
              padding: EdgeInsets.fromLTRB(12, 10, 12, 0),
              child: ScreenSkeleton(
                layout: SkeletonLayout.notifications,
                label: 'Loading students',
                section: true,
                count: 3,
              ),
            )
          else if (loadError != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    loadError!,
                    style: TextStyle(
                      color: theme.colorScheme.error,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      OutlinedButton.icon(
                        onPressed: onRetry,
                        icon: const Icon(Icons.refresh, size: 16),
                        label: const Text('Retry'),
                      ),
                    ],
                  ),
                ],
              ),
            )
          else if (total == 0)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Text(
                'GCForm-01 is filed by the section adviser, so only your own advisees appear here. You are not advising a section in this school year.',
                style: TextStyle(fontSize: 12, color: muted),
              ),
            )
          else if (query.text.trim().isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Text(
                'Start typing a name, LRN, or section to see matching students.',
                style: TextStyle(fontSize: 12, color: muted),
              ),
            )
          else if (matches.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: ZEmpty(
                compact: true,
                icon: Icons.search_off_rounded,
                title: 'No students match',
                subtitle: 'Try a different name or LRN.',
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
              child: Container(
                constraints: const BoxConstraints(maxHeight: 260),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: zLine(context)),
                ),
                clipBehavior: Clip.antiAlias,
                child: ListView.separated(
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  itemCount: matches.length,
                  separatorBuilder: (context, _) =>
                      Divider(height: 1, color: zLine(context), indent: 12),
                  itemBuilder: (context, i) {
                    final s = matches[i];
                    final name = (s['name'] ?? '').toString();
                    final lrn = (s['lrn'] ?? '').toString();
                    return InkWell(
                      onTap: () => onPick(s['id'].toString()),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 8,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                      color: zInk(context),
                                    ),
                                  ),
                                  if (lrn.isNotEmpty) ...[
                                    const SizedBox(height: 1),
                                    Text(
                                      lrn,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: muted,
                                        fontFeatures: const [
                                          FontFeature.tabularFigures(),
                                        ],
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(width: 6),
                            Icon(
                              Icons.chevron_right_rounded,
                              size: 18,
                              color: muted,
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          if (!pending && matches.isNotEmpty && total > matches.length)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
              child: Text(
                '${total - matches.length} more — refine your search.',
                style: TextStyle(fontSize: 11, color: muted),
              ),
            )
          else
            const SizedBox(height: 10),
        ],
      ),
    );
  }
}

class _PickerSearchField extends StatefulWidget {
  final TextEditingController controller;
  final VoidCallback onChanged;
  final String hint;
  const _PickerSearchField({
    required this.controller,
    required this.onChanged,
    this.hint = 'Search name, LRN, or section…',
  });

  @override
  State<_PickerSearchField> createState() => _PickerSearchFieldState();
}

class _PickerSearchFieldState extends State<_PickerSearchField> {
  final _focus = FocusNode();
  bool _focused = false;

  @override
  void initState() {
    super.initState();
    _focus.addListener(_syncFocus);
  }

  void _syncFocus() => setState(() => _focused = _focus.hasFocus);

  @override
  void dispose() {
    _focus.removeListener(_syncFocus);
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    return Container(
      height: 40,
      decoration: BoxDecoration(
        color: zSoft(context),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: _focused ? _amber : zLine(context),
          width: _focused ? 1.5 : 1,
        ),
        boxShadow: _focused
            ? [
                BoxShadow(
                  color: _amber.withValues(alpha: 0.18),
                  blurRadius: 8,
                  spreadRadius: 1,
                ),
              ]
            : null,
      ),
      child: TextField(
        controller: widget.controller,
        focusNode: _focus,
        textInputAction: TextInputAction.search,
        textAlignVertical: TextAlignVertical.center,
        style: TextStyle(fontSize: 14, color: zInk(context)),
        decoration: InputDecoration(
          isDense: true,
          hintText: widget.hint,
          hintStyle: TextStyle(fontSize: 13, color: muted),
          prefixIcon: Icon(Icons.search_rounded, size: 18, color: muted),
          prefixIconConstraints: const BoxConstraints(
            minWidth: 36,
            minHeight: 40,
          ),
          suffixIcon: widget.controller.text.isEmpty
              ? null
              : Tooltip(
                  message: 'Clear search',
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () {
                      widget.controller.clear();
                      widget.onChanged();
                    },
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Icon(
                        Icons.close_rounded,
                        size: 15,
                        color: muted,
                      ),
                    ),
                  ),
                ),
          suffixIconConstraints: const BoxConstraints(
            minWidth: 36,
            minHeight: 40,
          ),
          contentPadding: const EdgeInsets.symmetric(horizontal: 6),
          border: InputBorder.none,
          enabledBorder: InputBorder.none,
          focusedBorder: InputBorder.none,
        ),
        onChanged: (_) => widget.onChanged(),
      ),
    );
  }
}

class _DatetimeCard extends StatelessWidget {
  final String dateInput;
  final String timeInput;
  final ValueChanged<String> onDateChanged;
  final void Function(String?, String?, String?) onTimeParts;
  final VoidCallback onConfirm;
  const _DatetimeCard({
    required this.dateInput,
    required this.timeInput,
    required this.onDateChanged,
    required this.onTimeParts,
    required this.onConfirm,
  });

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    final date = DateTime.tryParse(dateInput);
    final dateLabel = date == null
        ? 'Select the date'
        : DateFormat('EEE, MMM d, yyyy').format(date);
    final time = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(timeInput);
    final timeLabel = time == null
        ? 'Optional'
        : DateFormat('h:mm a').format(
            DateTime(
              2000,
              1,
              1,
              int.parse(time.group(1)!),
              int.parse(time.group(2)!),
            ),
          );

    Future<void> pickDate() async {
      final today = DateTime.now();
      final first = DateTime(today.year - 1);
      var initial = date ?? today;
      if (initial.isBefore(first)) initial = first;
      if (initial.isAfter(today)) initial = today;
      final picked = await showModalBottomSheet<DateTime>(
        context: context,
        isScrollControlled: true,
        backgroundColor: zCard(context),
        barrierColor: Colors.black.withValues(alpha: 0.35),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        builder: (_) => _BamaDateSheet(
          initial: initial,
          firstDate: first,
          lastDate: today,
        ),
      );
      if (picked != null) {
        onDateChanged(picked.toIso8601String().split('T').first);
      }
    }

    Future<void> pickTime() async {
      final initial = time == null
          ? const TimeOfDay(hour: 8, minute: 0)
          : TimeOfDay(
              hour: int.parse(time.group(1)!),
              minute: int.parse(time.group(2)!),
            );
      final picked = await showModalBottomSheet<TimeOfDay>(
        context: context,
        backgroundColor: zCard(context),
        barrierColor: Colors.black.withValues(alpha: 0.35),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        builder: (_) => _BamaTimeSheet(initial: initial),
      );
      if (picked == null) return;
      final h12 = picked.hour % 12 == 0 ? 12 : picked.hour % 12;
      onTimeParts(
        h12.toString().padLeft(2, '0'),
        picked.minute.toString().padLeft(2, '0'),
        picked.hour < 12 ? 'AM' : 'PM',
      );
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: zCard(context),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: zLine(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'When did this happen?',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'Pick the date of the incident, and a time if you know it.',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  _WhenRow(
                    label: 'Date',
                    value: dateLabel,
                    filled: date != null,
                    onTap: pickDate,
                  ),
                  Divider(height: 1, color: zLine(context), indent: 12),
                  _WhenRow(
                    label: 'Time',
                    value: timeLabel,
                    filled: time != null,
                    onTap: pickTime,
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: _amber,
                foregroundColor: _amberInk,
                minimumSize: const Size.fromHeight(44),
              ),
              onPressed: dateInput.isEmpty ? null : onConfirm,
              child: const Text('Confirm date'),
            ),
          ),
        ],
      ),
    );
  }
}

class _BamaDateSheet extends StatefulWidget {
  final DateTime initial;
  final DateTime firstDate;
  final DateTime lastDate;
  const _BamaDateSheet({
    required this.initial,
    required this.firstDate,
    required this.lastDate,
  });

  @override
  State<_BamaDateSheet> createState() => _BamaDateSheetState();
}

class _BamaDateSheetState extends State<_BamaDateSheet> {
  late DateTime _selected;
  late DateTime _month;

  static const _weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  DateTime _dayOnly(DateTime d) => DateTime(d.year, d.month, d.day);

  @override
  void initState() {
    super.initState();
    _selected = _dayOnly(widget.initial);
    _month = DateTime(_selected.year, _selected.month, 1);
  }

  DateTime get _firstMonth =>
      DateTime(widget.firstDate.year, widget.firstDate.month, 1);
  DateTime get _lastMonth =>
      DateTime(widget.lastDate.year, widget.lastDate.month, 1);

  void _shiftMonth(int delta) {
    final next = DateTime(_month.year, _month.month + delta, 1);
    if (next.isBefore(_firstMonth) || next.isAfter(_lastMonth)) return;
    setState(() => _month = next);
  }

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    final first = _dayOnly(widget.firstDate);
    final last = _dayOnly(widget.lastDate);
    final today = _dayOnly(DateTime.now());
    final daysInMonth = DateTime(_month.year, _month.month + 1, 0).day;
    final leading = DateTime(_month.year, _month.month, 1).weekday - 1;

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: zLine(context),
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
            ),
            Row(
              children: [
                Expanded(
                  child: Text(
                    DateFormat('MMMM yyyy').format(_month),
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                ),
                _SheetNavButton(
                  icon: Icons.chevron_left_rounded,
                  enabled: _month.isAfter(_firstMonth),
                  onTap: () => _shiftMonth(-1),
                ),
                const SizedBox(width: 4),
                _SheetNavButton(
                  icon: Icons.chevron_right_rounded,
                  enabled: _month.isBefore(_lastMonth),
                  onTap: () => _shiftMonth(1),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                for (final w in _weekdays)
                  Expanded(
                    child: Center(
                      child: Text(
                        w,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: muted,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 2),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: EdgeInsets.zero,
              itemCount: leading + daysInMonth,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 7,
                childAspectRatio: 1.1,
              ),
              itemBuilder: (context, index) {
                if (index < leading) return const SizedBox.shrink();
                final day = index - leading + 1;
                final date = DateTime(_month.year, _month.month, day);
                final enabled = !date.isBefore(first) && !date.isAfter(last);
                final selected = date == _selected;
                final isToday = date == today;
                return InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: enabled
                      ? () => setState(() => _selected = date)
                      : null,
                  child: Container(
                    margin: const EdgeInsets.all(2),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: selected ? _amber : null,
                      border: !selected && isToday
                          ? Border.all(
                              color: _amber.withValues(alpha: 0.5),
                            )
                          : null,
                    ),
                    child: Text(
                      '$day',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                        color: selected
                            ? _amberInk
                            : enabled
                                ? zInk(context)
                                : muted.withValues(alpha: 0.4),
                      ),
                    ),
                  ),
                );
              },
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(40),
                      side: BorderSide(color: zLine(context)),
                      foregroundColor: zInk(context),
                    ),
                    child: const Text('Cancel'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton(
                    onPressed: () => Navigator.of(context).pop(_selected),
                    style: FilledButton.styleFrom(
                      backgroundColor: _amber,
                      foregroundColor: _amberInk,
                      minimumSize: const Size.fromHeight(40),
                    ),
                    child: const Text('Use date'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SheetNavButton extends StatelessWidget {
  final IconData icon;
  final bool enabled;
  final VoidCallback onTap;
  const _SheetNavButton({
    required this.icon,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: enabled ? zSoft(context) : Colors.transparent,
      borderRadius: BorderRadius.circular(999),
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: enabled ? onTap : null,
        child: Padding(
          padding: const EdgeInsets.all(6),
          child: Icon(
            icon,
            size: 18,
            color: enabled ? zInk(context) : zMutedInk(context).withValues(alpha: 0.4),
          ),
        ),
      ),
    );
  }
}

class _BamaTimeSheet extends StatefulWidget {
  final TimeOfDay initial;
  const _BamaTimeSheet({required this.initial});

  @override
  State<_BamaTimeSheet> createState() => _BamaTimeSheetState();
}

class _BamaTimeSheetState extends State<_BamaTimeSheet> {
  late int _hour12;
  late int _minute;
  late bool _pm;
  late final FixedExtentScrollController _hourCtrl;
  late final FixedExtentScrollController _minuteCtrl;

  @override
  void initState() {
    super.initState();
    _hour12 = widget.initial.hour % 12 == 0 ? 12 : widget.initial.hour % 12;
    _minute = widget.initial.minute;
    _pm = widget.initial.hour >= 12;
    _hourCtrl = FixedExtentScrollController(initialItem: _hour12 - 1);
    _minuteCtrl = FixedExtentScrollController(initialItem: _minute);
  }

  @override
  void dispose() {
    _hourCtrl.dispose();
    _minuteCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: zLine(context),
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
            ),
            Text(
              'Pick a time',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: zInk(context),
              ),
            ),
            const SizedBox(height: 1),
            Text(
              'Optional — leave it unset if you are not sure.',
              style: TextStyle(fontSize: 12, color: muted),
            ),
            const SizedBox(height: 12),
            Container(
              decoration: BoxDecoration(
                color: zSoft(context),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: _TimeWheel(
                      controller: _hourCtrl,
                      count: 12,
                      label: (i) => '${i + 1}',
                      onChanged: (i) => setState(() => _hour12 = i + 1),
                    ),
                  ),
                  Text(
                    ':',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                  Expanded(
                    child: _TimeWheel(
                      controller: _minuteCtrl,
                      count: 60,
                      label: (i) => i.toString().padLeft(2, '0'),
                      onChanged: (i) => setState(() => _minute = i),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(right: 10),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _MeridiemChip(
                          label: 'AM',
                          selected: !_pm,
                          onTap: () => setState(() => _pm = false),
                        ),
                        const SizedBox(height: 6),
                        _MeridiemChip(
                          label: 'PM',
                          selected: _pm,
                          onTap: () => setState(() => _pm = true),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(40),
                      side: BorderSide(color: zLine(context)),
                      foregroundColor: zInk(context),
                    ),
                    child: const Text('Cancel'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton(
                    onPressed: () {
                      final h24 = _pm ? (_hour12 % 12) + 12 : _hour12 % 12;
                      Navigator.of(context)
                          .pop(TimeOfDay(hour: h24, minute: _minute));
                    },
                    style: FilledButton.styleFrom(
                      backgroundColor: _amber,
                      foregroundColor: _amberInk,
                      minimumSize: const Size.fromHeight(40),
                    ),
                    child: const Text('Set time'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TimeWheel extends StatelessWidget {
  final FixedExtentScrollController controller;
  final int count;
  final String Function(int) label;
  final ValueChanged<int> onChanged;
  const _TimeWheel({
    required this.controller,
    required this.count,
    required this.label,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 168,
      child: ListWheelScrollView.useDelegate(
        controller: controller,
        itemExtent: 40,
        physics: const FixedExtentScrollPhysics(),
        diameterRatio: 1.7,
        overAndUnderCenterOpacity: 0.45,
        onSelectedItemChanged: onChanged,
        childDelegate: ListWheelChildBuilderDelegate(
          childCount: count,
          builder: (context, index) => Center(
            child: Text(
              label(index),
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w600,
                color: zInk(context),
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MeridiemChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const _MeridiemChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? _amber : zCard(context),
      borderRadius: BorderRadius.circular(8),
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Container(
          width: 44,
          padding: const EdgeInsets.symmetric(vertical: 7),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: selected ? _amber : zLine(context),
            ),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: selected ? _amberInk : zInk(context),
            ),
          ),
        ),
      ),
    );
  }
}

class _WhenRow extends StatelessWidget {
  final String label;
  final String value;
  final bool filled;
  final VoidCallback onTap;
  const _WhenRow({
    required this.label,
    required this.value,
    required this.filled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: TextStyle(fontSize: 11, color: muted)),
                  const SizedBox(height: 1),
                  Text(
                    value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: filled ? zInk(context) : muted,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.chevron_right_rounded, size: 18, color: muted),
          ],
        ),
      ),
    );
  }
}

class _PreviewCard extends StatelessWidget {
  final FlowSnapshot flow;
  final Map<String, String> sectionNames;
  final List<Map<String, dynamic>> students;
  final VoidCallback onFile;
  final bool filing;
  final ValueChanged<String> onEditStep;
  const _PreviewCard({
    required this.flow,
    required this.sectionNames,
    required this.students,
    required this.onFile,
    required this.filing,
    required this.onEditStep,
  });

  @override
  Widget build(BuildContext context) {
    Map<String, dynamic>? student;
    for (final s in students) {
      if (s['id']?.toString() == flow.studentId) student = s;
    }
    final name = student?['name']?.toString() ?? '';
    final lrn = student?['lrn']?.toString() ?? '';
    final section = sectionNames[student?['sectionId']?.toString()] ?? '—';
    final date = flow.observationDate == null
        ? null
        : DateTime.tryParse(flow.observationDate!);
    final time = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(flow.observationTime);
    var obs = '';
    if (flow.observationDate != null) {
      obs = date == null
          ? flow.observationDate!
          : DateFormat('EEE, MMM d, y').format(date);
      if (time != null) {
        obs +=
            ' · ${DateFormat('h:mm a').format(DateTime(2000, 1, 1, int.parse(time.group(1)!), int.parse(time.group(2)!)))}';
      }
    }
    final identityMeta = [
      if (lrn.isNotEmpty) lrn,
      if (section.isNotEmpty) section,
    ].join(' · ');

    final muted = zMutedInk(context);

    Widget editButton(String step) => InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: () => onEditStep(step),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.edit_rounded, size: 12, color: _amber),
            const SizedBox(width: 3),
            const Text(
              'Edit',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: _amber,
              ),
            ),
          ],
        ),
      ),
    );

    Widget row(String label, String value, {String? editStep}) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: TextStyle(fontSize: 11, color: muted)),
                const SizedBox(height: 1),
                Text(
                  value.isEmpty ? '—' : value,
                  style: TextStyle(
                    fontSize: 13,
                    height: 1.4,
                    color: zInk(context),
                  ),
                ),
              ],
            ),
          ),
          if (editStep != null)
            Padding(
              padding: const EdgeInsets.only(left: 8),
              child: editButton(editStep),
            ),
        ],
      ),
    );

    final rows = <Widget>[
      row(
        'Category',
        anecdotalCategoryLabels[flow.category] ?? '',
        editStep: 'category',
      ),
      row(
        'Confidentiality',
        anecdotalTierLabels[flow.tier] ?? '',
        editStep: 'tier',
      ),
      row('Observed', obs, editStep: 'datetime'),
      row('Location', flow.location.isEmpty ? 'Classroom' : flow.location),
      row('Incident', flow.incident),
      if (flow.notes.isNotEmpty) row('Notes', flow.notes),
      if (flow.classPerf.isNotEmpty) row('Class performance', flow.classPerf),
      if (flow.attendance.isNotEmpty) row('Attendance', flow.attendance),
    ];

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 0,
      color: zCard(context),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: zLine(context)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Review the complete record before filing:',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  'Tap Edit to change an answer.',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: zSoft(context),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        const SizedBox(height: 1),
                        Text(
                          identityMeta,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            color: muted,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  editButton('student'),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  for (var i = 0; i < rows.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: zLine(context)),
                    rows[i],
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Filing creates the anecdotal record and autofills GCForm-01.',
              style: TextStyle(fontSize: 11, color: muted),
            ),
            const SizedBox(height: 8),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: _amber,
                foregroundColor: _amberInk,
              ),
              onPressed: filing ? null : onFile,
              child: Text(filing ? 'Filing…' : 'File record'),
            ),
          ],
        ),
      ),
    );
  }
}

// --- composer ---

class _Composer extends StatelessWidget {
  final TextEditingController draft;
  final FocusNode focusNode;
  final BamaConversation active;
  final bool anecMode;
  final bool sending;
  final bool filing;
  final FlowSnapshot? flow;
  final bool canFile;
  final VoidCallback onSend;
  final ValueChanged<String> onChanged;
  const _Composer({
    required this.draft,
    required this.focusNode,
    required this.active,
    required this.anecMode,
    required this.sending,
    required this.filing,
    required this.flow,
    required this.canFile,
    required this.onSend,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final f = flow;
    // The keyboard must never close on its own: only the filing request (the
    // full-screen progress overlay owns the screen) disables the composer.
    final bool disabled = filing;
    final String placeholder;
    if (anecMode) {
      final q = f?.textQuestion;
      if (q != null) {
        placeholder = textQuestionPlaceholders[q]!;
      } else if (canFile) {
        placeholder = 'Review the record above, then tap the send button to file it';
      } else if (f != null && f.studentId.isNotEmpty) {
        placeholder = 'Answer the questions above to continue';
      } else {
        placeholder = 'Pick a student to begin';
      }
    } else {
      placeholder = 'Type your answer…';
    }
    final bool sendDisabled;
    if (sending || filing) {
      sendDisabled = true;
    } else if (anecMode) {
      sendDisabled = f?.textQuestion != null
          ? draft.text.trim().isEmpty || (f?.studentId.isEmpty ?? true)
          : !canFile;
    } else {
      sendDisabled = draft.text.trim().isEmpty;
    }
    final bool filingStep = anecMode && f?.textQuestion == null;
    final String sendLabel = filingStep ? 'File record' : 'Send message';
    return Container(
      decoration: BoxDecoration(
        color: zCard(context),
        border: Border(top: BorderSide(color: zLine(context))),
      ),
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
      // One control: the airplane lives inside the composer pill, not as a
      // separate floating button beside it.
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        decoration: BoxDecoration(
          color: zSoft(context),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: zLine(context)),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.04),
              blurRadius: 10,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        padding: const EdgeInsets.fromLTRB(4, 4, 4, 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: TextField(
                controller: draft,
                focusNode: focusNode,
                enabled: !disabled,
                style: TextStyle(
                  fontSize: 14,
                  height: 1.4,
                  color: zInk(context),
                ),
                decoration: InputDecoration(
                  hintText: placeholder,
                  hintStyle: TextStyle(fontSize: 14, color: zMutedInk(context)),
                  isDense: true,
                  filled: false,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 9,
                  ),
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                ),
                minLines: 1,
                maxLines: 6,
                maxLength: 2000,
                buildCounter: (
                  _, {
                  required currentLength,
                  required isFocused,
                  maxLength,
                }) => null,
                keyboardType: TextInputType.multiline,
                textInputAction: TextInputAction.newline,
                onChanged: onChanged,
              ),
            ),
            const SizedBox(width: 4),
            Tooltip(
              message: sendLabel,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                decoration: BoxDecoration(
                  color: sendDisabled ? zCard(context) : _amber,
                  shape: BoxShape.circle,
                  border: sendDisabled ? Border.all(color: zLine(context)) : null,
                  boxShadow: sendDisabled
                      ? null
                      : [
                          BoxShadow(
                            color: _amber.withValues(alpha: 0.35),
                            blurRadius: 10,
                            offset: const Offset(0, 3),
                          ),
                        ],
                ),
                child: Material(
                  color: Colors.transparent,
                  shape: const CircleBorder(),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: sendDisabled ? null : onSend,
                    child: SizedBox(
                      width: 38,
                      height: 38,
                      // Always the airplane: filing is still a send.
                      child: Icon(
                        LucideIcons.send,
                        size: 18,
                        color: sendDisabled ? zMutedInk(context) : _amberInk,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// --- ended bar ---

class _EndedBar extends StatelessWidget {
  final VoidCallback onNew;
  const _EndedBar({required this.onNew});

  @override
  Widget build(BuildContext context) {
    final success = zSuccessText(Theme.of(context));
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
      decoration: BoxDecoration(
        color: zCard(context),
        border: Border(top: BorderSide(color: zLine(context))),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: success.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(Icons.task_alt_rounded, size: 19, color: success),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'This chat has ended.',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: zInk(context),
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      'The record was filed to Anecdotal logs.',
                      style: TextStyle(fontSize: 11, color: zMutedInk(context)),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: _amber,
              foregroundColor: _amberInk,
              minimumSize: const Size.fromHeight(44),
            ),
            onPressed: onNew,
            child: const Text('Start new chat'),
          ),
        ],
      ),
    );
  }
}

// --- confirm + progress ---

class _ConfirmSheet extends StatelessWidget {
  final FlowSnapshot flow;
  final VoidCallback onKeep;
  final VoidCallback onFile;
  const _ConfirmSheet({
    required this.flow,
    required this.onKeep,
    required this.onFile,
  });

  @override
  Widget build(BuildContext context) => SafeArea(
    top: false,
    child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'File this record?',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: zInk(context),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'This creates the anecdotal record and autofills GCForm-01.',
            style: TextStyle(
              fontSize: 12,
              height: 1.5,
              color: zMutedInk(context),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 36,
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: onKeep,
                    child: const Text('Keep editing'),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: SizedBox(
                  height: 36,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: _amber,
                      foregroundColor: _amberInk,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: onFile,
                    child: const Text('File record'),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

class _FilingOverlay extends StatelessWidget {
  final int progress;
  final String stage;
  const _FilingOverlay({required this.progress, required this.stage});

  static const _steps = [
    'Validating answers…',
    'Filing anecdotal record…',
    'Autofilling GCForm-01…',
    'Finishing…',
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = zMutedInk(context);
    final done = progress >= 100;
    final activeStep = done
        ? _steps.length
        : progress >= 97
        ? 3
        : progress >= 65
        ? 2
        : progress >= 30
        ? 1
        : 0;
    final value = (progress / 100).clamp(0.0, 1.0);

    Widget step(int index) {
      final completed = index < activeStep;
      final active = index == activeStep;
      final Widget indicator;
      if (completed) {
        indicator = Icon(
          Icons.check_circle_rounded,
          size: 16,
          color: zSuccessText(theme),
        );
      } else if (active) {
        indicator = SizedBox(
          width: 14,
          height: 14,
          child: CircularProgressIndicator(
            strokeWidth: 2,
            color: _amber,
            backgroundColor: zSoft(context),
          ),
        );
      } else {
        indicator = Icon(
          Icons.radio_button_unchecked_rounded,
          size: 16,
          color: muted.withValues(alpha: 0.55),
        );
      }
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(
          children: [
            SizedBox(width: 16, height: 16, child: Center(child: indicator)),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                _steps[index],
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: active ? FontWeight.w600 : FontWeight.w500,
                  color: completed || active
                      ? zInk(context)
                      : muted.withValues(alpha: 0.7),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Positioned.fill(
      child: Stack(
        children: [
          ModalBarrier(
            dismissible: false,
            color: theme.colorScheme.scrim.withValues(alpha: 0.45),
          ),
          // Same bottom-sheet material as the delete and confirm sheets: a
          // full-width panel anchored to the bottom, never a centered dialog.
          Align(
            alignment: Alignment.bottomCenter,
            child: Semantics(
              label: 'Filing record, ${stage.toLowerCase()}',
              container: true,
              child: Container(
                width: double.infinity,
                decoration: BoxDecoration(
                  color: zCard(context),
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(20),
                  ),
                  border: Border.all(color: zLine(context)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.18),
                      blurRadius: 28,
                      offset: const Offset(0, -6),
                    ),
                  ],
                ),
                child: SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                done ? 'Record filed' : 'Filing your record…',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  color: zInk(context),
                                ),
                              ),
                            ),
                            Text(
                              '${progress.clamp(0, 100)}%',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: muted,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(999),
                          child: LinearProgressIndicator(
                            value: value,
                            minHeight: 6,
                            backgroundColor: zSoft(context),
                            color: _amber,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          stage,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: muted),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: zSoft(context),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: zLine(context)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              for (var i = 0; i < _steps.length; i++) step(i),
                            ],
                          ),
                        ),
                        const SizedBox(height: 10),
                        Text(
                          'Please wait — don’t close.',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 11, color: muted),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
