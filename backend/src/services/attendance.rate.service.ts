import { prisma } from "../lib/prisma.js";
import { dailyFromDayCounts, type DayCountCell } from "./attendance.agg.utils.js";
import { isWeekendKey } from "./attendance.date.utils.js";
import { blocksPeriod, noClassContextForTerm } from "./noClass.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedProfiles,
  excludeArchivedRosters,
} from "../lib/learnerVisibility.js";

export interface AttendanceRate {
  rate: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
  isRisk: boolean;
}

export interface SubjectAttendanceRate extends AttendanceRate {
  subjectId: string | null;

  dailyPresentDays: number | null;
  dailyTotalDays: number | null;
}

export async function computeAttendanceRate(
  studentId: string,
  termId: string
): Promise<AttendanceRate> {
  // Count in SQL. A single student's term can hold thousands of rows, and
  // shipping them all over the pooler just to tally four statuses was the
  // largest single consumer of Supabase egress (~28k rows/call in
  // pg_stat_statements). This returns at most four rows.
  const grouped = await prisma.attendanceRecord.groupBy({
    by: ["status"],
    where: { studentId, termId },
    _count: { _all: true },
  });
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  let total = 0;
  for (const g of grouped) {
    counts[g.status] += g._count._all;
    total += g._count._all;
  }
  const rate = total === 0 ? 1 : counts.present / total;
  return {
    ...counts,
    total,
    rate,
    isRisk: rate < 0.8,
  };
}

export async function computeSubjectAttendanceRate(
  who: { studentId: string } | { rosterId: string },
  termId: string,
  subjectId?: string
): Promise<SubjectAttendanceRate> {
  // Grouped by (status, date) so the daily roll-up needs no raw rows either:
  // the result is at most #schoolDays × 4 rows instead of one row per take.
  const grouped = await prisma.attendanceRecord.groupBy({
    by: ["status", "date"],
    where: {
      ...who,
      termId,
      ...(subjectId ? { subjectId } : { NOT: { subjectId: null } }),
    },
    _count: { _all: true },
  });
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  const byDay = new Map<string, DayCountCell>();
  let total = 0;
  for (const g of grouped) {
    const n = g._count._all;
    counts[g.status] += n;
    total += n;
    if (subjectId) continue;
    const day = g.date.toISOString().slice(0, 10);
    if (isWeekendKey(day)) continue;
    const cell = byDay.get(day) ?? { present: 0, total: 0, absent: 0 };
    cell.total += n;
    if (g.status === "present") cell.present += n;
    else cell.absent += n;
    byDay.set(day, cell);
  }
  const rate = total === 0 ? 1 : counts.present / total;

  let dailyPresentDays: number | null = null;
  let dailyTotalDays: number | null = null;
  if (!subjectId && total > 0) {
    const expected = await countOfferedSubjectsFor(who, termId);
    const daily = dailyFromDayCounts(byDay, expected);
    dailyPresentDays = daily.presentDays;
    dailyTotalDays = daily.totalDays;
  }
  return {
    ...counts,
    total,
    rate,
    isRisk: rate < 0.8,
    subjectId: subjectId ?? null,
    dailyPresentDays,
    dailyTotalDays,
  };
}

async function countOfferedSubjectsFor(
  who: { studentId: string } | { rosterId: string },
  termId: string
): Promise<number> {
  const holder =
    "studentId" in who
      ? await prisma.studentProfile.findUnique({
          where: { userId: who.studentId },
          select: { sectionId: true },
        })
      : await prisma.studentRoster.findUnique({
          where: { id: who.rosterId },
          select: { sectionId: true },
        });
  if (!holder?.sectionId) return 0;
  const offered = await prisma.teacherSubjectAssignment.groupBy({
    by: ["subjectId"],
    where: { sectionId: holder.sectionId, termId },
  });
  return offered.length;
}

export interface SubjectAverageEntry {

  average: number;

