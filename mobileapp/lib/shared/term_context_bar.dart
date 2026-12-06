import 'package:flutter/material.dart';

import '../design/tokens.dart';
import 'models.dart';

/// Selected school year + term, in the same amber confirmation bar the
/// sign-in term picker shows above its Continue button ("Term 2 | 2026–2027").
///
/// Shared by the teacher overview and the Class desk so both screens read the
/// active scope the same way.
class ZTermContextBar extends StatelessWidget {
  const ZTermContextBar({super.key, required this.term});

  final Term? term;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final accent = ZDesk.dataAccent(context);
    final schoolYear = term == null
        ? null
        : term!.schoolYearName.isEmpty
        ? 'Selected school year'
        : term!.schoolYearName;
    return Container(
      // Shared control height: the Class desk pairs this bar with its date
      // button, and the Gradebook detail actions use the same 32px lane.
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
      child: Row(
        children: [
          Expanded(
            // One text run instead of two Flexibles: splitting the row in half
            // ellipsized the school year ("2026-20…") on narrow screens even
            // when the whole label would fit.
            child: Text.rich(
              TextSpan(
                children: [
                  TextSpan(
                    text: term == null
                        ? 'No term selected'
                        : 'Term ${term!.termNumber}',
                  ),
                  if (schoolYear != null) ...[
                    TextSpan(
                      text: '  |  ',
                      style: TextStyle(
                        color: accent.withValues(alpha: 0.55),
                      ),
                    ),
                    TextSpan(text: schoolYear),
                  ],
                ],
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.labelSmall?.copyWith(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: accent,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
