// Zentra mobile — Grades, offline.
//
// The offline gate's "Grades" action lands here instead of the live Class desk:
// this screen makes no network call at all. It reads the class list the phone
// already saved, lists the classes, and each one opens the normal Gradebook,
// which paints the cached learners/assessments/scores. New assessments and new
// scores are queued in the outbox (the Gradebook already supports that) and
// drain through `AutoSync` when the connection returns.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/config.dart';
import '../../design/overview_theme.dart';
import '../../design/tokens.dart';
import '../../shared/widgets.dart';
import '../teacher/classes_data.dart';

class OfflineGradesPage extends ConsumerWidget {
  const OfflineGradesPage({super.key, this.onOpenClass, this.onOpenLive});

  /// Opens a class's cached gradebook. Supplied by the gate, which pushes it
  /// through the router (this page can sit above the router's Overlay).
  final ValueChanged<TeachingClass>? onOpenClass;

  /// "Try now" on the empty state: the live Class desk.
  final VoidCallback? onOpenLive;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final desk = overviewScreenTheme(Theme.of(context));
    final week = ref.watch(cachedTeachingWeekProvider);
    final classes = week == null
        ? const <TeachingClass>[]
        : ([...week.classes]..sort(
            (a, b) =>
                a.subject.toLowerCase().compareTo(b.subject.toLowerCase()),
          ));
    final box = Hive.isBoxOpen(AppConfig.outboxBox)
        ? Hive.box(AppConfig.outboxBox)
        : null;

    return Theme(
      data: desk,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Grades'),
          // No back affordance while offline: the header must not offer a
          // route back to the online desk. The connection returning swaps
          // this screen out on its own.
          automaticallyImplyLeading: false,
        ),
        body: box == null
            ? _body(context, classes, 0)
            : ValueListenableBuilder(
                valueListenable: box.listenable(),
                builder: (context, _, _) => _body(context, classes, box.length),
              ),
      ),
    );
  }

  Widget _body(BuildContext context, List<TeachingClass> classes, int pending) {
    final theme = Theme.of(context);
    return ListView(
      padding: EdgeInsets.fromLTRB(
        12,
        14,
        12,
        28 + MediaQuery.paddingOf(context).bottom,
      ),
      children: [
        _OfflineHeader(pending: pending),
        const SizedBox(height: 14),
        if (classes.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 32),
            child: ZEmpty(
              icon: LucideIcons.wifiOff,
              title: 'No saved classes on this phone',
              subtitle:
                  'Open Grades once while you have internet, and your classes '
                  'will be saved here for next time.',
              actionLabel: 'Try now',
              onAction:
                  onOpenLive ??
                  () {
                    Navigator.of(context).maybePop();
                    context.go('/workspace/classes');
                  },
            ),
          )
        else ...[
          Text(
            'Select a class',
            style: theme.textTheme.labelLarge?.copyWith(
              fontSize: 12,
              letterSpacing: 0.3,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 8),
          for (final entry in classes) ...[
            _ClassTile(
              entry: entry,
              onTap: onOpenClass == null ? null : () => onOpenClass!(entry),
            ),
            const SizedBox(height: 10),
          ],
          const SizedBox(height: 6),
          Text(
            'Anything you add here is saved on your phone, and sent by itself '
            'when you are back online.',
            style: theme.textTheme.bodySmall?.copyWith(
              height: 1.45,
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}

class _OfflineHeader extends StatelessWidget {
  const _OfflineHeader({required this.pending});

  final int pending;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: theme.cardTheme.color,
        borderRadius: BorderRadius.circular(ZTokens.radiusXl + 3),
        border: Border.all(
          color: theme.colorScheme.outline.withValues(alpha: 0.7),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: ZDesk.amber.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(
              LucideIcons.wifiOff,
              size: 18,
              color: ZDesk.amber,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Saved on this phone',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  pending > 0
                      ? '$pending change${pending == 1 ? '' : 's'} not sent yet. '
                            'These classes were saved on this phone.'
                      : 'These classes were saved on this phone.',
                  style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ClassTile extends StatelessWidget {
  const _ClassTile({required this.entry, this.onTap});

  final TeachingClass entry;

  /// Null when the page is rendered without a way to open the gradebook.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final section = entry.section.trim();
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
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: ZDesk.amber.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  LucideIcons.bookOpen,
                  size: 18,
                  color: ZDesk.amber,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      entry.subject,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '${entry.grade} · ${section.isEmpty ? '—' : section}',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                LucideIcons.chevronRight,
                size: 18,
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
