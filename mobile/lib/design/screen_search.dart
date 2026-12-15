// Contextual staff search.
//
// The staff app bar owns exactly one search field. Its behaviour follows the
// current route: desks that can filter their own content (advisory, academic,
// anecdotal, referrals, Bama history) read the query from [ScreenSearchScope]
// and stop rendering an inline field, while every other desk opens a
// role-filtered page finder instead. Scope is provided by `ZentraShell`, so
// standalone page previews and widget tests keep their local search fields.

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

enum ScreenSearchMode { filter, pages }

@immutable
class ScreenSearchSpec {
  const ScreenSearchSpec.filter(this.title, this.hint)
    : mode = ScreenSearchMode.filter;
  const ScreenSearchSpec.pages(this.title)
    : mode = ScreenSearchMode.pages,
      hint = 'Find a screen…';

  /// Title of the screen currently on top, shown where the brand used to be.
  final String title;
  final ScreenSearchMode mode;
  final String hint;

  bool get filtersContent => mode == ScreenSearchMode.filter;
}

/// Resolves the header title and search behaviour for a matched location.
///
/// Kept in one place so every route stays consistent: add new searchable
/// desks here and in [screenSearchCatalog] instead of inside the shell.
ScreenSearchSpec screenSearchSpecFor(String location, [Uri? uri]) {
  switch (location) {
    // Learner portals own one search field per desk; each page filters the
    // list it renders from `ScreenSearchScope`.
    case '/student/home':
    case '/parent/home':
    case '/student/overview':
    case '/parent/overview':
      return const ScreenSearchSpec.filter(
        'Overview',
        'Search classes and sessions',
      );
    case '/student/grades':
    case '/parent/grades':
      return const ScreenSearchSpec.filter('Grades', 'Search subjects');
    case '/student/attendance':
    case '/parent/attendance':
      return const ScreenSearchSpec.filter('Attendance', 'Search subjects');
    case '/student/schedule':
    case '/parent/schedule':
      return const ScreenSearchSpec.filter(
        'Class Schedule',
        'Search subject or teacher',
      );
    case '/student/modules':
    case '/parent/modules':
      return const ScreenSearchSpec.filter('Modules', 'Search modules');
    case '/student/self-reflection':
      return const ScreenSearchSpec.filter(
        'Self Reflection',
        'Search reflections',
      );
    case '/student/sessions':
    case '/parent/sessions':
      return const ScreenSearchSpec.filter('Sessions', 'Search sessions');
    case '/portal/notifications':
      return const ScreenSearchSpec.filter(
        'Notifications',
        'Search notifications',
      );
    case '/student/profile':
    case '/student/profile/qr':
      return const ScreenSearchSpec.filter('Profile', 'Search profile');
    case '/adviser/interventions':
      return const ScreenSearchSpec.filter(
        'Interventions',
        'Search name, LRN or section',
      );
    case '/coordinator/overview':
      return const ScreenSearchSpec.pages('Overview');
    case '/coordinator/referrals':
      return const ScreenSearchSpec.filter(
        'ADM Cases',
        'Search learner or LRN',
      );
    case '/coordinator/enrolled':
      return const ScreenSearchSpec.filter('Enrolled', 'Search learner or LRN');
    case '/coordinator/files':
      return const ScreenSearchSpec.filter('Files', 'Search learner or LRN');
    case '/coordinator/devices':
      return const ScreenSearchSpec.filter(
        'Devices',
        'Search learner, LRN or serial',
      );
    case '/coordinator/settings':
      return const ScreenSearchSpec.pages('Settings');
    case '/adviser/advisory':
      return const ScreenSearchSpec.filter(
        'Advisory list',
        'Search name or LRN',
      );
    case '/adviser/advisory/attendance':
      return const ScreenSearchSpec.filter(
        'Advisory attendance',
        'Search name or LRN',
      );
    case '/adviser/academic':
      return const ScreenSearchSpec.filter('Academic', 'Search name or LRN');
    case '/adviser/adm-cases':
      return const ScreenSearchSpec.filter('ADM cases', 'Filter by name or LRN');
    case '/adviser/self-reflections':
      return const ScreenSearchSpec.filter(
        'Self Reflection',
        'Search name or LRN',
      );
    case '/adviser/anecdotal':
      return const ScreenSearchSpec.filter(
        'Anecdotal',
        'Search name, LRN, or section',
      );
    case '/adviser/schedule':
    case '/workspace/schedule':
      return const ScreenSearchSpec.pages('Class Schedule');
    case '/adviser/bama':
      return const ScreenSearchSpec.pages('Chat with Bama');
    case '/adviser/bama/history':
      return const ScreenSearchSpec.pages('Anecdotal logs');
    case '/adviser/referrals':
      return const ScreenSearchSpec.filter(
        'Referrals',
        'Filter by name, LRN, or role',
      );
    case '/workspace/overview':
      return const ScreenSearchSpec.pages('Overview');
    case '/workspace/classes':
      return const ScreenSearchSpec.pages('Class');
    case '/workspace/gradebook':
      return const ScreenSearchSpec.pages('Gradebook');
    case '/workspace/attendance':
      return const ScreenSearchSpec.pages('Attendance');
    case '/teacher/more':
      return const ScreenSearchSpec.pages('Settings');
  }
  // Pushed detail screens render their own header outside the shell:
  // `/adviser/students/:id` and `/workspace/classes/:id`.
  final segments = Uri.parse(location).pathSegments;
  final last = segments.isEmpty ? '' : segments.last;
  final title = last.isEmpty
      ? 'Zentra'
      : last
            .replaceAll('-', ' ')
            .split(' ')
            .where((word) => word.isNotEmpty)
            .map((word) => '${word[0].toUpperCase()}${word.substring(1)}')
            .join(' ');
  return ScreenSearchSpec.pages(title);
}

