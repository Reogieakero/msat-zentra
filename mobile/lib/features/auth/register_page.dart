// Sign-up for the mobile app: student or parent/guardian, either with Google
// or with email + password (the email form lives on RegisterEmailPage).
//
// The web app's `/register` creates teachers; students and guardians use the
// same Google exchange with a different portal role. Nothing is created until
// the verified Google account is posted to the backend, which decides whether
// the account is pending, needs an LRN, or already exists.
//
// Layout mirrors the sign-in page: one editorial brand block beside a compact
// form card on wide screens, a single centered card on phones. The account
// type is chosen once, so Google and email do not each need their own pair of
// buttons.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../design/brand.dart';
import '../../design/card_chrome.dart';
import '../../shared/back_button.dart';
import '../../shared/user_messages.dart';
import 'auth_flow_ui.dart';
import 'google_auth.dart';
import 'google_auth_button.dart';

class RegisterPage extends ConsumerStatefulWidget {
  const RegisterPage({super.key, this.reason});

  /// `no-account` is set when a Google sign-in found no Zentra account.
  final String? reason;

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  bool _busy = false;
  String _selected = 'student';
  bool _submitted = false;
  String? _error;
  StreamSubscription<GoogleAuthResult>? _googleSub;

  bool get _isStudent => _selected == 'student';

  @override
  void initState() {
    super.initState();
    final google = ref.read(googleAuthServiceProvider);
    _googleSub = google.results.listen(_handleGoogleResult);
    final buffered = google.consumeBufferedResult();
    if (buffered != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _handleGoogleResult(buffered);
      });
    }
  }

  @override
  void dispose() {
    _googleSub?.cancel();
    super.dispose();
  }

  Future<void> _start() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(googleAuthServiceProvider)
          .startSignUp(portal: _selected);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e is GoogleAuthException ? e.message : userMessage(e);
      });
    }
  }

  Future<void> _handleGoogleResult(GoogleAuthResult result) async {
    // The login page stays mounted underneath this page; only the current route
    // owns the OAuth result so a sign-up is never handled twice.
    if (!mounted || !(ModalRoute.of(context)?.isCurrent ?? true)) return;
    ref.read(googleAuthServiceProvider).consumeBufferedResult();
    switch (result.status) {
      case GoogleAuthStatus.active:
        final ok = await ref
            .read(authProvider.notifier)
            .adoptGoogleSession(
              accessToken: result.accessToken!,
              role: result.role!,
              refreshToken: result.refreshToken,
            );
        if (!mounted) return;
        if (ok) {
          context.go(mobileLoginDestination(result.role));
        } else {
          setState(() {
            _busy = false;
            _error =
                ref.read(authProvider).error ??
                'We couldn’t complete your sign-up. Please try again.';
          });
        }
      case GoogleAuthStatus.needsProfile:
        setState(() {
          _busy = false;
        });
        if (result.role == 'student') {
          context.push('/register/complete');
        } else {
          setState(() {
            _error = 'Finish this sign-up on the web app, then sign in here with Google.';
          });
        }
      case GoogleAuthStatus.pending:
        setState(() {
          _busy = false;
          _submitted = true;
        });
      case GoogleAuthStatus.cancelled:
        setState(() {
          _busy = false;
        });
      case GoogleAuthStatus.noAccount:
      case GoogleAuthStatus.error:
        setState(() {
          _busy = false;
          _error = result.message ?? defaultUserError;
        });
    }
  }

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/login');
    }
  }

  void _select(String portal) {
    if (_busy || _selected == portal) return;
    setState(() => _selected = portal);
  }

  @override
  Widget build(BuildContext context) {
    // AuthFlowScaffold pads the card area by 22px each side; keep the wide
    // split for content widths >=760 like the sign-in page.
    final wide = MediaQuery.sizeOf(context).width >= 804;
    return AuthFlowScaffold(
      centerContent: true,
      child: _submitted
          ? Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 400),
                child: _pendingPanel(),
              ),
            )
          : wide
          ? _wideLayout(context)
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 400),
                child: _formCard(context, showLogo: true),
              ),
            ),
    );
  }

  Widget _wideLayout(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(flex: 5, child: _brandPanel(context)),
        const SizedBox(width: 44),
        Container(width: 1, height: 236, color: colors.outline),
        const SizedBox(width: 44),
        Expanded(
          flex: 4,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 380),
            child: _formCard(context, showLogo: false),
          ),
        ),
      ],
    );
  }

  Widget _pendingPanel() => AuthPendingPanel(
    key: const Key('register-submitted'),
    title: 'Request received',
    message: 'Your account is waiting for school approval. You can sign in with Google once the school office approves it.',
    steps: const [
      AuthPendingStep(
        title: 'The school receives your request',
        detail: 'Your guardian account joins the school office review queue.',
      ),
      AuthPendingStep(
        title: 'Your details are checked',
        detail: 'The school matches your request to its records before approving it.',
      ),
      AuthPendingStep(
        title: 'You sign in with Google',
        detail: 'Use the same Google account you signed up with.',
      ),
    ],
    onAction: () => context.go('/login'),
  );

  Widget _formCard(BuildContext context, {required bool showLogo}) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return ZBrandIdentityPanel(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (showLogo)
            AuthBrandHeader(
              backKey: const Key('register-back'),
              onBack: _busy ? null : _back,
            )
          else
            Align(
              alignment: Alignment.centerLeft,
              child: ZBackButton(
                key: const Key('register-back'),
                onPressed: _busy ? null : _back,
              ),
            ),
          const SizedBox(height: 18),
          const AuthEyebrow(text: 'New account'),
          const SizedBox(height: 8),
          Text(
            'Create your account',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontSize: 24,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.6,
              color: colors.onSurface,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Choose the account type you need, then continue with Google or email.',
            style: TextStyle(
              color: colors.onSurfaceVariant,
              fontSize: 12.5,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 16),
          if (widget.reason == 'no-account') ...[
            _notice(
              context,
              'That Google account has no Zentra account yet. Choose an account type below to request one.',
            ),
            const SizedBox(height: 12),
          ],
          if (_error != null) ...[
            _errorBox(context, _error!),
            const SizedBox(height: 12),
          ],
          const _FieldLabel(text: 'Account type'),
          const SizedBox(height: 8),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: _RoleChoice(
                    key: const Key('register-student'),
                    icon: Icons.school_outlined,
                    title: 'Student',
                    selected: _isStudent,
                    onTap: _busy ? null : () => _select('student'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _RoleChoice(
                    key: const Key('register-parent'),
                    icon: Icons.family_restroom_outlined,
                    title: 'Parent or guardian',
                    selected: !_isStudent,
                    onTap: _busy ? null : () => _select('parent'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          GoogleAuthButton(
            key: const Key('register-google'),
            label: 'Continue with Google',
            busy: _busy,
            onPressed: _busy ? null : _start,
          ),
          if (_busy)
            Center(
              child: TextButton(
                onPressed: () async {
                  await ref.read(googleAuthServiceProvider).cancel();
                  if (!mounted) return;
                  setState(() {
                    _busy = false;
                  });
                },
                child: const Text('Cancel Google sign-up'),
              ),
            ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: Divider(color: colors.outline)),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Text(
                  'OR',
                  style: TextStyle(
                    fontSize: 10,
                    color: colors.onSurfaceVariant,
                    letterSpacing: 0.8,
                  ),
                ),
              ),
              Expanded(child: Divider(color: colors.outline)),
            ],
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            key: const Key('register-email'),
            onPressed: _busy
                ? null
                : () => context.push('/register/email?role=$_selected'),
            child: const Text('Sign up with email & password'),
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.verified_user_outlined,
                size: 14,
                color: colors.onSurfaceVariant,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'New accounts are reviewed by the school office before sign-in.',
                  style: TextStyle(
                    color: colors.onSurfaceVariant,
                    fontSize: 11.5,
                    height: 1.4,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          AuthSignInPrompt(
            onPressed: _busy ? null : () => context.go('/login'),
          ),
        ],
      ),
    );
  }

  Widget _brandPanel(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 420),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          const ZLogo(size: 44, radius: 11),
          const SizedBox(height: 22),
          Text(
            'Join your school workspace',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontSize: 30,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.9,
              height: 1.15,
              color: colors.onSurface,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            'Create a student or guardian account to follow classes, records, and updates. The school office reviews every sign-up before it can sign in.',
            style: TextStyle(
              color: colors.onSurfaceVariant,
              fontSize: 14,
              height: 1.55,
            ),
          ),
          const SizedBox(height: 26),
          Text(
            'MATI SCHOOL OF ARTS AND TRADES',
            style: TextStyle(
              color: colors.onSurfaceVariant,
              fontSize: 10,
              fontWeight: FontWeight.w600,
              letterSpacing: 0.9,
            ),
          ),
        ],
      ),
    );
  }

  Widget _notice(BuildContext context, String text) {
    final colors = Theme.of(context).colorScheme;
    return _banner(
      context,
      icon: Icons.info_outline,
      color: colors.primary,
      text: text,
    );
  }

  Widget _errorBox(BuildContext context, String text) {
    final colors = Theme.of(context).colorScheme;
    return _banner(
      context,
      icon: Icons.error_outline,
      color: colors.error,
      text: text,
    );
  }

  Widget _banner(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String text,
  }) => Semantics(
    liveRegion: true,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.09),
        border: Border.all(color: color.withValues(alpha: 0.3)),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 15, color: color),
          const SizedBox(width: 7),
          Expanded(
            child: Text(text, style: TextStyle(color: color, fontSize: 12)),
          ),
        ],
      ),
    ),
  );
}

