// Workspace-matched sign-in: same desk palette, hairline borders and controls
// the signed-in shells use (Light/Dark/System), with a compact editorial layout.
// The form card itself mirrors the web sign-in card
// (frontend/src/app/login/LoginView.tsx): amber rail + lock header, the same
// copy, amber submit and outlined Google button.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/session.dart';
import '../../design/brand.dart';
import '../../shared/user_messages.dart';
import 'auth_flow_ui.dart';
import 'google_auth.dart';
import 'google_auth_button.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});
  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _email = TextEditingController();
  final _pass = TextEditingController();
  final _form = GlobalKey<FormState>();
  final _passwordFocus = FocusNode();
  bool _busy = false;
  bool _googleBusy = false;
  bool _showPassword = false;
  String? _error;
  String? _notice;
  StreamSubscription<GoogleAuthResult>? _googleSub;

  bool get _working => _busy;

  @override
  void initState() {
    super.initState();
    final google = ref.read(googleAuthServiceProvider);
    _googleSub = google.results.listen(_handleGoogleResult);
    // A deep link can complete before the page subscribes (cold start).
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
    _email.dispose();
    _pass.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_working || !_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final ok = await ref
          .read(authProvider.notifier)
          .login(email: _email.text.trim(), password: _pass.text);
      if (!mounted) return;
      if (ok) {
        TextInput.finishAutofillContext();
        context.go(mobileLoginDestination(ref.read(authProvider).role));
      } else {
        setState(() => _error = ref.read(authProvider).error);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Could not sign in. Please try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _googleSignIn() async {
    if (_working) return;
    setState(() {
      _busy = true;
      _googleBusy = true;
      _error = null;
      _notice = null;
    });
    try {
      await ref.read(googleAuthServiceProvider).startSignIn();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _googleBusy = false;
        _error = e is GoogleAuthException ? e.message : userMessage(e);
      });
    }
  }

  Future<void> _handleGoogleResult(GoogleAuthResult result) async {
    // The login page stays mounted underneath a pushed sign-up page; only the
    // current route owns the OAuth result so a sign-up is never handled twice.
    if (!mounted || !(ModalRoute.of(context)?.isCurrent ?? true)) return;
    // A live result is also buffered for cold starts; clear it so a page pushed
    // afterwards (for example the sign-up screen) cannot replay it.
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
          TextInput.finishAutofillContext();
          context.go(mobileLoginDestination(result.role));
        } else {
          setState(() {
            _busy = false;
            _googleBusy = false;
            _error =
                ref.read(authProvider).error ??
                'We couldn’t complete your sign-in. Please try again.';
          });
        }
      case GoogleAuthStatus.pending:
        setState(() {
          _busy = false;
          _googleBusy = false;
          _notice =
              'Your account is waiting for school approval. Sign in with Google once the school office has approved it.';
        });
      case GoogleAuthStatus.noAccount:
        setState(() {
          _busy = false;
          _googleBusy = false;
        });
        context.push('/register?reason=no-account');
      case GoogleAuthStatus.needsProfile:
        setState(() {
          _busy = false;
          _googleBusy = false;
        });
        if (result.role == 'student') {
          context.push('/register/complete');
        } else {
          setState(() {
            _notice =
                'Finish your teacher sign-up on the web app, then sign in here with Google.';
          });
        }
      case GoogleAuthStatus.cancelled:
        setState(() {
          _busy = false;
          _googleBusy = false;
        });
      case GoogleAuthStatus.error:
        setState(() {
          _busy = false;
          _googleBusy = false;
          _error = result.message ?? defaultUserError;
        });
    }
  }

  Future<void> _cancelGoogle() async {
    await ref.read(googleAuthServiceProvider).cancel();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _googleBusy = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    // Sign-in is the one pre-auth surface the web always renders light: the
    // warm white login page, independent of the device's dark mode. The desk
    // shells keep following the app Appearance setting once signed in.
    return Theme(
      data: ThemeData(
        useMaterial3: true,
        fontFamily: 'Inter',
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFF59E0B),
          brightness: Brightness.light,
        ),
      ),
      child: AuthFlowScaffold(
        centerContent: true,
        backgroundColors: const [
          Color(0xFFFDFCFB),
          Color(0xFFFFFBF3),
        ],
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide = constraints.maxWidth >= 760;
            if (!wide) {
              return Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 380),
                  child: _formCard(context, showLogo: true, showSchool: true),
                ),
              );
            }
            return Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(flex: 5, child: _brandPanel(context)),
                const SizedBox(width: 44),
                Container(
                  width: 1,
                  height: 236,
                  color: Theme.of(context).colorScheme.outline,
                ),
                const SizedBox(width: 44),
                Expanded(
                  flex: 4,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 360),
                    child: _formCard(
                      context,
                      showLogo: false,
                      showSchool: false,
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _formCard(
    BuildContext context, {
    required bool showLogo,
    required bool showSchool,
  }) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    const accent = Color(0xFFF59E0B);
    const accentDeep = Color(0xFFB45309);
    const accentSoft = Color(0xFFFFFBEB);
    const accentLine = Color(0xFFFDE68A);
    const accentInk = Color(0xFF422006);

    InputDecoration fieldDecoration(String hint) => InputDecoration(
      hintText: hint,
      isDense: true,
      filled: true,
      fillColor: colors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: colors.outline),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: colors.outline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: accent, width: 1.5),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: colors.error),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: BorderSide(color: colors.error, width: 1.5),
      ),
    );

    return AutofillGroup(
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (showLogo) ...[
              Row(
                children: [
                  const ZLogo(size: 30, radius: 8),
                  const SizedBox(width: 9),
                  Text(
                    'Zentra',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.2,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
            ],
            Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border.all(color: colors.outline),
                borderRadius: BorderRadius.circular(14),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(
                      alpha: theme.brightness == Brightness.dark ? 0.28 : 0.05,
                    ),
                    blurRadius: 26,
                    offset: const Offset(0, 12),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Thin amber rail on the card's top edge — the one accent.
                  Container(
                    height: 2,
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        colors: [accentLine, accent, accentLine],
                        stops: [0, 0.45, 1],
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 22, 22, 20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 34,
                              height: 34,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: accentSoft,
                                border: Border.all(color: accentLine),
                                borderRadius: BorderRadius.circular(9),
                              ),
                              child: const Icon(
                                LucideIcons.lock,
                                size: 17,
                                color: accentDeep,
                              ),
                            ),
                            const SizedBox(width: 11),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    'Sign in',
                                    style: TextStyle(
                                      fontSize: 20.8,
                                      height: 1.15,
                                      fontWeight: FontWeight.w600,
                                      letterSpacing: -0.5,
                                      color: colors.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    'Use the school email and password issued to you.',
                                    style: TextStyle(
                                      fontSize: 13,
                                      height: 1.5,
                                      color: colors.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 22),
                        const _FieldLabel(text: 'School email'),
                        const SizedBox(height: 6),
                        TextFormField(
                          key: const Key('login-email'),
                          controller: _email,
                          enabled: !_working,
                          decoration: fieldDecoration('name@msat.edu'),
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          autofillHints: const [AutofillHints.username],
                          autocorrect: false,
                          onFieldSubmitted: (_) =>
                              _passwordFocus.requestFocus(),
                          validator: (value) {
                            final email = value?.trim() ?? '';
                            if (email.isEmpty) {
                              return 'Enter your school email.';
                            }
                            if (!RegExp(
                              r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                            ).hasMatch(email)) {
                              return 'Enter a valid email address.';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: 14),
                        const _FieldLabel(text: 'Password'),
                        const SizedBox(height: 6),
                        TextFormField(
                          key: const Key('login-password'),
                          controller: _pass,
                          focusNode: _passwordFocus,
                          enabled: !_working,
                          decoration: fieldDecoration('••••••••').copyWith(
                            suffixIcon: IconButton(
                              tooltip: _showPassword
                                  ? 'Hide password'
                                  : 'Show password',
                              onPressed: () => setState(
                                () => _showPassword = !_showPassword,
                              ),
                              icon: Icon(
                                _showPassword
                                    ? LucideIcons.eyeOff
                                    : LucideIcons.eye,
                                size: 17,
                              ),
                              style: IconButton.styleFrom(
                                minimumSize: const Size(30, 30),
                                padding: EdgeInsets.zero,
                                tapTargetSize:
                                    MaterialTapTargetSize.shrinkWrap,
                                foregroundColor: colors.onSurfaceVariant,
                              ),
                            ),
                          ),
                          obscureText: !_showPassword,
                          autocorrect: false,
                          enableSuggestions: false,
                          autofillHints: const [AutofillHints.password],
                          textInputAction: TextInputAction.done,
                          onFieldSubmitted: (_) => _submit(),
                          validator: (value) => value == null || value.isEmpty
                              ? 'Enter your password.'
                              : null,
                        ),
                        if (_notice != null) ...[
                          const SizedBox(height: 12),
                          Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: accentSoft,
                                border: Border.all(color: accentLine),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Icon(
                                    LucideIcons.info,
                                    size: 15,
                                    color: accentDeep,
                                  ),
                                  const SizedBox(width: 7),
                                  Expanded(
                                    child: Text(
                                      _notice!,
                                      style: const TextStyle(
                                        color: accentDeep,
                                        fontSize: 12,
                                        height: 1.45,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: colors.error.withValues(alpha: 0.09),
                                border: Border.all(
                                  color: colors.error.withValues(alpha: 0.3),
                                ),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Icon(
                                    LucideIcons.circleAlert,
                                    size: 15,
                                    color: colors.error,
                                  ),
                                  const SizedBox(width: 7),
                                  Expanded(
                                    child: Text(
                                      _error!,
                                      style: TextStyle(
                                        color: colors.error,
                                        fontSize: 12,
                                        height: 1.45,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                        const SizedBox(height: 18),
                        FilledButton(
                          onPressed: _working ? null : _submit,
                          style: FilledButton.styleFrom(
                            backgroundColor: accent,
                            foregroundColor: accentInk,
                            disabledBackgroundColor:
                                accent.withValues(alpha: 0.45),
                            disabledForegroundColor:
                                accentInk.withValues(alpha: 0.6),
                            minimumSize: const Size.fromHeight(46),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 11,
                            ),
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
                              if (_busy && !_googleBusy) ...[
                                const AuthSpinner(
                                  size: 15,
                                  color: accentInk,
                                ),
                                const SizedBox(width: 9),
                                const Text('Signing in'),
                              ] else ...[
                                const Text('Sign in'),
                                const SizedBox(width: 6),
                                const Icon(
                                  LucideIcons.arrowUpRight,
                                  size: 15,
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Expanded(
                              child: Divider(
                                color: colors.outline,
                                height: 1,
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                              ),
                              child: Text(
                                'OR',
                                style: TextStyle(
                                  fontSize: 10,
                                  color: colors.onSurfaceVariant,
                                  letterSpacing: 0.8,
                                ),
                              ),
                            ),
                            Expanded(
                              child: Divider(
                                color: colors.outline,
                                height: 1,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        GoogleAuthButton(
                          label: 'Continue with Google',
                          busy: _googleBusy,
                          onPressed: _working ? null : _googleSignIn,
                        ),
                        if (_googleBusy)
                          Center(
                            child: TextButton(
                              onPressed: _cancelGoogle,
                              child: const Text('Cancel Google sign-in'),
                            ),
                          ),
                        const SizedBox(height: 10),
                        Wrap(
                          alignment: WrapAlignment.center,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              'No account yet?',
                              style: TextStyle(
                                fontSize: 12,
                                color: colors.onSurfaceVariant,
                              ),
                            ),
                            TextButton(
                              onPressed: _working
                                  ? null
                                  : () => context.push('/register'),
                              style: TextButton.styleFrom(
                                minimumSize: const Size(0, 32),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                ),
                                foregroundColor: accentDeep,
                                textStyle: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                              child: const Text('Sign up'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Forgot your password? Ask the school ICT office to reset it for you.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 12,
                height: 1.5,
              ),
            ),
            if (showSchool) ...[
              const SizedBox(height: 12),
              Text(
                'Mati School of Arts and Trades',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: colors.onSurfaceVariant,
                  fontSize: 11,
                ),
              ),
            ],
          ],
        ),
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
            'Your school workspace',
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
            'Sign in to open the classes, records, and updates linked to your account.',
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
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Theme.of(context).textTheme.labelLarge?.copyWith(
      fontSize: 12,
      fontWeight: FontWeight.w600,
    ),
  );
}
