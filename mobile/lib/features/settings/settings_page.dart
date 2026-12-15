// Teacher Settings — web parity with frontend/src/app/teacher/settings.
// Sections: Profile (photo + name), the fixed login-inspired mobile
// appearance, and password. Advisory claim/release stays on the web (it needs
// the advisory code the principal shares), and the Master Teacher designation
// no longer exists.
// Served at the existing /teacher/more path (drawer + avatar point there).
// Presentation comes from design/staff_settings.dart, shared with the ADM
// coordinator desk.

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../design/staff_settings.dart';
import '../../shared/widgets.dart';
import 'settings_data.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(teacherProfileProvider);
    return StaffSettingsScaffold(
      backFallback: '/workspace/overview',
      children: [
        profile.when(
          loading: () => const ZSkeletonList(count: 2),
          error: (e, _) => ErrorView(
            message: e,
            onRetry: () => ref.invalidate(teacherProfileProvider),
          ),
          data: (p) => Column(
            children: [
              StaffProfileEditor(
                identity: StaffIdentity(
                  fullName: p.fullName,
                  photoUrl: p.photoUrl,
                ),
                onSaveName: (value) =>
                    patchTeacherProfile(ref, {'fullName': value}),
                onSavePhoto: (bytes, mime) => uploadTeacherPhoto(
                  ref,
                  'data:$mime;base64,${base64Encode(bytes)}',
                ),
              ),
              const SizedBox(height: 8),
              const StaffAppearanceSection(),
              const SizedBox(height: 8),
              const StaffPasswordEditor(),
            ],
          ),
        ),
        const SizedBox(height: 8),
        const ZCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Grade flags',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
              SizedBox(height: 4),
              Text(
                'Raise and resolve flags inside each class workspace. Overdue flags escalate to the Principal.',
                style: TextStyle(fontSize: 13),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
