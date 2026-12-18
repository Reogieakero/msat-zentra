import { prisma } from "../lib/prisma.js";
import { resolveActiveTermId as resolveActiveTermIdCore } from "../lib/term-resolve.js";
import { sectionHeadcounts } from "./enrollment.js";
import { notifyInterventionDetected } from "../lib/notify.js";
import { invalidateTags } from "../lib/cache.js";
import { bumpRiskCohortVersion } from "../lib/riskCohortCache.js";
import { isAdmExempt } from "./adm/attendancePolicy.js";
import { blocksPeriod, blocksSession, noClassContextForTerm } from "./noClass.js";
import {
  ATTENDANCE_RISK_CUTOFF,
  learnerSubjectAverageAttendance,
} from "./attendance.rate.service.js";
import type { RiskLevel } from "../generated/prisma/client.js";

export const resolveActiveTermId = resolveActiveTermIdCore;

export interface RiskResult {
  riskCount: number;
  riskLevel: RiskLevel;
}

function flagsFromParts(args: {
  grades: RiskGrade[];
  mode?: GradeMode;
  attendance: { status: string; subjectId: string | null }[];
  /** Section-wide term meetups — see `sectionAttendanceTotals`. */
  attendanceTotal?: number;
  /**
   * Term subject-average presence (0..1), the figure the adviser boards show.
   * When supplied it is the whole attendance rule and `attendanceTotal` is
   * ignored — see `learnerSubjectAverageAttendance`.
   */
  attendanceRate?: number | null;
  anecdotalCount: number;
  enrolled: number;
  /** Signed ADM case: seat-time attendance is not a risk signal. */
  attendanceExempt?: boolean;
}): { academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean; result: RiskResult } {
  // Real-time unified rule: EITHER average < 75 flags academic.
  // gradeMode is ignored (kept for backwards compat).
  const finalAvg =
    args.grades.length > 0
      ? args.grades.reduce((s, g) => s + (g.transmutedGrade ?? 0), 0) / args.grades.length
      : null;
  const rawAvg =
    args.grades.length > 0
      ? args.grades.reduce((s, g) => s + (g.computedAverage ?? 0), 0) / args.grades.length
      : null;
  const academicFlag =
    (finalAvg != null && finalAvg < 75) || (rawAvg != null && rawAvg < 75);

  const attPresent = args.attendance.filter((a) => a.status === "present").length;
  // Preferred rule: the learner's term subject-average presence (the same
  // figure the adviser desks render) — every subject they were taught in the
  // term contributes its own present percentage, then they are averaged.
  // Fallback (legacy AM/PM sheets, or no elapsed meetup yet): the section's
  // whole-term meetups when supplied, so a learner added mid-term is rated from
  // the term's first meetup instead of from their first mark; transferees are
  // the exception — their roster entry in sectionAttendanceTotals counts only
  // meetups after the enlistment day.
  const attTotal = Math.max(args.attendanceTotal ?? 0, args.attendance.length);
  // No attendance signal at all — never treat an empty record set as 0%.
  // Signed ADM cases are exempt: seat time is the wrong metric for them, so
  // the attendance factor is suppressed while academic/behavioral still count.
  const attendanceFlag =
    args.attendanceExempt
      ? false
      : args.attendanceRate != null
        ? args.attendanceRate < ATTENDANCE_RISK_CUTOFF
        : attTotal === 0
          ? false
          : args.attendance.some((a) => a.subjectId !== null)
            ? attPresent / attTotal < ATTENDANCE_RISK_CUTOFF
            : args.enrolled > 0
              ? attPresent / args.enrolled < ATTENDANCE_RISK_CUTOFF
              : false;

  const behavioralFlag = args.anecdotalCount >= 1;

  const riskCount = (academicFlag ? 1 : 0) + (attendanceFlag ? 1 : 0) + (behavioralFlag ? 1 : 0);
  const riskLevel: RiskLevel = riskCount >= 2 ? "High" : riskCount === 1 ? "Moderate" : "Low";

  return { academicFlag, attendanceFlag, behavioralFlag, result: { riskCount, riskLevel } };
}

