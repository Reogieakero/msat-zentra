import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widget_previews.dart';

import '../../design/brand.dart';
import '../../design/overview_theme.dart';
import '../../shared/back_button.dart';
import '../../shared/spinner.dart';

// The auth hand-off renders in the same desk language as the workspaces it
// opens: the overview palette in Light/Dark/System, hairline borders and the
// amber accent. No separate particle universe, no top header bar.

/// Desk palette for the auth screens. The desks follow the app Appearance
/// setting, so sign-in and term selection do too.
ThemeData authFlowTheme(ThemeData base) {
  final theme = overviewScreenTheme(base);
  final colors = theme.colorScheme;
  final dark = theme.brightness == Brightness.dark;

  OutlineInputBorder fieldBorder(Color color, [double width = 1]) =>
      OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: color, width: width),
      );

  final buttonBackground = dark
      ? const Color(0xFFEAF6F1)
      : const Color(0xFF101828);
  final buttonForeground = dark
      ? const Color(0xFF08110E)
      : const Color(0xFFF8FAFC);

  return theme.copyWith(
    scaffoldBackgroundColor: dark
        ? const Color(0xFF050807)
        : const Color(0xFFF6F8FB),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      filled: true,
      fillColor: colors.surfaceContainerLow,
      hintStyle: theme.textTheme.bodyMedium?.copyWith(
        color: colors.onSurfaceVariant,
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 13, vertical: 14),
      border: fieldBorder(colors.outline),
      enabledBorder: fieldBorder(colors.outline),
      focusedBorder: fieldBorder(colors.primary, 1.5),
      errorBorder: fieldBorder(colors.error),
      focusedErrorBorder: fieldBorder(colors.error, 1.5),
      errorStyle: theme.textTheme.bodySmall?.copyWith(color: colors.error),
      errorMaxLines: 2,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: buttonBackground,
        foregroundColor: buttonForeground,
        disabledBackgroundColor: buttonBackground.withValues(alpha: 0.45),
        disabledForegroundColor: buttonForeground.withValues(alpha: 0.6),
        minimumSize: const Size.fromHeight(46),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: colors.onSurface,
        backgroundColor: colors.surface,
        side: BorderSide(color: colors.outline),
        minimumSize: const Size.fromHeight(46),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: colors.primary,
        minimumSize: const Size(48, 46),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        minimumSize: const Size(40, 40),
        iconSize: 18,
        foregroundColor: colors.onSurfaceVariant,
      ),
    ),
  );
}

// Scoped to the sign-in hand-off. Workspace themes and loaders stay unchanged.
class AuthFlowScaffold extends StatelessWidget {
  const AuthFlowScaffold({
    super.key,
    required this.child,
    this.centerContent = false,
    this.scrollable = true,
    this.backgroundColors,
  });

  final Widget child;
  final bool centerContent;

  /// When false the page must fit the viewport itself (no scroll view). Used by
  /// the term picker so the screen never scrolls on a phone.
  final bool scrollable;

  /// Optional page wash for a screen with its own backdrop (the sign-in page
  /// uses the web login's warm white). Defaults to the desk wash.
  final List<Color>? backgroundColors;

