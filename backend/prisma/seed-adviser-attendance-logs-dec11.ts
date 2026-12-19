import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Adviser subject-attendance logs, stamped Dec 11, 2026 — for the four Dec 11
 * adviser accounts only. Each adviser gets 1–2 school days of "Bulk subject
 * attendance" audit rows in ONE section + subject they actually handle
 * (TeacherSubjectAssignment, active school year, Term 2), using attendance
 * meetups that are already on file and are **past** (Dec 4–11, never Dec 12+).
 *
 * The audit times start 3 minutes after that adviser's roster enlistment
 * (Sharon 11:04 → 11:07 · Cindy 11:05 → 11:08 · Nicole 11:11 → 11:14 ·
 * Jamayma 11:13 → 11:16 local), 3 minutes apart per meetup. The AttendanceRecord
 * rows for those meetups also get `recordedBy` = the adviser.
 *
 *   npx tsx prisma/seed-adviser-attendance-logs-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-attendance-logs-dec11.ts --apply   # write
 *
 * Idempotent by sourceTable + sourceId + actionType.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

/** One section + subject each adviser actually handles (active year, Term 2). */
const ADVISERS: Array<{
  email: string;
  fullName: string;
  grade: GradeLevel;
  sectionName: string;
  subjectCode: string;
}> = [
  { email: "sharonrose.agbas@gmail.com", fullName: "Sharon Rose Agbas", grade: "G12", sectionName: "Yakal", subjectCode: "ENTREP12" },
  { email: "maecindy@gmail.com", fullName: "Cindy Mae G. Napilili", grade: "G10", sectionName: "Lauan", subjectCode: "FIL10" },
  { email: "nicolejay30@gmail.com", fullName: "Nicole Jay L.", grade: "G11", sectionName: "Balete", subjectCode: "FIL11" },
  { email: "jamayma.bastian@gmail.com", fullName: "Jamayma F. Bastian", grade: "G7", sectionName: "Ilang-Ilang", subjectCode: "MAPEH7" },
];

/** Latest attendance *date* allowed (logs are Dec 11; meetups must be past). */
const CUTOFF = "2026-12-11";

const INVALIDATE_TAGS = ["teacher", "attendance", "overview", "risk", "principal", "guidance", "nurse"];

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term = await prisma.term.findFirstOrThrow({
    where: { schoolYearId: year.id, termNumber: 2 },
    select: { id: true, termNumber: true },
  });

  console.log(`Scope: ${year.name} · term ${term.termNumber} · DRY=${DRY}`);

  for (const a of ADVISERS) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: a.email }, select: { id: true, fullName: true } });
    const section = await prisma.section.findFirstOrThrow({
      where: { schoolYearId: year.id, gradeLevel: a.grade, name: a.sectionName },
      select: { id: true, name: true, adviserCode: true },
    });
    const subject = await prisma.subject.findFirstOrThrow({
      where: { gradeLevel: a.grade, code: a.subjectCode },
      select: { id: true, name: true, code: true },
    });
    const assignment = await prisma.teacherSubjectAssignment.findFirst({
      where: { teacherId: user.id, sectionId: section.id, subjectId: subject.id, termId: term.id },
      select: { id: true },
    });
    if (!assignment) {
      throw new Error(`${user.fullName} has no assignment for ${a.grade} ${section.name} ${subject.code} in term ${term.termNumber}`);
    }

    const meetups = await prisma.attendanceRecord.findMany({
      where: { sectionId: section.id, subjectId: subject.id, termId: term.id, date: { lte: new Date(`${CUTOFF}T00:00:00.000Z`) } },
      select: { id: true, date: true, slot: true, session: true },
      orderBy: { date: "asc" },
    });
    const byDay = new Map<string, typeof meetups>();
    for (const m of meetups) {
      const key = m.date.toISOString().slice(0, 10);
      const list = byDay.get(key) ?? [];
      list.push(m);
      byDay.set(key, list);
    }
    const days = [...byDay.keys()].sort().slice(0, 2);
    if (days.length === 0) throw new Error(`${user.fullName}: no past attendance meetups for ${subject.code} in ${section.name}`);

    // Attendance must be logged AFTER every learner relevant to this adviser is
    // in the system — anchor on the newest StudentRoster.createdAt across the
    // taught section AND the sections they advise (sequence: roster → attendance).
    const advised = await prisma.section.findMany({ where: { adviserId: user.id, schoolYearId: year.id }, select: { id: true } });
    const relevantSections = [...new Set([section.id, ...advised.map((s) => s.id)])];
    const latestRoster = await prisma.studentRoster.aggregate({
      where: { sectionId: { in: relevantSections }, schoolYearId: year.id },
      _max: { createdAt: true },
    });
    const rosterAt = latestRoster._max.createdAt;
    if (!rosterAt) throw new Error(`${user.fullName}: no learners in ${a.grade} ${section.name}`);
    console.log(
      `\n${user.fullName} <${a.email}> · ${a.grade} ${section.name} · ${subject.name} (${subject.code}) · roster added ${rosterAt.toLocaleString()}`,
    );

    for (let i = 0; i < days.length; i += 1) {
      const recordDay = days[i]!;
      const rows = byDay.get(recordDay)!;
      const slot = rows[0]!.slot;
      const when = new Date(rosterAt.getTime() + 3 * (i + 1) * 60_000);
      const reason = `Bulk subject attendance: ${rows.length} marks (${subject.name} ${recordDay} slot ${slot})`;
      const sourceId = `${section.id}|${subject.id}|${recordDay}|slot${slot}`;

      console.log(
        `  ${DRY ? "[dry]" : "[apply]"} ${recordDay} slot ${slot} · ${rows.length} marks · logged ${when.toLocaleString()} · ${subject.code} ${section.name} (${section.adviserCode})`,
      );
      if (DRY) continue;

      // Mix of present / late / excused (never absent — these are the marks the
      // adviser entered): first learner late, second excused, the rest present.
      const sorted = [...rows].sort((x, y) => x.id.localeCompare(y.id));
      for (let ri = 0; ri < sorted.length; ri += 1) {
        const status = ri === 0 ? "late" : ri === 1 ? "excused" : "present";
        await prisma.attendanceRecord.update({
          where: { id: sorted[ri]!.id },
          data: { recordedBy: user.id, status },
        });
      }

      const existing = await prisma.auditLog.findFirst({
        where: { sourceTable: "attendance_records", sourceId, actionType: "attendance_submit" },
        select: { id: true },
      });
      if (existing) {
        await prisma.auditLog.update({
          where: { id: existing.id },
          data: { userId: user.id, reason, createdAt: when },
        });
      } else {
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            actionType: "attendance_submit",
            sourceTable: "attendance_records",
            sourceId,
            reason,
            createdAt: when,
          },
        });
      }
    }
  }

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