/**
 * Elapsed class meetups per section for a term as actual calendar dates
 * (ISO `YYYY-MM-DD`), anchored at the TERM START DATE. Meetups come from the
 * published timetable (one date per scheduled subject/weekday from term start
 * up to today or term end); sections without a published timetable fall back
 * to the distinct attendance sheets actually recorded.
 *
 * Transferees are rated from their enlistment date, so callers that need a
 * learner-specific denominator slice these dates at `countMeetupsSince`.
 */
export async function sectionMeetupDates(
  sectionIds: string[],
  termId: string,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = Array.from(new Set(sectionIds.filter((id): id is string => !!id)));
  if (ids.length === 0) return out;

  const [term, entries, sheets, noClass] = await Promise.all([
    prisma.term.findUnique({
      where: { id: termId },
      select: { startDate: true, endDate: true },
    }),
    prisma.sectionTimetableEntry.findMany({
      where: {
        sectionId: { in: ids },
        termId,
        status: { in: ["APPROVED", "SUBMITTED"] },
      },
      select: { sectionId: true, subjectId: true, day: true, period: true },
    }),
    // The table holds one row per learner per subject per meetup (hundreds of
    // thousands per term); the sheet fallback only needs one row per recorded
    // sheet, so DISTINCT keeps this off the egress/heap hot path.
    prisma.$queryRaw<
      { sectionId: string; date: Date; subjectId: string | null; slot: number | null; session: string | null }[]
    >`
      SELECT DISTINCT "sectionId", date, "subjectId", slot, session
      FROM "AttendanceRecord"
      WHERE "sectionId" = ANY(${ids}::text[]) AND "termId" = ${termId}
    `,
    noClassContextForTerm(termId),
  ]);

  // One meetup is one subject-slot sheet, or a legacy AM/PM session.
  const recordedBySection = new Map<
    string,
    { date: string; subjectId: string | null; slot: number | null; session: string | null }[]
  >();
  const seenSheets = new Set<string>();
  for (const s of sheets) {
    const day = s.date.toISOString().slice(0, 10);
    const key = s.subjectId ? `${day}|${s.subjectId}|${s.slot}` : `${day}|legacy|${s.session}`;
    if (seenSheets.has(`${s.sectionId}|${key}`)) continue;
    seenSheets.add(`${s.sectionId}|${key}`);
    const arr = recordedBySection.get(s.sectionId) ?? [];
    arr.push({ date: day, subjectId: s.subjectId, slot: s.slot, session: s.session });
    recordedBySection.set(s.sectionId, arr);
  }

  const daysBySectionSubject = new Map<string, { day: number; period: number }[]>();
  for (const e of entries) {
    const key = `${e.sectionId}|${e.subjectId}`;
    const list = daysBySectionSubject.get(key) ?? [];
    if (!list.some((s) => s.day === e.day && s.period === e.period)) {
      list.push({ day: e.day, period: e.period });
    }
    daysBySectionSubject.set(key, list);
  }

  const startStr = term?.startDate?.toISOString().slice(0, 10) ?? null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const endStr = (() => {
    if (!term?.endDate) return todayStr;
    const termEnd = term.endDate.toISOString().slice(0, 10);
    return termEnd < todayStr ? termEnd : todayStr;
  })();

  for (const sectionId of ids) {
    const timetableDates: string[] = [];
    if (startStr && startStr <= endStr) {
      for (const [key, slots] of daysBySectionSubject) {
        if (!key.startsWith(`${sectionId}|`)) continue;
        for (
          let d = new Date(`${startStr}T00:00:00Z`);
          d.toISOString().slice(0, 10) <= endStr;
          d = new Date(d.getTime() + 86_400_000)
        ) {
          const dow = d.getUTCDay();
          const day = dow === 0 ? 7 : dow;
          const dateKey = d.toISOString().slice(0, 10);
          const cancellation = noClass.map.get(dateKey);
          if (
            slots.some(
              (s) => s.day === day && !blocksPeriod(cancellation, noClass.config, s.period),
            )
          ) {
            timetableDates.push(dateKey);
          }
        }
      }
    }
    // Recorded sheets act as a floor when the timetable is missing; the two
    // sources overlap on purpose, so take the larger count, never the sum. A
    // sheet recorded before the administrator declared the date no-class is
    // dropped too — the declaration rewrites history, not just today.
    const recorded = (recordedBySection.get(sectionId) ?? [])
      .filter((r) => {
        const cancellation = noClass.map.get(r.date);
        if (!cancellation) return true;
        if (r.subjectId && r.slot != null) {
          return !blocksPeriod(cancellation, noClass.config, r.slot - 1);
        }
        if (r.session === "AM" || r.session === "PM") {
          return !blocksSession(cancellation, r.session);
        }
        return cancellation.scope !== "whole_day";
      })
      .map((r) => r.date);
    const dates =
      timetableDates.length >= recorded.length ? timetableDates : recorded;
    out.set(sectionId, dates.sort());
  }
  return out;
}

