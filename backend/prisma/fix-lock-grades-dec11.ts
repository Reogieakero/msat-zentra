import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Lock every final grade the subject teachers' "Lock grades" action would lock,
 * stamped **Dec 11, 2026 · 11:05 AM local** (same moment as the Dec 11 roster
 * confirmation), with one `grade_lock` audit row per subject assignment also
 * dated Dec 11.
 *
 * Mirrors the real lock path: `FinalGrade.lockStatus` → `locked`,
 * `lockedBy`/`finalizedBy` = the assignment teacher, `lockedAt`/`finalizedAt`
 * = Dec 11. Idempotent: already-locked rows keep their stamps.
 *
 *   npx tsx prisma/fix-lock-grades-dec11.ts           # dry run
 *   npx tsx prisma/fix-lock-grades-dec11.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const WHEN = new Date(2026, 11, 11, 11, 5, 0); // Dec 11, 2026 · 11:05 local

const INVALIDATE_TAGS = [
  "teacher",
  "registrar",
  "registrar-finals",
  "registrar-overview",
  "record-keeper",
  "record-keeper-finals",
  "academics",
  "overview",
  "principal",
  "risk",
];

async function main() {
  console.log(`target ${WHEN.toLocaleString()} · DRY=${DRY}`);

  const assignments = await prisma.teacherSubjectAssignment.findMany({
    select: {
      id: true,
      teacherId: true,
      sectionId: true,
      subjectId: true,
      termId: true,
      subject: { select: { code: true } },
      section: { select: { name: true, gradeLevel: true } },
      teacher: { select: { fullName: true } },
    },
    orderBy: [{ termId: "asc" }, { sectionId: "asc" }, { subjectId: "asc" }],
  });
  console.log(`assignments=${assignments.length}`);

  let lockedTotal = 0;
  let auditTotal = 0;

  for (const a of assignments) {
    const [roster, profiles] = await Promise.all([
      prisma.studentRoster.findMany({ where: { sectionId: a.sectionId }, select: { id: true } }),
      prisma.studentProfile.findMany({ where: { sectionId: a.sectionId }, select: { userId: true } }),
    ]);
    const rosterIds = roster.map((r) => r.id);
    const studentIds = profiles.map((p) => p.userId);
    if (rosterIds.length === 0 && studentIds.length === 0) continue;

    const targets = await prisma.finalGrade.findMany({
      where: {
        termId: a.termId,
        subjectId: a.subjectId,
        computedAverage: { not: null },
        lockStatus: "unlocked",
        OR: [
          ...(rosterIds.length ? [{ rosterId: { in: rosterIds } }] : []),
          ...(studentIds.length ? [{ studentId: { in: studentIds } }] : []),
        ],
      },
      select: { id: true },
    });
    if (targets.length === 0) continue;

    const label = `${a.teacher.fullName} · ${a.section.gradeLevel} ${a.section.name} · ${a.subject.code} · ${targets.length} grade(s)`;
    console.log(`  ${DRY ? "[dry]" : "[apply]"} ${label}`);
    if (DRY) {
      lockedTotal += targets.length;
      continue;
    }

    const ids = targets.map((t) => t.id);
    await prisma.finalGrade.updateMany({
      where: { id: { in: ids }, lockStatus: "unlocked" },
      data: {
        lockStatus: "locked",
        lockedBy: a.teacherId,
        lockedAt: WHEN,
        finalizedBy: a.teacherId,
        finalizedAt: WHEN,
      },
    });
    // One audit row per assignment, dated Dec 11 (same shape the lock route writes).
    const existing = await prisma.auditLog.findFirst({
      where: { sourceTable: "final_grades", actionType: "grade_lock", sourceId: a.id },
      select: { id: true },
    });
    if (existing) {
      await prisma.auditLog.update({ where: { id: existing.id }, data: { createdAt: WHEN } });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: a.teacherId,
          actionType: "grade_lock",
          sourceTable: "final_grades",
          sourceId: a.id,
          reason: `Subject teacher locked ${ids.length} grades ${a.subject.code} ${a.section.name}`,
          createdAt: WHEN,
        },
      });
    }
    auditTotal++;
    lockedTotal += ids.length;
  }

  if (DRY) {
    console.log(`\nDRY RUN — would lock ${lockedTotal} grade(s). Re-run with --apply.`);
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log(`\nDone: locked ${lockedTotal} grade(s), ${auditTotal} audit row(s) at ${WHEN.toLocaleString()}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
