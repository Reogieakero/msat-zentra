import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'auth_flow_ui.dart';
import 'google_logo.dart';

/// Outlined "Continue with Google" button shared by sign-in and sign-up.
class GoogleAuthButton extends StatelessWidget {
  const GoogleAuthButton({
    super.key,
    required this.label,
    this.onPressed,
    this.busy = false,
    this.busyLabel = 'Connecting to Google…',
  });

  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  final String busyLabel;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return OutlinedButton(
      onPressed: onPressed,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (busy) ...[
            AuthSpinner(size: 15, color: colors.onSurface),
            const SizedBox(width: 9),
          ] else ...[
            SvgPicture.string(googleLogoSvg, width: 17, height: 17),
            const SizedBox(width: 9),
          ],
          Flexible(child: Text(busy ? busyLabel : label, textAlign: TextAlign.center)),
        ],
      ),
    );
  }
}
