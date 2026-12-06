import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/save_tasks.dart';
import '../../core/session.dart';
import '../../design/overview_theme.dart';
import '../../design/status_palette.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';
import '../../shared/identity_tile.dart';

import '../adviser/student_profile_components.dart';
import 'coordinator_data.dart';
import 'coordinator_models.dart';
import 'coordinator_saves.dart';
import 'coordinator_widgets.dart';
import '../../design/desk_theme.dart';

class CoordinatorDeviceCard extends ConsumerStatefulWidget {
  const CoordinatorDeviceCard({super.key, required this.device});
  final AdmDevice device;
  @override
  ConsumerState<CoordinatorDeviceCard> createState() => _DeviceState();
}

class _DeviceState extends ConsumerState<CoordinatorDeviceCard> {
  bool _detailsOpen = false;

  Future<void> _openDetails() async {
    if (_detailsOpen) return;
    _detailsOpen = true;
    try {
      final router = GoRouter.maybeOf(context);
      final device = widget.device;
      if (router != null) {
        await router.push<void>(
          '/coordinator/devices/detail/${Uri.encodeComponent(device.id)}',
          extra: device,
        );
      } else {
        await Navigator.of(context, rootNavigator: true).push<void>(
          MaterialPageRoute(
            builder: (_) => CoordinatorDeviceDetailPage(
              deviceId: device.id,
              initial: device,
            ),
          ),
        );
      }
    } finally {
      _detailsOpen = false;
      if (mounted) ref.invalidate(coordinatorDevicesProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.device;
    final name = d.student.isEmpty ? 'Device holder' : d.student;
    return Card(
      key: ValueKey('device-card-${d.id}'),
      margin: const EdgeInsets.only(bottom: 4),
      elevation: 0,
      color: zCard(context),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: zLine(context)),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: _openDetails,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ZIdentityTile(
                    name: name,
                    seed: d.lrn.isEmpty ? d.id : d.lrn,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        Text(
                          'LRN ${d.lrn.isEmpty ? '—' : d.lrn}',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Align(
                      alignment: Alignment.topRight,
                      child: ZStatusPill(
                        text: d.returned ? 'Returned' : 'Issued',
                        tone: d.returned ? StatusTone.green : StatusTone.blue,
                      ),
                    ),
                  ),
                ],
              ),
              Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Divider(height: 1, color: zLine(context)),
              ),
              Row(
                children: [
                  Icon(
                    LucideIcons.calendar,
                    size: 13,
                    color: zMutedInk(context),
                  ),
                  const SizedBox(width: 5),
                  Expanded(
                    child: Text(
                      d.returned
                          ? 'Returned ${admDate(d.returnedDate)}'
                          : admDate(d.issuedDate),
                      style: TextStyle(
                        fontSize: 12,
                        color: zMutedInk(context),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class CoordinatorDeviceDetailPage extends ConsumerStatefulWidget {
  const CoordinatorDeviceDetailPage({
    super.key,
    required this.deviceId,
    this.initial,
  });
  final String deviceId;
  final AdmDevice? initial;

  @override
  ConsumerState<CoordinatorDeviceDetailPage> createState() =>
      _DeviceDetailState();
}

class _DeviceDetailState extends ConsumerState<CoordinatorDeviceDetailPage> {
  bool _busy = false;

  void _close() {
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      navigator.pop();
      return;
    }
    GoRouter.maybeOf(context)?.go('/coordinator/devices');
  }

  Future<void> _returnDevice(AdmDevice device) async {
    if (_busy) return;
    final repo = ref.read(coordinatorRepositoryProvider);
    setState(() => _busy = true);
    try {
      if (!await admConfirm(
        context,
        'Record device return?',
        '${device.student} · ${device.serial}\nThe device will be marked returned today.',
      )) {
        return;
      }
      if (!mounted ||
          !identical(repo, ref.read(coordinatorRepositoryProvider))) {
        return;
      }
      // Hand the return to the app-wide save queue: the desk comes back at once
      // and the pill reports the write, like booking a parent meeting.
      ref
          .read(saveTasksProvider)
          .submit(
            title:
                'Device return · ${device.student.isEmpty ? 'ADM case' : device.student}',
            subtitle:
                '${device.serial.isEmpty ? 'No serial' : device.serial} · returned today',
            route: '/coordinator/devices',
            recovery: {'deviceId': device.id},
            action: () => runCoordinatorReturnDevice(
              repository: repo,
              deviceId: device.id,
            ),
          );
      _close();
    } catch (e) {
      if (mounted) admError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    final initial = widget.initial;
    // Always read the live device as well as the card's snapshot: another
    // coordinator (or an earlier tap) may already have returned it, and a
    // stale "Issued" card used to leave the Record return button on screen
    // only for the server to answer ALREADY_RETURNED.
    final resolved = ref.watch(coordinatorDeviceProvider(widget.deviceId));
    final device = resolved.valueOrNull ?? initial;
    Widget body;
    if (device != null) {
      body = _content(device);
    } else if (resolved.hasError) {
      body = ErrorView(
        message: isOfflineError(resolved.error!)
            ? offlineUnsavedMessage
            : resolved.error!,
        onRetry: () =>
            ref.invalidate(coordinatorDeviceProvider(widget.deviceId)),
      );
    } else if (resolved.isLoading) {
      body = const Padding(
        padding: EdgeInsets.all(16),
        child: ZSkeletonList(count: 4),
      );
    } else {
      body = const Center(child: Text('This device is no longer available.'));
    }
    return Theme(
      data: theme,
      child: Scaffold(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        appBar: AppBar(
          backgroundColor: Theme.of(context).scaffoldBackgroundColor,
          surfaceTintColor: Colors.transparent,
          scrolledUnderElevation: 0,
          shape: Border(bottom: BorderSide(color: zLine(context))),
          centerTitle: true,
          leadingWidth: 64,
          leading: ZBackButton(
            icon: const Icon(Icons.chevron_left),
            tooltip: 'Back',
            padding: EdgeInsets.zero,
            onPressed: _close,
          ),
          title: const Text('Device Details'),
        ),
        body: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: body,
          ),
        ),
      ),
    );
  }

  BoxDecoration _card(double radius) => BoxDecoration(
    color: zCard(context),
    borderRadius: BorderRadius.circular(radius),
    border: Border.all(color: zLine(context)),
  );

  Widget _content(AdmDevice d) {
    final name = d.student.isEmpty ? 'Device holder' : d.student;
    final type = _deviceType(d.type);
    final serial = d.serial.isEmpty ? '—' : d.serial;
    final notes = d.notes.trim();
    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 32),
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: _card(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: zWash(context, const Color(0xFFEAF2FF)),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: zWash(context, const Color(0xFFD4E4FF))),
                ),
                child: Icon(
                  LucideIcons.tablet,
                  size: 22,
                  color: zLift(context, Color(0xFF2563EB)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: zInk(context),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'LRN ${d.lrn.isEmpty ? '—' : d.lrn}',
                      style: TextStyle(
                        fontSize: 12,
                        color: zMutedInk(context),
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                    const SizedBox(height: 8),
                    ZStatusPill(
                      text: d.returned ? 'Returned' : 'Issued',
                      tone: d.returned ? StatusTone.green : StatusTone.blue,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Transform.rotate(
                angle: 0.12,
                child: const Icon(
                  LucideIcons.tablet,
                  size: 40,
                  color: Color(0xFFCBD9EE),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 2),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Overview',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: zInk(context),
                ),
              ),
              SizedBox(height: 5),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: zLift(context, const Color(0xFF2563EB)),
                  borderRadius: BorderRadius.all(Radius.circular(2)),
                ),
                child: SizedBox(width: 34, height: 3),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: _DeviceStatTile(
                  icon: LucideIcons.calendar,
                  label: 'Issued',
                  value: admDate(d.issuedDate),
                  foreground: zLift(context, const Color(0xFF2563EB)),
                  background: zWash(context, const Color(0xFFEAF2FF)),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _DeviceStatTile(
                  icon: LucideIcons.undo2,
                  label: 'Returned',
                  value: d.returned
                      ? admDate(d.returnedDate)
                      : 'Not returned yet',
                  foreground: d.returned
                      ? zLift(context, const Color(0xFF15803D))
                      : zLift(context, const Color(0xFFB45309)),
                  background: d.returned
                      ? zWash(context, const Color(0xFFF0FDF4))
                      : zWash(context, const Color(0xFFFFF6E5)),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _DeviceStatTile(
                  icon: LucideIcons.hash,
                  label: 'Serial Number',
                  value: serial,
                  foreground: zLift(context, const Color(0xFF7C6BD0)),
                  background: zWash(context, const Color(0xFFF3F0FF)),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: _card(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  _DeviceTitleIcon(
                    icon: LucideIcons.layers,
                    foreground: zLift(context, Color(0xFF2563EB)),
                    background: zWash(context, const Color(0xFFEAF2FF)),
                  ),
                  SizedBox(width: 8),
                  Text(
                    'Device Information',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _DeviceInfoRow(label: 'Type', value: type),
              const SizedBox(height: 12),
              Divider(height: 1, thickness: 1, color: zLine(context)),
              const SizedBox(height: 12),
              Row(
                children: [
                  _DeviceTitleIcon(
                    icon: LucideIcons.fileText,
                    foreground: zLift(context, Color(0xFFB45309)),
                    background: zWash(context, const Color(0xFFFFF6E5)),
                  ),
                  SizedBox(width: 8),
                  Text(
                    'Condition Notes',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: zInk(context),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              if (notes.isEmpty)
                Text(
                  'No condition notes recorded.',
                  style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                )
              else
                Container(
                  padding: const EdgeInsets.only(left: 10),
                  decoration: const BoxDecoration(
                    border: Border(
                      left: BorderSide(color: Color(0xFFF5B544), width: 3),
                    ),
                  ),
                  child: Text(
                    notes,
                    style: TextStyle(
                      fontSize: 12,
                      height: 1.5,
                      color: zMutedInk(context),
                    ),
                  ),
                ),
            ],
          ),
        ),
        if (!d.returned) ...[
          const SizedBox(height: 20),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: zLift(context, const Color(0xFF2563EB)),
              foregroundColor:
                  Theme.of(context).brightness == Brightness.dark
                  ? const Color(0xFF06101F)
                  : Colors.white,
              minimumSize: const Size.fromHeight(48),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            onPressed: _busy ? null : () => _returnDevice(d),
            child: Text(_busy ? 'Recording…' : 'Record return'),
          ),
        ],
        const SizedBox(height: 24),
      ],
    );
  }
}

class _DeviceStatTile extends StatelessWidget {
  const _DeviceStatTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.foreground,
    required this.background,
  });

  final IconData icon;
  final String label;
  final String value;
  final Color foreground;
  final Color background;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(10),
    decoration: BoxDecoration(
      color: zCard(context),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: zLine(context)),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 28,
          height: 28,
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(9),
          ),
          child: Icon(icon, size: 15, color: foreground),
        ),
        const SizedBox(height: 8),
        Text(
          label,
          style: TextStyle(fontSize: 11, color: zMutedInk(context)),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: zInk(context),
          ),
        ),
      ],
    ),
  );
}

