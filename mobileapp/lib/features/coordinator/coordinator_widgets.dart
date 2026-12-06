import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../design/overview_theme.dart';
import '../../design/status_palette.dart';
import '../../core/connectivity.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import 'coordinator_models.dart';

/// Web `admCaseStatusVariant` tone for a derived case status key.
StatusTone admCaseStatusTone(String key) => switch (key) {
  'cancelled' => StatusTone.red,
  'resolved_case' => StatusTone.green,
  'need_review' || 'for_certification' => StatusTone.amber,
  'ready_to_endorse' || 'endorsed' => StatusTone.blue,
  'needs_revision' => StatusTone.red,
  'parent_meeting' || 'home_visit' => StatusTone.violet,
  'monitoring' || 'completed' => StatusTone.green,
  _ => StatusTone.neutral,
};

Future<T?> admPush<T>(BuildContext context, Widget page) {
  final theme = Theme.of(context);
  return Navigator.of(context).push<T>(
    MaterialPageRoute(
      builder: (_) => Theme(data: theme, child: page),
    ),
  );
}

String admDate(String value) {
  final date = DateTime.tryParse(value);
  if (date == null) return value.isEmpty ? '—' : value;
  return value.length <= 10
      ? DateFormat.yMMMd().format(date)
      : '${DateFormat('MMM d, y · h:mm a').format(admSchoolTime(date))} PHT';
}

/// Stadium status capsule for the ADM case identity rows: same shape, fill and
/// hairline edge as [ZScopePill]'s grade capsule, tinted by the case status.
/// The shared status chips stay rectangular — never restyle them globally.
class AdmStatusCapsule extends StatelessWidget {
  const AdmStatusCapsule({
    super.key,
    required this.text,
    required this.tone,
    this.label,
  });

  final String text;
  final StatusTone tone;

  /// Long-press tooltip (e.g. "Stage: Enrollment monitoring").
  final String? label;

  @override
  Widget build(BuildContext context) {
    final colors = statusColors(tone, Theme.of(context));
    final pill = Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: colors.background,
        border: Border.all(color: colors.foreground.withValues(alpha: 0.28)),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: colors.foreground,
        ),
      ),
    );
    if (label == null) return pill;
    return Tooltip(
      message: label!,
      triggerMode: TooltipTriggerMode.longPress,
      child: pill,
    );
  }
}

mixin CoordinatorRefresh<T extends ConsumerStatefulWidget>
    on ConsumerState<T>, WidgetsBindingObserver {
  Timer? _poll;
  Future<void>? _refreshFlight;
  Future<void> reload();
  bool get visible =>
      mounted &&
      (WidgetsBinding.instance.lifecycleState == null ||
          WidgetsBinding.instance.lifecycleState ==
              AppLifecycleState.resumed) &&
      ModalRoute.of(context)?.isCurrent == true &&
      TickerMode.valuesOf(context).enabled;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(const Duration(seconds: 20), (_) {
      _backgroundRefresh();
    });
  }

  /// A background poll is skipped while the shell's offline notice already
  /// knows the device has no connection: the cached payload is on screen, and
  /// a cache-miss filter would otherwise replace it with an error every 20
  /// seconds. Pull-to-refresh and the retry button still call [refresh]
  /// directly, and an unknown state keeps polling.
  void _backgroundRefresh() {
    if (!visible) return;
    if (ConnectivityStatus.online == false) return;
    unawaited(refresh());
  }

  Future<void> refresh() => _refreshFlight ??= reload()
      .catchError((Object _) {})
      .whenComplete(() => _refreshFlight = null);

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _backgroundRefresh();
  }

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }
}

class AdmBody extends StatelessWidget {
  const AdmBody({super.key, required this.children, this.onRefresh});
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  @override
  Widget build(BuildContext context) {
    final body = LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: 820,
              minHeight: (constraints.maxHeight - 32).clamp(0, double.infinity),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final child in children)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: child,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
    return onRefresh == null
        ? body
        : RefreshIndicator(onRefresh: onRefresh!, child: body);
  }
}

class AdmSection extends StatelessWidget {
  const AdmSection(this.title, {super.key, required this.children});
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 12),
          for (final child in children)
            Padding(padding: const EdgeInsets.only(bottom: 8), child: child),
        ],
      ),
    ),
  );
}

class AdmValue extends StatelessWidget {
  const AdmValue(this.label, this.value, {super.key});
  final String label, value;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: Theme.of(context).textTheme.labelSmall),
      SelectableText(value.isEmpty ? '—' : value),
    ],
  );
}

class AdmAsync<T> extends StatelessWidget {
  const AdmAsync({
    super.key,
    required this.value,
    required this.builder,
    required this.retry,
    this.fill = false,
    this.loading,
  });
  final AsyncValue<T> value;
  final Widget Function(T) builder;
  final VoidCallback retry;

  /// The builder fills its parent (a PDF viewer, a `Positioned.fill` stack).
  /// Such content cannot be wrapped in a Column without losing its height, so
  /// it is always returned directly — even when the last refresh failed, the
  /// saved bytes stay on screen without a note.
  final bool fill;

