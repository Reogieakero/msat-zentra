import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_client.dart';
import '../../design/desk_theme.dart';
import '../../design/status_palette.dart';
import '../../services/portal_service.dart';
import '../../shared/models.dart';
import '../../shared/user_messages.dart';
import '../../shared/widgets.dart';

const _blue = Color(0xFF2563EB);

/// File types the backend accepts for a reflection attachment.
const selfReflectionExtensions = [
  'pdf',
  'doc',
  'docx',
  'jpg',
  'jpeg',
  'png',
  'webp',
];

IconData selfReflectionIcon(String kind) => switch (kind) {
  'file' => Icons.attach_file,
  'physical' => Icons.handshake_outlined,
  _ => Icons.link,
};

String _hostOf(String url) {
  final uri = Uri.tryParse(url);
  if (uri == null || uri.host.isEmpty) return url;
  return uri.host + (uri.path == '/' ? '' : uri.path);
}

/// Opens the entry's link/file in the device browser. Physical hand-ins have
/// nothing to open, so the caller gets a plain-language note instead.
Future<void> openSelfReflectionEntry(
  BuildContext context,
  PortalSelfReflectionEntry entry,
) async {
  final raw = entry.openUrl;
  if (raw.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          entry.isPhysical
              ? 'This reflection was handed to your adviser in person.'
              : 'No link or file is attached to this reflection.',
        ),
      ),
    );
    return;
  }
  final uri = Uri.tryParse(raw);
  if (uri == null ||
      !await launchUrl(uri, mode: LaunchMode.externalApplication)) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('We couldn’t open this reflection link.')),
    );
  }
}

/// One reflection entry card shared by the learner feed and the adviser's
/// per-learner record. Shows the method, date, attachment and note.
class SelfReflectionEntryTile extends StatelessWidget {
  const SelfReflectionEntryTile({super.key, required this.entry, this.onOpen});