class _DeviceInfoRow extends StatelessWidget {
  const _DeviceInfoRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        label,
        style: TextStyle(fontSize: 12, color: zMutedInk(context)),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Text(
          value,
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: zInk(context),
          ),
        ),
      ),
    ],
  );
}

class _DeviceTitleIcon extends StatelessWidget {
  const _DeviceTitleIcon({
    required this.icon,
    required this.foreground,
    required this.background,
  });

  final IconData icon;
  final Color foreground;
  final Color background;

  @override
  Widget build(BuildContext context) => Container(
    width: 28,
    height: 28,
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(9),
    ),
    child: Icon(icon, size: 15, color: foreground),
  );
}

/// The registry stores one free-text `deviceType` field. The type is the part
/// before the `·` separator (the remainder was the display/OS/storage specs the
/// desk no longer shows); never invent a label when the value is empty.
String _deviceType(String raw) {
  final type = raw.split('·').first.trim();
  return type.isEmpty ? '—' : type;
}

class CoordinatorIssueDevicePage extends ConsumerStatefulWidget {
  const CoordinatorIssueDevicePage({super.key});
  @override
  ConsumerState<CoordinatorIssueDevicePage> createState() => _IssueState();
}

class _IssueState extends ConsumerState<CoordinatorIssueDevicePage> {
  String _q = '';
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _close() => admClose(context, '/coordinator/devices');