/**
 * Meetups elapsed AFTER a learner's start date (null = whole term). A
 * transferee is enlisted at some point during the start day, and that day's
 * meetups may already have been taken without them — so their window opens on
 * the next calendar day instead of handing them a day-one absence.
 */
export function countMeetupsSince(dates: string[], startDate: Date | null): number {
  if (!startDate) return dates.length;
  const startStr = startDate.toISOString().slice(0, 10);
  return dates.filter((d) => d > startStr).length;
}

/**
 * Elapsed class meetups per section for a term, anchored at the TERM START
 * DATE — not at the date a learner was added. The risk engine and the
 * principal hover card share this denominator so classmates always read the
 * same /N. The map ALSO carries a `roster:<id>` entry for every transferee in
 * these sections, counting only meetups after the day they were enlisted; read
 * it with `attendanceTotalFor` for learner-level calls.
 */
export async function sectionAttendanceTotals(
  sectionIds: string[],
  termId: string,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const ids = Array.from(new Set(sectionIds.filter((id): id is string => !!id)));
  if (ids.length === 0) return out;

  const [meetupDates, transferees] = await Promise.all([
    sectionMeetupDates(ids, termId),
    prisma.studentRoster.findMany({
      where: { sectionId: { in: ids }, learnerType: "transferee" },
      select: { id: true, sectionId: true, createdAt: true },
    }),
  ]);

  for (const [sectionId, dates] of meetupDates) {
    out.set(sectionId, dates.length);
  }
  for (const t of transferees) {
    const dates = meetupDates.get(t.sectionId) ?? [];
    out.set(`roster:${t.id}`, countMeetupsSince(dates, t.createdAt));
  }
  return out;
}

/**
 * Learner-level lookup over a `sectionAttendanceTotals` map: transferee roster
 * learners read their enlistment-date window, everyone else the section total.
 */
export function attendanceTotalFor(
  totals: Map<string, number>,
  sectionId: string | null | undefined,
  rosterId?: string | null,
): number | undefined {
  if (rosterId) {
    const override = totals.get(`roster:${rosterId}`);
    if (override !== undefined) return override;
  }
  return sectionId ? totals.get(sectionId) : undefined;
}

