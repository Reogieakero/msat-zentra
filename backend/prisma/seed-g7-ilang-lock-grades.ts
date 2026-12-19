import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Lock the Term 2 final grades of every G7 Ilang-Ilang roster advisee, exactly
 * as the subject teacher's class-wide "Lock grades" action does (same fields
 * and audit shape):
 *
 *   - `FinalGrade.lockStatus` → `locked`
 *   - `lockedBy` = the subject teacher on that subject's assignment for the
 *     section/term, `lockedAt` = now (plus `finalizedBy`/`finalizedAt`)
 *   - one `grade_lock` audit row per subject assignment
 *
 * Idempotent: only `unlocked` rows are touched; an already-locked grade is
 * reported and skipped (no duplicate audit row).
 *
 *   npx tsx prisma/seed-g7-ilang-lock-grades.ts           # dry run
 *   npx tsx prisma/seed-g7-ilang-lock-grades.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const TERM_NUMBER = 2;
const INVALIDATE_TAGS = [
  "registrar",
  "registrar-finals",
  "registrar-overview",
  "record-keeper",
  "record-keeper-finals",
  "academics",
  "overview",
  "principal",
  "risk",
  "teacher",
];

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term =
    (await prisma.term.findFirst({ where: { schoolYearId: year.id, termNumber: TERM_NUMBER } })) ??
    (await prisma.term.findFirst({ where: { schoolYearId: year.id }, orderBy: { termNumber: "asc" } }));
  if (!term) throw new Error(`School year ${year.name} has no terms.`);

  const section = await prisma.section.findFirst({
    where: { schoolYearId: year.id, gradeLevel: "G7", name: "Ilang-Ilang" },
    select: { id: true, name: true, gradeLevel: true, adviserId: true },
  });
  if (!section || !section.adviserId) throw new Error("G7 Ilang-Ilang (with an adviser) not found.");

  const roster = await prisma.studentRoster.findMany({
    where: { sectionId: section.id },
    select: { id: true, lrn: true, fullName: true },
  });
  if (roster.length === 0) throw new Error(`No roster advisees in G7 ${section.name}.`);
  const rosterIds = roster.map((r) => r.id);

  const assignments = await prisma.teacherSubjectAssignment.findMany({
    where: { sectionId: section.id, termId: term.id },
    select: {
      id: true,
      teacherId: true,
      subjectId: true,
      subject: { select: { name: true, code: true } },
      teacher: { select: { fullName: true } },
    },
    orderBy: { subject: { name: "asc" } },
  });
  if (assignments.length === 0) throw new Error(`No subject assignments for G7 ${section.name} in term ${term.termNumber}.`);

  const existing = await prisma.finalGrade.findMany({
    where: { termId: term.id, rosterId: { in: rosterIds } },
    select: { id: true, rosterId: true, subjectId: true, lockStatus: true, computedAverage: true },
  });

  const bySubject = new Map<string, typeof existing>();
  for (const fg of existing) {
    const list = bySubject.get(fg.subjectId) ?? [];
    list.push(fg);
    bySubject.set(fg.subjectId, list);
  }

  console.log(
    `Scope: ${year.name} · term ${term.termNumber} · G7 ${section.name} · ${roster.length} advisees · ${assignments.length} subjects · DRY=${DRY}`,
  );

  let lockedTotal = 0;
  for (const a of assignments) {
    const rows = bySubject.get(a.subjectId) ?? [];
    const targets = rows.filter((r) => r.lockStatus === "unlocked" && r.computedAverage != null);
    const alreadyLocked = rows.filter((r) => r.lockStatus === "locked").length;
    const missing = roster.length - rows.length;

    console.log(
      `  ${DRY ? "[dry]" : "[apply]"} ${a.subject.name} (${a.subject.code}) · teacher ${a.teacher.fullName} · rows=${rows.length} · unlocked=${targets.length} · already locked=${alreadyLocked}${missing > 0 ? ` · missing=${missing}` : ""}`,
    );
    if (DRY || targets.length === 0) continue;

    const now = new Date();
    const ids = targets.map((t) => t.id);
    await prisma.finalGrade.updateMany({
      where: { id: { in: ids }, lockStatus: "unlocked" },
      data: {
        lockStatus: "locked",
        lockedBy: a.teacherId,
        lockedAt: now,
        finalizedBy: a.teacherId,
        finalizedAt: now,
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: a.teacherId,
        actionType: "grade_lock",
        sourceTable: "final_grades",
        sourceId: a.id,
        reason: `Subject teacher locked ${ids.length} grades ${a.subject.code} ${section.name}`,
      },
    });
    lockedTotal += ids.length;
  }

  if (DRY) {
    console.log("DRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log(`Done: locked ${lockedTotal} Term ${term.termNumber} final grades for G7 ${section.name}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