  /// Replaces the section skeleton while the first payload is loading. Used by
  /// slow server-rendered documents, which need a labelled wait.
  final Widget? loading;

  @override
  Widget build(BuildContext context) {
    // A failed background refresh must never blank a desk that already has a
    // payload (offline, or a dropped poll). Riverpod keeps the previous value
    // next to the error, so render it and say it is saved data.
    final previous = value.valueOrNull;
    if (previous != null) {
      if (!value.hasError || fill) return builder(previous);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          const AdmSavedDataNote(),
          builder(previous),
        ],
      );
    }
    return value.when(
      skipLoadingOnRefresh: true,
      data: builder,
      loading: () => loading ?? const ScreenSkeleton(section: true),
      error: (e, _) => ErrorView(
        // Nothing has ever been saved for this screen: the offline fallback is
        // empty, so say that instead of a generic failure.
        message: isOfflineError(e) ? offlineUnsavedMessage : e,
        onRetry: retry,
      ),
    );
  }
}

/// Wait state for a server-rendered document. GCForm-03 runs a LibreOffice
/// conversion on the API (~3-6s), so a bare skeleton looks like a dead page.
class AdmPreparingDocument extends StatelessWidget {
  const AdmPreparingDocument({super.key, this.title = 'Preparing the form…'});

  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final ink = dark ? theme.colorScheme.onSurface : const Color(0xFF192034);
    final muted = dark
        ? theme.colorScheme.onSurfaceVariant
        : const Color(0xFF71809B);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(strokeWidth: 2.5),
            ),
            const SizedBox(height: 14),
            Semantics(
              liveRegion: true,
              child: Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: ink,
                ),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'The school server renders this PDF — it can take a few seconds.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, height: 1.45, color: muted),
            ),
          ],
        ),
      ),
    );
  }
}

/// Inline marker above a desk that is showing its saved payload because the
/// last read could not reach the server.
class AdmSavedDataNote extends StatelessWidget {
  const AdmSavedDataNote({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final ink = dark
        ? theme.colorScheme.onSurfaceVariant
        : const Color(0xFF71809B);
    final surface = dark ? theme.colorScheme.surface : Colors.white;
    final border = dark ? theme.colorScheme.outline : const Color(0xFFDFE7F5);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        liveRegion: true,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: surface,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off_outlined, size: 13, color: ink),
              const SizedBox(width: 6),
              Text(
                'Saved data · couldn’t refresh',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: ink,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class AdmPager extends StatelessWidget {
  const AdmPager({
    super.key,
    required this.page,
    required this.pages,
    required this.total,
    required this.onPage,
  });
  final int page, pages, total;
  final ValueChanged<int> onPage;
  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.center,
    crossAxisAlignment: WrapCrossAlignment.center,
    spacing: 8,
    runSpacing: 8,
    children: [
      IconButton(
        tooltip: 'Previous page',
        onPressed: page > 1 ? () => onPage(page - 1) : null,
        icon: const Icon(Icons.chevron_left),
      ),
      Text('Page $page of $pages · $total records'),
      IconButton(
        tooltip: 'Next page',
        onPressed: page < pages ? () => onPage(page + 1) : null,
        icon: const Icon(Icons.chevron_right),
      ),
    ],
  );
}

void admClose(BuildContext context, String fallback) {
  if (context.canPop()) {
    context.pop();
  } else {
    context.go(fallback);
  }
}

Future<bool> admConfirm(
  BuildContext context,
  String title,
  String message,
) async {
  final theme = overviewScreenTheme(Theme.of(context));
  const blue = Color(0xFF2563EB);
  return await showDialog<bool>(
        context: context,
        builder: (ctx) => Theme(
          data: theme,
          child: Dialog(
            backgroundColor: Colors.transparent,
            elevation: 0,
            insetPadding: const EdgeInsets.symmetric(
              horizontal: 28,
              vertical: 24,
            ),
            child: Container(
              constraints: const BoxConstraints(maxWidth: 420),
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
              decoration: BoxDecoration(
                color: theme.colorScheme.surface,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: theme.colorScheme.outlineVariant),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(
                      alpha: theme.brightness == Brightness.dark ? 0.4 : 0.12,
                    ),
                    blurRadius: 28,
                    offset: const Offset(0, 12),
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
                        width: 40,
                        height: 40,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: blue.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(
                          LucideIcons.triangleAlert,
                          size: 19,
                          color: blue,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          title,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    message,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.5,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx, false),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(44),
                            foregroundColor: theme.colorScheme.onSurface,
                            side: BorderSide(
                              color: theme.colorScheme.outlineVariant,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: const Text('Cancel'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed: () => Navigator.pop(ctx, true),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(44),
                            backgroundColor: blue,
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: const Text('Confirm'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ) ??
      false;
}

Future<void> admOpenUrl(BuildContext context, String value) async {
  final uri = Uri.tryParse(value);
  try {
    if (uri == null ||
        !['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        !await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      throw StateError('Unavailable document');
    }
  } catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This document could not be opened.')),
      );
    }
  }
}

void admError(BuildContext context, Object error) =>
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(userMessage(error))));
