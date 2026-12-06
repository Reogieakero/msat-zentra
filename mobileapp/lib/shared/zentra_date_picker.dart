import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../design/desk_theme.dart';
import '../design/tokens.dart';

/// Zentra-styled date picker: a rounded, centered overlay card with its own
/// month grid instead of the stock Material `DatePickerDialog`.
///
/// It is pushed on the root navigator so the dimming scrim and the card sit
/// above the shell header and the bottom tab bar, never inside the page body.
/// Returns the picked day, or `null` when dismissed.
Future<DateTime?> showZentraDatePicker({
  required BuildContext context,
  required DateTime initialDate,
  DateTime? firstDate,
  DateTime? lastDate,
  String helpText = 'Choose date',
  Set<DateTime> markedDates = const {},
}) {
  return showDialog<DateTime>(
    context: context,
    useRootNavigator: true,
    barrierDismissible: true,
    barrierColor: Colors.black.withValues(alpha: 0.42),
    builder: (_) => Dialog(
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: ZentraDatePicker(
          initialDate: initialDate,
          firstDate: firstDate,
          lastDate: lastDate,
          helpText: helpText,
          markedDates: markedDates,
        ),
      ),
    ),
  );
}

class ZentraDatePicker extends StatefulWidget {
  const ZentraDatePicker({
    super.key,
    required this.initialDate,
    this.firstDate,
    this.lastDate,
    this.helpText = 'Choose date',
    this.markedDates = const {},
  });

  final DateTime initialDate;
  final DateTime? firstDate;
  final DateTime? lastDate;
  final String helpText;

  /// Days that carry a dot under the number (e.g. administrator no-class days).
  final Set<DateTime> markedDates;

  @override
  State<ZentraDatePicker> createState() => _ZentraDatePickerState();
}

class _ZentraDatePickerState extends State<ZentraDatePicker> {
  late DateTime _selected;
  late DateTime _month;

  static DateTime _day(DateTime value) =>
      DateTime.utc(value.year, value.month, value.day);

  @override
  void initState() {
    super.initState();
    _selected = _day(widget.initialDate);
    _month = DateTime.utc(_selected.year, _selected.month);
  }

  DateTime get _min => widget.firstDate == null
      ? _day(DateTime.utc(2000))
      : _day(widget.firstDate!);
  DateTime get _max => widget.lastDate == null
      ? _day(DateTime.utc(2100, 12, 31))
      : _day(widget.lastDate!);

  bool _eligible(DateTime date) => !date.isBefore(_min) && !date.isAfter(_max);