class _RoleChoice extends StatelessWidget {
  const _RoleChoice({
    super.key,
    required this.icon,
    required this.title,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    return Semantics(
      button: true,
      selected: selected,
      inMutuallyExclusiveGroup: true,
      label: title,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 140),
            curve: Curves.easeOut,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: selected
                  ? colors.primary.withValues(alpha: dark ? 0.16 : 0.07)
                  : colors.surfaceContainerLow,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: selected ? colors.primary : colors.outline,
                width: selected ? 1.5 : 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Container(
                      width: 30,
                      height: 30,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: selected
                            ? colors.primary.withValues(alpha: dark ? 0.24 : 0.12)
                            : colors.surface,
                        borderRadius: BorderRadius.circular(9),
                      ),
                      child: Icon(
                        icon,
                        size: 16,
                        color: selected
                            ? colors.primary
                            : colors.onSurfaceVariant,
                      ),
                    ),
                    const Spacer(),
                    Container(
                      width: 18,
                      height: 18,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: selected ? colors.primary : Colors.transparent,
                        border: Border.all(
                          color: selected ? colors.primary : colors.outline,
                          width: 1.5,
                        ),
                      ),
                      child: selected
                          ? Icon(
                              Icons.check,
                              size: 12,
                              color: colors.onPrimary,
                            )
                          : null,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: colors.onSurface,
                    height: 1.25,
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

class _FieldLabel extends StatelessWidget {
  const _FieldLabel({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Theme.of(context).textTheme.labelLarge
        ?.copyWith(fontSize: 12, fontWeight: FontWeight.w600),
  );
}
