// Zentra app shell — teacher bottom navigation + advisory drawer.
// Header: [profile avatar] · rounded search field · notification bell — every
// main tab (Overview, Class, Gradebook, Attendance) shares this chrome. The
// drawer (still reachable by edge swipe) is the advisory menu only; the four
// main desks live in the bottom navigation for both teacher roles.
// Search is contextual: desks with a filterable list consume the shared
// query (hiding their inline field), every other desk opens a page finder.

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/network_status.dart';
import '../core/notifications.dart';
import '../core/session.dart';
import '../core/sync_outbox.dart';
import '../features/adviser/adm_cases_page.dart' show admCasesProvider;
import '../features/adviser/advisory_list_page.dart'
    show advisoryProvider, archivedAdvisoryProvider;
import '../features/home/role_home.dart' show AdviserRoute, WorkspaceRoute;
import '../features/home/up_next_button.dart';
import '../features/settings/settings_data.dart' show teacherProfileProvider;
import '../shared/models.dart' show Term;
import '../shared/widgets.dart';
import '../shared/user_messages.dart';
import 'brand.dart';
import 'adviser_navigation.dart';
import 'overview_theme.dart';
import 'screen_search.dart'
    show
        ScreenSearchController,
        ScreenSearchMode,
        ScreenSearchSpec,
        ScreenSearchDestination,
        ScreenSearchScope,
        screenSearchCatalog,
        screenSearchSpecFor;
import 'settings_theme.dart';
import 'staff_profile.dart';

final staffNavigationHiddenProvider = StateProvider<bool>((ref) => false);

class ZentraShell extends ConsumerStatefulWidget {
  final Widget child;
  final String selectedPath;

  /// Test/preview override; production resolves from the matched route.
  final ScreenSearchSpec? spec;

  const ZentraShell({
    super.key,
    required this.child,
    required this.selectedPath,
    this.spec,
  });

  @override
  ConsumerState<ZentraShell> createState() => _ZentraShellState();
}

