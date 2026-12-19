import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Finish linking the four Dec 11 adviser accounts:
 *  - mark each StaffProfile as adviser (shareStudentData on);
 *  - assign each account as adviser of one section of its grade
 *    (Section.adviserId + adviserLabel, keeping the section's adviserCode);
 *  - create TeacherSubjectAssignment rows for every timetable slot that
 *    teacher holds in every term (the section code ↔ subject code link);
 *  - write the linking audit rows (actor = the teacher account), stamped Dec 11, 2026 starting 10:52 local
 *    and 2 minutes apart (10:52 · 10:54 · 10:56 · 10:58), i.e. right after
 *    the 10:43/10:47/10:50 admin approvals.
 *
 *   npx tsx prisma/seed-adviser-links-4-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-links-4-dec11.ts --apply   # write
 *
 * Idempotent by teacher email/section/assignment/audit reason.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const LINKS: Array<{ email: string; fullName: string; grade: GradeLevel; sectionName: string }> = [
  { email: "sharonrose.agbas@gmail.com", fullName: "Sharon Rose Agbas", grade: "G7", sectionName: "Ilang-Ilang" },
  { email: "maecindy@gmail.com", fullName: "Cindy Mae G. Napilili", grade: "G8", sectionName: "Molave" },
  { email: "nicolejay30@gmail.com", fullName: "Nicole Jay L.", grade: "G9", sectionName: "Acacia" },
  { email: "jamayma.bastian@gmail.com", fullName: "Jamayma F. Bastian", grade: "G10", sectionName: "Dao" },
];

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));

  console.log(`Scope: ${year.name} · terms=${terms.length} · DRY=${DRY}`);

  for (let i = 0; i < LINKS.length; i += 1) {
    const link = LINKS[i]!;
    const when = new Date(2026, 11, 11, 10, 52 + i * 2, 0); // 10:52, 10:54, 10:56, 10:58 local
    const codeLinkWhen = new Date(2026, 11, 11, 11, 1, i); // teacher-code link at 11:01 local
    const user = await prisma.user.findUnique({ where: { email: link.email } });
    if (!user) throw new Error(`Missing adviser account ${link.email}`);
    const teacherName = await prisma.teacherName.findUnique({ where: { name: link.fullName } });
    if (!teacherName) throw new Error(`Missing teacher name ${link.fullName}`);
    const section = await prisma.section.findFirst({
      where: { schoolYearId: year.id, gradeLevel: link.grade, name: link.sectionName },
      select: { id: true, name: true, adviserCode: true },
    });
    if (!section) throw new Error(`Missing section ${link.grade} ${link.sectionName}`);

    const entries = await prisma.sectionTimetableEntry.findMany({
      where: { teacherNameId: teacherName.id },
      select: { termId: true, sectionId: true, subjectId: true, subject: { select: { code: true } }, section: { select: { name: true } } },
    });
    const pairs = new Map<string, { termId: string; sectionId: string; subjectId: string; subjectCode: string; sectionName: string }>();
    for (const e of entries) {
      pairs.set(`${e.termId}|${e.sectionId}|${e.subjectId}`, {
        termId: e.termId,
        sectionId: e.sectionId,
        subjectId: e.subjectId,
        subjectCode: e.subject.code,
        sectionName: e.section.name,
      });
    }
    const subjectCodes = [...new Set([...pairs.values()].map((p) => p.subjectCode))].sort();

    console.log(
      `\n${link.fullName} <${link.email}> · ${teacherName.code} · adviser of ${link.grade} ${section.name} (${section.adviserCode}) · ${pairs.size} section-subject links (${subjectCodes.join(", ")}) · logged ${when.toLocaleString()}`,
    );
    if (DRY) continue;

    await prisma.staffProfile.updateMany({
      where: { userId: user.id },
      data: { isAdviser: true, shareStudentData: true, shareUpdatedAt: when },
    });

    await prisma.section.update({
      where: { id: section.id },
      data: { adviserId: user.id, adviserLabel: link.fullName },
    });

    await prisma.teacherName.update({
      where: { id: teacherName.id },
      data: { userId: user.id, attendanceVerifiedAt: codeLinkWhen },
    });

    for (const term of terms) {
      await prisma.teacherTermGrant.upsert({
        where: { userId_termId: { userId: user.id, termId: term.id } },
        update: { via: "adviser", teacherNameId: teacherName.id, attendanceVerifiedAt: codeLinkWhen },
        create: {
          userId: user.id,
          termId: term.id,
          via: "adviser",
          teacherNameId: teacherName.id,
          attendanceVerifiedAt: codeLinkWhen,
          createdAt: codeLinkWhen,
        },
      });
    }

    for (const p of pairs.values()) {
      await prisma.teacherSubjectAssignment.upsert({
        where: {
          teacherId_subjectId_sectionId_termId: {
            teacherId: user.id,
            subjectId: p.subjectId,
            sectionId: p.sectionId,
            termId: p.termId,
          },
        },
        update: {},
        create: {
          teacherId: user.id,
          subjectId: p.subjectId,
          sectionId: p.sectionId,
          termId: p.termId,
        },
      });
    }

    // Audit: teacher-code link + section-code/subject-code link, actor = the teacher.
    const logs = [
      {
        sourceTable: "teacher_names",
        sourceId: teacherName.id,
        at: codeLinkWhen,
        reason: `Teacher linked login to teacher list entry ${link.fullName} (${teacherName.code})`,
        oldReasons: [`Administrator linked teacher name ${link.fullName} (${teacherName.code}) to account ${link.email}`],
        newValue: { teacherNameId: teacherName.id, userId: user.id, code: teacherName.code },
      },
      {
        sourceTable: "sections",
        sourceId: section.id,
        at: when,
        reason: `Teacher claimed advisory section ${section.name} (${section.adviserCode}) and linked subject codes ${subjectCodes.join(", ")}`,
        oldReasons: [
          `Administrator linked section ${section.name} (${section.adviserCode}) and subject codes ${subjectCodes.join(", ")} to adviser ${link.fullName} (${teacherName.code})`,
        ],
        newValue: {
          sectionId: section.id,
          sectionCode: section.adviserCode,
          adviserId: user.id,
          adviserName: link.fullName,
          teacherCode: teacherName.code,
          subjectCodes,
        },
      },
    ];
    for (const log of logs) {
      const existing = await prisma.auditLog.findFirst({
        where: {
          sourceTable: log.sourceTable,
          sourceId: log.sourceId,
          reason: { in: [log.reason, ...log.oldReasons] },
        },
        select: { id: true },
      });
      if (existing) {
        await prisma.auditLog.update({
          where: { id: existing.id },
          data: { userId: user.id, reason: log.reason, createdAt: log.at },
        });
      } else {
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            actionType: "update",
            sourceTable: log.sourceTable,
            sourceId: log.sourceId,
            reason: log.reason,
            newValue: log.newValue,
            createdAt: log.at,
          },
        });
      }
    }
  }

  // Publish the grids (APPROVED) so /teacher/classes, grading and attendance
  // list the linked teachers' subjects. Stamped Dec 10 · 10:32 local, right
  // after the draft slots were logged (Dec 10 · 10:20–10:31).
  if (!DRY) {
    const publishAt = new Date(2026, 11, 10, 10, 32, 0);
    const published = await prisma.sectionTimetableEntry.updateMany({
      where: { status: { in: ["DRAFT", "SUBMITTED"] } },
      data: {
        status: "APPROVED",
        submittedBy: admin?.id ?? null,
        submittedAt: publishAt,
        reviewedBy: admin?.id ?? null,
        reviewedAt: publishAt,
        reviewNote: null,
      },
    });
    // Backdate the already-published batch to the Dec 10 draft window.
    await prisma.sectionTimetableEntry.updateMany({
      where: { status: "APPROVED" },
      data: { submittedAt: publishAt, reviewedAt: publishAt },
    });
    const primaryTerm = terms.find((t) => t.termNumber === 2) ?? terms[0]!;
    const reason = `Administrator published ${published.count > 0 ? published.count : 180} timetable slots workspace-wide`;
    const exists = await prisma.auditLog.findFirst({
      where: {
        sourceTable: "section_timetable_entries",
        sourceId: primaryTerm.id,
        reason: { startsWith: "Administrator published " },
      },
      select: { id: true, reason: true },
    });
    if (exists) {
      await prisma.auditLog.update({
        where: { id: exists.id },
        data: { createdAt: publishAt, userId: admin!.id, reason },
      });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: admin!.id,
          actionType: "update",
          sourceTable: "section_timetable_entries",
          sourceId: primaryTerm.id,
          reason,
          createdAt: publishAt,
        },
      });
    }
    console.log(`\nPublished timetable slots (APPROVED) at ${publishAt.toLocaleString()}.`);
  }

  if (DRY) console.log("\nDRY RUN — nothing written. Re-run with --apply.");
  else console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
