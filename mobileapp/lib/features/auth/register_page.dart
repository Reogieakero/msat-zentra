// Google sign-up for the mobile app: student or parent/guardian.
//
// The web app's `/register` creates teachers; students and guardians use the
// same Google exchange with a different portal role. Nothing is created until
// the verified Google account is posted to the backend, which decides whether
// the account is pending, needs an LRN, or already exists.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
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
  String? _portal;
  bool _submitted = false;
  String? _error;
  StreamSubscription<GoogleAuthResult>? _googleSub;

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

  Future<void> _start(String portal) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _portal = portal;
      _error = null;
    });
    try {
      await ref.read(googleAuthServiceProvider).startSignUp(portal: portal);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _portal = null;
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
            _portal = null;
            _error =
                ref.read(authProvider).error ??
                'We couldn’t complete your sign-up. Please try again.';
          });
        }
      case GoogleAuthStatus.needsProfile:
        setState(() {
          _busy = false;
          _portal = null;
        });
        if (result.role == 'student') {
          context.push('/register/complete');
        } else {
          setState(() {
            _error =
                'Finish this sign-up on the web app, then sign in here with Google.';
          });
        }
      case GoogleAuthStatus.pending:
        setState(() {
          _busy = false;
          _portal = null;
          _submitted = true;
        });
      case GoogleAuthStatus.cancelled:
        setState(() {
          _busy = false;
          _portal = null;
        });
      case GoogleAuthStatus.noAccount:
      case GoogleAuthStatus.error:
        setState(() {
          _busy = false;
          _portal = null;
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return AuthFlowScaffold(
      centerContent: true,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: _submitted
              ? AuthPendingPanel(
                  key: const Key('register-submitted'),
                  title: 'Request received',
                  message:
                      'Your account is waiting for school approval. You can sign in with Google once the school office approves it.',
                  steps: const [
                    AuthPendingStep(
                      title: 'The school receives your request',
                      detail:
                          'Your guardian account joins the school office review queue.',
                    ),
                    AuthPendingStep(
                      title: 'Your details are checked',
                      detail:
                          'The school matches your request to its records before approving it.',
                    ),
                    AuthPendingStep(
                      title: 'You sign in with Google',
                      detail: 'Use the same Google account you signed up with.',
                    ),
                  ],
                  onAction: () => context.go('/login'),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    AuthBrandHeader(
                      backKey: const Key('register-back'),
                      onBack: _busy ? null : _back,
                    ),
                    const SizedBox(height: 26),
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
                      'Use the Google account you want linked to your school record. The school office reviews every request before sign-in.',
                      style: TextStyle(
                        color: colors.onSurfaceVariant,
                        fontSize: 13,
                        height: 1.45,
                      ),
                    ),
                    if (widget.reason == 'no-account') ...[
                      const SizedBox(height: 14),
                      _notice(
                        context,
                        'That Google account has no Zentra account yet. Choose an account type below to request one.',
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      _errorBox(context, _error!),
                    ],
                    const SizedBox(height: 20),
                    const AuthEyebrow(text: 'Choose an account type'),
                    const SizedBox(height: 10),
                    _RoleOption(
                      icon: Icons.school_outlined,
                      title: 'Student',
                      description:
                          'You will add your LRN after choosing your Google account.',
                      child: GoogleAuthButton(
                        key: const Key('register-student'),
                        label: 'Sign up as a student',
                        busy: _busy && _portal == 'student',
                        onPressed: _busy ? null : () => _start('student'),
                      ),
                    ),
                    const SizedBox(height: 12),
                    _RoleOption(
                      icon: Icons.family_restroom_outlined,
                      title: 'Parent or guardian',
                      description:
                          'Link your learner after the school approves your account.',
                      child: GoogleAuthButton(
                        key: const Key('register-parent'),
                        label: 'Sign up as a parent/guardian',
                        busy: _busy && _portal == 'parent',
                        onPressed: _busy ? null : () => _start('parent'),
                      ),
                    ),
                    if (_busy) ...[
                      const SizedBox(height: 6),
                      Center(
                        child: TextButton(
                          onPressed: () async {
                            await ref.read(googleAuthServiceProvider).cancel();
                            if (!mounted) return;
                            setState(() {
                              _busy = false;
                              _portal = null;
                            });
                          },
                          child: const Text('Cancel Google sign-up'),
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    AuthSignInPrompt(
                      onPressed: _busy ? null : () => context.go('/login'),
                    ),
                    const SizedBox(height: 16),
                    const AuthSchoolFooter(),
                  ],
                ),
        ),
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

class _RoleOption extends StatelessWidget {
  const _RoleOption({
    required this.icon,
    required this.title,
    required this.description,
    required this.child,
  });

  final IconData icon;
  final String title;
  final String description;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colors.surface,
        border: Border.all(color: colors.outline),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: colors.primary.withValues(alpha: dark ? 0.18 : 0.10),
                  borderRadius: BorderRadius.circular(11),
                  border: Border.all(
                    color: colors.primary.withValues(alpha: dark ? 0.4 : 0.24),
                  ),
                ),
                child: Icon(icon, size: 19, color: colors.primary),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w700,
                        color: colors.onSurface,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      description,
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.4,
                        color: colors.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          child,
        ],
      ),
    );
  }
}