  void _shiftMonth(int delta) {
    final next = DateTime.utc(_month.year, _month.month + delta);
    final firstOfNext = next;
    final lastOfNext = DateTime.utc(next.year, next.month + 1, 0);
    if (lastOfNext.isBefore(_min) || firstOfNext.isAfter(_max)) return;
    setState(() => _month = next);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accent = ZDesk.dataAccent(context);
    final dark = theme.brightness == Brightness.dark;
    final monthTitle = DateFormat('MMMM yyyy').format(_month);
    final leading = _month.weekday - 1;
    final daysInMonth = DateTime.utc(_month.year, _month.month + 1, 0).day;
    final cellCount = leading + daysInMonth;
    final rows = (cellCount / 7).ceil();
    final today = _day(DateTime.now());

    final prevEnabled = !_min.isAfter(
      DateTime.utc(
        _month.year,
        _month.month,
        1,
      ).subtract(const Duration(days: 1)),
    );
    final nextEnabled = !DateTime.utc(
      _month.year,
      _month.month + 1,
      1,
    ).isAfter(_max);

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
      decoration: BoxDecoration(
        color: zCard(context),
        border: Border.all(color: zLine(context)),
        borderRadius: BorderRadius.circular(20),
        boxShadow: const [
          BoxShadow(
            color: Color(0x1A000000),
            blurRadius: 24,
            offset: Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.12),
                  border: Border.all(color: accent.withValues(alpha: 0.3)),
                  borderRadius: BorderRadius.circular(ZTokens.radiusXl),
                ),
                child: Icon(LucideIcons.calendarDays, size: 16, color: accent),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.helpText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: zInk(context),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      DateFormat('EEEE, MMM d, yyyy').format(_selected),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: zMutedInk(context),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Divider(height: 1, color: zLine(context)),
          const SizedBox(height: 8),
          Row(
            children: [
              IconButton(
                tooltip: 'Previous month',
                onPressed: prevEnabled ? () => _shiftMonth(-1) : null,
                visualDensity: VisualDensity.compact,
                icon: const Icon(LucideIcons.chevronLeft, size: 18),
                style: IconButton.styleFrom(
                  foregroundColor: zMutedInk(context),
                  disabledForegroundColor: zLine(context),
                ),
              ),
              Expanded(
                child: Text(
                  monthTitle,
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: zInk(context),
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Next month',
                onPressed: nextEnabled ? () => _shiftMonth(1) : null,
                visualDensity: VisualDensity.compact,
                icon: const Icon(LucideIcons.chevronRight, size: 18),
                style: IconButton.styleFrom(
                  foregroundColor: zMutedInk(context),
                  disabledForegroundColor: zLine(context),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              for (final label in const ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
                Expanded(
                  child: Center(
                    child: Text(
                      label,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.4,
                        color: zMutedInk(context),
                      ),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          for (var row = 0; row < rows; row++)
            Row(
              children: [
                for (var column = 0; column < 7; column++)
                  Expanded(
                    child: _dayCell(
                      context,
                      index: row * 7 + column,
                      leading: leading,
                      daysInMonth: daysInMonth,
                      today: today,
                      accent: accent,
                      dark: dark,
                    ),
                  ),
              ],
            ),
          const SizedBox(height: 8),
          Divider(height: 1, color: zLine(context)),
          Row(
            children: [
              TextButton(
                onPressed: _eligible(today)
                    ? () => Navigator.of(context).pop(today)
                    : null,
                style: TextButton.styleFrom(
                  foregroundColor: accent,
                  textStyle: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                child: const Text('Today'),
              ),
              const Spacer(),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                style: TextButton.styleFrom(
                  foregroundColor: zMutedInk(context),
                  textStyle: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                child: const Text('Cancel'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _dayCell(
    BuildContext context, {
    required int index,
    required int leading,
    required int daysInMonth,
    required DateTime today,
    required Color accent,
    required bool dark,
  }) {
    final dayNumber = index - leading + 1;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      return const SizedBox(height: 40);
    }
    final date = DateTime.utc(_month.year, _month.month, dayNumber);
    final enabled = _eligible(date);
    final selected = date == _selected;
    final isToday = date == today;
    final marked = widget.markedDates.contains(date);
    final onAccent = dark ? const Color(0xFF08110E) : Colors.white;
    return SizedBox(
      height: 40,
      child: Padding(
        padding: const EdgeInsets.all(2),
        child: Material(
          color: selected ? accent : Colors.transparent,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
            side: BorderSide(
              color: selected
                  ? accent
                  : isToday
                  ? accent.withValues(alpha: 0.6)
                  : Colors.transparent,
              width: isToday && !selected ? 1.5 : 1,
            ),
          ),
          child: InkWell(
            onTap: enabled ? () => Navigator.of(context).pop(date) : null,
            borderRadius: BorderRadius.circular(10),
            child: Center(
              child: Stack(
                alignment: Alignment.center,
                clipBehavior: Clip.none,
                children: [
                  Text(
                    '$dayNumber',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: selected || isToday
                          ? FontWeight.w700
                          : FontWeight.w500,
                      color: selected
                          ? onAccent
                          : enabled
                          ? zInk(context)
                          : zLine(context),
                    ),
                  ),
                  if (marked)
                    Positioned(
                      bottom: -5,
                      child: Container(
                        width: 4,
                        height: 4,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: selected ? onAccent : accent,
                        ),
                      ),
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
