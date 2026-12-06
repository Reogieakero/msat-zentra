// Bama per-type history — the dedicated "See all" screen for one record type.
// Opened from the welcome log section via /adviser/bama/history?type=... with
// the live list + resume/delete callbacks in extra. It lives outside the staff
// shell (its own Back header, like the Grade Record screens).

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../../core/config.dart';
import '../../design/desk_theme.dart';
import '../../design/tokens.dart';
import '../../shared/widgets.dart';
import 'bama_conversations.dart';
import 'bama_log_tile.dart';

class BamaHistoryPage extends StatefulWidget {
  final String type;
  final List<BamaConversation> conversations;
  final Future<void> Function(String) onResume;
  final ValueChanged<BamaConversation> onDelete;
  const BamaHistoryPage({
    super.key,
    required this.type,
    required this.conversations,
    required this.onResume,
    required this.onDelete,
  });

  @override
  State<BamaHistoryPage> createState() => _State();
}

class _State extends State<BamaHistoryPage> {
  final _q = TextEditingController();
  final _qFocus = FocusNode();
  bool _qFocused = false;
  late List<BamaConversation> _items;
  StreamSubscription<BoxEvent>? _storeChanges;

  static const _amber = Color(0xFFF59E0B);

  @override
  void initState() {
    super.initState();
    _qFocus.addListener(() {
      if (mounted) setState(() => _qFocused = _qFocus.hasFocus);
    });
    _items = [
      for (final c in widget.conversations)
        if (c.type == 'anecdotal') c,
    ];
    _storeChanges = Hive.box(AppConfig.bamaBox)
        .watch(key: 'conversations')
        .listen((_) => _reloadItems());
  }

  void _reloadItems() {
    if (!mounted) return;
    final stored = Hive.box(AppConfig.bamaBox).get('conversations');
    final updated = <BamaConversation>[];
    for (final raw in stored is List ? stored : const []) {
      try {
        final chat = BamaConversation.fromJson(
          Map<String, dynamic>.from(raw as Map),
        );
        if (chat.type == 'anecdotal') updated.add(chat);
      } catch (_) {
        // Match the landing page's tolerance for old/corrupt rows.
      }
    }
    updated.sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    setState(() => _items = updated);
  }

  @override
  void dispose() {
    _storeChanges?.cancel();
    _q.dispose();
    _qFocus.dispose();
    super.dispose();
  }

  void _close() {
    final router = GoRouter.of(context);
    if (router.canPop()) {
      router.pop();
    } else {
      router.go('/adviser/bama');
    }
  }

  Future<void> _askDelete(BamaConversation conversation) async {
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: zCard(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => _DeleteChatSheet(conversation: conversation),
    );
    if (confirmed == true && mounted) widget.onDelete(conversation);
  }

  @override
  Widget build(BuildContext context) {
    final muted = zMutedInk(context);
    final needle = _q.text.trim().toLowerCase();
    final shown = _items.where((c) {
      if (needle.isEmpty) return true;
      return c.title.toLowerCase().contains(needle) ||
          c.messages.any((m) => m.text.toLowerCase().contains(needle));
    }).toList();
    const title = 'Anecdotal logs';
    final canPop = GoRouter.of(context).canPop();
    return Scaffold(
      appBar: AppBar(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 0,
        shape: Border(
          bottom: BorderSide(color: Theme.of(context).colorScheme.outline),
        ),
        centerTitle: true,
        leadingWidth: 64,
        leading: ZBackButton(
          icon: const Icon(Icons.chevron_left),
          tooltip: canPop ? 'Back' : 'Close',
          padding: EdgeInsets.zero,
          onPressed: _close,
        ),
        title: const Text('Anecdotal logs'),
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 140),
                height: 40,
                decoration: BoxDecoration(
                  color: zSoft(context),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: _qFocused ? _amber : zLine(context),
                  ),
                  boxShadow: _qFocused
                      ? [
                          BoxShadow(
                            color: _amber.withValues(alpha: 0.18),
                            blurRadius: 8,
                            spreadRadius: 1,
                          ),
                        ]
                      : null,
                ),
                child: TextField(
                  controller: _q,
                  focusNode: _qFocus,
                  textInputAction: TextInputAction.search,
                  style: TextStyle(fontSize: 14, color: zInk(context)),
                  decoration: InputDecoration(
                    isDense: true,
                    hintText: 'Search chats…',
                    hintStyle: TextStyle(fontSize: 13, color: muted),
                    prefixIcon: Icon(
                      Icons.search_rounded,
                      size: 18,
                      color: _qFocused ? _amber : muted,
                    ),
                    prefixIconConstraints: const BoxConstraints(
                      minWidth: 36,
                      minHeight: 38,
                    ),
                    suffixIcon: _q.text.isEmpty
                        ? null
                        : Tooltip(
                            message: 'Clear search',
                            child: InkWell(
                              customBorder: const CircleBorder(),
                              onTap: () => setState(_q.clear),
                              child: Padding(
                                padding: const EdgeInsets.all(8),
                                child: Icon(
                                  Icons.close_rounded,
                                  size: 15,
                                  color: muted,
                                ),
                              ),
                            ),
                          ),
                    suffixIconConstraints: const BoxConstraints(
                      minWidth: 34,
                      minHeight: 38,
                    ),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 10,
                    ),
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                  ),
                  onChanged: (_) => setState(() {}),
                ),
              ),
            ),
            Expanded(
              child: shown.isEmpty
                  ? ZEmptyPage(
                      icon: Icons.history_edu_outlined,
                      title: _items.isEmpty
                          ? 'No ${title.toLowerCase()} yet'
                          : 'No chats match',
                      subtitle: _items.isEmpty
                          ? 'Conversations you file through Bama appear here.'
                          : 'Try a different search.',
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      itemCount: shown.length,
                      separatorBuilder: (context, _) =>
                          const SizedBox(height: 8),
                      itemBuilder: (context, i) => BamaLogCard(
                        conversation: shown[i],
                        showDelete: true,
                        onTap: () async {
                          await widget.onResume(shown[i].id);
                          _reloadItems();
                        },
                        onDelete: () => _askDelete(shown[i]),
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DeleteChatSheet extends StatelessWidget {
  final BamaConversation conversation;
  const _DeleteChatSheet({required this.conversation});

  @override
  Widget build(BuildContext context) {
    final danger = ZTokens.destructiveRed;
    final muted = zMutedInk(context);
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Delete this chat?',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
                color: zInk(context),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'This permanently removes the conversation and its answers from '
              'Bama. It can’t be undone.',
              style: TextStyle(fontSize: 12, height: 1.5, color: muted),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: zSoft(context),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: zLine(context)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          conversation.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        const SizedBox(height: 1),
                        Text(
                          bamaLogSnippet(conversation),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11, color: muted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: SizedBox(
                    height: 36,
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Keep chat'),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: SizedBox(
                    height: 36,
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: danger,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Delete chat'),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
