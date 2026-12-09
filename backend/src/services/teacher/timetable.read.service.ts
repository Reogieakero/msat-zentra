import { prisma } from "../../lib/prisma.js";
import { activeScheduleConfigForTerm } from "../../lib/schedule-config.js";
import { noClassContextForTerm } from "../noClass.js";
import {
  SCHEDULE_CONFIG_DEFAULTS,
  toScheduleConfig,
} from "../../modules/teacher/teacher.labels.js";
import type { TeacherContext } from "./teacher.types.js";

const classPairSelect = {
  subjectId: true,
  sectionId: true,
  subject: { select: { name: true, code: true } },
  section: { select: { name: true, gradeLevel: true } },
} as const;

/** Statuses a teacher can see: published (APPROVED) grids only. */
const VISIBLE_STATUSES = ["APPROVED", "SUBMITTED"] as const;

/**
 * The teacher's timetable-linked subject/section pairs, deduped. Within one
 * school year the classes are shared by all three terms, so when the selected
 * term has no entries yet the most recent earlier term's pairs stand in —
 * grading and lock-grades keep that year view. Pass `strictTerm` for the
 * selected-term desks (My Classes, attendance), where a previous term's grid
 * must not leak through.
 */
export async function resolveTeacherClassPairs(
  teacherId: string,
  termId: string,
  opts: { strictTerm?: boolean } = {},
) {
  const read = (t: string) =>
    prisma.sectionTimetableEntry.findMany({
      where: {
        termId: t,
        status: { in: [...VISIBLE_STATUSES] },
        teacherName: { userId: teacherId },
      },
      select: classPairSelect,
      orderBy: [{ section: { name: "asc" } }, { subject: { name: "asc" } }],
    });

  let rows = await read(termId);
  if (rows.length === 0 && !opts.strictTerm) {
    const current = await prisma.term.findUnique({
      where: { id: termId },
      select: { termNumber: true, schoolYearId: true },
    });
    if (current && current.termNumber > 1) {
      const prior = await prisma.term.findFirst({
        where: {
          schoolYearId: current.schoolYearId,
          termNumber: { lt: current.termNumber },
          timetableEntries: { some: { teacherName: { userId: teacherId } } },
        },
        orderBy: { termNumber: "desc" },
        select: { id: true },
      });
      if (prior) rows = await read(prior.id);
    }
  }
  return [...new Map(rows.map((r) => [`${r.subjectId}|${r.sectionId}`, r])).values()];
}

async function resolveLoadTermId(teacherId: string, termId: string) {
  // Count only published rows, matching `resolveTeacherClassPairs` (which
  // filters by VISIBLE_STATUSES) and the slot query below (which filters the
  // same way). Counting DRAFT rows here made the two disagree: a term with
  // unpublished slots returned itself, then the published-only slot query
  // came back empty, so a teacher with a real earlier-term load saw "no
  // teaching load" (and the fallback that was supposed to stand in never ran).
  const own = await prisma.sectionTimetableEntry.count({
    where: {
      termId,
      status: { in: [...VISIBLE_STATUSES] },
      teacherName: { userId: teacherId },
    },
  });
  if (own > 0) return termId;
  const current = await prisma.term.findUnique({
    where: { id: termId },
    select: { termNumber: true, schoolYearId: true },
  });
  if (!current || current.termNumber <= 1) return termId;
  const prior = await prisma.term.findFirst({
    where: {
      schoolYearId: current.schoolYearId,
      termNumber: { lt: current.termNumber },
      timetableEntries: { some: { teacherName: { userId: teacherId } } },
    },
    orderBy: { termNumber: "desc" },
    select: { id: true },
  });
  return prior?.id ?? termId;
}

/**
 * The teacher's published teaching load as data only — no grid, no editor.
 * Attendance uses the meetup days + shared school-day shape to know when a
 * class is live; the absence sweep reads the same `SectionTimetableEntry` rows
 * server-side. The timetable editor lives on the administrator desk.
 *
 * `strictTerm` keeps `slots`/`config` on the selected term only. Attendance
 * passes it: a sheet is written under the selected term and the hourly absence
 * sweep only reads that term's grid, so falling back to an earlier term's
 * slots there made the page list classes whose save the API then rejects
 * (SUBJECT_NOT_OFFERED). The selected-term desks (attendance + My Classes)
 * therefore ask for strict mode; grading/lock-grades keep the year fallback.
 */
export async function getTeacherLoad(
  ctx: TeacherContext,
  opts: { strictTerm?: boolean } = {},
) {
  const termId = ctx.termId;
  const empty = {
    linked: true,
    classes: [],
    meetupDays: {} as Record<string, number[]>,
    slots: [],
    config: SCHEDULE_CONFIG_DEFAULTS,
    noClassDays: [],
  };
  if (!termId) return empty;

  const loadTermId = opts.strictTerm ? termId : await resolveLoadTermId(ctx.userId, termId);
  const [classes, slots, configRow, noClass, teacherName] = await Promise.all([
    resolveTeacherClassPairs(ctx.userId, termId, { strictTerm: opts.strictTerm }),
    prisma.sectionTimetableEntry.findMany({
      where: {
        termId: loadTermId,
        status: { in: [...VISIBLE_STATUSES] },
        teacherName: { userId: ctx.userId },
      },
      select: {
        day: true,
        period: true,
        status: true,
        subjectId: true,
        sectionId: true,
        subject: { select: { id: true, name: true, code: true } },
        section: { select: { id: true, name: true, gradeLevel: true } },
      },
      orderBy: [{ day: "asc" }, { period: "asc" }],
    }),
    activeScheduleConfigForTerm(loadTermId),
    // Same cached context the attendance/risk services use: the administrator's
    // no-class declarations for the loaded term, so the Class desk can show a
    // cancelled date instead of a normal timetable.
    noClassContextForTerm(loadTermId),
    // Link state rides along with the load so the Class desk does not need a
    // second request to decide between "link your teacher name" and an empty
    // published grid.
    prisma.teacherName.findUnique({
      where: { userId: ctx.userId },
      select: { id: true },
    }),
  ]);

  const meetupDays: Record<string, number[]> = {};
  for (const slot of slots) {
    const key = `${slot.subjectId}:${slot.sectionId}`;
    const days = meetupDays[key] ?? [];
    if (!days.includes(slot.day)) days.push(slot.day);
    meetupDays[key] = days;
  }
  for (const key of Object.keys(meetupDays)) {
    meetupDays[key].sort((a, b) => a - b);
  }

  return {
    linked: teacherName != null,
    classes: classes.map((c) => ({
      subjectId: c.subjectId,
      subjectName: c.subject.name,
      subjectCode: c.subject.code,
      sectionId: c.sectionId,
      sectionName: c.section.name,
      gradeLevel: c.section.gradeLevel,
    })),
    meetupDays,
    slots: slots.map((s) => ({
      day: s.day,
      period: s.period,
      status: s.status,
      subject: s.subject,
      section: s.section,
    })),
    config: configRow ? toScheduleConfig(configRow) : SCHEDULE_CONFIG_DEFAULTS,
    noClassDays: [...noClass.map.entries()]
      .map(([date, entry]) => ({
        date,
        scope: entry.scope,
        reason: entry.reason,
      }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
  };
}