class _ZentraShellState extends ConsumerState<ZentraShell> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final _search = ScreenSearchController();
  String _location = '';

  @override
  void initState() {
    super.initState();
    // The shell itself is outside the scope, so listen directly for query
    // changes that must swap the body (page finder, clear button).
    _search.addListener(_onSearchChanged);
  }

  void _onSearchChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _search.removeListener(_onSearchChanged);
    _text.dispose();
    _focus.dispose();
    _search.dispose();
    super.dispose();
  }

  /// One query per desk: moving away clears search without notifying
  /// listeners in the middle of a build.
  void _syncLocation(String location) {
    if (_location == location) return;
    _location = location;
    _text.clear();
    _search.resetSilently();
    if (_focus.hasFocus) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _focus.unfocus();
      });
    }
  }

  void _clearQuery() {
    _text.clear();
    _search.clear();
    _focus.requestFocus();
  }

  void _openDestination(String path) {
    _text.clear();
    _search.clear();
    _focus.unfocus();
    context.go(path);
  }

  @override
  Widget build(BuildContext context) {
    final base = Theme.of(context);
    // Every staff shell destination shares the main desks' header. Keep its
    // palette scoped here so secondary bodies/navigation retain their themes.
    // The header follows the app Appearance mode like the desk content.
    final headerBase = overviewScreenTheme(base);
    final headerDark = headerBase.brightness == Brightness.dark;
    final headerTheme = headerBase.copyWith(
      appBarTheme: AppBarTheme(
        backgroundColor: headerDark
            ? headerBase.colorScheme.surface
            : Colors.white,
        foregroundColor: headerDark
            ? headerBase.colorScheme.onSurface
            : const Color(0xFF242B42),
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        toolbarHeight: 72,
      ),
    );
    final theme =
        widget.selectedPath == '/workspace/overview' ||
            staffRecordDestination(widget.selectedPath) != null
        ? overviewScreenTheme(Theme.of(context))
        : widget.selectedPath == '/teacher/more'
        ? settingsScreenTheme(Theme.of(context))
        : Theme.of(context);
    final router = GoRouter.maybeOf(context);
    final routeState = router == null ? null : GoRouterState.of(context);
    // The shell builder supplies the active leaf, including pushes within its
    // nested navigator. GoRouterState.of here can describe the page beneath it.
    final location = widget.selectedPath;
    final recordDestination = staffRecordDestination(location);
    // Chat with Bama is its own full-screen conversation. It is registered as a
    // root route (not inside this shell), but this guard keeps the header,
    // drawer and tab bar off it anyway so the screen never renders shell chrome.
    final bamaChat = location.startsWith('/adviser/bama');
    _syncLocation(location);
    final spec = widget.spec ?? screenSearchSpecFor(location, routeState?.uri);
    final auth = ref.watch(authProvider);
    final isAdviser = ref
        .watch(overviewProvider)
        .maybeWhen(
          data: (d) => d['isAdviser'] == true,
          orElse: () => auth.role == 'adviser',
        );
    final isStudent = auth.role == 'student';
    final isParent = auth.role == 'parent';
    // Both teacher roles share the four-desk bottom navigation; the drawer is
    // reserved for advisory desks.
    final isTeacher = isAdviser || auth.role == 'subject_teacher';
    // The Overview header answers "what's next" instead of opening the page
    // finder — every other desk keeps the search field.
    final showUpNextPill = isTeacher && location == '/workspace/overview';
    final query = _search.query.trim().toLowerCase();
    final showingPages =
        spec.mode == ScreenSearchMode.pages && query.isNotEmpty;
    final destinations = showingPages
        ? [
            for (final d in screenSearchCatalog(isAdviser: isAdviser))
              if (d.label.toLowerCase().contains(query) ||
                  d.path.toLowerCase().contains(query))
                d,
          ]
        : const <ScreenSearchDestination>[];

    final showBottomNavigation =
        (isTeacher || isStudent || isParent) &&
        location != '/teacher/more' &&
        !bamaChat &&
        !ref.watch(staffNavigationHiddenProvider);
    // The teacher desk is the only one the offline gate covers. While it is
    // offline the tab bar is replaced by the tap-to-reopen status bar.
    final showOfflineBar =
        showBottomNavigation &&
        isTeacher &&
        ref.watch(networkStatusProvider) != NetworkStatus.online;
    return Theme(
      data: theme,
      child: ScreenSearchScope(
        controller: _search,
        child: Scaffold(
          extendBody: showBottomNavigation,
          // Record pages retain their own title/Back header. Only their body
          // changes inside this shell; the bottom navigation stays mounted.
          appBar:
              recordDestination != null ||
                  location == '/teacher/more' ||
                  bamaChat
              ? null
              : PreferredSize(
                  preferredSize: Size.fromHeight(
                    (headerTheme.appBarTheme.toolbarHeight ?? kToolbarHeight) +
                        1,
                  ),
                  child: Theme(
                    data: headerTheme,
                    child: AppBar(
                      titleSpacing: 0,
                      leadingWidth: 64,
                      leading: const Center(
                        child: _ProfileButton(
                          referenceHeader: true,
                          leading: true,
                        ),
                      ),
                      // Drive-style header: the search field owns the middle lane.
                      // The teacher Overview swaps it for the "Up next" pill.
                      title: showUpNextPill
                          ? const UpNextHeaderButton()
                          : _searchField(context, spec, referenceHeader: true),
                      actions: [const _NotificationBell(referenceHeader: true)],
                      bottom: PreferredSize(
                        preferredSize: const Size.fromHeight(1),
                        child: Divider(
                          height: 1,
                          color: headerTheme.colorScheme.outline,
                        ),
                      ),
                    ),
                  ),
                ),
          drawer:
              recordDestination != null ||
                  location == '/teacher/more' ||
                  bamaChat
              ? null
              : ZentraDrawer(selectedPath: widget.selectedPath),
          bottomNavigationBar: showBottomNavigation
              ? (showOfflineBar
                    ? const _OfflineBottomBar()
                    : isStudent
                    ? StudentBottomNavigation(
                        selectedPath: recordDestination ?? location,
                        rerouteOnSelect: recordDestination != null,
                      )
                    : isParent
                    ? ParentBottomNavigation(
                        selectedPath: recordDestination ?? location,
                        rerouteOnSelect: recordDestination != null,
                      )
                    : AdviserBottomNavigation(
                        selectedPath: recordDestination ?? location,
                        rerouteOnSelect: recordDestination != null,
                        isAdviser: isAdviser,
                      ))
              : null,
          body: AdviserBamaAccess(
            enabled: isAdviser && !location.startsWith('/adviser/bama'),
            child: Stack(
              children: [
                Positioned.fill(
                  child: ExcludeFocus(
                    excluding: showingPages,
                    child: widget.child,
                  ),
                ),
                if (showingPages)
                  Positioned.fill(
                    child: _PageSearchResults(
                      destinations: destinations,
                      onOpen: _openDestination,
                    ),
                  ),
                // Offline status is shown by the app-wide bottom bar in
                // `shared/offline_gate.dart` (drawn by this shell); the old
                // floating pill duplicated it on teacher desks, so it no
                // longer renders here.
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _searchField(
    BuildContext context,
    ScreenSearchSpec spec, {
    bool referenceHeader = false,
  }) {
    final theme = referenceHeader
        ? overviewScreenTheme(Theme.of(context))
        : widget.selectedPath == '/teacher/more'
        ? settingsScreenTheme(Theme.of(context))
        : Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(999),
      borderSide: BorderSide(
        color: referenceHeader
            ? (dark ? theme.colorScheme.outline : const Color(0xFFDDE2EE))
            : theme.colorScheme.outlineVariant,
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: SizedBox(
        height: referenceHeader ? 44 : 40,
        child: TextField(
          key: const ValueKey('screen-search-field'),
          textAlign: TextAlign.start,
          textAlignVertical: TextAlignVertical.center,
          controller: _text,
          focusNode: _focus,
          textInputAction: TextInputAction.search,
          onChanged: _search.setQuery,
          style: theme.textTheme.bodyMedium,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search, size: 20),
            hintText: spec.hint,
            hintStyle: referenceHeader
                ? TextStyle(
                    color: dark
                        ? theme.colorScheme.onSurfaceVariant
                        : const Color(0xFF626B82),
                    fontSize: 14,
                  )
                : null,
            prefixIconColor: referenceHeader
                ? (dark
                      ? theme.colorScheme.onSurfaceVariant
                      : const Color(0xFF242B42))
                : null,
            isDense: true,
            filled: true,
            fillColor: referenceHeader
                ? (dark
                      ? theme.colorScheme.surfaceContainerLow
                      : const Color(0xFFF3F5FA))
                : theme.colorScheme.surfaceContainerLow,
            constraints: const BoxConstraints(minHeight: 40),
            contentPadding: const EdgeInsets.symmetric(
              vertical: 8,
              horizontal: 16,
            ),
            suffixIcon: _text.text.isEmpty
                ? null
                : IconButton(
                    key: const ValueKey('screen-search-clear'),
                    icon: const Icon(Icons.close, size: 16),
                    tooltip: 'Clear search',
                    onPressed: _clearQuery,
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

class _PageSearchResults extends StatelessWidget {
  const _PageSearchResults({required this.destinations, required this.onOpen});

  final List<ScreenSearchDestination> destinations;
  final ValueChanged<String> onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ColoredBox(
      color: theme.colorScheme.surface,
      child: destinations.isEmpty
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: const ZEmpty(
                  icon: Icons.search_off,
                  title: 'No pages match',
                  subtitle: 'Try a menu name such as Academic, Attendance, or Referrals.',
                ),
              ),
            )
          : ListView(
              key: const ValueKey('screen-search-results'),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
              children: [
                Text(
                  'PAGES',
                  style: theme.textTheme.labelSmall?.copyWith(
                    letterSpacing: 0.6,
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 8),
                for (final d in destinations)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: ZCard(
                      padding: EdgeInsets.zero,
                      onTap: () => onOpen(d.path),
                      child: ListTile(
                        leading: Icon(d.icon, size: 20),
                        title: Text(
                          d.label,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        trailing: const Icon(Icons.chevron_right, size: 18),
                      ),
                    ),
                  ),
              ],
            ),
    );
  }
}

class ZentraDrawer extends ConsumerWidget {
  final String selectedPath;
  const ZentraDrawer({super.key, required this.selectedPath});

  bool _selected(String path) =>
      selectedPath == path || selectedPath.startsWith('$path/');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(overviewProvider);
    final isAdviser = overview.maybeWhen(
      data: (d) => d['isAdviser'] == true,
      orElse: () => ref.read(authProvider).role == 'adviser',
    );
    final profile = ref.watch(teacherProfileProvider);
    final base = Theme.of(context);
    final dark = base.brightness == Brightness.dark;
    final drawerSurface = dark
        ? const Color(0xFF0B1411)
        : const Color(0xFFFAFAF9);
    final drawerInk = dark ? const Color(0xFFF3F7F5) : const Color(0xFF181B19);
    final drawerMuted = dark
        ? const Color(0xFF99AAA3)
        : const Color(0xFF707572);
    final drawerBorder = dark
        ? const Color(0xFF2A3530)
        : const Color(0xFFDDE0DD);
    final drawerSoft = dark ? const Color(0xFF101D18) : const Color(0xFFF0F1EF);
    final drawerBlue = dark ? const Color(0xFF7EB2FF) : const Color(0xFF2563EB);
    final drawerTheme = base.copyWith(
      brightness: dark ? Brightness.dark : Brightness.light,
      colorScheme: ColorScheme(
        brightness: dark ? Brightness.dark : Brightness.light,
        primary: dark ? drawerBlue : const Color(0xFFB45309),
        onPrimary: dark ? const Color(0xFF06101F) : Colors.white,
        secondary: drawerBlue,
        onSecondary: dark ? const Color(0xFF06101F) : Colors.white,
        error: const Color(0xFFFF6467),
        onError: const Color(0xFF2A0507),
        surface: drawerSurface,
        onSurface: drawerInk,
        onSurfaceVariant: drawerMuted,
        outline: drawerBorder,
        outlineVariant: drawerBorder,
        surfaceContainerLow: drawerSoft,
      ),
      textTheme: base.textTheme.apply(
        bodyColor: drawerInk,
        displayColor: drawerInk,
      ),
    );
    return Theme(
      data: drawerTheme,
      child: Drawer(
        backgroundColor: drawerSurface,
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
                      padding: EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 12,
                      ),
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
                    const SizedBox(height: 8),
                    const ZTermSwitcher(),
                    const SizedBox(height: 4),
                    if (isAdviser) ...[
                      const _DrawerHeader('Advisory'),
                      _item(
                        context,
                        LucideIcons.heart,
                        'Interventions',
                        '/adviser/interventions',
                        _selected('/adviser/interventions'),
                      ),
                      _item(
                        context,
                        LucideIcons.users,
                        'Advisory list',
                        '/adviser/advisory',
                        _selected('/adviser/advisory') &&
                            !_selected('/adviser/advisory/attendance'),
                      ),
                      _item(
                        context,
                        LucideIcons.folderHeart,
                        'ADM cases',
                        '/adviser/adm-cases',
                        _selected('/adviser/adm-cases'),
                      ),
                      _item(
                        context,
                        LucideIcons.bookOpen,
                        'Self Reflection',
                        '/adviser/self-reflections',
                        _selected('/adviser/self-reflections'),
                      ),
                      _item(
                        context,
                        LucideIcons.notebookPen,
                        'Anecdotal',
                        '/adviser/anecdotal',
                        _selected('/adviser/anecdotal'),
                      ),
                      _item(
                        context,
                        LucideIcons.send,
                        'Referrals',
                        '/adviser/referrals',
                        _selected('/adviser/referrals'),
                      ),
                    ],
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                child: Column(
                  children: [
                    Divider(color: drawerBorder),
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      leading: TeacherAvatar(
                        photoUrl: profile.maybeWhen(
                          data: (p) => p.photoUrl,
                          orElse: () => null,
                        ),
                        radius: 21,
                      ),
                      title: Text(
                        profile.maybeWhen(
                          data: (p) => p.fullName,
                          orElse: () => 'Account',
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: drawerInk,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      subtitle: Text(
                        isAdviser ? 'Adviser' : 'Subject teacher',
                        style: Theme.of(context).textTheme.bodySmall
                            ?.copyWith(color: drawerMuted, fontSize: 12),
                      ),
                    ),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      decoration: BoxDecoration(
                        color: dark
                            ? drawerBlue.withValues(alpha: 0.16)
                            : const Color(0xFFD9E6FC),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            LucideIcons.briefcaseBusiness,
                            size: 18,
                            color: dark
                                ? const Color(0xFFA9C9FF)
                                : const Color(0xFF1855B5),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Staff workspace',
                            style: TextStyle(
                              color: dark
                                  ? const Color(0xFFA9C9FF)
                                  : const Color(0xFF1855B5),
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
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
        ),
      ),
    );
  }

  static Widget _item(
    BuildContext context,
    IconData icon,
    String label,
    String path,
    bool selected,
  ) {
    // This helper receives the drawer's parent context, not the scoped
    // drawer theme, so resolve the drawer palette from the brightness the same
    // way [ZentraDrawer] does. Reading the outer scheme turned the selected
    // label dark grey on the dark selected tile.
    final dark = Theme.of(context).brightness == Brightness.dark;
    final blue = dark ? const Color(0xFF7EB2FF) : const Color(0xFF2563EB);
    final ink = dark ? const Color(0xFFF3F7F5) : const Color(0xFF181B19);
    return ListTile(
      minTileHeight: 48,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      horizontalTitleGap: 12,
      iconColor: ink,
      textColor: ink,
      leading: Icon(icon, size: 20),
      title: Text(
        label,
        style: TextStyle(
          fontSize: 14,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w400,
        ),
      ),
      selected: selected,
      selectedColor: blue,
      selectedTileColor: dark
          ? blue.withValues(alpha: 0.18)
          : const Color(0xFFDBEAFE),
      shape: const StadiumBorder(),
      onTap: () {
        Navigator.pop(context);
        context.go(path);
      },
    );
  }
}

/// Active school year and term; opens the shared sign-in term selection screen.
class ZTermSwitcher extends ConsumerWidget {
  const ZTermSwitcher({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final term = ref.watch(termProvider);
    final pending = ref.watch(outboxProvider).pendingCount;
    final label = term == null
        ? 'Select term'
        : '${term.schoolYearName} · Term ${term.termNumber}${pending > 0 ? ' · $pending queued' : ''}';
    return Card(
      margin: EdgeInsets.zero,
      color: theme.colorScheme.surfaceContainerLow,
      elevation: 0,
      shape: const StadiumBorder(),
      child: InkWell(
        borderRadius: BorderRadius.circular(40),
        onTap: () {
          Scaffold.maybeOf(context)?.closeDrawer();
          context.push('/term');
        },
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
}

void showZTermPicker(BuildContext context, WidgetRef ref) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(6)),
    ),
    builder: (ctx) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.7,
      builder: (_, scroll) {
        final years = ref.watch(schoolYearsProvider);
        final current = ref.watch(termProvider);
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Select term',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 2),
              Text(
                'Choose which term your workspace will display.',
                style: Theme.of(ctx).textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              Expanded(
                child: years.when(
                  loading: () => const ScreenSkeleton(
                    layout: SkeletonLayout.form,
                    label: 'Loading terms',
                  ),
                  error: (e, _) => Center(child: Text(userMessage(e))),
                  data: (list) {
                    if (list.isEmpty) {
                      return const Center(
                        child: ZEmpty(
                          icon: Icons.calendar_month_outlined,
                          title: 'No school years found.',
                          subtitle: 'Ask the Principal to create one.',
                        ),
                      );
                    }
                    return ListView.builder(
                      controller: scroll,
                      itemCount: list
                          .expand((sy) => sy.terms.map((t) => (sy, t)))
                          .length,
                      itemBuilder: (context, i) {
                        final pairs = list
                            .expand((sy) => sy.terms.map((t) => (sy, t)))
                            .toList();
                        final (sy, t) = pairs[i];
                        final isCurrent = current?.id == t.id;
                        final isDefault = sy.isActive && t.termNumber == 1;
                        return Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            dense: true,
                            title: Text(
                              '${sy.name} — Term ${t.termNumber}',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            subtitle: sy.isActive
                                ? const Text(
                                    'Active school year',
                                    style: TextStyle(fontSize: 12),
                                  )
                                : null,
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (isDefault) const Icon(Icons.star, size: 16),
                                if (isCurrent)
                                  const Icon(Icons.check, size: 18),
                              ],
                            ),
                            onTap: () async {
                              await ref
                                  .read(termProvider.notifier)
                                  .select(
                                    Term(
                                      id: t.id,
                                      schoolYearId: sy.id,
                                      schoolYearName: sy.name,
                                      termNumber: t.termNumber,
                                    ),
                                  );
                              ref.invalidate(overviewProvider);
                              ref.invalidate(advisoryProvider);
                              ref.invalidate(archivedAdvisoryProvider);
                              ref.invalidate(admCasesProvider);
                              if (ctx.mounted) Navigator.pop(ctx);
                            },
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    ),
  );
}

// Route-location helpers so shells/drawer highlight without prop drilling.
extension AdviserRouteLocation on AdviserRoute {
  String get path => switch (this) {
    AdviserRoute.interventions => '/adviser/interventions',
    AdviserRoute.advisory => '/adviser/advisory',
    AdviserRoute.advisoryAttendance => '/adviser/advisory/attendance',
    AdviserRoute.academic => '/adviser/academic',
    AdviserRoute.admCases => '/adviser/adm-cases',
    AdviserRoute.selfReflections => '/adviser/self-reflections',
    AdviserRoute.anecdotal => '/adviser/anecdotal',
    AdviserRoute.schedule => '/adviser/schedule',
    AdviserRoute.bama => '/adviser/bama',
    AdviserRoute.referrals => '/adviser/referrals',
  };
}

extension WorkspaceRouteLocation on WorkspaceRoute {
  String get path => switch (this) {
    WorkspaceRoute.overview => '/workspace/overview',
    WorkspaceRoute.classes => '/workspace/classes',
    WorkspaceRoute.gradebook => '/workspace/gradebook',
    WorkspaceRoute.attendance => '/workspace/attendance',
    WorkspaceRoute.schedule => '/workspace/schedule',
    WorkspaceRoute.more => '/teacher/more',
  };
}

class _DrawerHeader extends StatelessWidget {
  final String label;
  const _DrawerHeader(this.label);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
    child: Row(
      children: [
        Text(
          label.toUpperCase(),
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
            fontSize: 11,
            letterSpacing: 0.8,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(width: 12),
        const Expanded(child: Divider()),
      ],
    ),
  );
}

Future<void> showZNotifications(BuildContext context, WidgetRef ref) async {
  final navigation = ref.read(staffNavigationHiddenProvider.notifier);
  navigation.state = true;
  try {
    await Navigator.of(context, rootNavigator: true).push<void>(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/workspace/notifications'),
        builder: (ctx) => Theme(
          data: overviewScreenTheme(Theme.of(ctx)),
          child: Consumer(
            builder: (sheetContext, ref, _) {
              final theme = Theme.of(sheetContext);
              final dark = theme.brightness == Brightness.dark;
              final ink = theme.colorScheme.onSurface;
              final muted = theme.colorScheme.onSurfaceVariant;
              final surface = theme.colorScheme.surface;
              final border = theme.colorScheme.outline;
              final accent = theme.colorScheme.secondary;
              final inbox = ref.watch(notificationsProvider);
              final overview = ref.watch(overviewProvider);
              final isAdviser = overview.maybeWhen(
                data: (d) => d['isAdviser'] == true,
                orElse: () => ref.read(authProvider).role == 'adviser',
              );
              return Scaffold(
                appBar: AppBar(
                  backgroundColor: theme.scaffoldBackgroundColor,
                  surfaceTintColor: Colors.transparent,
                  scrolledUnderElevation: 0,
                  shape: Border(bottom: BorderSide(color: border)),
                  leadingWidth: 64,
                  leading: ZBackButton(onPressed: () => Navigator.pop(ctx)),
                  title: const Text('Notifications'),
                  centerTitle: true,
                  actionsPadding: const EdgeInsets.only(right: 12),
                  actions: [
                    PopupMenuButton<String>(
                      tooltip: 'Actions',
                      style: IconButton.styleFrom(
                        side: BorderSide(color: border),
                        minimumSize: const Size(42, 42),
                        shape: const CircleBorder(),
                      ),
                      icon: const Icon(Icons.more_vert, size: 22),
                      itemBuilder: (_) => const [
                        PopupMenuItem(
                          value: 'mark-all-read',
                          child: Text('Mark all read'),
                        ),
                      ],
                      onSelected: (_) async {
                        try {
                          await markAllNotificationsRead(ref);
                        } catch (e) {
                          if (ctx.mounted) {
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              SnackBar(content: Text(userMessage(e))),
                            );
                          }
                        }
                      },
                    ),
                  ],
                ),
                body: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 16, 12, 24),
                  child: inbox.when(
                    loading: () => const ZSkeletonList(),
                    error: (e, _) => ErrorView(
                      message: e,
                      onRetry: () => ref.invalidate(notificationsProvider),
                    ),
                    data: (items) {
                      if (items.isEmpty) {
                        return ZEmptyPage(
                          icon: Icons.notifications_outlined,
                          title: 'No notifications yet',
                          subtitle: 'Referral updates, absent alerts, and meeting reminders appear here.',
                          onRefresh: () async {
                            await ref
                                .refresh(notificationsProvider.future)
                                .then<void>((_) {});
                          },
                        );
                      }
                      return RefreshIndicator(
                        onRefresh: () async {
                          await ref
                              .refresh(notificationsProvider.future)
                              .then<void>((_) {});
                        },
                        child: ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          itemCount: items.length,
                          separatorBuilder: (context, _) =>
                              const SizedBox(height: 8),
                          itemBuilder: (itemContext, i) {
                            final n = items[i];
                            return Material(
                              color: n.isRead
                                  ? surface
                                  : (dark
                                        ? accent.withValues(alpha: 0.10)
                                        : const Color(0xFFF3F9FF)),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                                side: BorderSide(
                                  color: n.isRead
                                      ? border
                                      : (dark
                                            ? accent.withValues(alpha: 0.45)
                                            : const Color(0xFFBFDBFE)),
                                ),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: () async {
                                  if (!n.isRead) {
                                    try {
                                      await markNotificationRead(ref, n.id);
                                    } catch (_) {}
                                  }
                                  final target = teacherNotificationTarget(
                                    n,
                                    isAdviser: isAdviser,
                                  );
                                  // No mobile destination: stay on this
                                  // dedicated notifications screen.
                                  if (target == null) return;
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  if (context.mounted) context.go(target);
                                },
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Row(
                                    children: [
                                      if (!n.isRead)
                                        Container(
                                          width: 8,
                                          height: 8,
                                          margin: const EdgeInsets.only(
                                            right: 8,
                                          ),
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: dark
                                                ? const Color(0xFF7EB2FF)
                                                : const Color(0xFF2563EB),
                                          ),
                                        ),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              teacherNotificationTitle(n),
                                              style: TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w600,
                                                color: ink,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              n.message,
                                              style: TextStyle(
                                                fontSize: 12,
                                                height: 1.45,
                                                color: muted,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              formatBellDate(n.createdAt),
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: muted,
                                                fontFeatures: const [
                                                  FontFeature.tabularFigures(),
                                                ],
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      );
                    },
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  } finally {
    navigation.state = false;
  }
}

/// Leading header avatar — opens the full-screen account panel. The unread
/// count lives on the notification bell beside the search field.
class _ProfileButton extends ConsumerWidget {
  const _ProfileButton({this.referenceHeader = false, this.leading = false});

  final bool referenceHeader;

  /// Leading slot (left of the search field) rather than the trailing actions.
  final bool leading;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final headerTheme = Theme.of(context);
    final headerDark = headerTheme.brightness == Brightness.dark;
    return Padding(
      padding: leading
          ? const EdgeInsets.only(left: 12)
          : const EdgeInsets.only(right: 12),
      child: Tooltip(
        message: 'Profile',
        child: InkWell(
          key: const ValueKey('profile-avatar'),
          borderRadius: BorderRadius.circular(999),
          onTap: () => showZProfile(context, ref),
          child: Container(
            padding: referenceHeader
                ? const EdgeInsets.all(5)
                : EdgeInsets.zero,
            decoration: referenceHeader
                ? BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: headerDark
                          ? headerTheme.colorScheme.outline
                          : const Color(0xFFE5E8F0),
                    ),
                  )
                : null,
            child: TeacherAvatar(
              photoUrl: ref
                  .watch(teacherProfileProvider)
                  .maybeWhen(data: (p) => p.photoUrl, orElse: () => null),
              radius: 16,
            ),
          ),
        ),
      ),
    );
  }
}

/// Trailing header bell — opens the full notifications screen and carries the
/// same unread counter the profile panel shows.
class _NotificationBell extends ConsumerWidget {
  const _NotificationBell({this.referenceHeader = false});

  final bool referenceHeader;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final headerTheme = Theme.of(context);
    final headerDark = headerTheme.brightness == Brightness.dark;
    final unread = ref
        .watch(notificationsProvider)
        .maybeWhen(
          data: (items) => items.where((n) => !n.isRead).length,
          orElse: () => 0,
        );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: Tooltip(
        message: 'Notifications',
        child: IconButton(
          key: const ValueKey('notification-bell'),
          style: IconButton.styleFrom(
            minimumSize: const Size(42, 42),
            side: referenceHeader
                ? BorderSide(
                    color: headerDark
                        ? headerTheme.colorScheme.outline
                        : const Color(0xFFE5E8F0),
                  )
                : null,
            shape: const CircleBorder(),
          ),
          onPressed: () => showZNotifications(context, ref),
          icon: Badge(
            backgroundColor: referenceHeader
                ? (headerDark
                      ? const Color(0xFF7EB2FF)
                      : const Color(0xFF2442A8))
                : null,
            textColor: referenceHeader
                ? (headerDark ? const Color(0xFF06101F) : Colors.white)
                : null,
            isLabelVisible: unread > 0,
            label: Text(unread > 99 ? '99+' : '$unread'),
            child: Icon(
              LucideIcons.bell,
              size: 20,
              color: headerDark
                  ? headerTheme.colorScheme.onSurface
                  : const Color(0xFF242B42),
            ),
          ),
        ),
      ),
    );
  }
}

/// Full-screen account panel (Drive-style): Profile header, notifications
/// with See all, appearance, settings and logout. Close sits top-right.
void showZProfile(BuildContext context, WidgetRef ref) {
  Navigator.of(context, rootNavigator: true).push<void>(
    MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => const _ProfileScreen(),
    ),
  );
}

class _ProfileScreen extends ConsumerWidget {
  const _ProfileScreen();

  static String _roleLabel(String role) => switch (role) {
    'adviser' => 'Adviser',
    'subject_teacher' => 'Subject Teacher',
    'adm_coordinator' => 'ADM Coordinator',
    'guidance_counselor' => 'Guidance Counselor',
    'record_keeper' => 'Record Keeper',
    'registrar' => 'Registrar',
    'principal' => 'Principal',
    'nurse' => 'Nurse',
    _ => 'Staff',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(teacherProfileProvider);
    final role = ref.watch(authProvider).role;
    final isAdviser = ref
        .watch(overviewProvider)
        .maybeWhen(
          data: (d) => d['isAdviser'] == true,
          orElse: () => role == 'adviser',
        );
    return StaffProfileScreen(
      data: StaffProfileData(
        name: profile.maybeWhen(
          data: (p) => p.fullName,
          orElse: () => 'Account',
        ),
        photoUrl: profile.maybeWhen(
          data: (p) => p.photoUrl,
          orElse: () => null,
        ),
        roleLabel: _roleLabel(role ?? ''),
        inbox: ref.watch(notificationsProvider),
        onSeeAll: (ctx) => showZNotifications(ctx, ref),
        settingsPath: '/teacher/more',
        notificationTitle: teacherNotificationTitle,
        notificationTarget: (n) =>
            teacherNotificationTarget(n, isAdviser: isAdviser),
        emptySubtitle: 'Referral updates, absent alerts, and meeting reminders appear here.',
      ),
    );
  }
}

/// Replaces the teacher tab bar while the desk is offline. Tapping it brings
/// the full status screen (Grades / Attendance) back; the gate draws that.
class _OfflineBottomBar extends ConsumerWidget {
  const _OfflineBottomBar();

  static const _amber = Color(0xFFF59E0B);
  static const _ink = Color(0xFF422006);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final offline = ref.watch(networkStatusProvider) == NetworkStatus.offline;
    return Material(
      key: const ValueKey('offline-bottom-bar'),
      color: _amber,
      child: InkWell(
        onTap: () =>
            ref.read(offlineDeskDismissedProvider.notifier).state = false,
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 48,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  offline
                      ? Icons.wifi_off_rounded
                      : Icons.signal_cellular_alt_rounded,
                  size: 18,
                  color: _ink,
                ),
                const SizedBox(width: 8),
                Text(
                  offline
                      ? 'No internet · tap to see saved work'
                      : 'Slow internet · tap to see saved work',
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1,
                    fontWeight: FontWeight.w600,
                    color: _ink,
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