export async function evaluateRisk(
  studentId: string,
  termId: string,
  _gradeMode?: GradeMode,
): Promise<{ academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean; result: RiskResult }> {
  const [finalGrades, attendance, anecdotals, profile, attendanceExempt] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { studentId, termId },
      select: { computedAverage: true, transmutedGrade: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId, termId },
      select: { status: true, subjectId: true, date: true },
    }),
    prisma.anecdotalRecord.count({ where: { studentId, termId, deletedAt: null } }),
    prisma.studentProfile.findUnique({
      where: { userId: studentId },
      select: {
        sectionId: true,
        section: { select: { _count: { select: { students: true } } } },
      },
    }),
    isAdmExempt(studentId, termId),
  ]);
  const sectionId = profile?.sectionId ?? null;
  const subjectRate = await learnerSubjectAverageAttendance(
    { studentId },
    sectionId,
    termId,
    attendance
  );
  // Legacy AM/PM sections (no subject timetable) keep the section-meetup rule.
  const totals =
    !subjectRate && sectionId
      ? await sectionAttendanceTotals([sectionId], termId)
      : new Map<string, number>();

  return flagsFromParts({
    grades: finalGrades,
    attendance,
    attendanceRate: subjectRate?.average ?? null,
    attendanceTotal: sectionId ? totals.get(sectionId) : undefined,
    anecdotalCount: anecdotals,
    enrolled: profile?.section?._count.students ?? 0,
    attendanceExempt,
  });
}

export interface DualRisk {
  raw: RiskResult;
  final: RiskResult;
  rawFlags: { academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean };
  finalFlags: { academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean };
}

export async function evaluateBothRisk(
  studentId: string,
  termId: string,
): Promise<DualRisk> {
  const [finalGrades, attendance, anecdotals, profile, attendanceExempt] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { studentId, termId },
      select: { computedAverage: true, transmutedGrade: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId, termId },
      select: { status: true, subjectId: true, date: true },
    }),
    prisma.anecdotalRecord.count({ where: { studentId, termId, deletedAt: null } }),
    prisma.studentProfile.findUnique({
      where: { userId: studentId },
      select: {
        sectionId: true,
        section: { select: { _count: { select: { students: true } } } },
      },
    }),
    isAdmExempt(studentId, termId),
  ]);
  const sectionId = profile?.sectionId ?? null;
  const subjectRate = await learnerSubjectAverageAttendance(
    { studentId },
    sectionId,
    termId,
    attendance
  );
  const totals =
    !subjectRate && sectionId
      ? await sectionAttendanceTotals([sectionId], termId)
      : new Map<string, number>();
  const parts = {
    grades: finalGrades,
    attendance,
    attendanceRate: subjectRate?.average ?? null,
    attendanceTotal: sectionId ? totals.get(sectionId) : undefined,
    anecdotalCount: anecdotals,
    enrolled: profile?.section?._count.students ?? 0,
    attendanceExempt,
  };
  const rawFull = flagsFromParts({ ...parts });
  const finalFull = flagsFromParts({ ...parts });
  return {
    raw: rawFull.result,
    final: finalFull.result,
    rawFlags: {
      academicFlag: rawFull.academicFlag,
      attendanceFlag: rawFull.attendanceFlag,
      behavioralFlag: rawFull.behavioralFlag,
    },
    finalFlags: {
      academicFlag: finalFull.academicFlag,
      attendanceFlag: finalFull.attendanceFlag,
      behavioralFlag: finalFull.behavioralFlag,
    },
  };
}

export interface RiskFactors {
  academicFlag: boolean;
  attendanceFlag: boolean;
  behavioralFlag: boolean;
}

// Deprecated: gradeMode is ignored — all views are real-time unified.
// Kept for backwards compat with callers that still pass it.
export type GradeMode = "raw" | "final";

export interface RiskGrade {
  computedAverage: number | null;
  transmutedGrade: number | null;
}

export interface FactorInputs {
  finalGrades: RiskGrade[];

  rawAverages?: number[];

  gradeMode?: GradeMode;

  /**
   * Pre-aggregated term attendance for this learner (present count, total
   * rows, whether any row is subject-era). Live cohort boards read hundreds of
   * learners at once and SQL can summarise their attendance without shipping
   * every raw row. When set, `attendance` is ignored for the counts.
   */
  attendanceSummary?: { present: number; total: number; hasSubject: boolean };

  attendance: { status: string; subjectId?: string | null }[];

