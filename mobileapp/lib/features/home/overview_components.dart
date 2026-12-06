// Shared Overview presentation.
//
// The teacher/adviser Overview and the ADM coordinator Overview render the same
// board chrome, stat tiles, attention rows and inline states, so the two desks
// share one visual language. Each page supplies its own data and destinations.

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/desk_theme.dart';
import '../../design/tokens.dart';
import '../../shared/skeletons.dart';
import '../../shared/user_messages.dart';
import 'overview_insights.dart';

/// Bordered Overview board with an icon tile, title, optional count/action and
/// a hairline above its body.
class OverviewBoard extends StatelessWidget {
  const OverviewBoard({
    super.key,
    required this.title,
    required this.child,
    this.icon,
    this.description,
    this.accentColor,
    this.count,
    this.trailing,
    this.action,
    this.onAction,
    this.titleFlex = 2,
    this.actionFlex = 3,
  });
  final IconData? icon;
  final String title;
  final Widget child;

  /// One-line explanation under the title — the web overview boards carry the
  /// same subtitle, so the desk reads identically on phone and desktop.
  final String? description;

  /// Board accent for the icon tile. The teacher desk passes its amber data
  /// accent; other overview desks keep the theme primary.
  final Color? accentColor;
  final int? count;

  /// Small piece of copy pinned to the trailing edge of the title row.
  final Widget? trailing;
  final String? action;
  final VoidCallback? onAction;

