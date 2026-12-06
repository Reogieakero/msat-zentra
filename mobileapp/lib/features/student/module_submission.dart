import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/api_client.dart';
import '../../design/desk_theme.dart';
import '../../design/status_palette.dart';
import '../../services/portal_service.dart';
import '../../shared/identity_tile.dart';
import '../../shared/models.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';

const _blue = Color(0xFF2563EB);

/// Answer submission for one module. The chrome follows the module record
/// (ModuleDetails): identity header with circular close, status/answer pills, a
/// highlighted instruction panel and full-width blue actions.
class ModuleSubmissionSheet extends ConsumerStatefulWidget {
  final PortalModule module;
  const ModuleSubmissionSheet({super.key, required this.module});

  @override
  ConsumerState<ModuleSubmissionSheet> createState() =>
      _ModuleSubmissionSheetState();
}

class _ModuleSubmissionSheetState extends ConsumerState<ModuleSubmissionSheet> {
  final _link = TextEditingController();
  String _kind = 'link';
  XFile? _photo;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _link.text = widget.module.submissionUrl ?? '';
  }

  @override
  void dispose() {
    _link.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final url = Uri.tryParse(_link.text.trim());
    if (_kind == 'link' &&
        (url == null ||
            !['http', 'https'].contains(url.scheme) ||
            url.host.isEmpty)) {
      setState(() => _error = 'Enter a valid http or https link.');
      return;
    }
    if (_kind == 'photo' && _photo == null) {
      setState(() => _error = 'Choose a photo of your answer.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final api = ref.read(apiClientProvider);
    final termId = ref.read(portalTermIdProvider);
    final scope = termId == null
        ? ''
        : '?termId=${Uri.encodeComponent(termId)}';
    final base = '/api/student/modules/${widget.module.id}/submission';
    try {
      if (_kind == 'link') {
        await api.dio.put(
          '$base$scope',
          data: {'submissionUrl': _link.text.trim()},
        );
      } else if (_kind == 'physical') {
        await api.dio.post('$base/physical$scope');
      } else {
        final photo = _photo!;
        final bytes = await photo.readAsBytes();
        if (bytes.length > 10 * 1024 * 1024) {
          throw ApiException(
            'FILE_TOO_LARGE',
            'Choose a photo smaller than 10 MB.',
          );
        }
        await api.dio.post(
          '$base/upload$scope',
          data: FormData.fromMap({
            'kind': 'file',
            'file': MultipartFile.fromBytes(bytes, filename: photo.name),
          }),
        );
      }
      if (!mounted) return;
      ref.invalidate(studentModulesProvider);
      ref.invalidate(studentHomeProvider);
      Navigator.of(context).pop();
    } catch (e) {
      if (!mounted) return;
      setState(
        () => _error = userMessage(
          e,
          fallback: 'We couldn’t submit your answer. Please try again.',
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pickPhoto() async {
    try {
      final photo = await ImagePicker().pickImage(source: ImageSource.gallery);
      if (mounted && photo != null) setState(() => _photo = photo);
    } catch (e) {
      if (mounted) {
        setState(
          () => _error = userMessage(
            e,
            fallback: 'We couldn’t open your photos. Please try again.',
          ),
        );
      }
    }
  }

  Widget _panel(Widget child, {bool highlighted = false}) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: highlighted
          ? zWash(context, const Color(0xFFF3F9FF))
          : zCard(context),
      borderRadius: BorderRadius.circular(14),
      border: Border.all(
        color: highlighted
            ? zWash(context, const Color(0xFFBFDBFE))
            : zLine(context),
      ),
    ),
    child: child,
  );

  Widget _methodCard(String value, IconData icon, String label) {
    final selected = _kind == value;
    final blue = zLift(context, _blue);
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: selected
            ? zWash(context, const Color(0xFFEFF6FF))
            : zCard(context),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? blue : zLine(context),
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: _busy
              ? null
              : () => setState(() {
                  _kind = value;
                  _error = null;
                }),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  icon,
                  size: 18,
                  color: selected ? blue : zMutedInk(context),
                ),
                const SizedBox(height: 4),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: selected ? blue : zMutedInk(context),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final module = widget.module;
    final (statusLabel, statusTone) = switch (module.status) {
      'submitted' => ('Submitted', StatusTone.green),
      'overdue' => ('Overdue', StatusTone.red),
      'pending' => ('Pending', StatusTone.amber),
      _ => ('Posted', StatusTone.neutral),
    };
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return ColoredBox(
      color: zCard(context),
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, 12, 16, bottomInset + 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: zLift(context, _blue),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Text(
                    zInitials(module.moduleName),
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: zCard(context),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        module.moduleName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 4),
                      ZStatusPill(text: statusLabel, tone: statusTone),
                      const SizedBox(height: 4),
                      Text(
                        module.dueDate == null
                            ? 'No due date'
                            : 'Due ${formatPortalDate(module.dueDate)}',
                        style: TextStyle(
                          fontSize: 12,
                          color: zMutedInk(context),
                        ),
                      ),
                    ],
                  ),
                ),
                ZCloseButton(
                  onPressed: _busy
                      ? null
                      : () => Navigator.of(context).pop(),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1, color: zSoft(context)),
            ),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if (module.tracked)
                  const ZStatusPill(
                    text: 'ADM',
                    tone: StatusTone.violet,
                    label: 'Module type',
                  ),
                ZStatusPill(
                  text: module.submitted ? 'Answer on file' : 'No answer yet',
                  tone: module.submitted
                      ? StatusTone.green
                      : StatusTone.neutral,
                ),
              ],
            ),
            const SizedBox(height: 12),
            _panel(
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: zLift(context, _blue),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      Icons.upload_outlined,
                      color: zCard(context),
                      size: 16,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'ANSWER SUBMISSION',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: zLift(context, const Color(0xFF1E3A8A)),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          module.submitted
                              ? 'Update your answer using a link, a photo, or an in-person hand-in.'
                              : 'Hand in your answer using a link, a photo, or an in-person hand-in.',
                          style: TextStyle(
                            fontSize: 12,
                            height: 1.45,
                            color: zInk(context),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              highlighted: true,
            ),
            const SizedBox(height: 14),
            Text(
              'METHOD',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: zMutedInk(context),
                letterSpacing: 0.6,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: _methodCard('link', Icons.link, 'Link'),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _methodCard('photo', Icons.photo_outlined, 'Photo'),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _methodCard(
                    'physical',
                    Icons.handshake_outlined,
                    'In person',
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_kind == 'link')
              _panel(
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'ANSWERED MODULE LINK',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: zMutedInk(context),
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _link,
                      enabled: !_busy,
                      keyboardType: TextInputType.url,
                      style: TextStyle(fontSize: 13, color: zInk(context)),
                      decoration: InputDecoration(
                        hintText: 'https://drive.google.com/…',
                        hintStyle: TextStyle(
                          fontSize: 12,
                          color: zMutedInk(context),
                        ),
                        filled: true,
                        fillColor: zSoft(context),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 12,
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: zLine(context)),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: const BorderSide(
                            color: _blue,
                            width: 1.5,
                          ),
                        ),
                        disabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: zLine(context)),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            if (_kind == 'photo')
              _panel(
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'ANSWER PHOTO',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: zMutedInk(context),
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _busy ? null : _pickPhoto,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: zLift(context, _blue),
                        minimumSize: const Size.fromHeight(46),
                        side: BorderSide(
                          color: zLift(
                            context,
                            _blue,
                          ).withValues(alpha: 0.45),
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      icon: const Icon(Icons.photo_outlined, size: 18),
                      label: Text(
                        _photo?.name ?? 'Choose answer photo',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            if (_kind == 'physical')
              _panel(
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.check_circle_outline,
                      size: 18,
                      color: zLift(context, _blue),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Confirm that you have handed the answered module to your adviser in person.',
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.45,
                          color: zInk(context),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Theme.of(
                    context,
                  ).colorScheme.error.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: Theme.of(
                      context,
                    ).colorScheme.error.withValues(alpha: 0.3),
                  ),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.error_outline,
                      size: 16,
                      color: Theme.of(context).colorScheme.error,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _error!,
                        style: TextStyle(
                          fontSize: 12,
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _busy ? null : _submit,
              style: FilledButton.styleFrom(
                backgroundColor: _blue,
                foregroundColor: Colors.white,
                disabledBackgroundColor: _blue.withValues(alpha: 0.45),
                disabledForegroundColor: Colors.white.withValues(alpha: 0.7),
                minimumSize: const Size.fromHeight(46),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: _busy
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.upload_outlined, size: 18),
              label: Text(
                _busy
                    ? 'Submitting…'
                    : module.submitted
                    ? 'Update answer'
                    : 'Submit answer',
              ),
            ),
          ],
        ),
      ),
    );
  }
}
