// Zentra mobile — the full-screen offline gate.
//
// When the phone cannot reach the API (or reaches it too slowly to be usable)
// this covers the whole app — headers included — with a status message and the
// two things a teacher can still do from the local cache: Grades and
// Attendance. Every read those screens need is disk-cached
// (`core/cache/cache_policy.dart`) and every write they make queues in the
// outbox (`core/sync_outbox.dart`), which `AutoSync` drains on reconnect.
//
// "Continue without internet" dismisses it for this offline stretch; the
// shell's 48px bottom bar (in place of the tab bar) keeps the state visible and
// taps back to this screen. It re-arms as soon as the connection is back, so a
// later outage shows again.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../core/config.dart';
import '../core/network_status.dart';
import '../core/session.dart';
import '../features/app_router.dart';
import '../features/offline/offline_grades_page.dart';
import '../features/teacher/classes_data.dart';

const _amber = Color(0xFFF59E0B);

class OfflineGate extends ConsumerStatefulWidget {
  const OfflineGate({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<OfflineGate> createState() => _OfflineGateState();
}

class _OfflineGateState extends ConsumerState<OfflineGate> {
  /// The offline Grades desk is drawn inside the gate. It is deliberately not
  /// a GoRouter path (the gate lives above the router, so a path added there
  /// only resolves after a full restart) and not an imperative navigator push
  /// either (that depends on the router's navigator key being mounted, and a
  /// null lookup made the tap look dead). It gets its own [Overlay] so the
  /// AppBar's tooltip/back affordances can find one — without it, Flutter
  /// throws "No Overlay widget found".
  ///
  /// Nullable: a hot-reloaded instance from before this field existed would
  /// otherwise read null as a non-nullable bool.
  bool? _gradesOpen;

  void _dismiss() {
    ref.read(offlineDeskDismissedProvider.notifier).state = true;
  }

  void _open(String path) {
    _dismiss();
    setState(() => _gradesOpen = false);
    // Push, not go: the pushed screen's back arrow returns to the screen the
    // teacher was on when the connection dropped.
    ref.read(routerProvider).push(path);
  }

  void _openClass(TeachingClass entry) {
    final section = entry.section.trim();
    final title = '${entry.subject} · ${section.isEmpty ? 'Class' : section}';
    _dismiss();
    setState(() => _gradesOpen = false);
    ref
        .read(routerProvider)
        .push(
          '/workspace/classes/${Uri.encodeComponent(entry.id)}'
          '?title=${Uri.encodeComponent(title)}',
        );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    // Only the teacher desks own a gradebook and an attendance sheet; other
    // roles keep the compact pill instead of this gate. A staff session whose
    // role claim is not hydrated yet still counts (the portal is already
    // known), otherwise a cold offline launch could hide this screen.
    final teacher =
        auth.loggedIn &&
        auth.portal == 'staff' &&
        auth.role != 'adm_coordinator';
    if (!teacher) return widget.child;

    // Watched even while the Grades desk is open, so the provider keeps
    // probing and can re-arm the gate when the connection returns.
    final status = ref.watch(networkStatusProvider);
    // Shared with the in-app bottom bar, which clears it to reopen this screen.
    final dismissed = ref.watch(offlineDeskDismissedProvider);

    ref.listen<NetworkStatus>(networkStatusProvider, (previous, next) {
      if (!mounted) return;
      // A fresh online state re-arms the gate, so a later outage shows again.
      if (next == NetworkStatus.online && previous != NetworkStatus.online) {
        ref.read(offlineDeskDismissedProvider.notifier).state = false;
        setState(() => _gradesOpen = false);
      }
      // The blocker has no text field; drop the keyboard so it cannot cover
      // the Grades/Attendance actions.
      if (next != NetworkStatus.online && previous == NetworkStatus.online) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          FocusManager.instance.primaryFocus?.unfocus();
        });
      }
    });

    if (_gradesOpen == true) {
      // Kept above the still-mounted desk so coming back does not rebuild the
      // screen the teacher was on. The Overlay supplies what the page's AppBar
      // needs; the gate itself sits above the router's Overlay.
      return Stack(
        children: [
          widget.child,
          Positioned.fill(
            child: Overlay(
              initialEntries: [
                OverlayEntry(
                  builder: (_) => OfflineGradesPage(
                    onOpenClass: _openClass,
                    onOpenLive: () => _open('/workspace/classes'),
                  ),
                ),
              ],
            ),
          ),
        ],
      );
    }

    if (status == NetworkStatus.online || dismissed) return widget.child;

    return Stack(
      children: [
        widget.child,
        Positioned.fill(child: _buildBlocker(context, status)),
      ],
    );
  }

  Widget _buildBlocker(BuildContext context, NetworkStatus status) {
    final box = Hive.isBoxOpen(AppConfig.outboxBox)
        ? Hive.box(AppConfig.outboxBox)
        : null;
    if (box == null) return _sheet(context, status, 0);
    return ValueListenableBuilder(
      valueListenable: box.listenable(),
      builder: (context, _, _) => _sheet(context, status, box.length),
    );
  }

  Widget _sheet(BuildContext context, NetworkStatus status, int pending) {
    final theme = Theme.of(context);
    final offline = status == NetworkStatus.offline;
    final icon = offline
        ? Icons.wifi_off_rounded
        : Icons.signal_cellular_alt_rounded;
    final title = offline
        ? 'No internet connection'
        : 'Slow internet connection';
    final copy = offline
        ? 'You can still check grades and take attendance. Everything you have '
              'opened before is saved on this phone, and anything new is sent '
              'once you are back online.'
        : 'Your internet is very slow right now. Saved grades and attendance '
              'open straight away, and anything new is sent once the '
              'connection gets better.';

    return Material(
      color: theme.colorScheme.surface,
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(
                        color: _amber.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(
                          color: _amber.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Icon(icon, size: 30, color: _amber),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    title,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: theme.colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    copy,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.5,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.surfaceContainerLow,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: theme.colorScheme.outlineVariant,
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          pending > 0
                              ? Icons.cloud_upload_outlined
                              : Icons.cloud_done_outlined,
                          size: 18,
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            pending > 0
                                ? '$pending change${pending == 1 ? '' : 's'} '
                                      'not sent yet'
                                : 'Everything is up to date',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: theme.colorScheme.onSurface,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  _action(
                    icon: Icons.school_outlined,
                    label: 'Grades',
                    hint: 'Open a saved class to add assessments and scores',
                    onTap: () => setState(() => _gradesOpen = true),
                  ),
                  const SizedBox(height: 10),
                  _action(
                    icon: Icons.fact_check_outlined,
                    label: 'Attendance',
                    hint: 'Take attendance now — it is sent later',
                    onTap: () => _open('/workspace/attendance'),
                  ),
                  const SizedBox(height: 18),
                  TextButton(
                    onPressed: _dismiss,
                    child: const Text('Continue without internet'),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    offline
                        ? 'Zentra will tell you when you are back online.'
                        : 'Pages may take a moment to load.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: theme.colorScheme.onSurfaceVariant,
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

  Widget _action({
    required IconData icon,
    required String label,
    required String hint,
    required VoidCallback onTap,
  }) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surfaceContainerLow,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: _amber.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 18, color: _amber),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: theme.colorScheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      hint,
                      style: TextStyle(
                        fontSize: 11.5,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(Icons.chevron_right_rounded, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}