  /// Space allocated to the title vs. the trailing action. The default gives
  /// long action labels ("View schedule") room; a short action ("See all")
  /// passes a larger title flex so "Needs attention" is never truncated.
  final int titleFlex;
  final int actionFlex;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final isSchedule = title == 'Up next';
    final scheduleAccent = dark
        ? const Color(0xFF8FB6F5)
        : const Color(0xff0755dc);
    final accent =
        accentColor ?? (isSchedule ? scheduleAccent : theme.colorScheme.primary);
    final hairline = isSchedule
        ? (dark ? theme.colorScheme.outline : const Color(0xffe7ecf2))
        : theme.colorScheme.outline.withValues(alpha: 0.7);
    return Material(
      color: isSchedule
          ? theme.colorScheme.surface
          : theme.cardTheme.color ?? theme.colorScheme.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(ZTokens.radiusXl),
        side: BorderSide(
          color: isSchedule
              ? (dark ? theme.colorScheme.outline : const Color(0xffdce5ef))
              : theme.colorScheme.outline,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: isSchedule
                ? const EdgeInsets.symmetric(horizontal: 12, vertical: 6)
                : EdgeInsets.fromLTRB(14, 8, action == null ? 14 : 6, 8),
            child: Row(
              children: [
                if (icon != null) ...[
                  Container(
                    padding: EdgeInsets.all(isSchedule ? 7 : 5),
                    decoration: BoxDecoration(
                      color:
                          (isSchedule
                                  ? (dark
                                        ? const Color(0xFFFFC65C)
                                        : const Color(0xffb45309))
                                  : accent)
                              .withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: Icon(
                      icon,
                      size: isSchedule ? 20 : 18,
                      color: isSchedule
                          ? (dark
                                ? const Color(0xFFFFC65C)
                                : const Color(0xffb45309))
                          : accent,
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  flex: titleFlex,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontSize: isSchedule ? 16 : 14,
                          color: isSchedule
                              ? theme.colorScheme.onSurface
                              : null,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      if (description != null &&
                          description!.isNotEmpty) ...[
                        const SizedBox(height: 1),
                        Text(
                          description!,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            fontSize: 11,
                            height: 1.25,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                if (count != null)
                  Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: Text(
                      '$count',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: accent,
                        fontWeight: FontWeight.w700,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                if (trailing != null)
                  Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: trailing,
                  ),
                if (action != null)
                  // Keep the action at the trailing edge, while allowing
                  // its label to shrink on narrow or large-text layouts.
                  Flexible(
                    flex: actionFlex,
                    fit: FlexFit.loose,
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: onAction,
                        style: TextButton.styleFrom(
                          backgroundColor: isSchedule
                              ? (dark
                                    ? scheduleAccent.withValues(alpha: 0.14)
                                    : const Color(0xffeaf2fd))
                              : null,
                          shape: isSchedule ? const StadiumBorder() : null,
                          minimumSize: Size(0, isSchedule ? 32 : 40),
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          tapTargetSize: isSchedule
                              ? MaterialTapTargetSize.padded
                              : MaterialTapTargetSize.shrinkWrap,
                          foregroundColor: isSchedule
                              ? accent
                              : theme.colorScheme.onSurfaceVariant,
                          textStyle: theme.textTheme.labelSmall?.copyWith(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (isSchedule) ...[
                              const Icon(LucideIcons.calendar, size: 16),
                              const SizedBox(width: 6),
                            ],
                            Flexible(
                              child: Text(
                                action!,
                                maxLines: 1,
                                softWrap: false,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (isSchedule) ...[
                              const SizedBox(width: 4),
                              const Icon(LucideIcons.chevronRight, size: 16),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          // Hairline as a plain box: a header `Divider` would be counted as a
          // stats row separator elsewhere and can't be themed per board.
          Container(height: 1, color: hairline),
          Padding(
            padding: isSchedule
                ? const EdgeInsets.fromLTRB(12, 12, 12, 12)
                : const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: child,
          ),
        ],
      ),
    );
  }
}

/// Titleless panel for the Overview figure row: the stats sit directly under
/// the scope bar, so the panel carries no board header — just one quiet
/// bordered surface and typographic hierarchy.
class OverviewStatDeck extends StatelessWidget {
  const OverviewStatDeck({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.cardTheme.color ?? theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(ZTokens.radiusXl),
        side: BorderSide(color: theme.colorScheme.outline),
      ),
      clipBehavior: Clip.antiAlias,
      child: child,
    );
  }
}

/// Loading twin of the carded Overview figure row: same three bordered cards,
/// 8/16 tile padding, 24px figure slot and 10px label slot, so the numbers land
/// exactly where the shimmer was.
class OverviewStatsSkeleton extends StatelessWidget {
  const OverviewStatsSkeleton({super.key, this.tiles = 3});
  final int tiles;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < tiles; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(
            child: _StatCard(
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 16,
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: const [
                    SkeletonBox(width: 44, height: 24, radius: 4),
                    SizedBox(height: 5),
                    SkeletonBox(width: 62, height: 10, radius: 3),
                  ],
                ),
              ),
            ),
          ),
        ],
      ],
    ),
  );
}

/// Loading twin of [OverviewDonut]: same 104px ring, 12px gap and three legend
/// rows, so the Risk mix and Risk factors cards keep their loaded height.
class OverviewDonutSkeleton extends StatelessWidget {
  const OverviewDonutSkeleton({super.key, this.legendRows = 3});
  final int legendRows;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Center(
        child: SkeletonBox(width: 104, height: 104, radius: 52),
      ),
      const SizedBox(height: 12),
      for (var i = 0; i < legendRows; i++) ...[
        if (i > 0) const SizedBox(height: 7),
        const Row(
          children: [
            SkeletonBox(width: 8, height: 8, radius: 2),
            SizedBox(width: 6),
            Expanded(child: SkeletonBox(height: 11, radius: 3)),
            SizedBox(width: 6),
            SkeletonBox(width: 18, height: 11, radius: 3),
          ],
        ),
      ],
    ],
  );
}

/// Loading twin of an [OverviewAttentionRow]: 30px icon tile, two text bars
/// and the chevron slot, with the row's 6px vertical rhythm.
class OverviewAttentionSkeleton extends StatelessWidget {
  const OverviewAttentionSkeleton({super.key, this.withIcon = true});
  final bool withIcon;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      children: [
        if (withIcon) ...[
          const SkeletonBox(width: 30, height: 30, radius: 8),
          const SizedBox(width: 10),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: const [
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: 0.62,
                child: SkeletonBox(height: 12, radius: 4),
              ),
              SizedBox(height: 6),
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: 0.88,
                child: SkeletonBox(height: 10, radius: 4),
              ),
            ],
          ),
        ),
        const SizedBox(width: 6),
        const SkeletonBox(width: 18, height: 18, radius: 4),
      ],
    ),
  );
}


