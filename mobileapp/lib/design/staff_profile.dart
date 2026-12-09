// Shared full-screen account panel for every staff workspace.
//
// The teacher/adviser shell and the ADM coordinator shell both push this same
// screen, so the profile header, preferences and about card stay
// pixel-identical across desks. Each desk supplies its own profile source
// through [StaffProfileData]; the presentation is shared.
//
// Presentation follows the shared Settings shell (settings_theme.dart): the
// same record header, hairline border, section labels and card stack, so the
// profile reads as one more teacher desk screen instead of a one-off.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/notifications.dart';
import '../core/session.dart';
import '../shared/widgets.dart';
import 'brand.dart';
import 'settings_theme.dart';
import 'theme_mode.dart' show themeSettingsProvider;
import 'theme_picker.dart';

/// Bump alongside `pubspec.yaml` so the About card reports the shipped build.
const _appVersion = '1.1.0';
const _schoolName = 'Mati School of Arts and Trades';

/// Desk-specific data the shared profile panel renders.
class StaffProfileData {
  const StaffProfileData({
    required this.name,
    required this.photoUrl,
    required this.roleLabel,
    required this.inbox,
    required this.onSeeAll,
    this.settingsPath,
    this.qrPath,
    required this.notificationTitle,
    required this.notificationTarget,
    required this.emptySubtitle,
  });

  final String name;
  final String? photoUrl;
  final String roleLabel;
  final AsyncValue<List<ZNotification>> inbox;
  final void Function(BuildContext context) onSeeAll;

  /// Null for desks without a settings screen (learner portals).
  final String? settingsPath;

  /// Learner portals only: the dedicated attendance QR screen.
  final String? qrPath;
  final String Function(ZNotification notification) notificationTitle;
  final String? Function(ZNotification notification) notificationTarget;
  final String emptySubtitle;
}

/// Full-screen account panel: banner, quick actions, about and logout.
/// Close sits top-left like the other record screens.
class StaffProfileScreen extends ConsumerWidget {
  const StaffProfileScreen({super.key, required this.data, this.title = 'Profile'});

  final StaffProfileData data;
  final String title;

  static String _modeLabel(ThemeMode mode) => switch (mode) {
    ThemeMode.light => 'Light',
    ThemeMode.dark => 'Dark',
    ThemeMode.system => 'System',
  };

