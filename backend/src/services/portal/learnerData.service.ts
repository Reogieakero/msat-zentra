import { prisma } from "../../lib/prisma.js";
import type { PortalLearner, PortalTerm } from "../../lib/portalAccess.js";
import {
  learnerSectionForTerm,
  learnerSectionForTermId,
} from "../../lib/portalAccess.js";
import { isFinalLock } from "../../lib/grades.js";
import {
  computeAttendanceRate,
  learnerSubjectAverageAttendance,
} from "../attendance.rate.service.js";
import { blocksPeriod, noClassContextForTerm } from "../noClass.js";
import { phTodayKey } from "../attendance.js";
import { listStudentModules } from "../student/modules.service.js";
import { SCHEDULE_CONFIG_DEFAULTS } from "../../modules/teacher/teacher.labels.js";
import type { ModuleStatus } from "../../modules/teacher/advisory-modules.schemas.js";

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

/** Learner summary for the portal header (own record only). */
export async function getLearnerMe(studentId: string) {
  return prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: {
      userId: true,
      lrn: true,
      gradeLevel: true,
      mascot: true,
      photoUrl: true,
      birthdate: true,
      gender: true,
      address: true,
      user: { select: { fullName: true, email: true, contactNumber: true } },
      section: {
        select: {
          id: true,
          name: true,
          adviser: { select: { fullName: true } },
        },
      },
    },
  });
}