  hasSubjectData: boolean;
}

export const ATTENDANCE_RISK_CUTOFF = 0.8;

/**
 * Elapsed meetup dates per `${sectionId}|${subjectId}` for a term, from the
 * published timetable, clipped to [term start, today or term end]. Only keys
 * that actually held at least one meetup are present.
 */
export async function elapsedSubjectMeetupDates(
  sectionIds: string[],
  termId: string
): Promise<Map<string, Set<string>>> {
  const [entries, term, noClass] = await Promise.all([
    prisma.sectionTimetableEntry.findMany({
      where: {
        sectionId: { in: sectionIds },
        termId,
        status: { in: ["APPROVED", "SUBMITTED"] },
      },
      select: { sectionId: true, subjectId: true, day: true, period: true },
    }),
    prisma.term.findUnique({
      where: { id: termId },
      select: { startDate: true, endDate: true },
    }),
    noClassContextForTerm(termId),
  ]);

  // A subject can meet more than once on the same weekday (double periods).
  // Keep each period so an AM/PM cancellation only drops the cancelled half.
  const meetups = new Map<string, { day: number; period: number }[]>();
  for (const e of entries) {
    const k = `${e.sectionId}|${e.subjectId}`;
    const arr = meetups.get(k) ?? [];
    if (!arr.some((m) => m.day === e.day && m.period === e.period)) {
      arr.push({ day: e.day, period: e.period });
    }
    meetups.set(k, arr);
  }

  const elapsed = new Map<string, Set<string>>();
  const startStr = term?.startDate?.toISOString().slice(0, 10) ?? null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const endStr = (() => {
    if (!term?.endDate) return todayStr;
    const termEnd = term.endDate.toISOString().slice(0, 10);
    return termEnd < todayStr ? termEnd : todayStr;
  })();
  if (startStr && startStr <= endStr) {
    for (const [k, slots] of meetups) {
      const set = new Set<string>();
      for (
        let d = new Date(`${startStr}T00:00:00Z`);
        d.toISOString().slice(0, 10) <= endStr;
        d = new Date(d.getTime() + 86_400_000)
      ) {
        const dow = d.getUTCDay();
        const day = dow === 0 ? 7 : dow;
        const dateKey = d.toISOString().slice(0, 10);
        const cancellation = noClass.map.get(dateKey);
        const held = slots.some(
          (s) => s.day === day && !blocksPeriod(cancellation, noClass.config, s.period),
        );
        if (held) set.add(dateKey);
      }
      if (set.size > 0) elapsed.set(k, set);
    }
  }
  return elapsed;
}

