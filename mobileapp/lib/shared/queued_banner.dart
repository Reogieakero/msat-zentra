// Zentra mobile — amber "waiting to sync" banner.
//
// Shared by the gradebook and the attendance record so queued schoolwork reads
// the same on both desks. Auto-sync drains the queue on its own; this is a
// momentary state, never an error.

import 'package:flutter/material.dart';

import '../design/tokens.dart';

class QueuedBanner extends StatelessWidget {
  const QueuedBanner({
    super.key,
    required this.message,
    this.title = 'Queued changes',
  });

  /// One sentence explaining what is queued and that it syncs by itself.
  final String message;
  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const amber = ZDesk.amber;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: amber.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: amber.withValues(alpha: 0.38)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
              color: amber.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(9),
            ),
            child: const Icon(
              Icons.cloud_upload_outlined,
              size: 17,
              color: amber,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: theme.colorScheme.onSurface,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  message,
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.35,
                    color: theme.colorScheme.onSurfaceVariant,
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
