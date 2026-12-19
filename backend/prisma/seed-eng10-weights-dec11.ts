import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the subject weights the English 10 teacher set on the
 * `/record/english-10-lauan` page: the same DepEd JHS Languages weights
 * (WW 30 · PT 50 · E 20) for all three terms, saved at three different times
 * on Dec 11, 2026 within 12:15–12:20 local (12:15, 12:17, 12:19).
 *
 *   npx tsx prisma/seed-eng10-weights-dec11.ts           # dry run
 *   npx tsx prisma/seed-eng10-weights-dec11.ts --apply   # write
 *
 * Idempotent by subject + term + componentType (and rebuilds the 3 audits).
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const WEIGHTS = [
  { componentType: "WRITTEN_WORK" as const, weightPercentage: 30, label: "WW" },
  { componentType: "PERFORMANCE_TASK" as const, weightPercentage: 50, label: "PT" },
  { componentType: "EXAM" as const, weightPercentage: 20, label: "E" },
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
  const subject = await prisma.subject.findFirst({
    where: { code: "ENG10", gradeLevel: "G10" },
    select: { id: true, name: true, code: true, gradeLevel: true },
  });
  if (!subject) throw new Error("Missing subject ENG10 (English 10)");
  const teacher =
    (await prisma.user.findUnique({ where: { email: "sharonrose.agbas@gmail.com" }, select: { id: true, fullName: true } })) ??
    (await prisma.user.findFirst({ where: { role: "adviser", fullName: "Sharon Rose Agbas" }, select: { id: true, fullName: true } }));
  if (!teacher) throw new Error("Missing Sharon Rose Agbas teacher account");

  // Times: 12:15, 12:17, 12:19 local on Dec 11, 2026 (term by term).
  const times = [new Date(2026, 11, 11, 12, 15, 0), new Date(2026, 11, 11, 12, 17, 0), new Date(2026, 11, 11, 12, 19, 0)];
  const summary = WEIGHTS.map((w) => `${w.label} ${w.weightPercentage}`).join(" · ");
  const reason = `Set category weights ${summary} for ${subject.name}`;

  console.log(`Subject: ${subject.name} (${subject.code}) · teacher: ${teacher.fullName}`);
  console.log(`Weights: ${summary} · terms=${terms.length} · DRY=${DRY}`);

  if (!DRY) {
    for (let i = 0; i < terms.length; i += 1) {
      const term = terms[i]!;
      for (const w of WEIGHTS) {
        await prisma.gradeComponent.upsert({
          where: {
            subjectId_termId_componentType: {
              subjectId: subject.id,
              termId: term.id,
              componentType: w.componentType,
            },
          },
          update: { weightPercentage: w.weightPercentage },
          create: {
            subjectId: subject.id,
            termId: term.id,
            componentType: w.componentType,
            weightPercentage: w.weightPercentage,
          },
        });
      }
      console.log(`  T${term.termNumber}: ${summary} · logged ${times[i]!.toLocaleString()}`);
    }

    // One batch weights audit per term (same action the weights editor saves).
    await prisma.auditLog.deleteMany({
      where: {
        sourceTable: "grade_components",
        sourceId: subject.id,
        reason: { startsWith: "Set category weights " },
      },
    });
    for (let i = 0; i < terms.length; i += 1) {
      await prisma.auditLog.create({
        data: {
          userId: teacher.id,
          actionType: "update",
          sourceTable: "grade_components",
          sourceId: subject.id,
          reason,
          newValue: {
            subjectId: subject.id,
            subject: subject.name,
            termNumber: terms[i]!.termNumber,
            weights: Object.fromEntries(WEIGHTS.map((w) => [w.componentType, w.weightPercentage])),
          },
          createdAt: times[i]!,
        },
      });
    }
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