export async function getLearnerGrades(studentId: string, term: PortalTerm) {
  const sectionId = await learnerSectionForTerm(studentId, term);
  const [rows, grid] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { studentId, termId: term.id },
      orderBy: { subject: { name: "asc" } },
      select: {
        id: true,
        computedAverage: true,
        transmutedGrade: true,
        remarks: true,
        lockStatus: true,
        finalizedAt: true,
        adviserApprovedAt: true,
        subject: { select: { id: true, name: true, code: true } },
      },
    }),
    // Every subject the learner actually has this term, not only those with a
    // final row: the learner's Grades desk lists the whole class load.
    sectionId
      ? prisma.sectionTimetableEntry.findMany({
          where: { sectionId, termId: term.id, status: "APPROVED" },
          select: {
            subjectId: true,
            subject: { select: { id: true, name: true, code: true } },
            teacherName: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const teacherBySubject = new Map<string, string | null>();
  for (const entry of grid) {
    teacherBySubject.set(entry.subjectId, entry.teacherName?.name ?? null);
  }

  const bySubject = new Map<
    string,
    {
      id: string;
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      teacherName: string | null;
      computedAverage: number | null;
      transmutedGrade: number | null;
      remarks: string | null;
      lockStatus: string;
      isFinal: boolean;
      finalizedAt: string | null;
      adviserApprovedAt: string | null;
    }
  >();

  for (const g of rows) {
    bySubject.set(g.subject.id, {
      id: g.id,
      subjectId: g.subject.id,
      subjectName: g.subject.name,
      subjectCode: g.subject.code,
      teacherName: teacherBySubject.get(g.subject.id) ?? null,
      computedAverage: g.computedAverage,
      transmutedGrade: g.transmutedGrade,
      remarks: g.remarks,
      lockStatus: g.lockStatus,
      // Only a locked final is official; unlocked rows are still in progress.
      isFinal: isFinalLock(g.lockStatus),
      finalizedAt: iso(g.finalizedAt),
      adviserApprovedAt: iso(g.adviserApprovedAt),
    });
  }
  for (const entry of grid) {
    if (bySubject.has(entry.subjectId)) continue;
    bySubject.set(entry.subjectId, {
      id: `subject:${entry.subjectId}`,
      subjectId: entry.subject.id,
      subjectName: entry.subject.name,
      subjectCode: entry.subject.code,
      teacherName: entry.teacherName?.name ?? null,
      computedAverage: null,
      transmutedGrade: null,
      remarks: null,
      lockStatus: "unlocked",
      isFinal: false,
      finalizedAt: null,
      adviserApprovedAt: null,
    });
  }

  return {
    term,
    grades: [...bySubject.values()].sort((a, b) =>
      a.subjectName.localeCompare(b.subjectName),
    ),
  };
}

interface MeetupTotals {
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
}

/**
 * Elapsed-meetup totals per subject for the Attendance desk.
 *
 * The mobile portal used to rebuild these on the device by fetching the
 * timetable plus one attendance detail per subject (an N+1 fan-out on every
 * Attendance open). The same counting now happens once, here, and ships in the
 * list payload so the screen needs a single request:
 *
 * - every published period on a held school day from term start through today
 *   is one meetup (a double period counts twice; a cancelled half-day drops
 *   only its own periods),
 * - a recorded `present`/`late`/`excused` slot fills one of that day's meetups,
 *   anything left over is absent.
 */
async function meetupTotalsBySubject(
  studentId: string,
  term: PortalTerm,
  entries: { subjectId: string; day: number; period: number }[],
): Promise<Map<string, MeetupTotals>> {
  const result = new Map<string, MeetupTotals>();
  const startKey = term.startDate?.slice(0, 10) ?? null;
  const endKey = term.endDate?.slice(0, 10) ?? null;
  if (!startKey || !endKey || startKey > endKey || entries.length === 0) {
    return result;
  }
  const todayKey = phTodayKey();
  const lastKey = endKey < todayKey ? endKey : todayKey;
  if (startKey > lastKey) return result;

  const { map: cancels, config } = await noClassContextForTerm(term.id);

  // subject → weekday → periods that meet that weekday.
  const periodsBySubject = new Map<string, Map<number, Set<number>>>();
  for (const entry of entries) {
    let byWeekday = periodsBySubject.get(entry.subjectId);
    if (!byWeekday) {
      byWeekday = new Map();
      periodsBySubject.set(entry.subjectId, byWeekday);
    }
    let periods = byWeekday.get(entry.day);
    if (!periods) {
      periods = new Set();
      byWeekday.set(entry.day, periods);
    }
    periods.add(entry.period);
  }

  // subject → date → number of periods actually held that day.
  const meetupsBySubject = new Map<string, Map<string, number>>();
  for (const [subjectId, byWeekday] of periodsBySubject) {
    const dates = new Map<string, number>();
    for (
      let cursor = new Date(`${startKey}T00:00:00Z`);
      cursor.toISOString().slice(0, 10) <= lastKey;
      cursor = new Date(cursor.getTime() + 86_400_000)
    ) {
      const dow = cursor.getUTCDay();
      const weekday = dow === 0 ? 7 : dow;
      const periods = byWeekday.get(weekday);
      if (!periods || periods.size === 0) continue;
      const dateKey = cursor.toISOString().slice(0, 10);
      const cancellation = cancels.get(dateKey);
      let held = 0;
      for (const period of periods) {
        if (!blocksPeriod(cancellation, config, period)) held += 1;
      }
      if (held > 0) dates.set(dateKey, held);
    }
    if (dates.size > 0) meetupsBySubject.set(subjectId, dates);
  }
  if (meetupsBySubject.size === 0) return result;

  // Grouped (not raw rows): one row per subject/status/date/slot at most.
  const recorded = await prisma.attendanceRecord.groupBy({
    by: ["subjectId", "status", "date", "slot"],
    where: { studentId, termId: term.id, NOT: { subjectId: null } },
    _count: { _all: true },
  });

  // subject → date → status → slots marked.
  const marked = new Map<string, Map<string, Map<string, Set<number>>>>();
  for (const row of recorded) {
    const subjectId = row.subjectId as string;
    const dates = meetupsBySubject.get(subjectId);
    if (!dates) continue;
    const dateKey = row.date.toISOString().slice(0, 10);
    if (!dates.has(dateKey)) continue;
    let byDate = marked.get(subjectId);
    if (!byDate) {
      byDate = new Map();
      marked.set(subjectId, byDate);
    }
    let byStatus = byDate.get(dateKey);
    if (!byStatus) {
      byStatus = new Map();
      byDate.set(dateKey, byStatus);
    }
    let slots = byStatus.get(row.status);
    if (!slots) {
      slots = new Set();
      byStatus.set(row.status, slots);
    }
    slots.add(row.slot);
  }

  for (const [subjectId, dates] of meetupsBySubject) {
    let total = 0;
    for (const count of dates.values()) total += count;
    const byDate = marked.get(subjectId);
    let present = 0;
    let lateRaw = 0;
    let excusedRaw = 0;
    for (const [dateKey, count] of dates) {
      const statuses = byDate?.get(dateKey);
      present += Math.min(count, statuses?.get("present")?.size ?? 0);
      lateRaw += statuses?.get("late")?.size ?? 0;
      excusedRaw += statuses?.get("excused")?.size ?? 0;
    }
    const late = Math.min(lateRaw, Math.max(0, total - present));
    const excused = Math.min(
      excusedRaw,
      Math.max(0, total - present - late),
    );
    result.set(subjectId, {
      present,
      late,
      excused,
      absent: Math.max(0, total - present - late - excused),
      total,
    });
  }
  return result;
}

export async function getLearnerAttendance(studentId: string, term: PortalTerm) {
  const sectionId = await learnerSectionForTerm(studentId, term);
  const [summary, bySubject, recent, subjectAverage, section, grid] = await Promise.all([
    computeAttendanceRate(studentId, term.id),
    prisma.attendanceRecord.groupBy({
      by: ["subjectId", "status"],
      where: { studentId, termId: term.id, NOT: { subjectId: null } },
      _count: { _all: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId, termId: term.id },
      orderBy: [{ date: "desc" }, { slot: "desc" }],
      take: 30,
      select: {
        id: true,
        date: true,
        status: true,
        session: true,
        subject: { select: { name: true, code: true } },
      },
    }),
    learnerSubjectAverageAttendance({ studentId }, sectionId, term.id),
    sectionId
      ? prisma.section.findUnique({
          where: { id: sectionId },
          select: { id: true, name: true, gradeLevel: true },
        })
      : Promise.resolve(null),
    // Every class the learner has this term, so a subject with no marks yet
    // still appears on the Attendance desk (same load as the Grades desk).
    sectionId
      ? prisma.sectionTimetableEntry.findMany({
          where: { sectionId, termId: term.id, status: "APPROVED" },
          select: {
            day: true,
            period: true,
            subject: { select: { id: true, name: true, code: true } },
            teacherName: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);
  const meetups = await meetupTotalsBySubject(
    studentId,
    term,
    grid.map((entry) => ({
      subjectId: entry.subject.id,
      day: entry.day,
      period: entry.period,
    })),
  );

  const subjectIds = [...new Set(bySubject.map((r) => r.subjectId).filter((v): v is string => !!v))];
  const subjects = subjectIds.length
    ? await prisma.subject.findMany({
        where: { id: { in: subjectIds } },
        select: { id: true, name: true, code: true },
      })
    : [];
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const teacherBySubject = new Map<string, string | null>();
  for (const entry of grid) {
    teacherBySubject.set(entry.subject.id, entry.teacherName?.name ?? null);
    if (!subjectById.has(entry.subject.id)) {
      subjectById.set(entry.subject.id, entry.subject);
    }
  }
  const grouped = new Map<string, { present: number; absent: number; late: number; excused: number; total: number }>();
  for (const row of bySubject) {
    if (!row.subjectId) continue;
    const cell = grouped.get(row.subjectId) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
    cell[row.status] += row._count._all;
    cell.total += row._count._all;
    grouped.set(row.subjectId, cell);
  }
  for (const entry of grid) {
    if (!grouped.has(entry.subject.id)) {
      grouped.set(entry.subject.id, { present: 0, absent: 0, late: 0, excused: 0, total: 0 });
    }
  }

  // The portal shows the same term presence the adviser boards and the risk
  // engine use (mean of per-subject present rates). Legacy AM/PM sections with
  // no per-subject meetups keep the recorded-rows rate.
  const rate = subjectAverage?.average ?? summary.rate;
  return {
    term,
    sectionId,
    sectionName: section?.name ?? null,
    sectionGradeLevel: section?.gradeLevel ?? null,
    summary: {
      rate,
      recordedRate: summary.rate,
      // False until the term has a recorded meetup — the UI shows "No marks"
      // instead of a fabricated 100%.
      hasMarks: summary.total > 0,
      present: summary.present,
      absent: summary.absent,
      late: summary.late,
      excused: summary.excused,
      total: summary.total,
      isRisk: summary.total > 0 && rate < 0.8,
    },
    bySubject: [...grouped.entries()]
      .map(([subjectId, c]) => ({
        subjectId,
        subjectName: subjectById.get(subjectId)?.name ?? "Subject",
        subjectCode: subjectById.get(subjectId)?.code ?? "",
        teacherName: teacherBySubject.get(subjectId) ?? null,
        ...c,
        hasMarks: c.total > 0,
        rate: c.total === 0 ? 0 : c.present / c.total,
        // Elapsed-meetup totals (see meetupTotalsBySubject). The mobile
        // Attendance list reads these instead of fanning out per subject; the
        // recorded counts above stay for callers that want raw marks.
        ...(() => {
          const meetup = meetups.get(subjectId);
          if (!meetup || meetup.total === 0) return {};
          return {
            meetupPresent: meetup.present,
            meetupAbsent: meetup.absent,
            meetupLate: meetup.late,
            meetupExcused: meetup.excused,
            meetupTotal: meetup.total,
            meetupRate: meetup.present / meetup.total,
            meetupHasMarks: true,
          };
        })(),
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName)),
    recent: recent.map((r) => ({
      id: r.id,
      date: r.date.toISOString(),
      status: r.status,
      session: r.session,
      subjectName: r.subject?.name ?? null,
      subjectCode: r.subject?.code ?? null,
    })),
  };
}

export async function getLearnerSchedule(studentId: string, term: PortalTerm) {
  const sectionId = await learnerSectionForTerm(studentId, term);
  if (!sectionId) {
    return {
      term,
      sectionId: null,
      config: SCHEDULE_CONFIG_DEFAULTS,
      noClassDays: [],
      slots: [],
      classes: [],
    };
  }
  const [rows, noClass, section] = await Promise.all([
    prisma.sectionTimetableEntry.findMany({
      // Learners only ever see the published grid — drafts and submitted
      // edits stay on the administrator desk until they are released.
      where: { sectionId, termId: term.id, status: "APPROVED" },
      orderBy: [{ day: "asc" }, { period: "asc" }],
      select: {
        id: true,
        day: true,
        period: true,
        status: true,
        subjectId: true,
        subject: { select: { name: true, code: true } },
        teacherName: { select: { name: true } },
      },
    }),
    // The term's day shape (for real class times) plus the administrator's
    // no-class declarations, so a cancelled date is not shown as a class day.
    noClassContextForTerm(term.id),
    prisma.section.findUnique({
      where: { id: sectionId },
      select: { id: true, name: true, gradeLevel: true },
    }),
  ]);

  const classes = new Map<
    string,
    {
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      teacherName: string | null;
      days: number[];
      periods: number[];
    }
  >();
  for (const r of rows) {
    const cell = classes.get(r.subjectId) ?? {
      subjectId: r.subjectId,
      subjectName: r.subject.name,
      subjectCode: r.subject.code,
      teacherName: r.teacherName?.name ?? null,
      days: [],
      periods: [],
    };
    if (!cell.days.includes(r.day)) cell.days.push(r.day);
    if (!cell.periods.includes(r.period)) cell.periods.push(r.period);
    classes.set(r.subjectId, cell);
  }

  return {
    term,
    sectionId,
    sectionName: section?.name ?? null,
    config: noClass.config,
    noClassDays: [...noClass.map.entries()]
      .map(([date, entry]) => ({
        date,
        scope: entry.scope,
        reason: entry.reason,
      }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    slots: rows.map((r) => ({
      id: r.id,
      day: r.day,
      period: r.period,
      status: r.status,
      subjectId: r.subjectId,
      subjectName: r.subject.name,
      subjectCode: r.subject.code,
      teacherName: r.teacherName?.name ?? null,
    })),
    classes: [...classes.values()].map((c) => ({
      ...c,
      days: c.days.sort((a, b) => a - b),
      periods: c.periods.sort((a, b) => a - b),
    })),
  };
}

export async function getLearnerModules(
  studentId: string,
  termId: string,
  query: { page: number; pageSize: number; status?: ModuleStatus },
) {
  const sectionId = await learnerSectionForTermId(studentId, termId);
  return listStudentModules({ userId: studentId, termId, sectionId }, query);
}

export interface PortalSessionRow {
  sessionId: string;
  sourceTable: "referrals" | "interventions" | "adm_profiles";
  track: string;
  sessionType: string;
  scheduledAt: string;
  venue: string;
  status: string;
}

/** Scheduled counseling sessions + ADM parent meetings for the learner. */
export async function getUpcomingSessions(studentId: string): Promise<PortalSessionRow[]> {
  const [sessions, meetings] = await Promise.all([
    prisma.counselingSession.findMany({
      where: {
        status: "scheduled",
        scheduledAt: { gte: new Date() },
        OR: [{ referral: { studentId } }, { intervention: { studentId } }],
      },
      orderBy: { scheduledAt: "asc" },
      take: 20,
      select: {
        id: true,
        sessionType: true,
        scheduledAt: true,
        venue: true,
        status: true,
        referralId: true,
        interventionId: true,
      },
    }),
    prisma.admParentMeeting.findMany({
      where: {
        attended: false,
        meetingDatetime: { gte: new Date() },
        OR: [{ referral: { studentId } }, { admLearnerProfile: { studentId } }],
      },
      orderBy: { meetingDatetime: "asc" },
      take: 20,
      select: { id: true, meetingDatetime: true, venue: true },
    }),
  ]);

  const out: PortalSessionRow[] = sessions.map((s) => ({
    sessionId: s.id,
    sourceTable: s.referralId ? "referrals" : "interventions",
    track: s.referralId ? "Counseling" : "Follow-up",
    sessionType: s.sessionType,
    scheduledAt: s.scheduledAt.toISOString(),
    venue: s.venue ?? "",
    status: s.status,
  }));
  for (const m of meetings) {
    out.push({
      sessionId: m.id,
      sourceTable: "adm_profiles",
      track: "ADM",
      sessionType: "parent_conference",
      scheduledAt: m.meetingDatetime.toISOString(),
      venue: m.venue,
      status: "scheduled",
    });
  }
  return out.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

/** Module counts for the portal home snapshot, scoped to the shown term. */
export async function getModuleCounts(studentId: string, termId: string) {
  const sectionId = await learnerSectionForTermId(studentId, termId);
  if (!sectionId) return { all: 0, submitted: 0, pending: 0, overdue: 0 };
  const modules = await prisma.advisoryModule.findMany({
    where: { sectionId, termId },
    select: { id: true, kind: true, dueDate: true },
  });
  if (modules.length === 0) return { all: 0, submitted: 0, pending: 0, overdue: 0 };
  const submissions = await prisma.advisoryModuleSubmission.findMany({
    where: { studentId, moduleId: { in: modules.map((m) => m.id) }, submitted: true },
    select: { moduleId: true },
  });
  const submitted = new Set(submissions.map((s) => s.moduleId));
  let pending = 0;
  let overdue = 0;
  for (const m of modules) {
    if (m.kind !== "adm" || submitted.has(m.id)) continue;
    if (m.dueDate && m.dueDate.getTime() < Date.now()) overdue++;
    else pending++;
  }
  return { all: modules.length, submitted: submitted.size, pending, overdue };
}

export async function getLearnerHome(
  studentId: string,
  learner: PortalLearner,
  term: PortalTerm,
) {
  const [attendance, grades, schedule, sessions, moduleCounts] = await Promise.all([
    getLearnerAttendance(studentId, term),
    getLearnerGrades(studentId, term),
    getLearnerSchedule(studentId, term),
    getUpcomingSessions(studentId),
    getModuleCounts(studentId, term.id),
  ]);

  // JS getDay(): 0=Sun … 6=Sat. Timetable days are 1=Mon … 5=Fri.
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila", weekday: "short",
  }).format(new Date());
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  const todaySlots = schedule.slots.filter((s) => s.day === today);

  // Official average: locked finals only. An unlocked term shows "in progress"
  // instead of a number that may still change.
  const graded = grades.grades.filter(
    (g) => g.isFinal && g.transmutedGrade != null,
  );
  const average =
    graded.length > 0
      ? graded.reduce((sum, g) => sum + g.transmutedGrade!, 0) / graded.length
      : null;

  return {
    learner,
    term,
    todaySlots,
    config: schedule.config,
    classCount: schedule.classes.length,
    attendance: attendance.summary,
    grades: grades.grades,
    average: average == null ? null : Math.round(average * 100) / 100,
    moduleCounts,
    upcomingSessions: sessions.slice(0, 5),
  };
}
