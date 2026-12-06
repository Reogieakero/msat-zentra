import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../shared/user_messages.dart';
import '../../shared/zentra_date_picker.dart';
import '../adviser/schedule_timing.dart';
import 'gradebook_data.dart';

/// The value an add-assessment sheet hands back once it is filled in.
typedef AssessmentSave =
    Future<void> Function(
      String type,
      String title,
      double maxScore,
      String audience,
      DateTime dateGiven,
    );

/// Opens this class's assessments as a bottom sheet instead of navigating to
/// the dedicated screen. The sheet mirrors the student records overlay: handle,
/// title, a search field (8px radius) and flat rows. Tapping a row closes the
/// sheet and hands the assessment id to [onOpen].
void showAssessmentsOverlay(
  BuildContext context, {
  required ClassRecord record,
  required String audience,
  required ValueChanged<String> onOpen,
  required VoidCallback onAdd,
}) {
  final assessments = record.assessments
      .where((assessment) => assessment.audience == audience)
      .toList();
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    useRootNavigator: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    barrierColor: Colors.black.withValues(alpha: 0.45),
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (context) => _AssessmentsSheet(
      assessments: assessments,
      onOpen: onOpen,
      onAdd: onAdd,
    ),
  );
}

class _AssessmentsSheet extends StatefulWidget {
  const _AssessmentsSheet({
    required this.assessments,
    required this.onOpen,
    required this.onAdd,
  });

  final List<RecordAssessment> assessments;
  final ValueChanged<String> onOpen;
  final VoidCallback onAdd;

  @override
  State<_AssessmentsSheet> createState() => _AssessmentsSheetState();
}

