// Messaging-style conversation row shared by the Bama welcome logs and the
// full "Anecdotal logs" history: avatar, name, last-message preview, clock and
// a filed badge, so saved chats read like an inbox instead of a list of cards.

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../design/desk_theme.dart';
import '../../design/status_palette.dart';
import 'bama_conversations.dart';

/// Last line preview, prefixed with `You:` for the adviser's own message.
String bamaLogSnippet(BamaConversation conversation) {
  if (conversation.messages.isEmpty) return 'No messages yet';
  final last = conversation.messages.last;
  final text = last.text.replaceAll(RegExp(r'\s+'), ' ').trim();
  final body = text.isEmpty ? 'No messages yet' : text;
  return last.fromUser ? 'You: $body' : body;
}

/// Messenger-style clock: time today, "Yesterday", weekday this week, date.
String bamaLogClock(int millisecondsSinceEpoch, {DateTime? now}) {
  final at = DateTime.fromMillisecondsSinceEpoch(millisecondsSinceEpoch);
  final ref = now ?? DateTime.now();
  final day = DateTime(at.year, at.month, at.day);
  final today = DateTime(ref.year, ref.month, ref.day);
  final days = today.difference(day).inDays;
  if (days <= 0) return DateFormat('h:mm a').format(at);
  if (days == 1) return 'Yesterday';
  if (days < 7) return DateFormat('EEE').format(at);
  return DateFormat('MMM d').format(at);
}

class BamaLogTile extends StatelessWidget {
  const BamaLogTile({
    super.key,
    required this.conversation,
    required this.onTap,
    this.onDelete,
    this.showDelete = false,
  });

  final BamaConversation conversation;
  final VoidCallback onTap;
  final VoidCallback? onDelete;

  /// The welcome preview keeps the row clean (delete on long-press); the full
  /// history shows the explicit delete control.
  final bool showDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = zMutedInk(context);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        onLongPress: onDelete,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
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
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: zInk(context),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        if (conversation.filed) ...[
                          Icon(
                            Icons.check_circle_rounded,
                            size: 13,
                            color: zSuccessText(theme),
                          ),
                          const SizedBox(width: 4),
                        ],
                        Expanded(
                          child: Text(
                            bamaLogSnippet(conversation),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12, color: muted),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    bamaLogClock(conversation.updatedAt),
                    style: TextStyle(
                      fontSize: 11,
                      color: muted,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                  const SizedBox(height: 4),
                  if (showDelete && onDelete != null)
                    Tooltip(
                      message: 'Delete chat',
                      child: InkWell(
                        customBorder: const CircleBorder(),
                        onTap: onDelete,
                        child: Padding(
                          padding: const EdgeInsets.all(3),
                          child: Icon(
                            Icons.delete_outline_rounded,
                            size: 17,
                            color: muted,
                          ),
                        ),
                      ),
                    )
                  else
                    // Keeps the two columns aligned whether or not the row has
                    // a delete control.
                    const SizedBox(height: 17),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class BamaLogCard extends StatelessWidget {
  const BamaLogCard({
    super.key,
    required this.conversation,
    required this.onTap,
    this.onDelete,
    this.showDelete = false,
  });

  final BamaConversation conversation;
  final VoidCallback onTap;
  final VoidCallback? onDelete;
  final bool showDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      elevation: 1,
      shadowColor: Colors.black.withValues(
        alpha: theme.brightness == Brightness.dark ? 0.4 : 0.06,
      ),
      color: theme.cardTheme.color,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.72),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: BamaLogTile(
        conversation: conversation,
        onTap: onTap,
        onDelete: onDelete,
        showDelete: showDelete,
      ),
    );
  }
}
