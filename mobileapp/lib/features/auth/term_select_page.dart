import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/session.dart';
import '../../design/status_palette.dart';
import '../../shared/models.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import 'auth_flow_ui.dart';

String? termStatus(Term term, DateTime now) {
  final start = term.startDate;
  final end = term.endDate;
  if (start == null || end == null || end.isBefore(start)) return null;
  if (now.isBefore(start)) return 'Upcoming';
  if (now.isAfter(end)) return 'Ended';
  return 'Ongoing';
}

Term? defaultTerm(List<SchoolYear> years, DateTime now) {
  for (final year in years) {
    for (final term in year.terms) {
      if (termStatus(term, now) == 'Ongoing') return term;
    }
  }
  if (years.isEmpty) return null;
  final year = years.where((year) => year.isActive).firstOrNull ?? years.first;
  final terms = [...year.terms]
    ..sort((a, b) => a.termNumber.compareTo(b.termNumber));
  return terms.firstOrNull;
}

// School dates use Philippine calendar dates, not the device's time zone.
String _date(DateTime value) =>
    DateFormat('MMM d, y').format(value.toUtc().add(const Duration(hours: 8)));

String _termRange(Term term) {
  final start = term.startDate;
  final end = term.endDate;
  if (start == null || end == null || end.isBefore(start)) {
    return 'Dates not set';
  }
  return '${_date(start)} – ${_date(end)}';
}

class TermSelectPage extends ConsumerStatefulWidget {
  const TermSelectPage({super.key});

  @override
  ConsumerState<TermSelectPage> createState() => _TermSelectPageState();
}

