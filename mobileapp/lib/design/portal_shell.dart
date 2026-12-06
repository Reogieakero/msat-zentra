// Learner portal shell (student + parent).
//
// Mirrors the adviser workspace chrome: one 72px header with the menu button,
// a contextual search field and the account avatar, a light/dark desk palette,
// the floating bottom navigation and a drawer that carries only the learner's
// own desks. Deliberately separate from ZentraShell: no teacher overview or
// advisory menu, and the parent drawer owns the child picker.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../core/notifications.dart';
import '../core/session.dart';
import '../features/parent/link_learner_sheet.dart';
import '../features/parent/parent_link_prompt.dart';
import '../features/portal/portal_notifications_page.dart';
import '../services/portal_service.dart';
import '../shared/models.dart';
import '../shared/offline_notice.dart';
import '../shared/widgets.dart';
import 'adviser_navigation.dart';
import 'brand.dart';
import 'overview_theme.dart';
import 'staff_profile.dart';
import 'screen_search.dart'
    show
        ScreenSearchController,
        ScreenSearchScope,
        ScreenSearchSpec,
        screenSearchSpecFor;

/// Resolves the learner portal for a ShellRoute location and mounts the shared
/// chrome. `/portal/notifications` is role-neutral, so it follows the signed-in
/// portal instead of the path prefix.
class PortalShellChrome extends ConsumerWidget {
  final String location;
  final Widget child;
  const PortalShellChrome({
    super.key,
    required this.location,
    required this.child,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cached = ref.watch(authProvider).portal;
    final portal = location.startsWith('/parent')
        ? 'parent'
        : location.startsWith('/student')
        ? 'student'
        : cached == 'parent'
        ? 'parent'
        : 'student';
    return PortalShell(portal: portal, selectedPath: location, child: child);
  }
}

class PortalShell extends ConsumerStatefulWidget {
  final Widget child;
  final String selectedPath;
  final String portal; // student | parent
  final ScreenSearchSpec? spec;

  const PortalShell({
    super.key,
    required this.child,
    required this.selectedPath,
    required this.portal,
    this.spec,
  });

  @override
  ConsumerState<PortalShell> createState() => _PortalShellState();
}

class _PortalShellState extends ConsumerState<PortalShell> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final _search = ScreenSearchController();

  @override
  void initState() {
    super.initState();
    _search.addListener(_onSearchChanged);
  }

  void _onSearchChanged() {
    if (mounted) setState(() {});
  }