  final PortalSelfReflectionEntry entry;
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final hasUrl = entry.openUrl.isNotEmpty;
    final tone = switch (entry.submissionKind) {
      'file' => StatusTone.violet,
      'physical' => StatusTone.amber,
      _ => StatusTone.blue,
    };
    final methodColors = statusColors(tone, theme);
    final title = switch (entry.submissionKind) {
      'file' =>
        entry.fileName?.trim().isNotEmpty == true
            ? entry.fileName!.trim()
            : 'Attached file',
      'physical' => 'Written reflection',
      _ =>
        entry.submissionUrl?.trim().isNotEmpty == true
            ? _hostOf(entry.submissionUrl!.trim())
            : 'Link reflection',
    };
    final note = entry.remarks?.trim() ?? '';
    final openLabel = entry.fileUrl != null ? 'Open file' : 'Open link';
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 1,
      shadowColor: Colors.black.withValues(
        alpha: theme.brightness == Brightness.dark ? 0.4 : 0.06,
      ),
      color: zCard(context),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.72),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: hasUrl
            ? (onOpen ?? () => openSelfReflectionEntry(context, entry))
            : null,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: methodColors.background,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      selfReflectionIcon(entry.submissionKind),
                      size: 20,
                      color: methodColors.foreground,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                              color: zInk(context),
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            entry.methodLabel,
                            style: TextStyle(
                              fontSize: 12,
                              color: zMutedInk(context),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: ZStatusPill(
                      text: 'Submitted',
                      tone: StatusTone.green,
                    ),
                  ),
                ],
              ),
              if (note.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
                  decoration: BoxDecoration(
                    color: zSoft(context),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: zLine(context)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        Icons.format_quote,
                        size: 15,
                        color: zMutedInk(context),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          note,
                          style: TextStyle(
                            fontSize: 12,
                            height: 1.5,
                            color: zInk(context),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 10),
              Divider(height: 1, color: zLine(context)),
              const SizedBox(height: 6),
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
                      formatPortalDateTime(entry.submittedAt),
                      style: TextStyle(fontSize: 12, color: zMutedInk(context)),
                    ),
                  ),
                  if (hasUrl)
                    TextButton.icon(
                      onPressed:
                          onOpen ??
                          () => openSelfReflectionEntry(context, entry),
                      icon: Icon(
                        entry.fileUrl != null
                            ? Icons.attach_file
                            : Icons.open_in_new,
                        size: 14,
                      ),
                      label: Text(
                        openLabel,
                        style: const TextStyle(fontSize: 12),
                      ),
                      style: TextButton.styleFrom(
                        foregroundColor: zLift(context, _blue),
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        minimumSize: const Size(0, 36),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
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

/// A picked attachment held in memory until the learner submits.
class SelfReflectionPickedFile {
  final String name;
  final List<int> bytes;
  const SelfReflectionPickedFile({required this.name, required this.bytes});
}

/// Composer for one new reflection entry. Mirrors the ADM module answer sheet:
/// Link / File / Photo / In person, then a note and one submit action.
class SelfReflectionComposerSheet extends ConsumerStatefulWidget {
  const SelfReflectionComposerSheet({super.key, this.pickFile, this.pickPhoto});

  /// Test seams; production uses the platform pickers below.
  final Future<SelfReflectionPickedFile?> Function()? pickFile;
  final Future<XFile?> Function()? pickPhoto;

  @override
  ConsumerState<SelfReflectionComposerSheet> createState() =>
      _SelfReflectionComposerSheetState();
}

class _SelfReflectionComposerSheetState
    extends ConsumerState<SelfReflectionComposerSheet> {
  final _link = TextEditingController();
  final _note = TextEditingController();
  String _kind = 'link';
  SelfReflectionPickedFile? _file;
  XFile? _photo;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _link.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<SelfReflectionPickedFile?> _pickFile() async {
    if (widget.pickFile != null) return widget.pickFile!();
    final picked = await FilePicker.pickFile(
      type: FileType.custom,
      allowedExtensions: selfReflectionExtensions,
    );
    if (picked == null) return null;
    final bytes = await picked.readAsBytes();
    return SelfReflectionPickedFile(name: picked.name, bytes: bytes);
  }

  Future<XFile?> _pickPhoto() async {
    if (widget.pickPhoto != null) return widget.pickPhoto!();
    return ImagePicker().pickImage(source: ImageSource.gallery);
  }

  Future<void> _chooseFile() async {
    try {
      final picked = await _pickFile();
      if (picked != null && mounted) {
        if (picked.bytes.length > 10 * 1024 * 1024) {
          setState(() => _error = 'Choose a file smaller than 10 MB.');
          return;
        }
        setState(() {
          _file = picked;
          _error = null;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(
        () => _error = userMessage(
          e,
          fallback: 'We couldn’t open your files. Please try again.',
        ),
      );
    }
  }

  Future<void> _choosePhoto() async {
    try {
      final picked = await _pickPhoto();
      if (picked != null && mounted) {
        setState(() {
          _photo = picked;
          _error = null;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(
        () => _error = userMessage(
          e,
          fallback: 'We couldn’t open your photos. Please try again.',
        ),
      );
    }
  }

  Future<void> _submit() async {
    final note = _note.text.trim();
    if (note.length > 1000) {
      setState(() => _error = 'Keep your note under 1,000 characters.');
      return;
    }
    if (_kind == 'link') {
      final url = Uri.tryParse(_link.text.trim());
      if (url == null ||
          !['http', 'https'].contains(url.scheme) ||
          url.host.isEmpty) {
        setState(() => _error = 'Enter a valid http or https link.');
        return;
      }
    }
    if (_kind == 'file' && _file == null) {
      setState(() => _error = 'Choose the file you want to submit.');
      return;
    }
    if (_kind == 'photo' && _photo == null) {
      setState(() => _error = 'Choose a photo of your reflection.');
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
    final base = '/api/student/self-reflection';
    try {
      if (_kind == 'link') {
        await api.dio.post(
          '$base$scope',
          data: {
            'submissionUrl': _link.text.trim(),
            if (note.isNotEmpty) 'remarks': note,
          },
        );
      } else if (_kind == 'physical') {
        await api.dio.post(
          '$base/physical$scope',
          data: {'remarks': note.isEmpty ? null : note},
        );
      } else {
        final List<int> bytes;
        final String name;
        if (_kind == 'file') {
          bytes = _file!.bytes;
          name = _file!.name;
        } else {
          bytes = await _photo!.readAsBytes();
          name = _photo!.name;
        }
        if (bytes.length > 10 * 1024 * 1024) {
          throw ApiException(
            'FILE_TOO_LARGE',
            'Choose a file smaller than 10 MB.',
          );
        }
        await api.dio.post(
          '$base/upload$scope',
          data: FormData.fromMap({
            'kind': 'file',
            if (note.isNotEmpty) 'remarks': note,
            'file': MultipartFile.fromBytes(bytes, filename: name),
          }),
        );
      }
      if (!mounted) return;
      ref.invalidate(studentSelfReflectionsProvider);
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(
        () => _error = userMessage(
          e,
          fallback: 'We couldn’t submit your reflection. Please try again.',
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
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
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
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

  Widget _textField({
    required TextEditingController controller,
    required String hint,
    int maxLines = 1,
    int? maxLength,
    TextInputType? keyboardType,
  }) {
    return TextField(
      controller: controller,
      enabled: !_busy,
      maxLines: maxLines,
      maxLength: maxLength,
      keyboardType: keyboardType,
      style: TextStyle(fontSize: 13, color: zInk(context)),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(fontSize: 12, color: zMutedInk(context)),
        filled: true,
        fillColor: zSoft(context),
        counterText: '',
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
          borderSide: const BorderSide(color: _blue, width: 1.5),
        ),
        disabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: zLine(context)),
        ),
      ),
    );
  }

  Widget _label(String text) => Text(
    text,
    style: TextStyle(
      fontSize: 11,
      fontWeight: FontWeight.w700,
      color: zMutedInk(context),
      letterSpacing: 0.5,
    ),
  );

  @override
  Widget build(BuildContext context) {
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
                  decoration: BoxDecoration(
                    color: zLift(context, _blue),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    Icons.menu_book_outlined,
                    color: zCard(context),
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'New self reflection',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: zInk(context),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Your adviser can see what you submit.',
                        style: TextStyle(
                          fontSize: 12,
                          color: zMutedInk(context),
                        ),
                      ),
                    ],
                  ),
                ),
                ZCloseButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1, color: zSoft(context)),
            ),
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
                          'REFLECTION ENTRY',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: zLift(context, const Color(0xFF1E3A8A)),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Add a link, upload a PDF/Word file or photo, or confirm you handed a written reflection to your adviser.',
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
            _label('METHOD'),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(child: _methodCard('link', Icons.link, 'Link')),
                const SizedBox(width: 8),
                Expanded(child: _methodCard('file', Icons.attach_file, 'File')),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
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
                    _label('REFLECTION LINK'),
                    const SizedBox(height: 8),
                    _textField(
                      controller: _link,
                      hint: 'https://docs.google.com/…',
                      keyboardType: TextInputType.url,
                    ),
                  ],
                ),
              ),
            if (_kind == 'file')
              _panel(
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _label('REFLECTION FILE'),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _busy ? null : _chooseFile,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: zLift(context, _blue),
                        minimumSize: const Size.fromHeight(46),
                        side: BorderSide(
                          color: zLift(context, _blue).withValues(alpha: 0.45),
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      icon: const Icon(Icons.attach_file, size: 18),
                      label: Text(
                        _file?.name ?? 'Choose file (PDF, Word, photo)',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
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
                    _label('REFLECTION PHOTO'),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _busy ? null : _choosePhoto,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: zLift(context, _blue),
                        minimumSize: const Size.fromHeight(46),
                        side: BorderSide(
                          color: zLift(context, _blue).withValues(alpha: 0.45),
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      icon: const Icon(Icons.photo_outlined, size: 18),
                      label: Text(
                        _photo?.name ?? 'Choose reflection photo',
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
                        'Confirm that you have handed a written reflection to your adviser in person.',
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
            const SizedBox(height: 14),
            _label('NOTE (OPTIONAL)'),
            const SizedBox(height: 8),
            _textField(
              controller: _note,
              hint: 'What is this reflection about?',
              maxLines: 3,
              maxLength: 1000,
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.error
                      .withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: Theme.of(context).colorScheme.error
                        .withValues(alpha: 0.3),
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
              label: Text(_busy ? 'Submitting…' : 'Submit reflection'),
            ),
          ],
        ),
      ),
    );
  }
}