/// Quiet body copy for an empty board.
class OverviewBoardNote extends StatelessWidget {
  const OverviewBoardNote(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      children: [
        CircleAvatar(
          radius: 18,
          backgroundColor: Theme.of(context).colorScheme.surfaceContainerLow,
          child: Icon(
            LucideIcons.calendarDays,
            size: 18,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      ],
    ),
  );
}

/// One tappable figure in an Overview stat row.
class OverviewStatItem {
  const OverviewStatItem({
    required this.label,
    required this.value,
    required this.path,
  });
  final String label;
  final int? value;
  final String path;
}

/// Responsive Overview figure grid. Defaults to a single row (or column on
/// narrow screens); pass [columns] for a fixed multi-column grid (e.g. 2×2).
class OverviewStatsGrid extends StatelessWidget {
  const OverviewStatsGrid({
    super.key,
    required this.items,
    required this.onOpen,
    this.columns,
    this.carded = false,
  });
  final List<OverviewStatItem> items;
  final ValueChanged<String> onOpen;
  final int? columns;

  /// When true each figure is its own bordered card instead of sharing one
  /// panel with divider rails (the teacher desk's three-card stat row).
  final bool carded;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      // The desk's figures always read as one row — three compact cells, the
      // same arrangement the web "At a glance" deck uses. Only a lone figure
      // falls back to the stacked layout.
      final row = items.length > 1;
      final theme = Theme.of(context);
      final tiles = [
        for (final item in items)
          Semantics(
            button: true,
            child: InkWell(
              onTap: () => onOpen(item.path),
              focusColor: theme.colorScheme.primary.withValues(alpha: 0.12),
              hoverColor: theme.colorScheme.primary.withValues(alpha: 0.04),
              highlightColor: theme.colorScheme.primary.withValues(alpha: 0.08),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 16,
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Text(
                      item.value?.toString() ?? '—',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontSize: 24,
                        fontWeight: FontWeight.w600,
                        height: 1.1,
                        color: theme.colorScheme.onSurface,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      item.label.toUpperCase(),
                      maxLines: 2,
                      textAlign: TextAlign.center,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelSmall?.copyWith(
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.8,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    if (item.value == null)
                      Text(
                        'Unavailable',
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontSize: 10,
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
      ];
      final dividerColor = theme.colorScheme.outline.withValues(alpha: 0.8);
      if (carded) {
        return IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < tiles.length; i++) ...[
                if (i > 0) const SizedBox(width: 10),
                Expanded(child: _StatCard(child: tiles[i])),
              ],
            ],
          ),
        );
      }
      final columns = this.columns;
      if (columns != null && columns > 0) {
        final rows = <Widget>[];
        for (var start = 0; start < tiles.length; start += columns) {
          final end = (start + columns).clamp(0, tiles.length);
          final rowTiles = tiles.sublist(start, end);
          if (rows.isNotEmpty) {
            rows.add(
              Divider(
                height: 1,
                indent: 14,
                endIndent: 14,
                color: dividerColor,
              ),
            );
          }
          rows.add(
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < rowTiles.length; i++) ...[
                    if (i > 0)
                      VerticalDivider(
                        width: 1,
                        thickness: 1,
                        indent: 10,
                        endIndent: 10,
                        color: dividerColor,
                      ),
                    Expanded(child: rowTiles[i]),
                  ],
                  // Keep the final partial row at the same cell width.
                  for (var i = rowTiles.length; i < columns; i++) ...[
                    if (i > 0)
                      VerticalDivider(
                        width: 1,
                        thickness: 1,
                        indent: 10,
                        endIndent: 10,
                        color: dividerColor,
                      ),
                    const Expanded(child: SizedBox.shrink()),
                  ],
                ],
              ),
            ),
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: rows,
        );
      }
      return row
          ? IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < tiles.length; i++) ...[
                    if (i > 0)
                      VerticalDivider(
                        width: 1,
                        thickness: 1,
                        indent: 10,
                        endIndent: 10,
                        color: dividerColor,
                      ),
                    Expanded(child: tiles[i]),
                  ],
                ],
              ),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < tiles.length; i++) ...[
                  if (i > 0)
                    Divider(
                      height: 1,
                      indent: 14,
                      endIndent: 14,
                      color: dividerColor,
                    ),
                  tiles[i],
                ],
              ],
            );
    },
  );
}

/// One bordered stat card in the carded Overview row.
class _StatCard extends StatelessWidget {
  const _StatCard({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.cardTheme.color ?? theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(ZTokens.radiusXl),
        side: BorderSide(color: theme.colorScheme.outline),
      ),
      clipBehavior: Clip.antiAlias,
      child: child,
    );
  }
}

