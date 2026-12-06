import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/api_client.dart';
import '../../core/session.dart';
import '../../design/tokens.dart';
import '../../shared/models.dart';
import '../../shared/widgets.dart';

int _count(Object? value) => value is num && value >= 0 ? value.toInt() : 0;

class AttendanceInsightDay {
  AttendanceInsightDay(Map<String, dynamic> json)
    : date = json['date']?.toString() ?? '',
      label = json['label']?.toString() ?? '',
      counts = {
        'Present': _count(json['present']),
        'Late': _count(json['late']),
        'Absent': _count(json['absent']),
        'Excused': _count(json['excused']),
      },
      rate = json['rate'] is num ? (json['rate'] as num).toDouble() : null;
  final String date, label;
  final Map<String, int> counts;
  final double? rate;
  int get marked => counts.values.fold(0, (a, b) => a + b);
}

class OverviewInsights {
  OverviewInsights.fromJson(Map<String, dynamic> json)
    : population = json['populationLabel']?.toString() ?? 'learners',
      risk = {
        for (final key in ['high', 'moderate', 'low', 'unassessed'])
          key: _count((json['riskMix'] as Map?)?[key]),
      },
      days = [
        for (final raw in json['series'] as List? ?? [])
          AttendanceInsightDay(Map<String, dynamic>.from(raw as Map)),
      ];
  final String population;
  final Map<String, int> risk;
  final List<AttendanceInsightDay> days;
}

final overviewInsightsProvider = FutureProvider.autoDispose<OverviewInsights>((
  ref,
) async {
  final auth = ref.watch(authProvider);
  final term = ref.watch(termProvider);
  if (!auth.loggedIn || term == null) {
    throw ApiException(
      'NO_SCOPE',
      'Sign in and select a term to view insights.',
    );
  }
  final api = ref.watch(apiClientProvider);
  final cancel = CancelToken();
  ref.onDispose(() => cancel.cancel());
  try {
    final response = await api.dio.get(
      '/api/teacher/overview/insights',
      // The API validates 7–30 days and the cache warmup prefetches 14, so
      // request 14 and let the attendance chart slice its own last 5 days.
      queryParameters: {'days': 14},
      cancelToken: cancel,
    );
    if (response.data is! Map ||
        response.data['riskMix'] is! Map ||
        response.data['series'] is! List) {
      throw const FormatException('Invalid overview insights');
    }
    return OverviewInsights.fromJson(
      Map<String, dynamic>.from(response.data as Map),
    );
  } on DioException catch (error) {
    throw api.toApiException(error);
  }
});

// Risk levels use the web risk dot palette (lib/risk/status.ts) and the
// attendance marks use the web chart fills (teacher-overview-charts.tsx), so
// the Overview charts read the same colour on both clients.
const _riskColors = {
  'high': ZTokens.riskHigh,
  'moderate': ZTokens.riskModerate,
  'low': ZTokens.riskLow,
};
const _attendanceFills = {
  'Present': Color(0xFF22C55E),
  'Late': Color(0xFFF59E0B),
  'Absent': Color(0xFFEF4444),
  'Excused': Color(0xFF3B82F6),
};
String _label(String value) => '${value[0].toUpperCase()}${value.substring(1)}';

class OverviewRiskMix extends StatelessWidget {
  const OverviewRiskMix({super.key, required this.insights});
  final OverviewInsights insights;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = insights.risk.values.fold(0, (a, b) => a + b);
    if (total == 0) {
      return Text(
        'No risk snapshots yet.',
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      );
    }
    return OverviewDonut(
      centerValue: '$total',
      centerLabel: insights.population,
      // Unassessed learners are omitted from the legend/arcs but stay in the
      // total, so the track reads as the "not yet assessed" remainder.
      slices: [
        for (final key in const ['high', 'moderate', 'low'])
          OverviewDonutSlice(
            label: _label(key),
            value: insights.risk[key] ?? 0,
            color: _riskColors[key]!,
          ),
      ],
    );
  }
}

/// One arc of an [OverviewDonut]: a count in its status color.
class OverviewDonutSlice {
  const OverviewDonutSlice({
    required this.label,
    required this.value,
    required this.color,
  });
  final String label;
  final int value;
  final Color color;
}

