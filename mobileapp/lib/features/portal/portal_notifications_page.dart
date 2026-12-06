// Learner (student / parent) inbox.
//
// Full-screen and styled exactly like the staff Notifications screen
// (`showZNotifications`): outlined back header, Mark all read menu, unread
// tinted rows, bell date and pull-to-refresh. Kept as a root route so the
// portal shell header/bottom navigation sit behind it, never around it.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/notifications.dart';
import '../../core/session.dart';
import '../../design/overview_theme.dart';
import '../../services/portal_service.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';

class PortalNotificationsPage extends ConsumerWidget {
  const PortalNotificationsPage({super.key, this.portal});

  /// Explicit portal for previews/tests; otherwise follows the signed-in
  /// account so `/portal/notifications` works for both learners and guardians.
  final String? portal;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final resolved = portal ?? ref.watch(authProvider).portal ?? 'student';
    return Theme(
      data: overviewScreenTheme(Theme.of(context)),
      child: Builder(
        builder: (context) {
          final theme = Theme.of(context);
          final dark = theme.brightness == Brightness.dark;
          final ink = theme.colorScheme.onSurface;
          final muted = theme.colorScheme.onSurfaceVariant;
          final surface = theme.colorScheme.surface;
          final border = theme.colorScheme.outline;
          final accent = theme.colorScheme.secondary;
          final inbox = ref.watch(notificationsProvider);
          Future<void> reload() =>
              ref.refresh(notificationsProvider.future).then<void>((_) {});

          void back() {
            if (context.canPop()) {
              Navigator.pop(context);
            } else {
              GoRouter.of(context).go('/$resolved/overview');
            }
          }

          return Scaffold(
            key: const ValueKey('portal-notifications-screen'),
            backgroundColor: theme.scaffoldBackgroundColor,
            appBar: AppBar(
              backgroundColor: theme.scaffoldBackgroundColor,
              surfaceTintColor: Colors.transparent,
              scrolledUnderElevation: 0,
              shape: Border(bottom: BorderSide(color: border)),
              leadingWidth: 64,
              leading: ZBackButton(onPressed: back),
              title: const Text('Notifications'),
              centerTitle: true,
              actionsPadding: const EdgeInsets.only(right: 12),
              actions: [
                PopupMenuButton<String>(
                  key: const ValueKey('portal-notifications-actions'),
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
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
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
                      subtitle: resolved == 'parent'
                          ? 'Updates about your linked learners appear here.'
                          : 'Grade locks, ADM updates, and guidance sessions appear here.',
                      onRefresh: reload,
                    );
                  }
                  return RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      physics: const AlwaysScrollableScrollPhysics(),
                      itemCount: items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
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
                            key: ValueKey('portal-notification-${n.id}'),
                            onTap: () async {
                              if (!n.isRead) {
                                try {
                                  await markNotificationRead(ref, n.id);
                                } catch (_) {}
                              }
                              if (!context.mounted) return;
                              final router = GoRouter.of(context);
                              if (resolved == 'parent') {
                                final learnerId = learnerNotificationId(n);
                                if (learnerId != null) {
                                  selectPortalChild(ref, learnerId);
                                }
                              }
                              final target = portalNotificationTarget(
                                n,
                                resolved,
                              );
                              if (context.canPop()) Navigator.pop(context);
                              router.go(target);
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
                                          portalNotificationTitle(n),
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
    );
  }
}