  @override
  void didUpdateWidget(covariant PortalShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.selectedPath != widget.selectedPath) _resetSearch();
  }

  void _resetSearch() {
    _text.clear();
    _search.resetSilently();
    if (_focus.hasFocus) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _focus.unfocus();
      });
    }
  }

  @override
  void dispose() {
    _search.removeListener(_onSearchChanged);
    _text.dispose();
    _focus.dispose();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final base = Theme.of(context);
    final theme = overviewScreenTheme(base);
    final dark = theme.brightness == Brightness.dark;
    final router = GoRouter.maybeOf(context);
    final uri = router == null ? null : GoRouterState.of(context).uri;
    final spec = widget.spec ?? screenSearchSpecFor(widget.selectedPath, uri);
    final headerTheme = theme.copyWith(
      appBarTheme: AppBarTheme(
        backgroundColor: dark ? theme.colorScheme.surface : Colors.white,
        foregroundColor: theme.colorScheme.onSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        toolbarHeight: 72,
      ),
    );

    return Theme(
      data: theme,
      child: ScreenSearchScope(
        controller: _search,
        child: Scaffold(
          extendBody: true,
          backgroundColor: theme.scaffoldBackgroundColor,
          appBar: PreferredSize(
            preferredSize: const Size.fromHeight(73),
            child: Theme(
              data: headerTheme,
              child: AppBar(
                titleSpacing: 0,
                leadingWidth: 64,
                leading: Builder(
                  builder: (ctx) => Center(
                    child: IconButton(
                      style: IconButton.styleFrom(
                        side: BorderSide(
                          color: dark
                              ? theme.colorScheme.outline
                              : const Color(0xFFE5E8F0),
                        ),
                        minimumSize: const Size(42, 42),
                        shape: const CircleBorder(),
                      ),
                      icon: const Icon(Icons.menu, size: 20),
                      tooltip: 'Menu',
                      onPressed: () => Scaffold.of(ctx).openDrawer(),
                    ),
                  ),
                ),
                title: _searchField(context, theme, spec),
                actions: [
                  _PortalAvatar(portal: widget.portal),
                ],
                bottom: PreferredSize(
                  preferredSize: const Size.fromHeight(1),
                  child: Divider(height: 1, color: theme.colorScheme.outline),
                ),
              ),
            ),
          ),
          drawer: PortalDrawer(
            selectedPath: widget.selectedPath,
            portal: widget.portal,
            modulesKind: uri?.queryParameters['kind'],
          ),
          bottomNavigationBar: ref.watch(portalNavigationHiddenProvider)
              ? null
              : widget.portal == 'parent'
              ? ParentBottomNavigation(selectedPath: widget.selectedPath)
              : StudentBottomNavigation(selectedPath: widget.selectedPath),
          body: Stack(
            children: [
              Positioned.fill(child: widget.child),
              // Same offline pill as the staff desks: display-only, the desks
              // keep rendering their saved payload. Hidden with the bottom bar
              // so a sheet over the desk never gets a pill floating on it.
              if (!ref.watch(portalNavigationHiddenProvider))
                const Positioned(
                  left: 0,
                  right: 0,
                  top: 8,
                  child: IgnorePointer(child: Center(child: OfflineNotice())),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _searchField(
    BuildContext context,
    ThemeData theme,
    ScreenSearchSpec spec,
  ) {
    final dark = theme.brightness == Brightness.dark;
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(999),
      borderSide: BorderSide(
        color: dark ? theme.colorScheme.outline : const Color(0xFFDDE2EE),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: SizedBox(
        height: 44,
        child: TextField(
          key: const ValueKey('portal-search-field'),
          controller: _text,
          focusNode: _focus,
          textAlignVertical: TextAlignVertical.center,
          textInputAction: TextInputAction.search,
          onChanged: _search.setQuery,
          style: theme.textTheme.bodyMedium,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search, size: 20),
            hintText: spec.hint,
            hintStyle: TextStyle(
              color: dark
                  ? theme.colorScheme.onSurfaceVariant
                  : const Color(0xFF626B82),
              fontSize: 14,
            ),
            prefixIconColor: dark
                ? theme.colorScheme.onSurfaceVariant
                : const Color(0xFF242B42),
            isDense: true,
            filled: true,
            fillColor: dark
                ? theme.colorScheme.surfaceContainerLow
                : const Color(0xFFF3F5FA),
            constraints: const BoxConstraints(minHeight: 40),
            contentPadding: const EdgeInsets.symmetric(
              vertical: 8,
              horizontal: 16,
            ),
            suffixIcon: _text.text.isEmpty
                ? null
                : IconButton(
                    key: const ValueKey('portal-search-clear'),
                    icon: const Icon(Icons.close, size: 16),
                    tooltip: 'Clear search',
                    onPressed: () {
                      _text.clear();
                      _search.clear();
                      _focus.requestFocus();
                    },
                  ),
            suffixIconConstraints: const BoxConstraints(
              minWidth: 36,
              minHeight: 36,
            ),
            border: border,
            enabledBorder: border,
            focusedBorder: border.copyWith(
              borderSide: BorderSide(color: theme.colorScheme.primary),
            ),
          ),
        ),
      ),
    );
  }
}

class _PortalAvatar extends ConsumerWidget {
  final String portal;
  const _PortalAvatar({required this.portal});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final name = portal == 'student'
        ? ref.watch(studentMeProvider).asData?.value.name
        : ref.watch(parentMeProvider).asData?.value?.name;
    final initial = (name ?? '').trim();
    final unread = ref
        .watch(notificationsProvider)
        .maybeWhen(
          data: (items) => items.where((n) => !n.isRead).length,
          orElse: () => 0,
        );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: Tooltip(
        message: 'Profile',
        child: InkWell(
          key: const ValueKey('portal-account'),
          borderRadius: BorderRadius.circular(999),
          onTap: () => showPortalProfile(context, portal),
          child: Badge(
            backgroundColor: dark
                ? const Color(0xFF7EB2FF)
                : const Color(0xFF2442A8),
            textColor: dark ? const Color(0xFF06101F) : Colors.white,
            isLabelVisible: unread > 0,
            label: Text(unread > 99 ? '99+' : '$unread'),
            child: Container(
              padding: const EdgeInsets.all(5),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: theme.colorScheme.outline),
              ),
              child: CircleAvatar(
                radius: 16,
                backgroundColor: theme.colorScheme.surfaceContainerLow,
                child: initial.isEmpty
                    ? Icon(
                        portal == 'parent'
                            ? Icons.family_restroom
                            : Icons.school_outlined,
                        size: 17,
                      )
                    : Text(
                        initial.characters.first.toUpperCase(),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Full-screen learner account panel, matching the adviser workspace profile:
/// identity card, notification previews, appearance and logout. Portals have no
/// settings desk, so that row is omitted.
class PortalProfileScreen extends ConsumerWidget {
  final String portal; // student | parent
  const PortalProfileScreen({super.key, required this.portal});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isStudent = portal == 'student';
    final learner =
        isStudent ? ref.watch(studentMeProvider).asData?.value : null;
    final parent =
        !isStudent ? ref.watch(parentMeProvider).asData?.value : null;
    final children =
        !isStudent
            ? ref.watch(parentChildrenProvider).asData?.value ??
                  const <PortalChild>[]
            : const <PortalChild>[];

    final name = isStudent
        ? (learner?.name ?? 'Learner')
        : (parent?.name ?? 'Parent account');
    final roleLabel = isStudent
        ? 'Learner'
        : [
            'Parent / Guardian',
            if (children.isNotEmpty)
              '${children.length} linked learner${children.length == 1 ? '' : 's'}',
          ].join(' · ');

    return StaffProfileScreen(
      data: StaffProfileData(
        name: name,
        photoUrl: learner?.photoUrl,
        roleLabel: roleLabel,
        inbox: ref.watch(notificationsProvider),
        onSeeAll: (ctx) {
          // Same stack as the adviser profile: the full inbox opens above the
          // account panel, so Back returns to Profile.
          Navigator.of(ctx, rootNavigator: true).push<void>(
            MaterialPageRoute<void>(
              settings: const RouteSettings(name: '/portal/notifications'),
              builder: (_) => PortalNotificationsPage(portal: portal),
            ),
          );
        },
        settingsPath: '/portal/settings',
        qrPath: isStudent ? '/student/profile/qr' : null,
        notificationTitle: portalNotificationTitle,
        notificationTarget: (n) {
          if (portal == 'parent') {
            final learnerId = learnerNotificationId(n);
            if (learnerId != null) selectPortalChild(ref, learnerId);
          }
          return portalNotificationTarget(n, portal);
        },
        emptySubtitle: isStudent
            ? 'Grade locks, ADM updates, and guidance sessions appear here.'
            : 'Updates about your linked learners appear here.',
      ),
    );
  }
}

void showPortalProfile(BuildContext context, String portal) {
  Navigator.of(context, rootNavigator: true).push<void>(
    MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => PortalProfileScreen(portal: portal),
    ),
  );
}

class PortalDrawer extends ConsumerWidget {
  final String selectedPath;
  final String portal;

  /// `general` or `adm` while the learner is on a Modules desk.
  final String? modulesKind;
  const PortalDrawer({
    super.key,
    required this.selectedPath,
    required this.portal,
    this.modulesKind,
  });

  bool _selected(String path) {
    final base = path.split('?').first;
    if (base != selectedPath) return false;
    final kind = Uri.parse(path).queryParameters['kind'];
    return kind == null || kind == modulesKind;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final learner =
        portal == 'student' ? ref.watch(studentMeProvider).asData?.value : null;
    return Drawer(
      backgroundColor: dark
          ? theme.colorScheme.surface
          : const Color(0xFFFAFAF9),
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.horizontal(right: Radius.circular(20)),
      ),
      child: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                children: [
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 8, vertical: 12),
                    child: Row(
                      children: [
                        ZLogo(size: 32, radius: 8),
                        SizedBox(width: 10),
                        Text(
                          'Zentra',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 17,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const _PortalTermPicker(),
                  if (portal == 'parent') ...[
                    const SizedBox(height: 2),
                    const _DrawerHeader('Link Student'),
                    const _PortalChildPicker(),
                  ],
                  if (portal == 'student') ...[
                    const SizedBox(height: 4),
                    // Every learner sees the adviser's general posts; ADM
                    // learners also get their tracked ADM module desk.
                    const _DrawerHeader('Modules'),
                    _item(
                      context,
                      LucideIcons.megaphone,
                      'General Post',
                      '/student/modules?kind=general',
                    ),
                    if (learner?.isAdm == true)
                      _item(
                        context,
                        LucideIcons.folderOpen,
                        'ADM Modules',
                        '/student/modules?kind=adm',
                      ),
                    const SizedBox(height: 4),
                    const _DrawerHeader('Reflection'),
                    _item(
                      context,
                      LucideIcons.bookOpen,
                      'Self Reflection',
                      '/student/self-reflection',
                    ),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Column(
                children: [
                  Divider(color: theme.colorScheme.outline),
                  _PortalIdentity(portal: portal),
                  const SizedBox(height: 6),
                  _PortalWorkspacePill(portal: portal),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _item(BuildContext context, IconData icon, String label, String path) {
    final theme = Theme.of(context);
    final selected = _selected(path);
    return ListTile(
      minTileHeight: 48,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      horizontalTitleGap: 12,
      leading: Icon(icon, size: 20),
      title: Text(
        label,
        style: TextStyle(
          fontSize: 14,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w400,
        ),
      ),
      selected: selected,
      selectedColor: theme.colorScheme.primary,
      selectedTileColor: theme.colorScheme.primary.withValues(alpha: 0.12),
      shape: const StadiumBorder(),
      onTap: () {
        Navigator.pop(context);
        context.go(path);
      },
    );
  }
}

class _DrawerHeader extends StatelessWidget {
  const _DrawerHeader(this.text);
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 4),
      child: Text(
        text.toUpperCase(),
        style: Theme.of(context).textTheme.labelSmall
            ?.copyWith(letterSpacing: 0.6),
      ),
    );
  }
}

class _PortalIdentity extends ConsumerWidget {
  final String portal;
  const _PortalIdentity({required this.portal});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final learner = portal == 'student'
        ? ref.watch(studentMeProvider).asData?.value
        : null;
    final parent = portal == 'parent'
        ? ref.watch(parentMeProvider).asData?.value
        : null;
    final children = portal == 'parent'
        ? ref.watch(parentChildrenProvider).asData?.value
        : null;
    final title = portal == 'student'
        ? (learner?.name ?? 'Learner')
        : (parent?.name ?? 'Parent account');
    final subtitle = portal == 'student'
        ? [
            'Learner',
            if (learner?.gradeLevel.isNotEmpty == true) learner!.gradeLevel,
            if (learner?.sectionName != null) learner!.sectionName!,
          ].join(' · ')
        : [
            'Parent / Guardian',
            '${children?.length ?? 0} linked learner${(children?.length ?? 0) == 1 ? '' : 's'}',
          ].join(' · ');
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      leading: TeacherAvatar(
        photoUrl: portal == 'student' ? learner?.photoUrl : null,
        radius: 21,
      ),
      title: Text(
        title,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodyMedium?.copyWith(
          color: theme.colorScheme.onSurface,
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
      subtitle: Text(
        subtitle,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
          fontSize: 12,
        ),
      ),
    );
  }
}

/// The blue workspace label under the drawer identity, matching the adviser
/// workspace drawer.
class _PortalWorkspacePill extends StatelessWidget {
  final String portal;
  const _PortalWorkspacePill({required this.portal});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final blue = dark ? const Color(0xFF7EB2FF) : const Color(0xFF2563EB);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        color: dark
            ? blue.withValues(alpha: 0.16)
            : const Color(0xFFD9E6FC),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            LucideIcons.briefcaseBusiness,
            size: 18,
            color: dark ? const Color(0xFFA9C9FF) : const Color(0xFF1855B5),
          ),
          const SizedBox(width: 8),
          Text(
            portal == 'parent' ? 'Parent workspace' : 'Learner workspace',
            style: TextStyle(
              color: dark ? const Color(0xFFA9C9FF) : const Color(0xFF1855B5),
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _PortalChildPicker extends ConsumerWidget {
  const _PortalChildPicker();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final children = ref.watch(parentChildrenProvider);
    final selected = ref.watch(selectedChildProvider);
    return children.when(
      loading: () => const Padding(
        padding: EdgeInsets.symmetric(horizontal: 12),
        child: SkeletonBox(height: 40),
      ),
      error: (e, _) => const SizedBox.shrink(),
      data: (list) {
        if (list.isEmpty) {
          return const Padding(
            padding: EdgeInsets.symmetric(horizontal: 12),
            child: ParentLinkPrompt(),
          );
        }
        final activeId = selected ?? list.first.studentId;
        return Column(
          children: [
            for (final child in list)
              _childItem(
                context,
                ref,
                child,
                active: child.studentId == activeId,
              ),
            ListTile(
              minTileHeight: 48,
              contentPadding: const EdgeInsets.symmetric(horizontal: 12),
              horizontalTitleGap: 12,
              leading: const Icon(Icons.add, size: 20),
              title: const Text(
                'Link another student',
                style: TextStyle(fontSize: 14),
              ),
              shape: const StadiumBorder(),
              onTap: () {
                // Shot from the navigator's own context: this row's context is
                // gone once the drawer closes.
                final navigator = Navigator.of(context);
                navigator.pop();
                showLinkLearnerSheet(navigator.context);
              },
            ),
          ],
        );
      },
    );
  }

  /// One linked learner as a drawer destination: same shape, tint and selected
  /// palette as [_PortalDrawer._item].
  Widget _childItem(
    BuildContext context,
    WidgetRef ref,
    PortalChild child, {
    required bool active,
  }) {
    final theme = Theme.of(context);
    return ListTile(
      minTileHeight: 48,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      horizontalTitleGap: 12,
      leading: const Icon(Icons.person_outline, size: 20),
      title: Text(
        child.name,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 14,
          fontWeight: active ? FontWeight.w700 : FontWeight.w400,
        ),
      ),
      selected: active,
      selectedColor: theme.colorScheme.primary,
      selectedTileColor: theme.colorScheme.primary.withValues(alpha: 0.12),
      shape: const StadiumBorder(),
      onTap: () {
        if (!active) {
          selectPortalChild(ref, child.studentId);
          // Another learner has another term history — go back to current.
          selectPortalTerm(ref, null);
          ref.read(portalModulePageProvider.notifier).state = 1;
        }
        Navigator.pop(context);
      },
    );
  }
}

class _PortalTermPicker extends ConsumerWidget {
  const _PortalTermPicker();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final scope = ref.watch(portalScopeProvider).asData?.value;
    final terms = ref.watch(portalTermsResultProvider);
    final label = scope == null
        ? 'Select term'
        : '${scope.schoolYearName} · Term ${scope.termNumber}';
    return Card(
      margin: EdgeInsets.zero,
      color: theme.colorScheme.surfaceContainerLow,
      elevation: 0,
      shape: const StadiumBorder(),
      child: InkWell(
        borderRadius: BorderRadius.circular(40),
        onTap: terms.hasValue ? () => _open(context, ref) : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              Icon(
                LucideIcons.calendarDays,
                size: 20,
                color: theme.colorScheme.onSurfaceVariant,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(
                LucideIcons.chevronRight,
                size: 20,
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _open(BuildContext context, WidgetRef ref) {
    if (!ref.read(portalTermsResultProvider).hasValue) return;
    context.push('/portal/term');
  }
}
