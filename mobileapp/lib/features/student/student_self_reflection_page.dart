import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/adviser_navigation.dart';
import '../../design/desk_theme.dart';
import '../../design/overview_theme.dart';
import '../../design/screen_search.dart';
import '../../shared/floating_add.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';
import '../../services/portal_service.dart';
import '../portal/self_reflection_widgets.dart';

/// Learner desk for self-reflection entries. Every student (regular or ADM)
/// can add link/file/photo/in-person entries for the selected term; entries
/// stay readable when a historical term is browsed.
class StudentSelfReflectionPage extends ConsumerStatefulWidget {
  const StudentSelfReflectionPage({super.key});

  @override
  ConsumerState<StudentSelfReflectionPage> createState() =>
      _StudentSelfReflectionPageState();
}

class _StudentSelfReflectionPageState
    extends ConsumerState<StudentSelfReflectionPage>
    with WidgetsBindingObserver {
  String _lastQuery = '';
  bool _refreshing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_refresh());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> _refresh() async {
    if (_refreshing) return;
    _refreshing = true;
    markPortalFresh();
    try {
      ref.invalidate(studentSelfReflectionsProvider);
      await ref.read(studentSelfReflectionsProvider.future);
    } catch (_) {
      // The provider exposes a retryable, user-safe error state.
    } finally {
      _refreshing = false;
    }
  }

  Future<void> _newReflection() async {
    final navigation = ref.read(portalNavigationHiddenProvider.notifier);
    navigation.state = true;
    final height = MediaQuery.sizeOf(context).height * 0.5;
    try {
      final saved = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        constraints: BoxConstraints(maxHeight: height),
        builder: (_) => SafeArea(
          child: SizedBox(
            height: height,
            child: const SelfReflectionComposerSheet(),
          ),
        ),
      );
      if (saved == true && mounted) {
        ref.invalidate(studentSelfReflectionsProvider);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Reflection submitted.')));
      }
    } finally {
      navigation.state = false;
    }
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
    final query = (ScreenSearchScope.maybeOf(context)?.query ?? '')
        .trim()
        .toLowerCase();
    if (query != _lastQuery) _lastQuery = query;
    final feed = ref.watch(studentSelfReflectionsProvider);

    return Stack(
      children: [
        Positioned.fill(
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: feed.when(
              loading: () => ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(12, 16, 12, 120),
                children: [
                  _header(context, term, compact: compact),
                  const SizedBox(height: 16),
                  const ZSkeletonList(),
                ],
              ),
              error: (error, _) => ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(12, 16, 12, 120),
                children: [
                  _header(context, term, compact: compact),
                  const SizedBox(height: 16),
                  ErrorView(
                    message: error,
                    onRetry: () =>
                        ref.invalidate(studentSelfReflectionsProvider),
                  ),
                ],
              ),
              data: (data) => ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(12, 16, 12, 168),
                children: _body(context, term, data, query, compact: compact),
              ),
            ),
          ),
        ),
        if (feed.asData?.value.canSubmit == true)
          Positioned(
            right: 16,
            bottom: 0,
            child: FloatingAdd(
              child: FloatingActionButton(
                heroTag: 'student-self-reflection-add',
                tooltip: 'New reflection',
                onPressed: _newReflection,
                child: const Icon(LucideIcons.plus),
              ),
            ),
          ),
      ],
    );
  }

  Widget _header(
    BuildContext context,
    PortalTerm? term, {
    required bool compact,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!compact) ...[
          const ZContentHeader(
            title: 'Self Reflection',
            icon: LucideIcons.bookOpen,
            description: 'Write or attach a reflection for this term.',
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

  List<Widget> _body(
    BuildContext context,
    PortalTerm? term,
    PortalSelfReflectionFeed data,
    String query, {
    required bool compact,
  }) {
    final entries = data.reflections.where((entry) {
      if (query.isEmpty) return true;
      return '${entry.methodLabel} ${entry.fileName ?? ''} '
              '${entry.submissionUrl ?? ''} ${entry.remarks ?? ''}'
          .toLowerCase()
          .contains(query);
    }).toList();
    final fileCount = data.reflections
        .where((entry) => entry.submissionKind == 'file')
        .length;
    final linkCount = data.reflections
        .where((entry) => entry.submissionKind == 'link')
        .length;
    return [
      _header(context, term, compact: compact),
      const SizedBox(height: 16),
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: zSoft(context),
          border: Border.all(color: zLine(context)),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          children: [
            Expanded(
              child: _count(context, '${data.reflections.length}', 'Entries'),
            ),
            const SizedBox(height: 30, child: VerticalDivider(width: 16)),
            Expanded(child: _count(context, '$fileCount', 'Files')),
            const SizedBox(height: 30, child: VerticalDivider(width: 16)),
            Expanded(child: _count(context, '$linkCount', 'Links')),
          ],
        ),
      ),
      const SizedBox(height: 14),
      if (!data.canSubmit) ...[
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: zWash(context, const Color(0xFFFFFBEB)),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: zWash(context, const Color(0xFFFDE68A))),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                LucideIcons.lock,
                size: 16,
                color: zLift(context, const Color(0xFF92400E)),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'This term is closed. You can still read the reflections you saved.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.45,
                    color: zInk(context),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
      ],
      Row(
        children: [
          Expanded(
            child: Text(
              'Showing ${entries.length} '
              '${entries.length == 1 ? 'entry' : 'entries'}',
              style: TextStyle(fontSize: 12, color: zMutedInk(context)),
            ),
          ),
        ],
      ),
      const SizedBox(height: 8),
      if (entries.isEmpty)
        ZEmpty(
          icon: LucideIcons.bookOpen,
          title: data.reflections.isEmpty
              ? 'No reflections yet'
              : 'No reflections match',
          subtitle: data.reflections.isEmpty
              ? 'Tap the + button to add a link, upload a file or photo, or mark that you handed a written reflection to your adviser.'
              : 'Try a different search.',
        )
      else
        for (final entry in entries)
          SelfReflectionEntryTile(
            key: ValueKey('self-reflection-${entry.id}'),
            entry: entry,
          ),
    ];
  }
}
