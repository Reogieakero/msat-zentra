// Full-screen "Needs attention" desk for the student portal.
//
// Same chrome and row rhythm as the learner Notifications screen: outlined
// Back header, rounded bordered cards, pull-to-refresh. It is a root route so
// the portal shell header/floating navigation sit behind it, never around it.
//
// The Overview board previews the first three items; this desk lists every
// live referral plus the module/attendance/grade summaries.

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../design/overview_theme.dart';
import '../../design/status_palette.dart';
import '../../services/portal_service.dart';
import '../../shared/widgets.dart';
import '../portal/portal_attention.dart';

class StudentAttentionPage extends ConsumerWidget {
  const StudentAttentionPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Theme(
      data: overviewScreenTheme(Theme.of(context)),
      child: Builder(
        builder: (context) {
          final theme = Theme.of(context);
          final border = theme.colorScheme.outline;
          Future<void> reload() async {
            ref.invalidate(studentHomeProvider);
            try {
              await ref.read(studentHomeProvider.future);
            } catch (_) {}
          }

          void back() {
            if (context.canPop()) {
              Navigator.pop(context);
            } else {
              GoRouter.of(context).go('/student/overview');
            }
          }

          return Scaffold(
            key: const ValueKey('student-attention-screen'),
            backgroundColor: theme.scaffoldBackgroundColor,
            appBar: AppBar(
              backgroundColor: theme.scaffoldBackgroundColor,
              surfaceTintColor: Colors.transparent,
              scrolledUnderElevation: 0,
              shape: Border(bottom: BorderSide(color: border)),
              leadingWidth: 64,
              leading: ZBackButton(onPressed: back),
              title: const Text('Needs attention'),
              centerTitle: true,
            ),
            body: Padding(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 24),
              child: ref
                  .watch(studentHomeProvider)
                  .when(
                    loading: () => const ZSkeletonList(),
                    error: (error, _) => ErrorView(
                      message: error,
                      onRetry: () => ref.invalidate(studentHomeProvider),
                    ),
                    data: (home) {
                      final items = buildPortalAttentionItems(
                        home,
                        portal: 'student',
                      );
                      if (items.isEmpty) {
                        return ZEmptyPage(
                          icon: Icons.notifications_none_outlined,
                          title: 'Nothing needs your attention',
                          subtitle: "You're all caught up. New referrals, overdue modules, and attendance concerns appear here.",
                          onRefresh: reload,
                        );
                      }
                      return RefreshIndicator(
                        onRefresh: reload,
                        child: ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          itemCount: items.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, index) {
                            final item = items[index];
                            return _AttentionCard(
                              item: item,
                              onTap: item.referral != null
                                  ? () => showPortalReferralAttention(
                                      context,
                                      ref,
                                      item.referral!,
                                    )
                                  : item.route == null
                                  ? null
                                  : () => context.go(item.route!),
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

class _AttentionCard extends StatelessWidget {
  const _AttentionCard({required this.item, required this.onTap});

  final PortalAttentionItem item;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final surface = theme.colorScheme.surface;
    final border = theme.colorScheme.outline;
    final ink = theme.colorScheme.onSurface;
    final muted = theme.colorScheme.onSurfaceVariant;
    final accent = theme.colorScheme.primary;
    final status = item.status;
    return Material(
      key: ValueKey('student-attention-${item.id}'),
      color: surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: dark ? 0.20 : 0.10),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(item.icon, size: 18, color: accent),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Text(
                            item.title,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: ink,
                            ),
                          ),
                        ),
                        if (status != null) ...[
                          const SizedBox(width: 8),
                          ZStatusPill(
                            text: portalAttentionStatusLabel(status),
                            tone: statusTone(status),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      item.subtitle,
                      style: TextStyle(fontSize: 12, height: 1.4, color: muted),
                    ),
                    for (final line in item.details)
                      Padding(
                        padding: const EdgeInsets.only(top: 3),
                        child: Text(
                          line,
                          style: TextStyle(
                            fontSize: 11,
                            height: 1.45,
                            color: muted,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              if (onTap != null) ...[
                const SizedBox(width: 6),
                Icon(LucideIcons.chevronRight, size: 18, color: muted),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
