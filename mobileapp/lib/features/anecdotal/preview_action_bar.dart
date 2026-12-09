import 'package:flutter/material.dart';

import 'package:lucide_icons_flutter/lucide_icons.dart';

/// Bottom action for the GCForm-01 preview: signing only. Document actions
/// (share/download) live in the header menu, like the other record viewers.
/// Styled like the gradebook's add-assessment action (amber, 8px radius, 46px)
/// so every overlay agrees on its primary button.
class PreviewActionBar extends StatelessWidget {
  const PreviewActionBar({
    super.key,
    required this.canSign,
    required this.signed,
    required this.onSign,
  });

  final bool canSign;
  final bool signed;
  final VoidCallback onSign;

  @override
  Widget build(BuildContext context) {
    if (!canSign) return const SizedBox.shrink();
    final theme = Theme.of(context);
    const amber = Color(0xFFF59E0B);
    const amberInk = Color(0xFF422006);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        border: Border(top: BorderSide(color: theme.dividerColor)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 12),
          child: SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: onSign,
              icon: const Icon(LucideIcons.penLine, size: 18),
              label: Text(signed ? 'Signature' : 'Sign'),
              style: FilledButton.styleFrom(
                backgroundColor: amber,
                foregroundColor: amberInk,
                disabledBackgroundColor: amber.withValues(alpha: 0.45),
                disabledForegroundColor: amberInk.withValues(alpha: 0.6),
                minimumSize: const Size.fromHeight(46),
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8),
                ),
                textStyle: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
