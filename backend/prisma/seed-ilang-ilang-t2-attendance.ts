import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { admExemptStudentIds } from "../src/services/adm/attendancePolicy.js";
import { blocksPeriod, noClassContextForTerm } from "../src/services/noClass.js";

/**
 * Backfills PRESENT attendance for the G7 "Ilang-Ilang" section for the whole
 * 2nd term, from the term's start date through today.
 *
 * Attendance is subject-era (per timetable meetup), matching what a teacher
 * submits from the attendance workspace: one `present` row per learner per
 * scheduled subject/period, Monday–Friday, with weekends and administrator
 * no-class days skipped.
 *
 * Principal-signed ADM learners are attendance-exempt by policy, so they are
 * skipped (the API rejects marks for them). All other learners in the section
 * receive a present row for every elapsed meetup.
 *
 * This REPLACES the section's Term 2 attendance rows (the hourly auto-absent
 * sweep may already have written absences) so the term starts clean and fully
 * present. Other sections/terms are untouched.
 *
 *   npx tsx prisma/seed-ilang-ilang-t2-attendance.ts            # write
 *   npx tsx prisma/seed-ilang-ilang-t2-attendance.ts --dry-run  # preview
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const DRY = process.argv.includes("--dry-run");

const SECTION_NAME = "Ilang-Ilang";
const GRADE = "G7" as const;
const TERM_NUMBER = 2;
const PH_OFFSET_MS = 8 * 3_600_000;

function phDayKey(d: Date): string {
  return new Date(d.getTime() + PH_OFFSET_MS).toISOString().slice(0, 10);
}

function eachDayKey(startKey: string, endKey: string): string[] {
  const out: string[] = [];
  let cursor = new Date(`${startKey}T00:00:00Z`).getTime();
  const end = new Date(`${endKey}T00:00:00Z`).getTime();
  while (cursor <= end) {
    out.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86_400_000;
  }
  return out;
}

async function main() {
  const schoolYear = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });
  if (!schoolYear) throw new Error("No active school year — run the base seed first.");

  const term = await prisma.term.findFirst({
    where: { schoolYearId: schoolYear.id, termNumber: TERM_NUMBER },
    select: { id: true, termNumber: true, startDate: true, endDate: true },
  });
  if (!term) throw new Error(`Term ${TERM_NUMBER} not found in ${schoolYear.name}.`);
  if (!term.startDate) throw new Error(`Term ${TERM_NUMBER} has no start date.`);

  const section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, gradeLevel: GRADE, schoolYearId: schoolYear.id },
    select: { id: true, name: true, adviserId: true },
  });
  if (!section) throw new Error(`Section ${SECTION_NAME} (${GRADE}) not found.`);
  if (!section.adviserId) throw new Error(`Section ${SECTION_NAME} has no adviser.`);

  const roster = await prisma.studentRoster.findMany({
    where: { sectionId: section.id, schoolYearId: schoolYear.id },
    orderBy: { lrn: "asc" },
    select: { id: true, lrn: true, fullName: true },
  });
  if (roster.length === 0) throw new Error(`Section ${SECTION_NAME} has no roster entries.`);

  const profiles = await prisma.studentProfile.findMany({
    where: { lrn: { in: roster.map((r) => r.lrn) } },
    select: { userId: true, lrn: true },
  });
  const profileByLrn = new Map(profiles.map((p) => [p.lrn, p.userId]));

  const exempt = await admExemptStudentIds(term.id);
  const learners = roster
    .map((r) => ({
      rosterId: r.id,
      studentId: profileByLrn.get(r.lrn) ?? null,
      name: r.fullName,
      lrn: r.lrn,
    }))
    .filter((l) => !(l.studentId && exempt.has(l.studentId)));

  const timetable = await prisma.sectionTimetableEntry.findMany({
    where: {
      sectionId: section.id,
      termId: term.id,
      status: { in: ["APPROVED", "SUBMITTED"] },
    },
    select: {
      day: true,
      period: true,
      subjectId: true,
      teacherName: { select: { userId: true } },
    },
    orderBy: [{ day: "asc" }, { period: "asc" }],
  });
  if (timetable.length === 0) {
    throw new Error(`No published timetable for ${SECTION_NAME} in term ${TERM_NUMBER}.`);
  }

  const assignments = await prisma.teacherSubjectAssignment.findMany({
    where: { sectionId: section.id, termId: term.id },
    select: { id: true, subjectId: true },
  });
  const assignmentBySubject = new Map(assignments.map((a) => [a.subjectId, a.id]));

  const { map: noClassMap, config } = await noClassContextForTerm(term.id);
  const todayKey = phDayKey(new Date());
  const startKey = phDayKey(term.startDate);
  const allDayKeys = eachDayKey(startKey, todayKey);

  const byWeekday = new Map<number, typeof timetable>();
  for (const entry of timetable) {
    const list = byWeekday.get(entry.day) ?? [];
    list.push(entry);
    byWeekday.set(entry.day, list);
  }

  const rows: {
    studentId: string | null;
    rosterId: string | null;
    sectionId: string;
    termId: string;
    date: Date;
    session: "AM";
    status: "present";
    recordedBy: string;
    subjectId: string;
    assignmentId: string | null;
    slot: number;
  }[] = [];

  let skippedNoClass = 0;
  let schoolDays = 0;
  for (const dayKey of allDayKeys) {
    const weekday = new Date(`${dayKey}T00:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const meetups = byWeekday.get(weekday) ?? [];
    if (meetups.length === 0) continue;
    const cancellation = noClassMap.get(dayKey);
    const active = meetups.filter((m) => !blocksPeriod(cancellation, config, m.period));
    if (active.length === 0) {
      skippedNoClass += 1;
      continue;
    }
    schoolDays += 1;
    const date = new Date(`${dayKey}T00:00:00Z`);
    for (const meetup of active) {
      for (const learner of learners) {
        rows.push({
          studentId: learner.studentId,
          rosterId: learner.studentId ? null : learner.rosterId,
          sectionId: section.id,
          termId: term.id,
          date,
          session: "AM",
          status: "present",
          recordedBy: meetup.teacherName?.userId ?? section.adviserId,
          subjectId: meetup.subjectId,
          assignmentId: assignmentBySubject.get(meetup.subjectId) ?? null,
          slot: meetup.period + 1,
        });
      }
    }
  }

  const existing = await prisma.attendanceRecord.count({
    where: { sectionId: section.id, termId: term.id },
  });

  console.log(
    `${schoolYear.name} · Term ${term.termNumber} · ${section.name} (${GRADE}) · ` +
      `${DRY ? "DRY RUN" : "APPLY"}`,
  );
  console.log(
    `Days ${startKey} → ${todayKey}: ${schoolDays} school day(s) with meetups` +
      (skippedNoClass ? `, ${skippedNoClass} no-class day(s) skipped` : ""),
  );
  console.log(
    `Learners: ${learners.length} present-eligible, ${roster.length - learners.length} ADM-exempt skipped`,
  );
  console.log(
    `Existing Term 2 attendance rows: ${existing} (will be replaced) · would write ${rows.length} present rows`,
  );

  if (DRY) {
    console.log("[dry] no writes performed");
    return;
  }

  const deleted = await prisma.attendanceRecord.deleteMany({
    where: { sectionId: section.id, termId: term.id },
  });
  console.log(`Deleted ${deleted.count} old Term 2 row(s).`);

  const CHUNK = 1000;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const res = await prisma.attendanceRecord.createMany({ data: rows.slice(i, i + CHUNK) });
    inserted += res.count;
  }

  console.log(`Inserted ${inserted} present attendance row(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
