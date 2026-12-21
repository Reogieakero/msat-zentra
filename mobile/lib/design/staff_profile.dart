// Shared full-screen account panel for every workspace.
//
// The teacher/adviser, ADM coordinator and learner/guardian shells all push
// this screen. Structure, notification previews, preferences and logout are
// shared; every desk opts into the brand wash through
// [StaffProfileScreen.branded]. Each desk supplies its own profile and inbox
// sources via [StaffProfileData].

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/notifications.dart';
import '../core/session.dart';
import '../shared/user_messages.dart';
import '../shared/widgets.dart';
import 'brand.dart';
import 'desk_backdrop.dart';
import 'desk_theme.dart';
import 'theme_mode.dart' show themeSettingsProvider;
import 'theme_picker.dart';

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

/// Full-screen account panel (Drive-style): Profile header, notifications with
/// See all, appearance, settings and logout. Close sits top-right.
class StaffProfileScreen extends ConsumerWidget {
  const StaffProfileScreen({
    super.key,
    required this.data,
    this.title = 'Profile',
    this.branded = false,
  });

  final StaffProfileData data;
  final String title;

  /// Renders the same brand wash as the workspace header and drawer.
  final bool branded;

  static String _modeLabel(ThemeMode mode) => switch (mode) {
    ThemeMode.light => 'Light',
    ThemeMode.dark => 'Dark',
    ThemeMode.system => 'System',
  };