/// Risk signals as a donut, mirroring the Risk mix card: one arc per factor,
/// coloured with the shared factor tokens.
class OverviewRiskFactors extends StatelessWidget {
  const OverviewRiskFactors({
    super.key,
    required this.academic,
    required this.attendance,
    required this.behavioral,
    this.showBehavioral = true,
  });
  final int academic;
  final int attendance;
  final int behavioral;
  final bool showBehavioral;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rows = [
      ('Academic', academic, ZTokens.factorAcademic),
      ('Attendance', attendance, ZTokens.factorAttendance),
      if (showBehavioral) ('Anecdotal', behavioral, ZTokens.factorBehavioral),
    ];
    final total = rows.fold(0, (n, row) => n + row.$2);
    if (total == 0) {
      return Text(
        'No active risk factors.',
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      );
    }
    return OverviewDonut(
      centerValue: '$total',
      centerLabel: 'flags',
      slices: [
        for (final row in rows)
          OverviewDonutSlice(label: row.$1, value: row.$2, color: row.$3),
      ],
    );
  }
}

/// Visual weight of an attention row. `danger` paints a red tile for learner
/// support, so risk alerts read as alerts instead of plain list rows.
enum OverviewAttentionTone { neutral, danger }

/// Tappable attention row with an optional accent icon tile and chevron.
class OverviewAttentionRow extends StatelessWidget {
  const OverviewAttentionRow({
    super.key,
    this.icon,
    this.tone = OverviewAttentionTone.neutral,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
  final IconData? icon;
  final OverviewAttentionTone tone;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final danger = tone == OverviewAttentionTone.danger;
    final accent = danger
        ? zLift(context, ZTokens.destructiveRed)
        : ZDesk.dataAccent(context);
    final iconData = icon ?? (danger ? LucideIcons.triangleAlert : null);
    return Material(
      color: danger ? zWash(context, const Color(0xFFFEF2F2)) : Colors.transparent,
      shape: danger
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(ZTokens.radiusMd),
              side: BorderSide(color: accent.withValues(alpha: 0.38)),
            )
          : null,
      clipBehavior: danger ? Clip.antiAlias : Clip.none,
      child: Semantics(
        button: true,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(ZTokens.radiusMd),
          focusColor: accent.withValues(alpha: 0.12),
          hoverColor: accent.withValues(alpha: 0.06),
          child: Padding(
            padding: EdgeInsets.symmetric(
              horizontal: danger ? 12 : 0,
              vertical: danger ? 10 : 6,
            ),
            child: Row(
              children: [
                if (iconData != null) ...[
                  Container(
                    width: 30,
                    height: 30,
                    decoration: BoxDecoration(
                      color: accent.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(ZTokens.radiusMd),
                    ),
                    child: Icon(iconData, size: 17, color: accent),
                  ),
                  const SizedBox(width: 10),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: theme.textTheme.titleSmall?.copyWith(
                          color: danger ? accent : null,
                          fontWeight: danger ? FontWeight.w700 : null,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 6),
                Icon(
                  LucideIcons.chevronRight,
                  size: 18,
                  color: danger
                      ? accent
                      : theme.colorScheme.onSurfaceVariant,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class OverviewActionRequired extends StatelessWidget {
  const OverviewActionRequired({
    super.key,
    required this.message,
    required this.action,
    required this.onAction,
  });
  final String message;
  final String action;
  final VoidCallback onAction;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(message),
      Align(
        alignment: Alignment.centerLeft,
        child: TextButton(onPressed: onAction, child: Text(action)),
      ),
    ],
  );
}

/// Green "nothing needs action" callout, one message per board.
class OverviewAllClear extends StatelessWidget {
  const OverviewAllClear({super.key, required this.text});
  final String text;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const accent = Color(0xFF059669);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: ZDesk.isDark(context) ? 0.10 : 0.08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: accent.withValues(alpha: 0.32)),
      ),
      child: Row(
        children: [
          Icon(LucideIcons.circleCheck, size: 16, color: accent),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: theme.textTheme.bodySmall?.copyWith(height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}

class OverviewInlineError extends StatelessWidget {
  const OverviewInlineError({
    super.key,
    required this.error,
    required this.retry,
  });
  final Object error;
  final VoidCallback retry;
  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          userMessage(error),
          style: Theme.of(context).textTheme.bodySmall
              ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
        ),
        TextButton(onPressed: retry, child: const Text('Try again')),
      ],
    ),
  );
}