  @override
  Widget build(BuildContext context) {
    final base = Theme.of(context);
    final theme = authFlowTheme(base);
    final dark = theme.brightness == Brightness.dark;
    // Let the page wash run edge-to-edge behind the system bars while the
    // SafeArea keeps the content itself clear of the notch and gesture bar.
    final overlay =
        (dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
            .copyWith(
              statusBarColor: Colors.transparent,
              statusBarIconBrightness: dark
                  ? Brightness.light
                  : Brightness.dark,
              statusBarBrightness: dark ? Brightness.dark : Brightness.light,
              systemNavigationBarColor: Colors.transparent,
              systemNavigationBarDividerColor: Colors.transparent,
              systemNavigationBarIconBrightness: dark
                  ? Brightness.light
                  : Brightness.dark,
            );
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: overlay,
      child: Theme(
        data: theme,
        child: Scaffold(
          backgroundColor:
              backgroundColors?.first ?? theme.scaffoldBackgroundColor,
          body: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors:
                    backgroundColors ??
                    (dark
                        ? const [Color(0xFF050807), Color(0xFF0B1411)]
                        : const [Color(0xFFF6F8FB), Color(0xFFFDFEFF)]),
              ),
            ),
            child: SafeArea(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final content = centerContent
                      ? Center(
                          key: const ValueKey('auth-flow-center'),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 22,
                              vertical: 24,
                            ),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 880),
                              child: child,
                            ),
                          ),
                        )
                      : child;
                  if (!scrollable) {
                    return SizedBox.expand(child: content);
                  }
                  return SingleChildScrollView(
                    padding: EdgeInsets.zero,
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        minHeight: math.max(0, constraints.maxHeight),
                      ),
                      child: content,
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
}

// Fixed-width rotating arc, like the web's Loader2, instead of Material's
// expanding/contracting progress animation. No artificial progress percentage.
class AuthSpinner extends ZSpinner {
  const AuthSpinner({super.key, super.size, super.color});
}

class AuthLoading extends StatelessWidget {
  const AuthLoading({super.key, required this.label});
  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    label: label,
    child: ExcludeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 48),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const AuthSpinner(),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                label,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Brand lockup with an optional Back control, shared by the auth screens that
/// can be left. Mirrors the sign-in page's logo row.
class AuthBrandHeader extends StatelessWidget {
  const AuthBrandHeader({
    super.key,
    this.onBack,
    this.backKey,
    this.backTooltip = 'Back',
  });

  final VoidCallback? onBack;
  final Key? backKey;
  final String backTooltip;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        const ZLogo(size: 30, radius: 8),
        const SizedBox(width: 9),
        Flexible(
          child: Text(
            'Zentra',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleSmall?.copyWith(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
          ),
        ),
        const Spacer(),
        if (onBack != null)
          ZBackButton(key: backKey, onPressed: onBack, tooltip: backTooltip),
      ],
    );
  }
}

/// Small uppercase kicker that labels a section or a sign-up step.
class AuthEyebrow extends StatelessWidget {
  const AuthEyebrow({super.key, required this.text, this.color});

  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Text(
      text.toUpperCase(),
      style: TextStyle(
        color: color ?? colors.primary,
        fontSize: 10.5,
        fontWeight: FontWeight.w700,
        letterSpacing: 1.1,
      ),
    );
  }
}

/// Quiet "already approved? sign in" row shared by the sign-up screens.
class AuthSignInPrompt extends StatelessWidget {
  const AuthSignInPrompt({
    super.key,
    required this.onPressed,
    this.question = 'Already approved?',
    this.actionLabel = 'Sign in',
  });

  final VoidCallback? onPressed;
  final String question;
  final String actionLabel;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 4, 6, 4),
      decoration: BoxDecoration(
        color: colors.surfaceContainerLow,
        border: Border.all(color: colors.outline),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              question,
              style: TextStyle(fontSize: 12, color: colors.onSurfaceVariant),
            ),
          ),
          TextButton(
            onPressed: onPressed,
            style: TextButton.styleFrom(
              minimumSize: const Size(0, 38),
              padding: const EdgeInsets.symmetric(horizontal: 10),
            ),
            child: Text(actionLabel),
          ),
        ],
      ),
    );
  }
}

/// One line in an [AuthPendingPanel]'s "what happens next" list.
class AuthPendingStep {
  const AuthPendingStep({required this.title, required this.detail});

  final String title;
  final String detail;
}

/// End state for a sign-up that is waiting on the school office: submission
/// confirmation, the review timeline, and the way back to sign-in.
class AuthPendingPanel extends StatelessWidget {
  const AuthPendingPanel({
    super.key,
    required this.title,
    required this.message,
    required this.steps,
    required this.onAction,
    this.statusLabel = 'Pending school review',
    this.actionLabel = 'Back to sign in',
  });

