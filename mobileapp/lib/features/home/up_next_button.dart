// Header "Up next" pill: replaces the page finder on the teacher Overview.
//
// Tapping it drops an anchored overlay panel (fade + scale, 16px gutters)
// below the pill with the next confirmed class plus the same attention items
// the Overview page surfaces (missing scores, learners needing support) and
// the current figures, so the desk answers "what's next and what needs me"
// without opening the page.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'overview_components.dart';
import 'overview_data.dart';

class UpNextHeaderButton extends ConsumerStatefulWidget {
  const UpNextHeaderButton({super.key});

  @override
  ConsumerState<UpNextHeaderButton> createState() => _UpNextHeaderButtonState();
}

class _UpNextHeaderButtonState extends ConsumerState<UpNextHeaderButton> {
  final _anchorKey = GlobalKey();

  Future<void> _open() async {
    final box = _anchorKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null) return;
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final origin = box.localToGlobal(Offset.zero);
    final screen = MediaQuery.sizeOf(context);
    final top = origin.dy + box.size.height + 6;
    final maxHeight = screen.height - top - MediaQuery.paddingOf(context).bottom - 16;
    final panelBorder =
        (dark ? const Color(0xFFFFC65C) : const Color(0xFFF59E0B))
            .withValues(alpha: dark ? 0.6 : 0.5);
    await showGeneralDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close up next',
      barrierColor: Colors.black.withValues(alpha: dark ? 0.4 : 0.16),
      transitionDuration: const Duration(milliseconds: 180),
      pageBuilder: (_, _, _) => const SizedBox.shrink(),
      transitionBuilder: (dialogContext, animation, _, _) {
        final curved = CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
          reverseCurve: Curves.easeInCubic,
        );
        return Stack(
          children: [
            Positioned(
              left: 16,
              right: 16,
              top: top,
              child: FadeTransition(
                opacity: curved,
                child: ScaleTransition(
                  scale: Tween<double>(begin: 0.96, end: 1).animate(curved),
                  alignment: Alignment.topCenter,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: maxHeight > 160 ? maxHeight : 160,
                    ),
                    child: Material(
                      color: theme.colorScheme.surface,
                      elevation: 14,
                      shadowColor: Colors.black.withValues(alpha: 0.28),
                      clipBehavior: Clip.antiAlias,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(color: panelBorder),
                      ),
                      child: SingleChildScrollView(
                        child: _UpNextPanel(
                          onNavigate: (path) {
                            Navigator.of(dialogContext).pop();
                            context.push(path);
                          },
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final border = dark ? theme.colorScheme.outline : const Color(0xFFDDE2EE);
    return Align(
      alignment: Alignment.centerLeft,
      child: Padding(
        padding: const EdgeInsets.only(right: 12),
        child: SizedBox(
          key: _anchorKey,
          width: double.infinity,
          child: OutlinedButton(
            onPressed: _open,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(44),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              backgroundColor: dark
                  ? theme.colorScheme.surfaceContainerLow
                  : const Color(0xFFF3F5FA),
              foregroundColor: dark
                  ? theme.colorScheme.onSurface
                  : const Color(0xFF242B42),
              side: BorderSide(color: border),
              shape: const StadiumBorder(),
              textStyle: theme.textTheme.labelLarge?.copyWith(
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.calendarClock, size: 17),
                const SizedBox(width: 7),
                const Text('Up next'),
                const SizedBox(width: 4),
                Icon(
                  LucideIcons.chevronDown,
                  size: 15,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _UpNextPanel extends ConsumerWidget {
  const _UpNextPanel({required this.onNavigate});

  /// Closes the overlay, then opens the selected desk destination.
  final ValueChanged<String> onNavigate;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final summary = ref.watch(overviewSummaryProvider);
    final attention = ref.watch(overviewAttentionProvider);
    final schedule = ref.watch(overviewScheduleProvider);
    final now = ref.read(overviewClockProvider)();
    final data = summary.asData?.value;
    final pending = attention.asData?.value.pendingAssessments;
    final support = data?.isAdviser == true ? data?.supportCount : null;
    final hasAttention = (pending ?? 0) > 0 || (support ?? 0) > 0;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _sectionLabel(context, 'UP NEXT'),
          const SizedBox(height: 8),
          schedule.when(
            loading: () => _muted(context, 'Checking your schedule…'),
            error: (_, _) => _muted(context, 'Schedule unavailable.'),
            data: (value) => _nextClass(context, value, now),
          ),
          const SizedBox(height: 12),
          Divider(height: 1, color: theme.colorScheme.outline),
          const SizedBox(height: 12),
          _sectionLabel(context, 'NEEDS ATTENTION'),
          const SizedBox(height: 4),
          if (pending == null && support == null && summary.isLoading)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: _muted(context, 'Checking what needs you…'),
            )
          else if (!hasAttention)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: _muted(context, 'Nothing needs attention right now.'),
            ),
          if ((pending ?? 0) > 0)
            OverviewAttentionRow(
              title:
                  '$pending assessment${pending == 1 ? '' : 's'} with missing scores',
              subtitle: 'Review and enter scores in Gradebook.',
              onTap: () => onNavigate('/workspace/gradebook'),
            ),
          if ((support ?? 0) > 0)
            OverviewAttentionRow(
              tone: OverviewAttentionTone.danger,
              title:
                  '$support learner${support == 1 ? '' : 's'} may need support',
              subtitle: 'Review your advisory list and risk indicators.',
              onTap: () => onNavigate('/adviser/advisory'),
            ),
        ],
      ),
    );
  }

  Widget _sectionLabel(BuildContext context, String text) => Text(
    text,
    style: Theme.of(context).textTheme.labelSmall?.copyWith(
      fontSize: 10,
      fontWeight: FontWeight.w700,
      letterSpacing: 0.8,
      color: Theme.of(context).colorScheme.onSurfaceVariant,
    ),
  );

  Widget _muted(BuildContext context, String text) => Text(
    text,
    style: Theme.of(context).textTheme.bodySmall?.copyWith(
      fontSize: 12,
      color: Theme.of(context).colorScheme.onSurfaceVariant,
    ),
  );

  Widget _nextClass(
    BuildContext context,
    OverviewSchedule schedule,
    DateTime now,
  ) {
    final theme = Theme.of(context);
    final next = schedule.nextClass(now);
    if (next == null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: _muted(
          context,
          schedule.scopeNotice(now) ??
              (schedule.slots.isEmpty
                  ? 'No published classes in this term yet.'
                  : 'No more confirmed classes today.'),
        ),
      );
    }
    final accent = theme.brightness == Brightness.dark
        ? const Color(0xFFFFC65C)
        : const Color(0xffb45309);
    final start = philippineTime(next.startsAt);
    final end = philippineTime(next.endsAt);
    final live = !now.isBefore(next.startsAt) && now.isBefore(next.endsAt);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          constraints: const BoxConstraints(minWidth: 56),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          decoration: BoxDecoration(
            color: accent.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: accent.withValues(alpha: 0.35)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                DateFormat('h:mm').format(start),
                style: theme.textTheme.titleSmall?.copyWith(
                  color: accent,
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              Text(
                DateFormat('a').format(start),
                style: theme.textTheme.labelSmall?.copyWith(
                  color: accent,
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  height: 1.1,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                next.slot.subjectName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                next.slot.sectionName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall?.copyWith(
                  fontSize: 12,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                live
                    ? 'Now · ends ${DateFormat('h:mm a').format(end)}'
                    : '${DateFormat('h:mm a').format(start)} – ${DateFormat('h:mm a').format(end)}',
                style: theme.textTheme.labelSmall?.copyWith(
                  fontSize: 11,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