/// Ring chart with a centered total and a value legend — the shared shape of
/// the Overview "Risk mix" and "Risk factors" cards. The donut sits
/// above its legend so it reads the same in a half-width phone card.
class OverviewDonut extends StatelessWidget {
  const OverviewDonut({
    super.key,
    required this.slices,
    required this.centerValue,
    required this.centerLabel,
  });
  final List<OverviewDonutSlice> slices;
  final String centerValue;
  final String centerLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = slices.fold(0, (n, slice) => n + slice.value);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: SizedBox.square(
            dimension: 104,
            child: CustomPaint(
              painter: _DonutPainter(
                slices: slices,
                total: total,
                track: theme.colorScheme.surfaceContainerHighest,
              ),
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      centerValue,
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                    Text(
                      centerLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelSmall?.copyWith(
                        fontSize: 10,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < slices.length; i++) ...[
          if (i > 0) const SizedBox(height: 7),
          Row(
            children: [
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: slices[i].color,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  slices[i].label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelSmall?.copyWith(
                    fontSize: 10,
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Text(
                '${slices[i].value}',
                maxLines: 1,
                style: theme.textTheme.labelSmall?.copyWith(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  color: theme.colorScheme.onSurface,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }
}

class _DonutPainter extends CustomPainter {
  _DonutPainter({
    required this.slices,
    required this.total,
    required this.track,
  });
  final List<OverviewDonutSlice> slices;
  final int total;
  final Color track;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 11.0;
    final center = size.center(Offset.zero);
    final radius = (size.shortestSide - stroke) / 2;
    final rect = Rect.fromCircle(center: center, radius: radius);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = track;
    canvas.drawCircle(center, radius, paint);
    var start = -math.pi / 2;
    const gap = 0.03;
    for (final slice in slices) {
      if (slice.value <= 0) continue;
      final sweep = slice.value / total * 2 * math.pi;
      paint.color = slice.color;
      canvas.drawArc(
        rect,
        start + gap / 2,
        math.max(sweep - gap, 0.01),
        false,
        paint,
      );
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(_DonutPainter old) =>
      old.total != total || old.track != track || old.slices != slices;
}

/// Day-by-day attendance as a stacked area chart — present marks (green) below
/// absent marks (red), the same reading as the web overview board.
class OverviewDailyAttendance extends StatelessWidget {
  const OverviewDailyAttendance({super.key, required this.insights});
  final OverviewInsights insights;
  @override
  Widget build(BuildContext context) {
    if (insights.days.isEmpty) {
      return const ZEmpty(
        compact: true,
        icon: LucideIcons.activity,
        title: 'No school days in range yet.',
      );
    }
    final days = insights.days.length > 5
        ? insights.days.sublist(insights.days.length - 5)
        : insights.days;
    final theme = Theme.of(context);
    final labelStyle = theme.textTheme.labelSmall!.copyWith(
      fontSize: 10,
      color: theme.colorScheme.onSurfaceVariant,
    );
    return Semantics(
      label: days
          .map(
            (day) =>
                '${day.date}: ${day.counts.entries.map((e) => '${e.key} ${e.value}').join(', ')}, ${day.rate == null ? 'no marks' : '${day.rate!.round()} percent'}',
          )
          .join('; '),
      child: SizedBox(
        height: 180,
        child: CustomPaint(
          painter: _AttendanceAreaPainter(
            days: days,
            presentColor: _attendanceFills['Present']!,
            absentColor: _attendanceFills['Absent']!,
            gridColor: theme.colorScheme.outline.withValues(alpha: 0.35),
            labelStyle: labelStyle,
          ),
        ),
      ),
    );
  }
}

/// Stacked present/absent areas over the school days in range.
class _AttendanceAreaPainter extends CustomPainter {
  _AttendanceAreaPainter({
    required this.days,
    required this.presentColor,
    required this.absentColor,
    required this.gridColor,
    required this.labelStyle,
  });

  final List<AttendanceInsightDay> days;
  final Color presentColor;
  final Color absentColor;
  final Color gridColor;
  final TextStyle labelStyle;

  static const _topPad = 10.0;
  static const _labelStrip = 20.0;
  static const _sidePad = 6.0;

  @override
  void paint(Canvas canvas, Size size) {
    final chartTop = _topPad;
    final chartBottom = size.height - _labelStrip;
    final chartHeight = chartBottom - chartTop;
    if (chartHeight <= 0 || size.width <= 0) return;

    // Leave headroom above the tallest stack so the stroke and the smoothed
    // curve never touch (or get clipped by) the top edge.
    final maxMarked = days.fold<int>(
      0,
      (n, day) => math.max(n, day.counts['Present']! + day.counts['Absent']!),
    );
    final scaleMax = math.max(1.0, maxMarked * 1.12);

    final grid = Paint()
      ..color = gridColor
      ..strokeWidth = 1;
    for (final fraction in const [0.25, 0.5, 0.75, 1.0]) {
      final y = chartBottom - chartHeight * fraction;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }

    final dx = days.length > 1
        ? (size.width - _sidePad * 2) / (days.length - 1)
        : 0.0;
    double xAt(int i) =>
        days.length > 1 ? _sidePad + dx * i : size.width / 2;
    double yAt(num value) => chartBottom - chartHeight * (value / scaleMax);

    final present = <Offset>[];
    final stacked = <Offset>[];
    final baseline = <Offset>[];
    for (var i = 0; i < days.length; i++) {
      final p = days[i].counts['Present']!;
      final a = days[i].counts['Absent']!;
      final x = xAt(i);
      present.add(Offset(x, yAt(p)));
      stacked.add(Offset(x, yAt(p + a)));
      baseline.add(Offset(x, chartBottom));
    }

    canvas.save();
    canvas.clipRect(
      Rect.fromLTRB(0, chartTop - 2, size.width, chartBottom + 0.5),
    );
    _paintArea(canvas, stacked, present, absentColor);
    _paintArea(canvas, present, baseline, presentColor);
    canvas.restore();

    // Day labels, thinned out only when the axis would crowd.
    final step = math.max(1, (46 * days.length / size.width).ceil());
    for (var i = 0; i < days.length; i++) {
      if (i % step != 0 && i != days.length - 1) continue;
      final label = TextPainter(
        text: TextSpan(text: days[i].label, style: labelStyle),
        textDirection: TextDirection.ltr,
        maxLines: 1,
        ellipsis: '…',
      )..layout();
      final x = (xAt(i) - label.width / 2)
          .clamp(0.0, math.max(0.0, size.width - label.width))
          .toDouble();
      label.paint(canvas, Offset(x, chartBottom + 4));
    }
  }

  void _paintArea(
    Canvas canvas,
    List<Offset> top,
    List<Offset> bottom,
    Color color,
  ) {
    if (top.length < 2 || bottom.length < 2) return;
    final area = Path()..moveTo(top.first.dx, top.first.dy);
    _appendSmooth(area, top);
    final reversed = bottom.reversed.toList(growable: false);
    area.lineTo(reversed.first.dx, reversed.first.dy);
    _appendSmooth(area, reversed);
    area.close();
    canvas.drawPath(
      area,
      Paint()
        ..style = PaintingStyle.fill
        ..color = color.withValues(alpha: 0.22),
    );

    final line = Path()..moveTo(top.first.dx, top.first.dy);
    _appendSmooth(line, top);
    canvas.drawPath(
      line,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round
        ..color = color,
    );
  }

  /// Appends a Catmull-Rom smoothed run of points to [path]. The path must
  /// already sit on [points]`.first`.
  void _appendSmooth(Path path, List<Offset> points) {
    for (var i = 0; i < points.length - 1; i++) {
      final p0 = i == 0 ? points[i] : points[i - 1];
      final p1 = points[i];
      final p2 = points[i + 1];
      final p3 = i + 2 < points.length ? points[i + 2] : p2;
      path.cubicTo(
        p1.dx + (p2.dx - p0.dx) / 6,
        p1.dy + (p2.dy - p0.dy) / 6,
        p2.dx - (p3.dx - p1.dx) / 6,
        p2.dy - (p3.dy - p1.dy) / 6,
        p2.dx,
        p2.dy,
      );
    }
  }

  @override
  bool shouldRepaint(_AttendanceAreaPainter old) =>
      old.days != days ||
      old.presentColor != presentColor ||
      old.absentColor != absentColor ||
      old.gridColor != gridColor ||
      old.labelStyle != labelStyle;
}