export async function subjectAverageAttendance(
  sectionIds: string[],
  termId: string
): Promise<Map<string, SubjectAverageEntry>> {
  const empty = new Map<string, SubjectAverageEntry>();
  if (sectionIds.length === 0) return empty;
  const archivedLearners = await archivedAdvisoryLearnerIds();
  const [elapsed, profiles, rosters] = await Promise.all([
    elapsedSubjectMeetupDates(sectionIds, termId),
    prisma.studentProfile.findMany({
      where: { sectionId: { in: sectionIds }, ...excludeArchivedProfiles(archivedLearners) },
      select: { userId: true, sectionId: true },
    }),
    prisma.studentRoster.findMany({
      where: { sectionId: { in: sectionIds }, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, sectionId: true, learnerType: true, createdAt: true },
    }),
  ]);
  if (elapsed.size === 0) return empty;

  const offeredBySection = new Map<string, string[]>();
  for (const k of elapsed.keys()) {
    const [sectionId, subjectId] = k.split("|");
    const arr = offeredBySection.get(sectionId) ?? [];
    arr.push(subjectId);
    offeredBySection.set(sectionId, arr);
  }
  const sectionOf = new Map<string, string>();
  for (const p of profiles) sectionOf.set(p.userId, p.sectionId as string);
  // Transferees are rated from the day after their enlistment date, not the
  // term start — the enlistment day's sheets may predate them.
  const startOf = new Map<string, string>();
  const transfereeRosterIds: string[] = [];
  for (const r of rosters) {
    const key = `roster:${r.id}`;
    sectionOf.set(key, r.sectionId);
    if (r.learnerType === "transferee") {
      startOf.set(key, r.createdAt.toISOString().slice(0, 10));
      transfereeRosterIds.push(r.id);
    }
  }

  // Aggregate in SQL instead of shipping every AttendanceRecord row (the term
  // holds 100k+ rows and this runs on every live risk/guidance read). The
  // elapsed-date join keeps the "only held meetups count" rule exact; only
  // transferees need raw dates because their window starts at enlistment.
  const eSections: string[] = [];
  const eSubjects: string[] = [];
  const eDates: string[] = [];
  for (const [k, dates] of elapsed) {
    const [sectionId, subjectId] = k.split("|");
    for (const d of dates) {
      eSections.push(sectionId);
      eSubjects.push(subjectId);
      eDates.push(d);
    }
  }
  const [presentRows, transfereePresentRows, touchedRows] = await Promise.all([
    prisma.$queryRaw<
      { learner: string; sectionId: string; subjectId: string; presentDays: number }[]
    >`
      SELECT
        CASE WHEN a."rosterId" IS NOT NULL THEN 'roster:' || a."rosterId" ELSE a."studentId" END AS learner,
        a."sectionId" AS "sectionId",
        a."subjectId" AS "subjectId",
        COUNT(DISTINCT a.date)::int AS "presentDays"
      FROM "AttendanceRecord" a
      JOIN unnest(${eSections}::text[], ${eSubjects}::text[], ${eDates}::date[]) AS e(section_id, subject_id, day)
        ON e.section_id = a."sectionId" AND e.subject_id = a."subjectId" AND e.day = a.date::date
      WHERE a."sectionId" = ANY(${sectionIds}::text[])
        AND a."termId" = ${termId}
        AND a."subjectId" IS NOT NULL
        AND a.status = 'present'
        AND (a."rosterId" IS NULL OR NOT (a."rosterId" = ANY(${transfereeRosterIds}::text[])))
      GROUP BY 1, 2, 3
    `,
    transfereeRosterIds.length
      ? prisma.$queryRaw<
          { learner: string; sectionId: string; subjectId: string; date: Date }[]
        >`
          SELECT DISTINCT
            'roster:' || a."rosterId" AS learner,
            a."sectionId" AS "sectionId",
            a."subjectId" AS "subjectId",
            a.date AS date
          FROM "AttendanceRecord" a
          WHERE a."sectionId" = ANY(${sectionIds}::text[])
            AND a."termId" = ${termId}
            AND a."rosterId" = ANY(${transfereeRosterIds}::text[])
            AND a."subjectId" IS NOT NULL
            AND a.status = 'present'
        `
      : Promise.resolve([] as { learner: string; sectionId: string; subjectId: string; date: Date }[]),
    prisma.$queryRaw<{ learner: string }[]>`
      SELECT DISTINCT
        CASE WHEN a."rosterId" IS NOT NULL THEN 'roster:' || a."rosterId" ELSE a."studentId" END AS learner
      FROM "AttendanceRecord" a
      WHERE a."sectionId" = ANY(${sectionIds}::text[])
        AND a."termId" = ${termId}
        AND a."subjectId" IS NOT NULL
    `,
  ]);

  const presentDaysByKey = new Map<string, number>();
  for (const r of presentRows) {
    presentDaysByKey.set(`${r.learner}|${r.sectionId}|${r.subjectId}`, r.presentDays);
  }
  const presentDatesByKey = new Map<string, Set<string>>();
  for (const r of transfereePresentRows) {
    const k = `${r.learner}|${r.sectionId}|${r.subjectId}`;
    let set = presentDatesByKey.get(k);
    if (!set) {
      set = new Set();
      presentDatesByKey.set(k, set);
    }
    set.add(r.date.toISOString().slice(0, 10));
  }
  const touched = new Set(touchedRows.map((r) => r.learner));

  const result = new Map<string, SubjectAverageEntry>();
  for (const [studentKey, sectionId] of sectionOf) {
    const offered = offeredBySection.get(sectionId) ?? [];
    if (offered.length === 0) continue;
    const startStr = startOf.get(studentKey) ?? null;
    let sum = 0;
    // Only subjects that actually held a meetup inside this learner's window.
    // A transferee enlisted mid-week has some subjects with no elapsed meetup
    // yet; averaging those as 0% would flag them the moment they are added.
    let ratedSubjects = 0;
    for (const subjectId of offered) {
      const dates = elapsed.get(`${sectionId}|${subjectId}`);
      if (!dates || dates.size === 0) continue;
      // Transferees: the enlistment day's meetups may predate them, so the
      // window opens the next day (same rule as countMeetupsSince).
      const inWindow = startStr
        ? [...dates].filter((d) => d > startStr)
        : [...dates];
      if (inWindow.length === 0) continue;
      ratedSubjects += 1;
      let n = 0;
      if (startStr) {
        const presentDates = presentDatesByKey.get(`${studentKey}|${sectionId}|${subjectId}`);
        for (const d of presentDates ?? []) if (inWindow.includes(d)) n += 1;
      } else {
        n = presentDaysByKey.get(`${studentKey}|${sectionId}|${subjectId}`) ?? 0;
      }
      sum += n / inWindow.length;
    }
    // No elapsed meetup since the learner joined — no attendance signal at all,
    // so leave them without an entry instead of reporting 0%.
    if (ratedSubjects === 0) continue;
    result.set(studentKey, {
      average: sum / ratedSubjects,
      hasSubjectData: touched.has(studentKey),
    });
  }
  return result;
}