@immutable
class ScreenSearchDestination {
  const ScreenSearchDestination(this.label, this.path, this.icon);
  final String label;
  final String path;
  final IconData icon;
}

/// Drawer destinations offered by the page finder, in drawer order.
List<ScreenSearchDestination> screenSearchCatalog({required bool isAdviser}) {
  return [
    const ScreenSearchDestination(
      'Overview',
      '/workspace/overview',
      Icons.dashboard_outlined,
    ),
    if (isAdviser) ...[
      const ScreenSearchDestination(
        'Interventions',
        '/adviser/interventions',
        LucideIcons.heartHandshake,
      ),
      const ScreenSearchDestination(
        'Advisory list',
        '/adviser/advisory',
        Icons.group_outlined,
      ),
      const ScreenSearchDestination(
        'ADM cases',
        '/adviser/adm-cases',
        Icons.folder_shared_outlined,
      ),
      const ScreenSearchDestination(
        'Self Reflection',
        '/adviser/self-reflections',
        Icons.menu_book_outlined,
      ),
      const ScreenSearchDestination(
        'Anecdotal',
        '/adviser/anecdotal',
        Icons.note_outlined,
      ),
      const ScreenSearchDestination(
        'Referrals',
        '/adviser/referrals',
        Icons.send_outlined,
      ),
    ],
    const ScreenSearchDestination(
      'Class',
      '/workspace/classes',
      Icons.class_outlined,
    ),
    const ScreenSearchDestination(
      'Gradebook',
      '/workspace/gradebook',
      Icons.grade_outlined,
    ),
    const ScreenSearchDestination(
      'Attendance',
      '/workspace/attendance',
      Icons.fact_check_outlined,
    ),
  ];
}

/// Shared query for the current desk. Pages listen through
/// [ScreenSearchScope] so typing in the header filters them live.
class ScreenSearchController extends ChangeNotifier {
  String _query = '';

  String get query => _query;

  void setQuery(String value) {
    if (value == _query) return;
    _query = value;
    notifyListeners();
  }

  void clear() => setQuery('');

  /// Used when navigation replaces the desk: the new screen reads an empty
  /// query without notifying listeners mid-build.
  void resetSilently() => _query = '';
}

class ScreenSearchScope extends InheritedNotifier<ScreenSearchController> {
  const ScreenSearchScope({
    super.key,
    required ScreenSearchController controller,
    required super.child,
  }) : super(notifier: controller);

  /// Rebuilds the caller when the query changes (use inside `build`).
  static ScreenSearchController? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ScreenSearchScope>()?.notifier;

  /// Reads the controller without subscribing (use inside callbacks).
  static ScreenSearchController? read(BuildContext context) =>
      context.getInheritedWidgetOfExactType<ScreenSearchScope>()?.notifier;
}
