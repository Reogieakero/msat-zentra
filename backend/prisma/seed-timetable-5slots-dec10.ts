import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the admin timetable grid (/admin/academics/schedule/template/<slug>?view=grid)
 * for every section of Grades 7–12: exactly FIVE slots per section in one week
 * (Mon–Fri, period 0), with one audit-log row per slot write (sourceTable
 * `section_timetable_entries`, action `create`), stamped December 10, 2026
 * starting 10:20 local (one section per minute, slots 0–4 seconds within it).
 *
 * The year has `scheduleSharedAcrossTerms = true`, so a slot written in Term 2
 * mirrors into Terms 1 and 3 just like the real writeEntry path.
 *
 *   npx tsx prisma/seed-timetable-5slots-dec10.ts           # dry run
 *   npx tsx prisma/seed-timetable-5slots-dec10.ts --apply   # write
 *
 * Idempotent: existing (sectionId, termId, day, period) slots are skipped, and
 * an audit row is only added when that T2 entry has none yet.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];
const DAYS = [1, 2, 3, 4, 5]; // Mon–Fri, one slot per day, period 0

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });
  if (terms.length === 0) throw new Error("No terms found for the active school year.");
  // Selected term at Dec 10, 2026 is Term 2; its entry is the audit source.
  const primaryTerm = terms.find((t) => t.termNumber === 2) ?? terms[0]!;
  const targetTermIds = year.scheduleSharedAcrossTerms ? terms.map((t) => t.id) : [primaryTerm.id];

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
    select: { id: true, name: true, gradeLevel: true },
  });
  const teachers = await prisma.teacherName.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (teachers.length === 0) throw new Error("No TeacherName rows found — seed the teacher names first.");

  const subjectsByGrade = new Map<GradeLevel, Array<{ id: string; name: string; code: string }>>();
  for (const grade of GRADES) {
    const list = await prisma.subject.findMany({
      where: { gradeLevel: grade },
      orderBy: { code: "asc" },
      select: { id: true, name: true, code: true },
    });
    if (list.length < DAYS.length) throw new Error(`Not enough subjects for ${grade} (need ${DAYS.length})`);
    subjectsByGrade.set(grade, list);
  }

  console.log(
    `Scope: ${year.name} · shared=${year.scheduleSharedAcrossTerms} · terms=${targetTermIds.length} · primary=T${primaryTerm.termNumber} · DRY=${DRY}`,
  );

  let sectionIndex = 0;
  let created = 0;
  let logged = 0;
  let skipped = 0;

  for (const grade of GRADES) {
    const gradeSections = sections.filter((s) => s.gradeLevel === grade);
    for (const section of gradeSections) {
      // Each section starts one minute apart from 10:20; its 5 slots land 0–4s within that minute.
      const sectionStart = new Date(2026, 11, 10, 10, 20 + sectionIndex, 0);
      const gradeSubjects = subjectsByGrade.get(grade)!;
      for (let dayIdx = 0; dayIdx < DAYS.length; dayIdx += 1) {
        const day = DAYS[dayIdx]!;
        const period = 0;
        const subject = gradeSubjects[dayIdx]!;
        // Conflict-free: for a fixed day/period every section gets a distinct
        // teacher (12 sections need >= 12 teacher names; the catalog has 20).
        if (teachers.length < sections.length) {
          throw new Error(
            `Need at least ${sections.length} teacher names to avoid double-booking (have ${teachers.length}). Seed seed-teacher-names-20.ts first.`,
          );
        }
        const teacher = teachers[(sectionIndex + dayIdx * sections.length) % teachers.length]!;
        const loggedAt = new Date(sectionStart.getTime() + dayIdx * 1000);

        if (DRY) {
          console.log(
            `${section.gradeLevel} ${section.name} · day ${day} p${period} · ${subject.name} · ${teacher.name} · ${loggedAt.toLocaleString()}`,
          );
          continue;
        }

        // Ensure one row per term (mirrors writeEntry's shared-schedule behaviour).
        const rowsByTerm = new Map<string, string>(); // termId -> entry id
        for (const termId of targetTermIds) {
          const existing = await prisma.sectionTimetableEntry.findUnique({
            where: { sectionId_termId_day_period: { sectionId: section.id, termId, day, period } },
            select: { id: true, subjectId: true, teacherNameId: true },
          });
          if (existing) {
            rowsByTerm.set(termId, existing.id);
            // Re-point existing slots at the conflict-free teacher (subject stays).
            if (existing.teacherNameId !== teacher.id && existing.subjectId === subject.id) {
              await prisma.sectionTimetableEntry.update({
                where: { id: existing.id },
                data: { teacherNameId: teacher.id },
              });
            } else if (existing.subjectId !== subject.id) {
              console.log(`  note: existing ${section.name} day ${day} p${period} subject kept as-is (${termId.slice(0, 8)})`);
            }
            continue;
          }
          const row = await prisma.sectionTimetableEntry.create({
            data: {
              sectionId: section.id,
              termId,
              day,
              period,
              subjectId: subject.id,
              teacherNameId: teacher.id,
              status: "DRAFT",
            },
            select: { id: true },
          });
          rowsByTerm.set(termId, row.id);
          created += 1;
        }

        const primaryId = rowsByTerm.get(primaryTerm.id);
        if (!primaryId) {
          skipped += 1;
          continue;
        }
        const hasLog = await prisma.auditLog.findFirst({
          where: { sourceTable: "section_timetable_entries", sourceId: primaryId },
          select: { id: true },
        });
        if (hasLog) {
          skipped += 1;
          continue;
        }
        await prisma.auditLog.create({
          data: {
            userId: admin.id,
            actionType: "create",
            sourceTable: "section_timetable_entries",
            sourceId: primaryId,
            reason: "Administrator set a timetable slot",
            newValue: {
              section: section.name,
              gradeLevel: section.gradeLevel,
              term: primaryTerm.termNumber,
              day,
              period,
              subject: subject.name,
              teacher: teacher.name,
            },
            createdAt: loggedAt,
          },
        });
        logged += 1;
      }
      sectionIndex += 1;
    }
  }

  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
  else console.log(`Done: ${created} timetable rows created, ${skipped} skipped, ${logged} audit rows written.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