class _AssessmentsSheetState extends State<_AssessmentsSheet> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  /// Tapping the add icon closes this list and opens the one add-assessment
  /// sheet (type cards + fields) on the next frame, so the shell navigation is
  /// not touched while this route is still animating out.
  void _openAdd() {
    final onAdd = widget.onAdd;
    Navigator.of(context).pop();
    WidgetsBinding.instance.addPostFrameCallback((_) => onAdd());
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final assessments = widget.assessments.where((assessment) {
      if (_query.isEmpty) return true;
      final type =
          assessmentTypesShort[assessment.type] ?? assessment.type;
      return assessment.title.toLowerCase().contains(_query) ||
          type.toLowerCase().contains(_query);
    }).toList();
    final media = MediaQuery.of(context);
    // Subtract the keyboard so the sheet always fits on screen and the list
    // scrolls instead of overflowing.
    final maxHeight = (media.size.height - media.viewInsets.bottom) * 0.85;
    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Row(
                children: [
                  Text(
                    'Assessments',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.2,
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Add assessment',
                    onPressed: _openAdd,
                    icon: Icon(Icons.add, size: 22, color: colors.onSurface),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: SizedBox(
                height: 40,
                child: TextField(
                  controller: _search,
                  textAlignVertical: TextAlignVertical.center,
                  style: const TextStyle(fontSize: 12),
                  decoration: InputDecoration(
                    hintText: 'Search assessments',
                    hintStyle: TextStyle(
                      fontSize: 12,
                      color: colors.onSurfaceVariant,
                    ),
                    prefixIcon: const Icon(Icons.search, size: 18),
                    suffixIcon: _search.text.isEmpty
                        ? null
                        : IconButton(
                            tooltip: 'Clear search',
                            icon: const Icon(Icons.close, size: 16),
                            onPressed: () => setState(() {
                              _search.clear();
                              _query = '';
                            }),
                          ),
                    suffixIconConstraints: const BoxConstraints(
                      minWidth: 36,
                      minHeight: 36,
                    ),
                    isDense: true,
                    filled: true,
                    fillColor: colors.surfaceContainerLow,
                    contentPadding: const EdgeInsets.symmetric(
                      vertical: 8,
                      horizontal: 12,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.outlineVariant),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: BorderSide(color: colors.primary),
                    ),
                  ),
                  onChanged: (text) =>
                      setState(() => _query = text.trim().toLowerCase()),
                ),
              ),
            ),
            const SizedBox(height: 8),
            Divider(height: 1, color: colors.outlineVariant),
            Flexible(
              child: assessments.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        _query.isEmpty
                            ? 'No assessments in this group yet.'
                            : 'No assessments match your search.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    )
                  : ListView.separated(
                      shrinkWrap: true,
                      physics: const ClampingScrollPhysics(),
                      padding: const EdgeInsets.only(bottom: 24),
                      itemCount: assessments.length,
                      separatorBuilder: (_, _) => Divider(
                        height: 1,
                        thickness: 1,
                        indent: 20,
                        endIndent: 20,
                        color: colors.outlineVariant.withValues(alpha: 0.6),
                      ),
                      itemBuilder: (context, index) {
                        final assessment = assessments[index];
                        final meta = [
                          assessmentTypesShort[assessment.type] ??
                              assessment.type,
                          if (assessment.dateGiven.isNotEmpty)
                            assessment.dateGiven,
                        ].join(' | ');
                        return InkWell(
                          onTap: () {
                            Navigator.of(context).pop();
                            widget.onOpen(assessment.id);
                          },
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        assessment.title,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w500,
                                          color: colors.onSurface,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        meta,
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: colors.onSurfaceVariant,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Text(
                                  'Max ${gradeNumber(assessment.maxScore)}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: colors.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The one add-assessment overlay: pick the type from three cards, then fill
/// the title, date and maximum score right here — no second overlay.
class AddAssessmentSheet extends StatefulWidget {
  const AddAssessmentSheet({
    super.key,
    required this.initialType,
    required this.audience,
    required this.onSave,
  });

  final String initialType;
  final String audience;
  final AssessmentSave onSave;

  @override
  State<AddAssessmentSheet> createState() => _AddAssessmentSheetState();
}

class _AddAssessmentSheetState extends State<AddAssessmentSheet> {
  static const _types = [
    ('WRITTEN_WORK', 'Written Work'),
    ('PERFORMANCE_TASK', 'Performance Task'),
    ('EXAM', 'Exam'),
  ];

  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _max = TextEditingController(text: '100');
  late String _type = widget.initialType;
  late String _audience = widget.audience;
  late DateTime _date = () {
    final now = philippineTime(DateTime.now());
    return DateTime.utc(now.year, now.month, now.day);
  }();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _max.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final selected = await showZentraDatePicker(
      context: context,
      initialDate: DateTime(_date.year, _date.month, _date.day),
      firstDate: DateTime.utc(2000),
      lastDate: DateTime.utc(2100, 12, 31),
      helpText: 'Choose assessment date',
    );
    if (selected != null && mounted && !_saving) {
      setState(
        () => _date = DateTime.utc(selected.year, selected.month, selected.day),
      );
    }
  }

  Future<void> _save() async {
    if (_saving || !_form.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.onSave(
        _type,
        _title.text.trim(),
        double.parse(_max.text.trim()),
        _audience,
        _date,
      );
      if (mounted) Navigator.of(context).pop();
    } catch (error) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = userMessage(error);
        });
      }
    }
  }

  Widget _typeCard(BuildContext context, String type, String label) {
    final scheme = Theme.of(context).colorScheme;
    final selected = _type == type;
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: _saving ? null : () => setState(() => _type = type),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 140),
          height: 58,
          padding: const EdgeInsets.symmetric(horizontal: 6),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected
                ? scheme.primary.withValues(alpha: 0.10)
                : scheme.surfaceContainerLow,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: selected ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
              color: selected ? scheme.primary : scheme.onSurface,
            ),
          ),
        ),
      ),
    );
  }

  /// Student-type field styled like the select-term screen's year picker: a
  /// transparent 46px field that opens an anchored list, not Material's
  /// zoom-style dropdown.
  Widget _studentTypeSelect(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    const options = [('regular', 'Regular'), ('adm', 'ADM')];
    final label = _audience == 'adm' ? 'ADM' : 'Regular';
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        return MenuAnchor(
          animated: true,
          crossAxisUnconstrained: false,
          alignmentOffset: const Offset(0, 4),
          style: MenuStyle(
            backgroundColor: WidgetStatePropertyAll(colors.surface),
            surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
            elevation: const WidgetStatePropertyAll(8),
            padding: const WidgetStatePropertyAll(
              EdgeInsets.symmetric(vertical: 6),
            ),
            minimumSize: WidgetStatePropertyAll(Size(width, 0)),
            maximumSize: WidgetStatePropertyAll(Size(width, 200)),
            shape: WidgetStatePropertyAll(
              RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
                side: BorderSide(color: colors.outlineVariant),
              ),
            ),
          ),
          menuChildren: [
            for (final (value, name) in options)
              MenuItemButton(
                onPressed: _saving
                    ? null
                    : () => setState(() => _audience = value),
                style: ButtonStyle(
                  backgroundColor: WidgetStateProperty.resolveWith((states) {
                    if (states.contains(WidgetState.hovered) ||
                        states.contains(WidgetState.focused)) {
                      return colors.primary.withValues(alpha: 0.08);
                    }
                    return Colors.transparent;
                  }),
                  padding: const WidgetStatePropertyAll(
                    EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                  ),
                  minimumSize: const WidgetStatePropertyAll(
                    Size.fromHeight(44),
                  ),
                ),
                trailingIcon: value == _audience
                    ? Icon(Icons.check, size: 16, color: colors.primary)
                    : null,
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: value == _audience
                        ? FontWeight.w600
                        : FontWeight.w400,
                    color: colors.onSurface,
                  ),
                ),
              ),
          ],
          builder: (context, controller, _) {
            final open = controller.isOpen;
            return Semantics(
              button: true,
              expanded: open,
              child: InkWell(
                key: const ValueKey('assessment-student-type'),
                onTap: _saving
                    ? null
                    : () => open ? controller.close() : controller.open(),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  height: 46,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    color: Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: open ? colors.primary : colors.outlineVariant,
                      width: open ? 1.5 : 1,
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: colors.onSurface,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      AnimatedRotation(
                        turns: open ? 0.5 : 0,
                        duration: const Duration(milliseconds: 160),
                        curve: Curves.easeOutCubic,
                        child: Icon(
                          Icons.keyboard_arrow_down_rounded,
                          size: 20,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final media = MediaQuery.of(context);
    final maxHeight = (media.size.height - media.viewInsets.bottom) * 0.9;
    final radius = BorderRadius.circular(8);

    InputDecoration field({String? hint, String? helper}) => InputDecoration(
      hintText: hint,
      helperText: helper,
      isDense: true,
      // Collapsed removes the decorator's built-in (48px) minimum padding so
      // the box matches the 40px search field height.
      isCollapsed: true,
      filled: true,
      fillColor: colors.surfaceContainerLow,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
      border: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: colors.outlineVariant),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: colors.outlineVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: colors.primary),
      ),
    );

    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Text(
                'Add assessment',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.2,
                ),
              ),
            ),
            const SizedBox(height: 12),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
                child: Form(
                  key: _form,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          for (final (index, option) in _types.indexed) ...[
                            if (index > 0) const SizedBox(width: 8),
                            _typeCard(context, option.$1, option.$2),
                          ],
                        ],
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'Student type',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 6),
                      _studentTypeSelect(context),
                      const SizedBox(height: 12),
                      const Text(
                        'Assessment title',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _title,
                        enabled: !_saving,
                        style: const TextStyle(fontSize: 13),
                        textAlignVertical: TextAlignVertical.center,
                        decoration: field(hint: 'e.g. Quiz 1'),
                        maxLength: 120,
                        textCapitalization: TextCapitalization.sentences,
                        validator: (text) => (text?.trim().isEmpty ?? true)
                            ? 'Enter an assessment title.'
                            : null,
                      ),
                      const SizedBox(height: 4),
                      OutlinedButton.icon(
                        onPressed: _saving ? null : _pickDate,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(44),
                          alignment: Alignment.centerLeft,
                          shape: RoundedRectangleBorder(borderRadius: radius),
                        ),
                        icon: const Icon(
                          Icons.calendar_today_outlined,
                          size: 18,
                        ),
                        label: Text(
                          'Date: ${DateFormat('MM/dd/yyyy').format(_date)}',
                        ),
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'Maximum score',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _max,
                        enabled: !_saving,
                        style: const TextStyle(fontSize: 13),
                        textAlignVertical: TextAlignVertical.center,
                        decoration: field(
                          hint: '100',
                          helper: 'Greater than 0, up to 100,000',
                        ),
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                        ),
                        textInputAction: TextInputAction.done,
                        onFieldSubmitted: (_) => _save(),
                        validator: (text) {
                          final number = double.tryParse(text?.trim() ?? '');
                          if (number == null ||
                              !number.isFinite ||
                              number <= 0 ||
                              number > 100000) {
                            return 'Enter a maximum score greater than 0 and up to 100,000.';
                          }
                          return null;
                        },
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            _error!,
                            style: TextStyle(color: colors.error, fontSize: 12),
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFF59E0B),
                          foregroundColor: const Color(0xFF422006),
                          disabledBackgroundColor: const Color(
                            0xFFF59E0B,
                          ).withValues(alpha: 0.45),
                          disabledForegroundColor: const Color(
                            0xFF422006,
                          ).withValues(alpha: 0.6),
                          minimumSize: const Size.fromHeight(46),
                          elevation: 0,
                          shape: RoundedRectangleBorder(borderRadius: radius),
                          textStyle: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        onPressed: _saving ? null : _save,
                        child: Text(_saving ? 'Adding…' : 'Add'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