class _TermSelectPageState extends ConsumerState<TermSelectPage>
    with SingleTickerProviderStateMixin {
  // The one warm-light accent set the web sign-in and term picker share.
  static const accent = Color(0xFFF59E0B);
  static const accentDeep = Color(0xFFB45309);
  static const accentSoft = Color(0xFFFFFBEB);
  static const accentLine = Color(0xFFFDE68A);
  static const accentInk = Color(0xFF422006);

  late final _entrance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 460),
    reverseDuration: const Duration(milliseconds: 300),
  );
  late final _opacity = _entrance.drive(CurveTween(curve: Curves.easeOut));
  late final _position = Tween(
    begin: const Offset(0, 0.025),
    end: Offset.zero,
  ).animate(_entrance.drive(CurveTween(curve: Curves.easeOutCubic)));
  String? _yearId;
  String? _termId;
  String? _error;
  bool _saving = false;
  bool _entered = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_saving && MediaQuery.disableAnimationsOf(context)) {
      _entrance.value = 1;
      _entered = true;
    } else if (!_entered) {
      _entered = true;
      _entrance.forward();
    }
  }

  @override
  void dispose() {
    _entrance.dispose();
    super.dispose();
  }

  Future<void> _continue(Term selected, SchoolYear year) async {
    if (_saving) return;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      if (!reduceMotion) {
        await _entrance.reverse(from: 1).orCancel;
      }
      if (!mounted) return;
      await ref
          .read(termProvider.notifier)
          .select(
            Term(
              id: selected.id,
              schoolYearId: year.id,
              schoolYearName: year.name,
              termNumber: selected.termNumber,
              startDate: selected.startDate,
              endDate: selected.endDate,
            ),
          );
      if (mounted) context.go('/gate');
    } on TickerCanceled {
      // The route was disposed during its exit animation; never persist a pick.
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = userMessage(
          error,
          fallback: 'We couldn’t open this term. Please try again.',
        );
      });
      if (reduceMotion) {
        _entrance.value = 1;
      } else {
        _entrance.forward();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final years = ref.watch(schoolYearsProvider);
    final current = ref.watch(termProvider);
    // Term selection is a pre-workspace hand-off: like the sign-in page it is
    // always warm light, independent of the device/appearance theme. Only the
    // warm wash is shared with sign-in — the picker itself is not a card.
    return PopScope(
      canPop: !_saving,
      child: Theme(
        data: ThemeData(
          useMaterial3: true,
          fontFamily: 'Inter',
          colorScheme: ColorScheme.fromSeed(
            seedColor: accent,
            brightness: Brightness.light,
          ),
        ),
        child: AuthFlowScaffold(
          centerContent: true,
          scrollable: false,
          backgroundColors: const [Color(0xFFFDFCFB), Color(0xFFFFFBF3)],
          child: FadeTransition(
            opacity: _opacity,
            child: SlideTransition(
              position: _position,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  // Fixed picker width, scaled down only when the device is too
                  // short to show every term — the page never scrolls.
                  final width = math.min(
                    440.0,
                    constraints.maxWidth,
                  );
                  return FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.center,
                    child: SizedBox(
                      width: width,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const TermSelectHeader(),
                          const SizedBox(height: 20),
                          years.when(
                            loading: () => const TermPickerSkeleton(),
                            error: (error, _) => ErrorView(
                              message: error,
                              onRetry: () =>
                                  ref.invalidate(schoolYearsProvider),
                            ),
                            data: (list) => _content(list, current),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _content(List<SchoolYear> years, Term? current) {
    if (years.isEmpty) {
      return const ZEmpty(
        icon: Icons.calendar_month_outlined,
        title: 'No school years yet',
        subtitle: 'Please ask the school office to set up a school year before continuing.',
      );
    }
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final now = DateTime.now();
    final validCurrent = years
        .expand((year) => year.terms)
        .where(
          (term) =>
              term.id == current?.id &&
              term.schoolYearId == current?.schoolYearId,
        )
        .firstOrNull;
    final initial = validCurrent ?? defaultTerm(years, now);
    final year =
        years.where((year) => year.id == _yearId).firstOrNull ??
        years.where((year) => year.id == initial?.schoolYearId).firstOrNull ??
        years.where((year) => year.isActive).firstOrNull ??
        years.first;
    final terms = [...year.terms]
      ..sort((a, b) => a.termNumber.compareTo(b.termNumber));
    final picked =
        terms.where((term) => term.id == _termId).firstOrNull ??
        terms.where((term) => term.id == initial?.id).firstOrNull ??
        defaultTerm([year], now);

    return IgnorePointer(
      ignoring: _saving,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const TermFieldLabel(text: 'School year'),
          const SizedBox(height: 6),
          _YearSelect(
            years: years,
            value: year.id,
            enabled: !_saving,
            onChanged: (id) => setState(() {
              _yearId = id;
              _termId = null;
              _error = null;
            }),
          ),
          const SizedBox(height: 18),
          const TermFieldLabel(text: 'Term'),
          const SizedBox(height: 8),
          if (terms.isEmpty)
            const ZEmpty(
              icon: Icons.event_note_outlined,
              title: 'No terms in this school year',
              subtitle: 'Choose another school year, or ask the school office to add its terms.',
            )
          else
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < terms.length; i++) ...[
                  if (i > 0) const SizedBox(height: 8),
                  _TermCard(
                    term: terms[i],
                    yearName: year.name,
                    status: termStatus(terms[i], now),
                    selected: picked?.id == terms[i].id,
                    onTap: () => setState(() {
                      _yearId = year.id;
                      _termId = terms[i].id;
                      _error = null;
                    }),
                  ),
                ],
              ],
            ),
          if (_error != null) ...[
            const SizedBox(height: 14),
            Semantics(
              liveRegion: true,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: colors.error.withValues(alpha: 0.09),
                  border: Border.all(
                    color: colors.error.withValues(alpha: 0.3),
                  ),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.error_outline, size: 15, color: colors.error),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        _error!,
                        style: TextStyle(color: colors.error, fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 18),
          if (picked != null) ...[
            _SelectedSummary(term: picked, yearName: year.name),
            const SizedBox(height: 12),
          ],
          FilledButton(
            onPressed: picked == null || _saving
                ? null
                : () => _continue(picked, year),
            style: FilledButton.styleFrom(
              backgroundColor: accent,
              foregroundColor: accentInk,
              disabledBackgroundColor: accent.withValues(alpha: 0.45),
              disabledForegroundColor: accentInk.withValues(alpha: 0.6),
              minimumSize: const Size.fromHeight(46),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
              ),
              textStyle: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (_saving) ...[
                  const AuthSpinner(size: 15, color: accentInk),
                  const SizedBox(width: 9),
                  const Flexible(
                    child: Text(
                      'Opening workspace…',
                      textAlign: TextAlign.center,
                    ),
                  ),
                ] else ...[
                  const Flexible(
                    child: Text(
                      'Continue to workspace',
                      textAlign: TextAlign.center,
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Icon(LucideIcons.arrowUpRight, size: 15),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
          const AuthSchoolFooter(),
        ],
      ),
    );
  }
}

/// School-year picker: a transparent field that opens an anchored dropdown
/// menu (the familiar list-under-the-field pattern) instead of Material's
/// zoom-style select overlay.
class _YearSelect extends StatelessWidget {
  const _YearSelect({
    required this.years,
    required this.value,
    required this.enabled,
    required this.onChanged,
  });

  final List<SchoolYear> years;
  final String value;
  final bool enabled;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final selected =
        years.where((year) => year.id == value).firstOrNull ?? years.first;
    final label = '${selected.name}${selected.isActive ? ' (Active)' : ''}';
    return LayoutBuilder(
      builder: (context, constraints) {
        // The menu tracks the field exactly, so it reads as one dropdown.
        final width = constraints.maxWidth;
        return MenuAnchor(
          animated: true,
          crossAxisUnconstrained: false,
          alignmentOffset: const Offset(0, 4),
          style: MenuStyle(
            backgroundColor: const WidgetStatePropertyAll(Colors.white),
            surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
            elevation: const WidgetStatePropertyAll(8),
            padding: const WidgetStatePropertyAll(
              EdgeInsets.symmetric(vertical: 6),
            ),
            minimumSize: WidgetStatePropertyAll(Size(width, 0)),
            maximumSize: WidgetStatePropertyAll(Size(width, 320)),
            shape: WidgetStatePropertyAll(
              RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(color: colors.outline),
              ),
            ),
          ),
          menuChildren: [
            for (final year in years)
              MenuItemButton(
                onPressed: enabled ? () => onChanged?.call(year.id) : null,
                style: ButtonStyle(
                  backgroundColor: WidgetStateProperty.resolveWith((states) {
                    if (states.contains(WidgetState.hovered) ||
                        states.contains(WidgetState.focused)) {
                      return _TermSelectPageState.accentSoft;
                    }
                    return Colors.transparent;
                  }),
                  padding: const WidgetStatePropertyAll(
                    EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                  ),
                  minimumSize: const WidgetStatePropertyAll(
                    Size.fromHeight(44),
                  ),
                ),
                trailingIcon: year.id == selected.id
                    ? const Icon(
                        Icons.check,
                        size: 16,
                        color: _TermSelectPageState.accentDeep,
                      )
                    : null,
                child: Text(
                  '${year.name}${year.isActive ? ' (Active)' : ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: year.id == selected.id
                        ? FontWeight.w600
                        : FontWeight.w400,
                    color: colors.onSurface,
                  ),
                ),
              ),
          ],
          builder: (context, controller, _) {
            final open = controller.isOpen;
            return Semantics(
              button: true,
              expanded: open,
              child: InkWell(
                key: const ValueKey('school-year-select'),
                onTap: !enabled
                    ? null
                    : () => open ? controller.close() : controller.open(),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  height: 46,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    color: Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: open
                          ? _TermSelectPageState.accent
                          : colors.outline,
                      width: open ? 1.5 : 1,
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: Color(0xFF090F1E),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      AnimatedRotation(
                        turns: open ? 0.5 : 0,
                        duration: const Duration(milliseconds: 160),
                        curve: Curves.easeOutCubic,
                        child: Icon(
                          Icons.keyboard_arrow_down_rounded,
                          size: 20,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

/// One full-width term card, mirroring the web picker's term tiles: term
/// number + status on the first row, school year, date range, and the
/// select/selected state at the bottom.
class _TermCard extends StatelessWidget {
  const _TermCard({
    required this.term,
    required this.yearName,
    required this.status,
    required this.selected,
    required this.onTap,
  });

  final Term term;
  final String yearName;
  final String? status;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      button: true,
      child: Material(
        color: selected ? _TermSelectPageState.accentSoft : colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? _TermSelectPageState.accent : colors.outline,
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: ValueKey('term-${term.id}'),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 13, 14, 13),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Term ${term.termNumber}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: selected
                              ? _TermSelectPageState.accentDeep
                              : colors.onSurface,
                        ),
                      ),
                    ),
                    if (status != null) ...[
                      const SizedBox(width: 8),
                      _StatusPill(status: status!),
                    ],
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  yearName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w500,
                    color: colors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(
                      LucideIcons.calendarDays,
                      size: 13,
                      color: colors.onSurfaceVariant,
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        _termRange(term),
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.4,
                          color: colors.onSurface,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(
                      selected
                          ? Icons.check_circle
                          : Icons.radio_button_unchecked,
                      size: 14,
                      color: selected
                          ? _TermSelectPageState.accentDeep
                          : colors.onSurfaceVariant,
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        selected ? 'Selected' : 'Select this term',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: selected
                              ? _TermSelectPageState.accentDeep
                              : colors.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (background, foreground) = switch (status) {
      'Ongoing' => (const Color(0xFFE7F6EC), const Color(0xFF157347)),
      'Upcoming' => (const Color(0xFFFFF7E6), const Color(0xFFB45309)),
      _ => (
        Theme.of(context).colorScheme.surfaceContainerHighest,
        Theme.of(context).colorScheme.onSurfaceVariant,
      ),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        status,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: foreground,
        ),
      ),
    );
  }
}

/// Slim confirmation line above the submit button. Uses `|` between the term
/// and school year (the app's separator) instead of a mid dot.
class _SelectedSummary extends StatelessWidget {
  const _SelectedSummary({required this.term, required this.yearName});

  final Term term;
  final String yearName;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: _TermSelectPageState.accentSoft,
        border: Border.all(color: _TermSelectPageState.accentLine),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.check_circle,
            size: 15,
            color: _TermSelectPageState.accentDeep,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Term ${term.termNumber} | $yearName',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: _TermSelectPageState.accentDeep,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class TermSelectHeader extends StatelessWidget {
  const TermSelectHeader({super.key, this.onClose});

  /// Null hides the X. The staff picker never shows one; the learner portal
  /// keeps it so the child scope can be dismissed.
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final titleColor = theme.colorScheme.onSurface;
    final accentColor = dark
        ? const Color(0xFFFCD34D)
        : _TermSelectPageState.accentDeep;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: dark
                ? theme.colorScheme.secondary.withValues(alpha: 0.16)
                : _TermSelectPageState.accentSoft,
            border: Border.all(
              color: dark
                  ? theme.colorScheme.secondary.withValues(alpha: 0.35)
                  : _TermSelectPageState.accentLine,
            ),
            borderRadius: BorderRadius.circular(9),
          ),
          child: Icon(LucideIcons.calendarRange, size: 17, color: accentColor),
        ),
        const SizedBox(width: 11),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text.rich(
                TextSpan(
                  style: TextStyle(
                    fontSize: 20.8,
                    height: 1.15,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.5,
                    color: titleColor,
                  ),
                  children: [
                    const TextSpan(text: 'Select '),
                    TextSpan(
                      text: 'term',
                      style: TextStyle(color: accentColor),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        if (onClose != null) ...[
          const SizedBox(width: 8),
          ZCloseButton(onPressed: onClose),
        ],
      ],
    );
  }
}

class TermFieldLabel extends StatelessWidget {
  const TermFieldLabel({super.key, required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Theme.of(context).textTheme.labelLarge
        ?.copyWith(fontSize: 12, fontWeight: FontWeight.w600),
  );
}

/// Compact workspace card-style term option: surface fill, hairline border,
/// amber edge and wash when selected. Used by the learner/guardian portal.
class TermOption extends StatelessWidget {
  const TermOption({
    super.key,
    required this.term,
    required this.status,
    required this.selected,
    required this.onTap,
  });
  final Term term;
  final String? status;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final accent = colors.primary;
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      button: true,
      child: Material(
        color: selected
            ? (dark ? accent.withValues(alpha: 0.16) : const Color(0xFFFFF6E5))
            : colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? accent : colors.outline,
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: ValueKey('term-${term.id}'),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 9),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Term ${term.termNumber}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: selected ? accent : colors.onSurface,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  status ?? 'No dates',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 10,
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class TermSummaryCard extends StatelessWidget {
  const TermSummaryCard({
    super.key,
    required this.term,
    required this.yearName,
    required this.status,
    required this.reduceMotion,
    required this.onTap,
  });
  final Term term;
  final String yearName;
  final String? status;
  final bool reduceMotion;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      selected: true,
      inMutuallyExclusiveGroup: true,
      child: AnimatedContainer(
        duration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 160),
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: colors.outline),
        ),
        child: Material(
          color: Colors.transparent,
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            key: const ValueKey('selected-term-details'),
            onTap: onTap,
            borderRadius: BorderRadius.circular(14),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 10,
                    runSpacing: 6,
                    children: [
                      Text(
                        'Term ${term.termNumber} | $yearName',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: colors.onSurface,
                        ),
                      ),
                      if (status != null)
                        ZPill(
                          tone: switch (status) {
                            'Ongoing' => StatusTone.green,
                            'Upcoming' => StatusTone.amber,
                            _ => StatusTone.neutral,
                          },
                          child: Text(status!),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Icon(
                        LucideIcons.calendarDays,
                        size: 13,
                        color: colors.onSurfaceVariant,
                      ),
                      const SizedBox(width: 7),
                      Flexible(
                        child: Text(
                          _termRange(term),
                          style: TextStyle(
                            fontSize: 12,
                            height: 1.4,
                            color: colors.onSurface,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Icon(Icons.check_circle, color: colors.primary, size: 14),
                      const SizedBox(width: 7),
                      Flexible(
                        child: Text(
                          'Selected',
                          style: TextStyle(
                            color: colors.primary,
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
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
