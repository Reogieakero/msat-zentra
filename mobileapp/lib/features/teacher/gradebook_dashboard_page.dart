// Gradebook dashboard — compact subject/section board.
// The term follows the same shared scope bar as the Overview, and the cards
// reuse the Class desk's card material (elevated, hairline border, flat meta
// line) two per row, without the secondary assessment/standing detail.
//
// One request only: the Class desk's published load (`/api/teacher/my-load`,
// strict term scope). It already carries the class pairs, term config and the
// teacher link flag, and is kept alive for the session, so opening Gradebook
// after Class paints from cache instead of re-querying.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../design/overview_theme.dart';
import '../../design/tokens.dart';
import '../../shared/models.dart';
import '../../shared/term_context_bar.dart';
import '../../shared/widgets.dart';
import '../auth/link_classes_card.dart';
import 'classes_data.dart';

class GradebookDashboardPage extends ConsumerStatefulWidget {
  const GradebookDashboardPage({super.key});
  @override
  ConsumerState<GradebookDashboardPage> createState() =>
      _GradebookDashboardState();
}

class _GradebookDashboardState extends ConsumerState<GradebookDashboardPage> {
  // True only for a user pull-to-refresh so the board paints the shimmer twin
  // while the load reloads instead of keeping the previous cards.
  bool _pullRefreshing = false;

  Future<void> _onPullRefresh() async {
    if (_pullRefreshing) return;
    setState(() => _pullRefreshing = true);
    try {
      ref.invalidate(teachingWeekProvider);
      await ref.read(teachingWeekProvider.future);
    } catch (_) {
      // The desk renders its own retryable error.
    } finally {
      if (mounted) setState(() => _pullRefreshing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final week = ref.watch(teachingWeekProvider);
    final term = ref.watch(termProvider);
    final desk = overviewScreenTheme(Theme.of(context));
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
            if (_pullRefreshing) return _board(term: term, skeleton: true);
            return week.when(
              loading: () => _board(term: term, skeleton: true),
              error: (e, _) => ErrorView(
                message: e,
                onRetry: () => ref.invalidate(teachingWeekProvider),
              ),
              data: (week) {
                final classes = [...week.classes]
                  ..sort((a, b) {
                    final order = a.subject.toLowerCase().compareTo(
                      b.subject.toLowerCase(),
                    );
                    if (order != 0) return order;
                    return a.section.toLowerCase().compareTo(
                      b.section.toLowerCase(),
                    );
                  });
                if (classes.isEmpty) {
                  return ZEmptyPage(
                    icon: Icons.grade_outlined,
                    title: 'No classes assigned yet',
                    subtitle: 'Ask your registrar to assign your subjects and sections first.',
                    onRefresh: _onPullRefresh,
                  );
                }
                return _board(
                  term: term,
                  children: [
                    for (final entry in classes) _GradebookCard(slot: entry),
                  ],
                );
              },
            );
          },
        ),
      ),
    );
  }

  /// The loaded board and its shimmer twin share one scroll view: the term bar
  /// (or its placeholder) then the two-per-row card grid, so the loading frame
  /// has the same rhythm as the data.
  Widget _board({
    required Term? term,
    bool skeleton = false,
    List<Widget> children = const [],
  }) {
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
          if (term == null)
            const SkeletonBox(height: 29, radius: 8)
          else
            ZTermContextBar(term: term),
          const SizedBox(height: 12),
          _cardGrid(
            children: skeleton
                ? const [
                    _GradebookCardSkeleton(),
                    _GradebookCardSkeleton(),
                    _GradebookCardSkeleton(),
                    _GradebookCardSkeleton(),
                  ]
                : children,
          ),
        ],
      ),
    );
  }
}

/// Two cards per row, the same width maths the loaded board uses.
Widget _cardGrid({required List<Widget> children}) {
  return LayoutBuilder(
    builder: (context, constraints) {
      const gap = 10.0;
      final width = (constraints.maxWidth - gap) / 2;
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final child in children) SizedBox(width: width, child: child),
        ],
      );
    },
  );
}

/// Two-per-row card on the Class desk's material: subject header plus one flat
/// `Grade N | Section` line. No avatar, status pill, counts or progress — the
/// tap opens the workspace record.
class _GradebookCard extends StatelessWidget {
  final TeachingClass slot;
  const _GradebookCard({required this.slot});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final section = slot.section.trim();
    final grade = _gradeLabel(slot.grade);
    void openRecord() => context.push(
      '/workspace/classes/${Uri.encodeComponent(slot.id)}?title=${Uri.encodeComponent('${slot.subject} · ${slot.section}')}',
    );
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
        onTap: openRecord,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                slot.subject,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  height: 1.2,
                  letterSpacing: -0.1,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '$grade | ${section.isEmpty ? '—' : section}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12,
                  height: 1.3,
                  fontStyle: FontStyle.italic,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Shimmer placeholder for one card: same elevation, hairline border, padding
/// and line rhythm (subject, then the italic grade/section line).
class _GradebookCardSkeleton extends StatelessWidget {
  const _GradebookCardSkeleton();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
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
      child: const Padding(
        padding: EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            FractionallySizedBox(
              alignment: Alignment.centerLeft,
              widthFactor: 0.78,
              child: SkeletonBox(height: 15),
            ),
            SizedBox(height: 6),
            FractionallySizedBox(
              alignment: Alignment.centerLeft,
              widthFactor: 0.58,
              child: SkeletonBox(height: 12),
            ),
          ],
        ),
      ),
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