  /**
   * Section meetups for the whole term (term start → now). When supplied it
   * replaces the learner's own mark count as the attendance denominator, so
   * classmates — including anyone added mid-term — all read the same /N.
   * Build it with `sectionAttendanceTotals`.
   *
   * Prefer `attendanceRate` when the caller has the term subject-average map:
   * the engine rates attendance on that figure, and this fallback only applies
   * to legacy AM/PM sections or learners with no elapsed subject meetup.
   */
  attendanceTotal?: number;

  /**
   * Term subject-average presence (0..1) — the mean of the learner's
   * per-subject present percentages, the same figure the adviser boards show.
   * Build it with `subjectAverageAttendance` (`SubjectAverageEntry.average`).
   * When set (and not ADM-exempt) it fully decides the attendance factor.
   */
  attendanceRate?: number | null;

  anecdotalCount: number;

  enrolled: number;

  /**
   * Signed ADM case: seat-time attendance is not a risk signal. Suppresses the
   * attendance factor only — academic and behavioral factors still apply.
   */
  attendanceExempt?: boolean;
}

export function computeRiskFactors(inputs: FactorInputs): RiskFactors {
  const { finalGrades, rawAverages = [], attendance, anecdotalCount, enrolled } = inputs;
  // Unified real-time rule: EITHER average < 75.
  const finalAvgFromGrades =
    finalGrades.length > 0
      ? finalGrades.reduce((s, g) => s + (g.transmutedGrade ?? 0), 0) / finalGrades.length
      : null;
  const rawAvgFromGrades =
    finalGrades.length > 0
      ? finalGrades.reduce((s, g) => s + (g.computedAverage ?? 0), 0) / finalGrades.length
      : null;
  const rawAvg =
    rawAverages.length > 0
      ? rawAverages.reduce((s, v) => s + v, 0) / rawAverages.length
      : rawAvgFromGrades;
  const academicFlag =
    (finalAvgFromGrades != null && finalAvgFromGrades < 75) ||
    (rawAvg != null && rawAvg < 75);
  const attPresent =
    inputs.attendanceSummary?.present ??
    attendance.filter((a) => a.status === "present").length;
  const attCount = inputs.attendanceSummary?.total ?? attendance.length;
  const attHasSubject =
    inputs.attendanceSummary?.hasSubject ??
    attendance.some((a) => a.subjectId != null);

  // Preferred denominator: the learner's term subject-average presence. It
  // already accounts for every subject they were taught and for the transferee
  // enlistment window, and it is what the adviser boards display.
  // Fallback (legacy AM/PM sheets or no elapsed meetup): the section's
  // term-wide meetups when supplied, otherwise the learner's own marks. No
  // marks at all still means no signal.
  const attTotal = Math.max(inputs.attendanceTotal ?? 0, attCount);
  const subjectEra = attHasSubject || attCount === 0;
  const attendanceFlag =
    inputs.attendanceExempt
      ? false
      : inputs.attendanceRate != null
        ? inputs.attendanceRate < ATTENDANCE_RISK_CUTOFF
        : attTotal === 0
          ? false
          : subjectEra
            ? attPresent / attTotal < ATTENDANCE_RISK_CUTOFF
            : enrolled > 0
              ? attPresent / enrolled < ATTENDANCE_RISK_CUTOFF
              : false;
  const behavioralFlag = anecdotalCount >= 1;
  return { academicFlag, attendanceFlag, behavioralFlag };
}

export function levelFromFlags(flags: RiskFactors): RiskLevel {
  const riskCount =
    (flags.academicFlag ? 1 : 0) +
    (flags.attendanceFlag ? 1 : 0) +
    (flags.behavioralFlag ? 1 : 0);
  return riskCount >= 2 ? "High" : riskCount === 1 ? "Moderate" : "Low";
}

export function isAtRisk(level: RiskLevel): boolean {
  return level === "High" || level === "Moderate";
}