  void _openAppearance(BuildContext context) {
    final theme = settingsScreenTheme(Theme.of(context));
    final colors = theme.colorScheme;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: colors.surface,
      barrierColor: Colors.black.withValues(alpha: 0.45),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Theme(
        data: theme,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 12, 0),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Appearance',
                      style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        letterSpacing: -0.2,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close appearance',
                    onPressed: () => Navigator.pop(ctx),
                    style: IconButton.styleFrom(
                      side: BorderSide(color: colors.outline),
                      minimumSize: const Size(42, 42),
                      shape: const CircleBorder(),
                    ),
                    icon: const Icon(LucideIcons.x, size: 20),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Divider(height: 1, color: colors.outlineVariant),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Choose how the app appears on your device',
                      style: Theme.of(ctx).textTheme.bodySmall?.copyWith(
                        color: colors.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 18),
                    WorkspaceThemePicker(onApplied: () => Navigator.pop(ctx)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openSettings(BuildContext context) {
    final path = data.settingsPath;
    if (path == null) return;
    final router = GoRouter.maybeOf(context);
    Navigator.of(context).pop();
    router?.go(path);
  }

  void _openQr(BuildContext context) {
    final path = data.qrPath;
    if (path == null) return;
    final router = GoRouter.maybeOf(context);
    Navigator.of(context).pop();
    router?.push(path);
  }

  Future<void> _logout(BuildContext context, WidgetRef ref) async {
    final router = GoRouter.maybeOf(context);
    final navigator = Navigator.of(context);
    await ref.read(authProvider.notifier).logout();
    if (!navigator.mounted) return;
    navigator.pop();
    router?.go('/login');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = settingsScreenTheme(Theme.of(context));
    final colors = theme.colorScheme;
    final mode = ref.watch(themeSettingsProvider).mode;
    final term = ref.watch(termProvider);
    final year = (term?.schoolYearName ?? '').trim();
    final termLabel = term == null
        ? '—'
        : (year.isEmpty ? 'Term ${term.termNumber}' : '$year | Term ${term.termNumber}');

    return Theme(
      data: theme,
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: false,
          centerTitle: true,
          backgroundColor: theme.scaffoldBackgroundColor,
          foregroundColor: colors.onSurface,
          surfaceTintColor: Colors.transparent,
          scrolledUnderElevation: 0,
          toolbarHeight: 72,
          shape: Border(bottom: BorderSide(color: colors.outline)),
          leadingWidth: 64,
          leading: ZBackButton(
            key: const ValueKey('profile-close'),
            icon: const Icon(LucideIcons.x, size: 20),
            tooltip: 'Close',
            padding: EdgeInsets.zero,
            onPressed: () => Navigator.of(context).pop(),
          ),
          title: Text(
            title,
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
          children: [
            _banner(context, termLabel),
            const SizedBox(height: 22),
            if (data.qrPath != null) ...[
              ZCard(
                padding: EdgeInsets.zero,
                onTap: () => _openQr(context),
                child: ListTile(
                  key: const ValueKey('profile-qr'),
                  leading: const _RowIcon(icon: LucideIcons.qrCode),
                  title: const Text(
                    'My QR Code',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  trailing: const Icon(LucideIcons.chevronRight, size: 18),
                ),
              ),
              const SizedBox(height: 22),
            ],
            const _SectionLabel(
              icon: LucideIcons.slidersHorizontal,
              label: 'Preferences',
            ),
            const SizedBox(height: 8),
            ZCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  ListTile(
                    onTap: () => _openAppearance(context),
                    leading: const _RowIcon(icon: LucideIcons.sun),
                    title: const Text(
                      'Appearance',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _modeLabel(mode),
                          style: TextStyle(
                            fontSize: 12,
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(width: 6),
                        const Icon(LucideIcons.chevronRight, size: 18),
                      ],
                    ),
                  ),
                  if (data.settingsPath != null) ...[
                    const Divider(height: 1, indent: 12, endIndent: 12),
                    ListTile(
                      onTap: () => _openSettings(context),
                      leading: const _RowIcon(icon: LucideIcons.settings),
                      title: const Text(
                        'Settings',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      trailing: const Icon(LucideIcons.chevronRight, size: 18),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 22),
            const _SectionLabel(icon: LucideIcons.info, label: 'About'),
            const SizedBox(height: 8),
            ZCard(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Zentra',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -0.2,
                                color: colors.onSurface,
                              ),
                            ),
                            const SizedBox(height: 1),
                            Text(
                              'Student Information & Management System',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colors.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'The digital desk for grades, attendance, anecdotal records, '
                    'referrals and learner support — built for Mati School of '
                    'Arts and Trades.',
                    style: theme.textTheme.bodySmall?.copyWith(
                      height: 1.45,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Divider(height: 1, color: colors.outlineVariant),
                  _InfoRow(
                    icon: LucideIcons.building2,
                    label: 'School',
                    value: _schoolName,
                  ),
                  _InfoRow(
                    icon: LucideIcons.calendarRange,
                    label: 'School year',
                    value: termLabel,
                  ),
                  _InfoRow(
                    icon: LucideIcons.info,
                    label: 'Version',
                    value: _appVersion,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 22),
            ZCard(
              padding: EdgeInsets.zero,
              child: ListTile(
                key: const ValueKey('profile-logout'),
                onTap: () => _logout(context, ref),
                leading: _RowIcon(icon: LucideIcons.logOut, tint: colors.error),
                title: Text(
                  'Logout',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: colors.error,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 20),
            Center(
              child: Text(
                '© 2026 $_schoolName',
                style: theme.textTheme.bodySmall?.copyWith(
                  fontSize: 11,
                  color: colors.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Identity banner — a gradient hero with the learner-desk avatar, name,
  /// role and active term, so the profile opens with a real header instead of
  /// a plain list row.
  Widget _banner(BuildContext context, String termLabel) {
    const base = Color(0xFFF59E0B);
    const deep = Color(0xFFB45309);
    const ink = Color(0xFF422006);
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [base, deep],
        ),
        boxShadow: [
          BoxShadow(
            color: base.withValues(alpha: 0.30),
            blurRadius: 22,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned(
            right: -46,
            top: -60,
            child: _blob(160, 0.16),
          ),
          Positioned(
            right: 48,
            bottom: -70,
            child: _blob(130, 0.10),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 22, 18, 22),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: Colors.white.withValues(alpha: 0.55),
                  ),
                  child: TeacherAvatar(photoUrl: data.photoUrl, radius: 32),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        data.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 21,
                          height: 1.15,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.3,
                          color: ink,
                        ),
                      ),
                      const SizedBox(height: 7),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.55),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              data.roleLabel,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: ink,
                              ),
                            ),
                          ),
                          if (termLabel != '—')
                            Text(
                              termLabel,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: ink.withValues(alpha: 0.78),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _blob(double size, double alpha) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: Colors.white.withValues(alpha: alpha),
    ),
  );
}

/// Small leading tile that keeps every row's icon on the same 20px mark inside
/// the same soft rounded square, matching the Settings sections.
class _RowIcon extends StatelessWidget {
  final IconData icon;
  final Color? tint;
  const _RowIcon({required this.icon, this.tint});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = tint ?? theme.colorScheme.onSurfaceVariant;
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Icon(icon, size: 17, color: color),
    );
  }
}

/// Uppercase section caption, aligned with the Settings shell's rhythm.
class _SectionLabel extends StatelessWidget {
  final IconData icon;
  final String label;
  final Widget? trailing;
  const _SectionLabel({
    required this.icon,
    required this.label,
    // Kept even though no caller passes it: removing a field between hot
    // reloads is rejected by Flutter, so this must stay for reload stability.
    // ignore: unused_element_parameter
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(left: 2),
      child: Row(
        children: [
          Icon(icon, size: 15, color: theme.colorScheme.onSurfaceVariant),
          const SizedBox(width: 7),
          Expanded(
            child: Text(
              label.toUpperCase(),
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.9,
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

/// A read-only "label — value" line inside the About card.
class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  const _InfoRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 16, color: colors.onSurfaceVariant),
          const SizedBox(width: 10),
          Text(
            label,
            style: TextStyle(fontSize: 13, color: colors.onSurfaceVariant),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