/**
 * One learner's term attendance rate, computed the same way the adviser boards
 * show it: the mean of the learner's per-subject present percentage across
 * every subject that held a meetup inside their window (term start → now, or
 * the day after enlistment for transferees). Returns `null` when no subject has
 * an elapsed meetup yet, so callers keep their "no signal" behaviour instead of
 * reading an empty record set as 0%.
 *
 * `records` may be supplied by a caller that already fetched the learner's
 * term attendance for this section (avoids a second round trip).
 */
export async function learnerSubjectAverageAttendance(
  who: { studentId: string } | { rosterId: string },
  sectionId: string | null,
  termId: string,
  records?: { subjectId: string | null; status: string; date: Date }[]
): Promise<SubjectAverageEntry | null> {
  if (!sectionId) return null;
  const [elapsed, rows, roster] = await Promise.all([
    elapsedSubjectMeetupDates([sectionId], termId),
    records
      ? Promise.resolve(records)
      : prisma.attendanceRecord.findMany({
          where: { ...who, termId, sectionId, NOT: { subjectId: null } },
          select: { subjectId: true, status: true, date: true },
        }),
    "rosterId" in who
      ? prisma.studentRoster.findUnique({
          where: { id: who.rosterId },
          select: { learnerType: true, createdAt: true },
        })
      : Promise.resolve(null),
  ]);
  if (elapsed.size === 0) return null;

  const startStr =
    roster?.learnerType === "transferee" ? roster.createdAt.toISOString().slice(0, 10) : null;
  const present = new Map<string, Set<string>>();
  let touched = false;
  for (const r of rows) {
    if (!r.subjectId) continue;
    touched = true;
    if (r.status !== "present") continue;
    let set = present.get(r.subjectId);
    if (!set) {
      set = new Set();
      present.set(r.subjectId, set);
    }
    set.add(r.date.toISOString().slice(0, 10));
  }

  let sum = 0;
  let ratedSubjects = 0;
  for (const [key, dates] of elapsed) {
    if (!key.startsWith(`${sectionId}|`)) continue;
    const subjectId = key.slice(sectionId.length + 1);
    const inWindow = startStr ? [...dates].filter((d) => d > startStr) : [...dates];
    if (inWindow.length === 0) continue;
    ratedSubjects += 1;
    const presentDates = present.get(subjectId);
    let n = 0;
    for (const d of presentDates ?? []) if (inWindow.includes(d)) n += 1;
    sum += n / inWindow.length;
  }
  if (ratedSubjects === 0) return null;
  return { average: sum / ratedSubjects, hasSubjectData: touched };
}