export async function evaluateRosterRisk(
  rosterId: string,
  termId: string,
  _gradeMode?: GradeMode,
): Promise<{ academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean; result: RiskResult }> {
  const [finalGrades, attendance, anecdotals, roster] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { rosterId, termId },
      select: { computedAverage: true, transmutedGrade: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { rosterId, termId },
      select: { status: true, subjectId: true, date: true },
    }),
    prisma.anecdotalRecord.count({ where: { rosterId, termId, deletedAt: null } }),
    prisma.studentRoster.findUnique({
      where: { id: rosterId },
      select: { sectionId: true },
    }),
  ]);

  const enrolled = roster
    ? ((await sectionHeadcounts([roster.sectionId])).get(roster.sectionId) ?? 0)
    : 0;
  const subjectRate = roster
    ? await learnerSubjectAverageAttendance(
        { rosterId },
        roster.sectionId,
        termId,
        attendance
      )
    : null;
  const totals =
    !subjectRate && roster
      ? await sectionAttendanceTotals([roster.sectionId], termId)
      : new Map<string, number>();

  return flagsFromParts({
    grades: finalGrades,
    attendance,
    attendanceRate: subjectRate?.average ?? null,
    attendanceTotal: attendanceTotalFor(totals, roster?.sectionId, rosterId),
    anecdotalCount: anecdotals,
    enrolled,
  });
}

export async function evaluateBothRosterRisk(
  rosterId: string,
  termId: string,
): Promise<DualRisk> {
  const [finalGrades, attendance, anecdotals, roster] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { rosterId, termId },
      select: { computedAverage: true, transmutedGrade: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { rosterId, termId },
      select: { status: true, subjectId: true, date: true },
    }),
    prisma.anecdotalRecord.count({ where: { rosterId, termId, deletedAt: null } }),
    prisma.studentRoster.findUnique({
      where: { id: rosterId },
      select: { sectionId: true },
    }),
  ]);
  const enrolled = roster
    ? ((await sectionHeadcounts([roster.sectionId])).get(roster.sectionId) ?? 0)
    : 0;
  const subjectRate = roster
    ? await learnerSubjectAverageAttendance(
        { rosterId },
        roster.sectionId,
        termId,
        attendance
      )
    : null;
  const totals =
    !subjectRate && roster
      ? await sectionAttendanceTotals([roster.sectionId], termId)
      : new Map<string, number>();
  const parts = {
    grades: finalGrades,
    attendance,
    attendanceRate: subjectRate?.average ?? null,
    attendanceTotal: attendanceTotalFor(totals, roster?.sectionId, rosterId),
    anecdotalCount: anecdotals,
    enrolled,
  };
  const rawFull = flagsFromParts({ ...parts });
  const finalFull = flagsFromParts({ ...parts });
  return {
    raw: rawFull.result,
    final: finalFull.result,
    rawFlags: {
      academicFlag: rawFull.academicFlag,
      attendanceFlag: rawFull.attendanceFlag,
      behavioralFlag: rawFull.behavioralFlag,
    },
    finalFlags: {
      academicFlag: finalFull.academicFlag,
      attendanceFlag: finalFull.attendanceFlag,
      behavioralFlag: finalFull.behavioralFlag,
    },
  };
}

/**
 * Auto-detection gate: the engine only raises a Guidance intervention when the
 * learner's class adviser has connected/synced student data in Settings —
 * i.e. the adviser has claimed the section and switched sharing ON.
 */
export async function isAdviserDataConnected(args: {
  studentId?: string | null;
  rosterId?: string | null;
}): Promise<boolean> {
  if (!!args.studentId === !!args.rosterId) return false;
  const select = {
    section: {
      select: {
        adviser: {
          select: { staffProfile: { select: { shareStudentData: true } } },
        },
      },
    },
  };
  const row = args.studentId
    ? await prisma.studentProfile.findUnique({
        where: { userId: args.studentId },
        select,
      })
    : await prisma.studentRoster.findUnique({
        where: { id: args.rosterId! },
        select,
      });
  return row?.section?.adviser?.staffProfile?.shareStudentData ?? false;
}