  void _openAppearance(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final sheet = dark ? const Color(0xFF121110) : const Color(0xFFF2F0E7);
    final ink = dark ? const Color(0xFFF3F7F5) : const Color(0xFF181B19);
    final chip = dark ? const Color(0xFF22201D) : const Color(0xFFE3E4DF);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: sheet,
      barrierColor: Colors.black.withValues(alpha: 0.68),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(30)),
      ),
      builder: (ctx) => SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Appearance',
                      style: TextStyle(
                        fontSize: 25,
                        fontWeight: FontWeight.w700,
                        color: ink,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close appearance',
                    onPressed: () => Navigator.pop(ctx),
                    style: IconButton.styleFrom(backgroundColor: chip),
                    icon: Icon(LucideIcons.x, color: ink, size: 20),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                'Choose how the app appears on your device',
                style: TextStyle(fontSize: 14, color: ink),
              ),
              const SizedBox(height: 22),
              WorkspaceThemePicker(onApplied: () => Navigator.pop(ctx)),
            ],
          ),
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

  Future<void> _confirmLogout(
    BuildContext context,
    WidgetRef ref,
    ThemeData panelTheme,
  ) async {
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: false,
      backgroundColor: Colors.transparent,
      elevation: 0,
      builder: (ctx) => Theme(
        data: panelTheme,
        child: const _LogoutConfirmSheet(),
      ),
    );
    if (confirmed != true || !context.mounted) return;
    await _logout(context, ref);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final inbox = data.inbox;
    final mode = ref.watch(themeSettingsProvider).mode;

    final panelInk = dark ? const Color(0xFFF3F7F5) : const Color(0xFF181B19);
    final panelMuted = dark ? const Color(0xFF99AAA3) : const Color(0xFF707572);
    final panelCanvas = dark
        ? const Color(0xFF050807)
        : const Color(0xFFFAFAF9);
    final panelSurface = dark ? const Color(0xFF0B1411) : Colors.white;
    final panelSoft = dark ? const Color(0xFF101D18) : const Color(0xFFF0F1EF);
    final panelBorder = dark
        ? const Color(0xFF2A3530)
        : const Color(0xFFDDE0DD);
    final panelTheme = theme.copyWith(
      brightness: dark ? Brightness.dark : Brightness.light,
      scaffoldBackgroundColor: panelCanvas,
      colorScheme: dark
          ? ColorScheme.dark(
              primary: const Color(0xFF7EB2FF),
              onPrimary: const Color(0xFF06101F),
              surface: panelSurface,
              onSurface: panelInk,
              onSurfaceVariant: panelMuted,
              surfaceContainerLow: panelSoft,
              outline: panelBorder,
              outlineVariant: panelBorder,
              error: const Color(0xFFFF6467),
            )
          : ColorScheme.light(
              primary: const Color(0xFF2563EB),
              surface: panelSurface,
              onSurface: panelInk,
              onSurfaceVariant: panelMuted,
              surfaceContainerLow: panelSoft,
              outline: panelBorder,
              outlineVariant: panelBorder,
              error: const Color(0xFFBE3545),
            ),
      textTheme: theme.textTheme.apply(
        bodyColor: panelInk,
        displayColor: panelInk,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: panelCanvas,
        foregroundColor: panelInk,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
      ),
      cardTheme: CardThemeData(
        color: panelSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: panelBorder),
        ),
      ),
      dividerTheme: DividerThemeData(
        color: panelBorder,
        space: 1,
        thickness: 1,
      ),
      listTileTheme: ListTileThemeData(
        minTileHeight: 48,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12),
        horizontalTitleGap: 12,
        minVerticalPadding: 8,
        textColor: panelInk,
        iconColor: panelInk,
        shape: const StadiumBorder(),
      ),
    );
    return Theme(
      data: panelTheme,
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: false,
          flexibleSpace: branded ? ZHeaderBackdrop(dark: dark) : null,
          title: Text(
            title,
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
          ),
          actionsPadding: const EdgeInsets.only(right: 12),
          actions: [
            IconButton(
              key: const ValueKey('profile-close'),
              tooltip: 'Close',
              style: IconButton.styleFrom(
                backgroundColor: branded
                    ? (dark ? const Color(0xFF0D1B24) : Colors.white)
                    : null,
                side: BorderSide(
                  color: branded
                      ? ZBrand.azure.withValues(alpha: dark ? 0.34 : 0.26)
                      : (dark ? panelBorder : const Color(0xFFE5E8F0)),
                ),
                minimumSize: const Size(42, 42),
                shape: const CircleBorder(),
              ),
              icon: const Icon(LucideIcons.x, size: 20),
              onPressed: () => Navigator.of(context).pop(),
            ),
          ],
          bottom: branded
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(1),
                  child: ZHeaderRule(dark: dark, outline: panelBorder),
                )
              : null,
        ),
        body: Stack(
          fit: StackFit.expand,
          children: [
            if (branded) const ZDeskBackdrop(child: SizedBox.expand()),
            LayoutBuilder(
              builder: (context, constraints) => SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: (constraints.maxHeight - 24).clamp(
                      0,
                      double.infinity,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (branded)
                        _ProfileIdentityHero(
                          key: const ValueKey('profile-identity'),
                          data: data,
                          dark: dark,
                          surface: panelSurface,
                          border: panelBorder,
                          ink: panelInk,
                        )
                      else
                        ZCard(
                          key: const ValueKey('profile-identity'),
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            children: [
                              TeacherAvatar(
                                photoUrl: data.photoUrl,
                                radius: 28,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      data.name,
                                      style: const TextStyle(
                                        fontSize: 19,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    Container(
                                      margin: const EdgeInsets.only(top: 4),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 7,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: dark
                                            ? const Color(0x292B7FFF)
                                            : const Color(0xFFDBEAFE),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        data.roleLabel,
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: dark
                                              ? const Color(0xFF8FB6F5)
                                              : const Color(0xFF2563EB),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      const SizedBox(height: 16),
                      if (data.qrPath != null) ...[
                        ZCard(
                          padding: EdgeInsets.zero,
                          child: ListTile(
                            key: const ValueKey('profile-qr'),
                            onTap: () => _openQr(context),
                            leading: const Icon(LucideIcons.qrCode, size: 20),
                            title: const Text(
                              'My QR Code',
                              style: TextStyle(fontSize: 14),
                            ),
                            trailing: const Icon(
                              LucideIcons.chevronRight,
                              size: 18,
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],
                      _ProfileSectionTitle(
                        icon: LucideIcons.bell,
                        label: 'Notifications',
                        branded: branded,
                        trailing: TextButton(
                          key: const ValueKey('profile-see-all'),
                          onPressed: () => data.onSeeAll(context),
                          child: const Text(
                            'See all',
                            style: TextStyle(fontSize: 13),
                          ),
                        ),
                      ),
                      const SizedBox(height: 4),
                      inbox.when(
                        loading: () => const SizedBox(
                          height: 160,
                          child: ZSkeletonList(count: 2),
                        ),
                        error: (e, _) => Padding(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          child: Text(
                            userMessage(e),
                            style: panelTheme.textTheme.bodySmall,
                          ),
                        ),
                        data: (items) {
                          if (items.isEmpty) {
                            return ZEmpty(
                              icon: LucideIcons.bell,
                              title: 'No notifications yet',
                              subtitle: data.emptySubtitle,
                              compact: true,
                            );
                          }
                          return Column(
                            children: [
                              for (final n in items.take(3))
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: _StaffProfileNotificationTile(
                                    notification: n,
                                    data: data,
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                      const SizedBox(height: 12),
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _ProfileSectionTitle(
                          icon: LucideIcons.slidersHorizontal,
                          label: 'Preferences',
                          branded: branded,
                        ),
                      ),
                      ZCard(
                        padding: EdgeInsets.zero,
                        child: Column(
                          children: [
                            ListTile(
                              onTap: () => _openAppearance(context),
                              leading: const Icon(LucideIcons.sun, size: 20),
                              title: const Text(
                                'Appearance',
                                style: TextStyle(fontSize: 14),
                              ),
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    _modeLabel(mode),
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: panelMuted,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  const Icon(
                                    LucideIcons.chevronRight,
                                    size: 18,
                                  ),
                                ],
                              ),
                            ),
                            const Divider(),
                            if (data.settingsPath != null) ...[
                              ListTile(
                                onTap: () => _openSettings(context),
                                leading: const Icon(
                                  LucideIcons.settings,
                                  size: 20,
                                ),
                                title: const Text(
                                  'Settings',
                                  style: TextStyle(fontSize: 14),
                                ),
                                trailing: const Icon(
                                  LucideIcons.chevronRight,
                                  size: 18,
                                ),
                              ),
                              const Divider(),
                            ],
                            ListTile(
                              key: const ValueKey('profile-logout'),
                              onTap: () =>
                                  _confirmLogout(context, ref, panelTheme),
                              leading: const Icon(LucideIcons.logOut, size: 20),
                              title: const Text(
                                'Logout',
                                style: TextStyle(fontSize: 14),
                              ),
                              trailing: const Icon(
                                LucideIcons.chevronRight,
                                size: 18,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProfileIdentityHero extends StatelessWidget {
  const _ProfileIdentityHero({
    super.key,
    required this.data,
    required this.dark,
    required this.surface,
    required this.border,
    required this.ink,
  });

  final StaffProfileData data;
  final bool dark;
  final Color surface;
  final Color border;
  final Color ink;

  @override
  Widget build(BuildContext context) {
    final accent = dark ? const Color(0xFF9CC8FF) : const Color(0xFF0068C9);
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned.fill(child: ZHeaderBackdrop(dark: dark)),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(2.5),
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [ZBrand.amber, ZBrand.azure],
                    ),
                  ),
                  child: Container(
                    padding: const EdgeInsets.all(2.5),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: surface,
                    ),
                    child: TeacherAvatar(photoUrl: data.photoUrl, radius: 27),
                  ),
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
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                          color: ink,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: dark
                              ? ZBrand.azure.withValues(alpha: 0.18)
                              : const Color(0xFFE4F2FF),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: dark
                                ? ZBrand.azure.withValues(alpha: 0.28)
                                : const Color(0xFFC9E2FB),
                          ),
                        ),
                        child: Text(
                          data.roleLabel,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: accent,
                          ),
                        ),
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
}

class _ProfileSectionTitle extends StatelessWidget {
  const _ProfileSectionTitle({
    required this.icon,
    required this.label,
    required this.branded,
    this.trailing,
  });

  final IconData icon;
  final String label;
  final bool branded;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final accent = dark ? const Color(0xFF9CC8FF) : const Color(0xFF0068C9);
    return Row(
      children: [
        if (branded)
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
              color: ZBrand.azure.withValues(alpha: dark ? 0.18 : 0.10),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, size: 17, color: accent),
          )
        else
          Icon(icon, size: 20),
        SizedBox(width: branded ? 10 : 8),
        Expanded(
          child: Text(
            label,
            style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600),
          ),
        ),
        ?trailing,
      ],
    );
  }
}

/// Compact inbox row used inside the account panel. Tapping marks the update
/// read and opens its destination, matching the full notifications sheet.
class _StaffProfileNotificationTile extends ConsumerWidget {
  final ZNotification notification;
  final StaffProfileData data;
  const _StaffProfileNotificationTile({
    required this.notification,
    required this.data,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final n = notification;
    final theme = Theme.of(context);
    return Theme(
      data: theme.copyWith(
        cardTheme: theme.cardTheme.copyWith(
          color: theme.colorScheme.surfaceContainerLow,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      child: ZCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        onTap: () async {
          if (!n.isRead) {
            try {
              await markNotificationRead(ref, n.id);
            } catch (_) {}
          }
          final target = data.notificationTarget(n);
          if (!context.mounted) return;
          if (target != null) {
            final router = GoRouter.of(context);
            Navigator.of(context).pop();
            router.go(target);
          } else {
            // No mobile destination for this update: open the dedicated
            // notifications screen so the full notice stays readable.
            data.onSeeAll(context);
          }
        },
        child: Row(
          children: [
            if (!n.isRead)
              Container(
                width: 8,
                height: 8,
                margin: const EdgeInsets.only(right: 8),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: theme.colorScheme.primary,
                ),
              ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    data.notificationTitle(n),
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    n.message,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    formatBellDate(n.createdAt),
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Logout confirmation bottom sheet, matching the module submission sheet's
/// branded draggable surface: the desk backdrop wash, rounded top corners,
/// gradient handle and header rule, with a header, explanation and
/// full-width actions.
class _LogoutConfirmSheet extends StatelessWidget {
  const _LogoutConfirmSheet();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final danger = theme.colorScheme.error;
    final content = SafeArea(
      top: false,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 34, 16, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: danger,
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    LucideIcons.logOut,
                    size: 21,
                    color: zCard(context),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Log out?',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                ),
                ZCloseButton(
                  tooltip: 'Close logout confirmation',
                  onPressed: () => Navigator.of(context).pop(false),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1, color: zSoft(context)),
            ),
            Text(
              'You’ll need to sign in again to access your account on this device.',
              style: TextStyle(
                fontSize: 13,
                height: 1.45,
                color: zMutedInk(context),
              ),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              key: const ValueKey('logout-cancel'),
              onPressed: () => Navigator.of(context).pop(false),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(46),
                foregroundColor: zInk(context),
                side: BorderSide(color: zLine(context)),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: const Icon(LucideIcons.x, size: 18),
              label: const Text('Cancel'),
            ),
            const SizedBox(height: 8),
            FilledButton.icon(
              key: const ValueKey('logout-confirm'),
              onPressed: () => Navigator.of(context).pop(true),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(46),
                backgroundColor: danger,
                foregroundColor: dark
                    ? const Color(0xFF1F0506)
                    : Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: const Icon(LucideIcons.logOut, size: 18),
              label: const Text('Logout'),
            ),
          ],
        ),
      ),
    );
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      child: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: ZDeskBackdrop(child: SizedBox.expand()),
            ),
          ),
          content,
          Positioned(
            top: 8,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: Center(
                child: Container(
                  width: 42,
                  height: 4,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(99),
                    gradient: LinearGradient(
                      colors: [
                        ZBrand.amber.withValues(alpha: dark ? 0.80 : 0.92),
                        ZBrand.azure.withValues(alpha: 0.92),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: 18,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: ZHeaderRule(
                dark: dark,
                outline: theme.colorScheme.outline,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