export interface SubjectMeetupTotals {
  present: number;
  late: number;
  excused: number;
  absent: number;
  total: number;
}

/**
 * One learner's per-subject attendance against the **elapsed meetups** of the
 * term (published timetable, term start → today or term end, no-class days and
 * transferee enlistment windows honoured) — not just the number of rows a
 * teacher happened to record. This is the same denominator the risk engine and
 * the learner portal use, so a learner cannot read 0/10 while the term has held
 * far more classes.
 *
 * Returns an empty map when the section has no published timetable in the term;
 * callers fall back to the raw recorded rows then (legacy AM/PM sections).
 */
export async function learnerSubjectMeetupTotals(
  who: { studentId: string } | { rosterId: string },
  sectionId: string,
  termId: string,
): Promise<Map<string, SubjectMeetupTotals>> {
  const [elapsed, grouped, roster] = await Promise.all([
    elapsedSubjectMeetupDates([sectionId], termId),
    prisma.attendanceRecord.groupBy({
      by: ["subjectId", "status", "date"],
      where: { ...who, sectionId, termId, NOT: { subjectId: null } },
      _count: { _all: true },
    }),
    "rosterId" in who
      ? prisma.studentRoster.findUnique({
          where: { id: who.rosterId },
          select: { learnerType: true, createdAt: true },
        })
      : Promise.resolve(null),
  ]);
  if (elapsed.size === 0) return new Map();

  // Transferees are rated from the day after enlistment (same rule as
  // subjectAverageAttendance / learnerSubjectAverageAttendance).
  const startStr =
    roster?.learnerType === "transferee"
      ? roster.createdAt.toISOString().slice(0, 10)
      : null;

  // subject → date → the statuses marked that day (a double period can record
  // two rows; the day counts once, present winning over late/excused/absent).
  const marked = new Map<string, Map<string, Set<string>>>();
  for (const row of grouped) {
    if (!row.subjectId) continue;
    const dateKey = row.date.toISOString().slice(0, 10);
    let byDate = marked.get(row.subjectId);
    if (!byDate) {
      byDate = new Map();
      marked.set(row.subjectId, byDate);
    }
    let statuses = byDate.get(dateKey);
    if (!statuses) {
      statuses = new Set();
      byDate.set(dateKey, statuses);
    }
    statuses.add(row.status);
  }

  const result = new Map<string, SubjectMeetupTotals>();
  for (const [key, dates] of elapsed) {
    if (!key.startsWith(`${sectionId}|`)) continue;
    const subjectId = key.slice(sectionId.length + 1);
    const windowDates = startStr
      ? [...dates].filter((d) => d > startStr)
      : [...dates];
    if (windowDates.length === 0) continue;
    const statusesByDate = marked.get(subjectId);
    const cell: SubjectMeetupTotals = {
      present: 0,
      late: 0,
      excused: 0,
      absent: 0,
      total: windowDates.length,
    };
    for (const dateKey of windowDates) {
      const statuses = statusesByDate?.get(dateKey);
      if (statuses?.has("present")) cell.present += 1;
      else if (statuses?.has("late")) cell.late += 1;
      else if (statuses?.has("excused")) cell.excused += 1;
      else cell.absent += 1;
    }
    result.set(subjectId, cell);
  }
  return result;
}