/**
 * Bust every desk that mirrors the live risk cohort after a flag change: the
 * guidance board/alerts memoize their scan, and the API caches hold the old
 * counts until their TTL. The cohort version makes a refetch recompute instead
 * of reusing a pre-detection memo.
 */
function refreshRiskCaches() {
  bumpRiskCohortVersion();
  void invalidateTags([
    "risk",
    "guidance",
    "guidance-interventions",
    "interventions",
    "alerts",
    "overview",
    "nurse",
    "nurse-risk",
  ]);
}

export async function recomputeRisk(
  studentId: string,
  termId: string,
  opts?: { forceSnapshot?: boolean },
) {
  const dual = await evaluateBothRisk(studentId, termId);
  const result = dual.final;

  // Real-time engine contract: only react when a factor actually changed.
  // Recomputing on every write must not re-snapshot or re-detect an unchanged
  // learner (that produced duplicate snapshots and repeat detections).
  const current = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: {
      academicFlag: true,
      attendanceFlag: true,
      behavioralFlag: true,
    },
  });
  const flagsChanged =
    !current ||
    current.academicFlag !== dual.finalFlags.academicFlag ||
    current.attendanceFlag !== dual.finalFlags.attendanceFlag ||
    current.behavioralFlag !== dual.finalFlags.behavioralFlag;
  // A NEW factor = a flag that was false (or unknown) and is now true.
  const newFactor =
    !current ||
    (dual.finalFlags.academicFlag && !current.academicFlag) ||
    (dual.finalFlags.attendanceFlag && !current.attendanceFlag) ||
    (dual.finalFlags.behavioralFlag && !current.behavioralFlag);

  if (!flagsChanged && !opts?.forceSnapshot) return result;

  await prisma.$transaction([
    prisma.studentProfile.update({
      where: { userId: studentId },
      data: {
        riskCount: result.riskCount,
        riskLevel: result.riskLevel,
        academicFlag: dual.finalFlags.academicFlag,
        attendanceFlag: dual.finalFlags.attendanceFlag,
        behavioralFlag: dual.finalFlags.behavioralFlag,
      },
    }),
    prisma.riskSnapshot.create({
      data: {
        studentId,
        riskLevel: result.riskLevel,
        riskLevelRaw: dual.raw.riskLevel,
        riskLevelFinal: result.riskLevel,
        academicFlag: dual.finalFlags.academicFlag,
        attendanceFlag: dual.finalFlags.attendanceFlag,
        behavioralFlag: dual.finalFlags.behavioralFlag,
        academicFlagRaw: dual.rawFlags.academicFlag,
        attendanceFlagRaw: dual.rawFlags.attendanceFlag,
        behavioralFlagRaw: dual.rawFlags.behavioralFlag,
        riskCount: result.riskCount,
        termId,
      },
    }),
  ]);
  refreshRiskCaches();

  const atRisk = result.riskLevel === "High" || result.riskLevel === "Moderate";
  if (atRisk && newFactor) {
    const open = await prisma.intervention.findFirst({
      where: { studentId, termId, outcomeStatus: { not: "resolved" }, approvalStatus: { not: "rejected" } },
      select: { id: true },
    });
    let interventionId = open?.id ?? null;
    // Auto-open the guidance case only when the section adviser has connected
    // their student data (data-sharing policy), but the detection itself is
    // still announced: the live cohort already shows this learner on the
    // guidance desks, so the notification/sound must not lag behind the board.
    if (!open && (await isAdviserDataConnected({ studentId }))) {
      const guidance = await prisma.user.findFirst({
        where: { role: "guidance_counselor", status: "active" },
        select: { id: true },
      });
      if (guidance) {
        const created = await prisma.intervention.create({
          data: {
            studentId,
            termId,
            riskLevelAtFlag: result.riskLevel,
            recommendedAction: "Auto-flagged at-risk student — assigned to Guidance Counselor for follow-up.",
            assignedTo: guidance.id,
            assignedAt: new Date(),
            approvalStatus: "approved",
            outcomeStatus: "ongoing",
          },
        });
        interventionId = created.id;
      }
    }

    void notifyInterventionDetected({
      level: result.riskLevel,
      interventionId,
      opened: !open,
      studentId,
    });
  }
  return result;
}