  final String title;
  final String message;
  final List<AuthPendingStep> steps;
  final VoidCallback onAction;
  final String statusLabel;
  final String actionLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
      decoration: BoxDecoration(
        color: colors.surface,
        border: Border.all(color: colors.outline),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: dark ? 0.28 : 0.05),
            blurRadius: 26,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Center(
            child: Container(
              width: 56,
              height: 56,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: colors.primary.withValues(alpha: dark ? 0.18 : 0.12),
                borderRadius: BorderRadius.circular(17),
                border: Border.all(
                  color: colors.primary.withValues(alpha: dark ? 0.4 : 0.24),
                ),
              ),
              child: Icon(
                Icons.mark_email_read_outlined,
                size: 26,
                color: colors.primary,
              ),
            ),
          ),
          const SizedBox(height: 16),
          Center(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: colors.primary.withValues(alpha: dark ? 0.16 : 0.10),
                borderRadius: BorderRadius.circular(999),
                border: Border.all(
                  color: colors.primary.withValues(alpha: dark ? 0.4 : 0.26),
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: colors.primary,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      statusLabel,
                      style: TextStyle(
                        color: colors.primary,
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Semantics(
            liveRegion: true,
            header: true,
            child: Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.headlineSmall?.copyWith(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                letterSpacing: -0.4,
                color: colors.onSurface,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: TextStyle(
              color: colors.onSurfaceVariant,
              fontSize: 13,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 20),
          Divider(color: colors.outline, height: 1),
          const SizedBox(height: 16),
          const AuthEyebrow(text: 'What happens next', color: null),
          const SizedBox(height: 14),
          for (var i = 0; i < steps.length; i++)
            _PendingStepRow(
              index: i + 1,
              step: steps[i],
              last: i == steps.length - 1,
            ),
          const SizedBox(height: 20),
          FilledButton(onPressed: onAction, child: Text(actionLabel)),
          const SizedBox(height: 10),
          Text(
            'Nothing else is needed from you right now.',
            textAlign: TextAlign.center,
            style: TextStyle(color: colors.onSurfaceVariant, fontSize: 11.5),
          ),
        ],
      ),
    );
  }
}

class _PendingStepRow extends StatelessWidget {
  const _PendingStepRow({
    required this.index,
    required this.step,
    required this.last,
  });

  final int index;
  final AuthPendingStep step;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Column(
            children: [
              Container(
                width: 22,
                height: 22,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: colors.primary.withValues(alpha: 0.10),
                  shape: BoxShape.circle,
                ),
                child: Text(
                  '$index',
                  style: TextStyle(
                    color: colors.primary,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (!last)
                Expanded(
                  child: Container(
                    width: 1,
                    margin: const EdgeInsets.symmetric(vertical: 4),
                    color: colors.outline,
                  ),
                ),
            ],
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    step.title,
                    style: TextStyle(
                      color: colors.onSurface,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      height: 1.35,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    step.detail,
                    style: TextStyle(
                      color: colors.onSurfaceVariant,
                      fontSize: 11.5,
                      height: 1.45,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// School line shared by the auth screens.
class AuthSchoolFooter extends StatelessWidget {
  const AuthSchoolFooter({super.key});

  @override
  Widget build(BuildContext context) => Text(
    'Mati School of Arts and Trades',
    textAlign: TextAlign.center,
    style: TextStyle(
      color: Theme.of(context).colorScheme.onSurfaceVariant,
      fontSize: 11,
    ),
  );
}

@Preview(
  name: 'Preparing workspace · phone',
  group: 'Authentication',
  size: Size(390, 844),
)
@Preview(
  name: 'Preparing workspace · wide',
  group: 'Authentication',
  size: Size(1200, 800),
)
Widget authLoadingPreview() => const MaterialApp(
  home: AuthFlowScaffold(
    centerContent: true,
    child: AuthLoading(label: 'Preparing workspace…'),
  ),
);