  Future<void> _pick(AdmCaseRow row) async {
    final repo = ref.read(coordinatorRepositoryProvider);
    final saved = await admPush<bool>(
      context,
      CoordinatorIssueDeviceForm(row: row, repository: repo),
    );
    if (saved == true && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final theme = overviewScreenTheme(Theme.of(context));
    final scope = ref.watch(coordinatorScopeProvider).asData?.value;
    final query = (desk: 'deviceCandidates', page: 1, q: _q, filter: '');
    return Theme(
      data: theme,
      child: Scaffold(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        appBar: AppBar(
          backgroundColor: Theme.of(context).scaffoldBackgroundColor,
          surfaceTintColor: Colors.transparent,
          scrolledUnderElevation: 0,
          shape: Border(bottom: BorderSide(color: zLine(context))),
          centerTitle: true,
          leadingWidth: 64,
          leading: ZBackButton(
            icon: const Icon(Icons.chevron_left),
            tooltip: 'Back',
            padding: EdgeInsets.zero,
            onPressed: _close,
          ),
          title: const Text('Issue Device'),
        ),
        body: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 32),
              children: [
                const ZContentHeader(
                  title: 'Choose approved learner',
                  icon: LucideIcons.tablet,
                  description: 'Only principal-approved learners without an issued device can be selected.',
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (scope != null && scope.schoolYearName.isNotEmpty)
                      ZScopePill(
                        text: scope.schoolYearName,
                        kind: ScopePillKind.schoolYear,
                        compact: true,
                      ),
                    if (scope?.termNumber != null)
                      ZScopePill(
                        text: 'Term ${scope!.termNumber}',
                        kind: ScopePillKind.term,
                        compact: true,
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: 40,
                  child: TextField(
                    controller: _search,
                    textAlignVertical: TextAlignVertical.center,
                    textInputAction: TextInputAction.search,
                    style: const TextStyle(fontSize: 12),
                    decoration: InputDecoration(
                      hintText: 'Search learner or LRN',
                      prefixIcon: const Icon(Icons.search, size: 20),
                      suffixIcon: _search.text.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Clear search',
                              icon: const Icon(Icons.close, size: 16),
                              onPressed: () => setState(() {
                                _search.clear();
                                _q = '';
                              }),
                            ),
                      suffixIconConstraints: const BoxConstraints(
                        minWidth: 36,
                        minHeight: 36,
                      ),
                      isDense: true,
                      filled: true,
                      fillColor: theme.colorScheme.surfaceContainerLow,
                      contentPadding: const EdgeInsets.symmetric(
                        vertical: 8,
                        horizontal: 16,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(999),
                        borderSide: BorderSide(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(999),
                        borderSide: BorderSide(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(999),
                        borderSide: BorderSide(
                          color: theme.colorScheme.primary,
                        ),
                      ),
                    ),
                    onChanged: (text) => setState(() {
                      _q = text.trim();
                    }),
                  ),
                ),
                const SizedBox(height: 12),
                AdmAsync(
                  value: ref.watch(coordinatorListProvider(query)),
                  retry: () => ref.invalidate(coordinatorListProvider(query)),
                  builder: (data) {
                    final candidates = data.rows
                        .where(
                          (row) =>
                              row.devicesIssued == 0 &&
                              row.approvedBy.isNotEmpty,
                        )
                        .toList(growable: false);
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          'Showing ${candidates.length} ${candidates.length == 1 ? 'learner' : 'learners'}',
                          style: TextStyle(
                            fontSize: 12,
                            color: zMutedInk(context),
                          ),
                        ),
                        const SizedBox(height: 8),
                        if (candidates.isEmpty)
                          const ZEmpty(
                            icon: LucideIcons.users,
                            title: 'No approved learners found',
                            subtitle:
                                'Approved learners without an issued device appear here.',
                          ),
                        for (final row in candidates)
                          _LearnerCandidateCard(
                            key: ValueKey('device-candidate-${row.id}'),
                            row: row,
                            onTap: () => _pick(row),
                          ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Dedicated Issue device form: learner identity, device details and a pinned
/// issue action, styled like the ADM meeting and Grade Record screens.
class CoordinatorIssueDeviceForm extends ConsumerStatefulWidget {
  const CoordinatorIssueDeviceForm({
    super.key,
    required this.row,
    required this.repository,
  });

  final AdmCaseRow row;
  final CoordinatorRepository repository;

  @override
  ConsumerState<CoordinatorIssueDeviceForm> createState() =>
      _IssueDeviceFormState();
}

class _IssueDeviceFormState extends ConsumerState<CoordinatorIssueDeviceForm> {
  final _form = GlobalKey<FormState>();
  final _type = TextEditingController();
  final _serial = TextEditingController();
  final _notes = TextEditingController();
  bool _busy = false, _allowPop = false, _dirty = false;
  String? _error;

  Future<void> _close() async {
    if (_busy) return;
    if (_dirty &&
        !await admConfirm(
          context,
          'Discard changes?',
          'The device details you entered will be lost.',
        )) {
      return;
    }
    if (mounted) {
      setState(() => _allowPop = true);
      Navigator.pop(context);
    }
  }

  Future<void> _copyLrn() async {
    final lrn = widget.row.lrn;
    if (lrn.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: lrn));
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('LRN copied.')));
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    final repo = widget.repository;
    if (!identical(repo, ref.read(coordinatorRepositoryProvider))) {
      setState(() => _error = 'Your session changed. Reopen this form.');
      return;
    }
    final type = _type.text.trim();
    final serial = _serial.text.trim();
    final notes = _notes.text.trim();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // The approvals recheck and the write run behind the desk; the issued
      // learner is reported on the save pill, never assumed here.
      ref
          .read(saveTasksProvider)
          .submit(
            title:
                'Issue device · ${widget.row.student.isEmpty ? 'ADM case' : widget.row.student}',
            subtitle: '$type · $serial',
            route: '/coordinator/devices',
            recovery: {
              'caseId': widget.row.id,
              'deviceType': type,
              'deviceSerial': serial,
              'conditionNotes': notes,
            },
            action: () => runCoordinatorIssueDevice(
              repository: repo,
              learner: widget.row,
              type: type,
              serial: serial,
              notes: notes,
            ),
          );
      if (!mounted) return;
      setState(() => _allowPop = true);
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = userMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _type.dispose();
    _serial.dispose();
    _notes.dispose();
    super.dispose();
  }

  String? _required(String? text, String label) {
    final value = text?.trim() ?? '';
    return value.isEmpty ? 'Enter the $label.' : null;
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.loggedIn || auth.role != 'adm_coordinator') {
      return const Scaffold(body: Center(child: Text('Please sign in again.')));
    }
    final row = widget.row;
    final scope = ref.watch(coordinatorScopeProvider).asData?.value;
    return Theme(
      data: overviewScreenTheme(Theme.of(context)),
      child: Builder(
        builder: (context) => PopScope(
          canPop: _allowPop || (!_busy && !_dirty),
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) _close();
          },
          child: Scaffold(
            backgroundColor: Theme.of(context).scaffoldBackgroundColor,
            appBar: AppBar(
              backgroundColor: Theme.of(context).scaffoldBackgroundColor,
              surfaceTintColor: Colors.transparent,
              scrolledUnderElevation: 0,
              shape: Border(bottom: BorderSide(color: zLine(context))),
              centerTitle: true,
              leadingWidth: 64,
              leading: ZBackButton(
                icon: const Icon(Icons.chevron_left),
                tooltip: 'Back',
                padding: EdgeInsets.zero,
                onPressed: _busy ? null : _close,
              ),
              title: const Text('Issue device'),
            ),
            body: Column(
              children: [
                Expanded(
                  child: Align(
                    alignment: Alignment.topCenter,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 760),
                      child: Form(
                        key: _form,
                        onChanged: () => setState(() => _dirty = true),
                        child: ListView(
                          padding: const EdgeInsets.fromLTRB(12, 16, 12, 32),
                          children: [
                            const ZContentHeader(
                              title: 'Issue device',
                              icon: LucideIcons.tablet,
                              description:
                                  'Record the device type, serial number and condition before handing it to the learner.',
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                if (scope != null &&
                                    scope.schoolYearName.isNotEmpty)
                                  ZScopePill(
                                    text: scope.schoolYearName,
                                    kind: ScopePillKind.schoolYear,
                                    compact: true,
                                  ),
                                if (scope?.termNumber != null)
                                  ZScopePill(
                                    text: 'Term ${scope!.termNumber}',
                                    kind: ScopePillKind.term,
                                    compact: true,
                                  ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            StudentIdentityCard(
                              name: row.student.isEmpty
                                  ? 'ADM case'
                                  : row.student,
                              lrn: row.lrn,
                              subtitle:
                                  'ADM device issuance · ${admLabel(row.stage)}',
                              onCopyLrn: _copyLrn,
                              meta: [
                                if (row.grade.isNotEmpty)
                                  ZScopePill(
                                    text: row.grade,
                                    kind: ScopePillKind.grade,
                                    compact: true,
                                  ),
                                ZStatusPill(
                                  text: row.status.label,
                                  tone: admCaseStatusTone(row.status.key),
                                ),
                              ],
                            ),
                            const StudentSectionHeader(
                              icon: LucideIcons.tablet,
                              title: 'Device details',
                            ),
                            StudentSectionCard(
                              padded: true,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  TextFormField(
                                    key: const ValueKey('issue-device-type'),
                                    controller: _type,
                                    enabled: !_busy,
                                    maxLength: 120,
                                    textInputAction: TextInputAction.next,
                                    decoration: const InputDecoration(
                                      labelText: 'Device type',
                                      hintText:
                                          'Learning tablet · 10.1" Android 14, 64GB',
                                      border: OutlineInputBorder(),
                                    ),
                                    validator: (value) =>
                                        _required(value, 'device type'),
                                  ),
                                  const SizedBox(height: 4),
                                  TextFormField(
                                    key: const ValueKey('issue-device-serial'),
                                    controller: _serial,
                                    enabled: !_busy,
                                    maxLength: 120,
                                    textCapitalization:
                                        TextCapitalization.characters,
                                    textInputAction: TextInputAction.next,
                                    decoration: const InputDecoration(
                                      labelText: 'Serial number',
                                      hintText: 'Printed on the device label',
                                      border: OutlineInputBorder(),
                                    ),
                                    validator: (value) =>
                                        _required(value, 'serial number'),
                                  ),
                                  const SizedBox(height: 4),
                                  TextFormField(
                                    key: const ValueKey('issue-device-notes'),
                                    controller: _notes,
                                    enabled: !_busy,
                                    minLines: 3,
                                    maxLines: 5,
                                    maxLength: 1000,
                                    decoration: const InputDecoration(
                                      labelText: 'Condition notes (optional)',
                                      hintText:
                                          'Scratches, missing accessories, screen condition…',
                                      border: OutlineInputBorder(),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: zWash(
                                  context,
                                  const Color(0xFFEAF2FF),
                                ),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: zWash(
                                    context,
                                    const Color(0xFFD4E4FF),
                                  ),
                                ),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Icon(
                                    LucideIcons.info,
                                    size: 16,
                                    color: zLift(
                                      context,
                                      const Color(0xFF2563EB),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      'The issue date is recorded automatically. A learner can hold one device at a time.',
                                      style: TextStyle(
                                        fontSize: 12,
                                        height: 1.4,
                                        color: zMutedInk(context),
                                      ),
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
                ),
                _footer(context),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _footer(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: zCard(context),
      border: Border(top: BorderSide(color: zLine(context))),
    ),
    padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
    child: SafeArea(
      top: false,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_error != null) ...[
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: zWash(context, const Color(0xFFFFF5F5)),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: zWash(context, const Color(0xFFFBD5D5)),
                ),
              ),
              child: Text(
                _error!,
                style: TextStyle(
                  fontSize: 12,
                  height: 1.4,
                  color: zDangerText(Theme.of(context)),
                ),
              ),
            ),
          ],
          FilledButton(
            onPressed: _busy ? null : _save,
            style: FilledButton.styleFrom(
              backgroundColor: zLift(context, const Color(0xFF2563EB)),
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(46),
            ),
            child: Text(_busy ? 'Issuing…' : 'Issue device'),
          ),
          const SizedBox(height: 8),
          Text(
            'Online only. The device is marked issued only after the server confirms it.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 11,
              height: 1.35,
              color: zMutedInk(context),
            ),
          ),
        ],
      ),
    ),
  );
}

class _LearnerCandidateCard extends StatelessWidget {
  const _LearnerCandidateCard({
    super.key,
    required this.row,
    required this.onTap,
  });

  final AdmCaseRow row;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final name = row.student.isEmpty ? 'Learner' : row.student;
    final available = onTap != null;
    return Card(
      margin: const EdgeInsets.only(bottom: 4),
      elevation: 0,
      color: zCard(context),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: zLine(context)),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ZIdentityTile(
                    name: name,
                    seed: row.lrn.isEmpty ? row.id : row.lrn,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: zInk(context),
                          ),
                        ),
                        Text(
                          'LRN ${row.lrn.isEmpty ? '—' : row.lrn}',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Align(
                      alignment: Alignment.topRight,
                      child: ZStatusPill(
                        text: available ? 'Available' : 'Device issued',
                        tone: available ? StatusTone.blue : StatusTone.neutral,
                      ),
                    ),
                  ),
                ],
              ),
              Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Divider(height: 1, color: zLine(context)),
              ),
              Row(
                children: [
                  Icon(
                    LucideIcons.tablet,
                    size: 13,
                    color: available
                        ? zMutedInk(context)
                        : const Color(0xFFB6C1D4),
                  ),
                  const SizedBox(width: 5),
                  Expanded(
                    child: Text(
                      available
                          ? 'Ready to issue a device'
                          : 'A device is already recorded',
                      style: TextStyle(
                        fontSize: 12,
                        color: zMutedInk(context),
                      ),
                    ),
                  ),
                  if (available)
                    Icon(
                      Icons.chevron_right,
                      size: 18,
                      color: zMutedInk(context),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