export async function recomputeRosterRisk(
  rosterId: string,
  termId: string,
  opts?: { forceSnapshot?: boolean },
) {
  const dual = await evaluateBothRosterRisk(rosterId, termId);
  const result = dual.final;

  // Same contract as `recomputeRisk`: an unchanged learner is not re-snapshotted
  // and not re-detected. Only a newly-triggered factor raises an intervention.
  const current = await prisma.studentRoster.findUnique({
    where: { id: rosterId },
    select: {
      academicFlag: true,
      attendanceFlag: true,
      behavioralFlag: true,
    },
  });
  const flagsChanged =
    !current ||
    current.academicFlag !== dual.finalFlags.academicFlag ||
    current.attendanceFlag !== dual.finalFlags.attendanceFlag ||
    current.behavioralFlag !== dual.finalFlags.behavioralFlag;
  const newFactor =
    !current ||
    (dual.finalFlags.academicFlag && !current.academicFlag) ||
    (dual.finalFlags.attendanceFlag && !current.attendanceFlag) ||
    (dual.finalFlags.behavioralFlag && !current.behavioralFlag);

  if (!flagsChanged && !opts?.forceSnapshot) return result;

  await prisma.$transaction([
    prisma.studentRoster.update({
      where: { id: rosterId },
      data: {
        riskCount: result.riskCount,
        riskLevel: result.riskLevel,
        academicFlag: dual.finalFlags.academicFlag,
        attendanceFlag: dual.finalFlags.attendanceFlag,
        behavioralFlag: dual.finalFlags.behavioralFlag,
      },
    }),
    prisma.riskSnapshot.create({
      data: {
        studentId: null,
        rosterId,
        riskLevel: result.riskLevel,
        riskLevelRaw: dual.raw.riskLevel,
        riskLevelFinal: result.riskLevel,
        academicFlag: dual.finalFlags.academicFlag,
        attendanceFlag: dual.finalFlags.attendanceFlag,
        behavioralFlag: dual.finalFlags.behavioralFlag,
        academicFlagRaw: dual.rawFlags.academicFlag,
        attendanceFlagRaw: dual.rawFlags.attendanceFlag,
        behavioralFlagRaw: dual.rawFlags.behavioralFlag,
        riskCount: result.riskCount,
        termId,
      },
    }),
  ]);
  refreshRiskCaches();

  const atRisk = result.riskLevel === "High" || result.riskLevel === "Moderate";
  if (atRisk && newFactor) {
    const open = await prisma.intervention.findFirst({
      where: { rosterId, termId, outcomeStatus: { not: "resolved" }, approvalStatus: { not: "rejected" } },
      select: { id: true },
    });
    let interventionId = open?.id ?? null;
    if (!open && (await isAdviserDataConnected({ rosterId }))) {
      const guidance = await prisma.user.findFirst({
        where: { role: "guidance_counselor", status: "active" },
        select: { id: true },
      });
      if (guidance) {
        const created = await prisma.intervention.create({
          data: {
            studentId: null,
            rosterId,
            termId,
            riskLevelAtFlag: result.riskLevel,
            recommendedAction: "Auto-flagged at-risk student — assigned to Guidance Counselor for follow-up.",
            assignedTo: guidance.id,
            assignedAt: new Date(),
            approvalStatus: "approved",
            outcomeStatus: "ongoing",
          },
        });
        interventionId = created.id;
      }
    }

    void notifyInterventionDetected({
      level: result.riskLevel,
      interventionId,
      opened: !open,
      rosterId,
    });
  }
  return result;
}
