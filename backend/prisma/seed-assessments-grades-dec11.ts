import "dotenv/config";
import { PrismaClient, type ComponentType } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { computeSubjectGrade, type CategoryEvidence } from "../src/services/grading.js";

/**
 * Enter scores (StudentGrade) for every roster learner in every assessment
 * seeded for the four original advisers (Dec 11, 2026 assessments) and
 * recompute their FinalGrade rows per subject + term.
 *
 *   npx tsx prisma/seed-assessments-grades-dec11.ts           # dry run
 *   npx tsx prisma/seed-assessments-grades-dec11.ts --apply   # write
 *
 * Idempotent by assessmentId + rosterId (skips existing scores) and by
 * rosterId + subjectId + termId (upserts the final grade).
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const TARGET_ADVISER_EMAILS = [
  "sharonrose.agbas@gmail.com",
  "maecindy@gmail.com",
  "nicolejay30@gmail.com",
  "jamayma.bastian@gmail.com",
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic percentage score 62–98 for a learner + assessment. */
function scorePct(rosterId: string, assessmentId: string): number {
  return 62 + (hashString(`${rosterId}::${assessmentId}`) % 37);
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const teachers = await prisma.user.findMany({
    where: { email: { in: TARGET_ADVISER_EMAILS } },
    select: { id: true, fullName: true, email: true },
  });
  if (teachers.length === 0) throw new Error("No target adviser accounts found.");
  const teacherIds = teachers.map((t) => t.id);

  const assessments = await prisma.assessment.findMany({
    where: { createdBy: { in: teacherIds } },
    include: {
      gradeComponent: {
        select: {
          componentType: true,
          weightPercentage: true,
          subjectId: true,
          termId: true,
          subject: { select: { name: true } },
          term: { select: { termNumber: true } },
        },
      },
      section: { select: { id: true, name: true, gradeLevel: true } },
    },
    orderBy: [{ sectionId: "asc" }, { title: "asc" }],
  });
  if (assessments.length === 0) {
    throw new Error("No assessments found for the four target advisers — seed assessments first.");
  }

  const sectionIds = [...new Set(assessments.map((a) => a.sectionId).filter((id): id is string => Boolean(id)))];
  const rosters = await prisma.studentRoster.findMany({
    where: { schoolYearId: year.id, sectionId: { in: sectionIds } },
    select: { id: true, fullName: true, sectionId: true, gradeLevel: true },
    orderBy: { fullName: "asc" },
  });
  const rostersBySection = new Map<string, typeof rosters>();
  for (const r of rosters) {
    if (!r.sectionId) continue;
    const list = rostersBySection.get(r.sectionId) ?? [];
    list.push(r);
    rostersBySection.set(r.sectionId, list);
  }

  // Build score rows.
  const scoreRows: Array<{
    assessmentId: string;
    studentId: null;
    rosterId: string;
    rawScore: number;
    percentageScore: number;
  }> = [];
  for (const asm of assessments) {
    const learners = asm.sectionId ? (rostersBySection.get(asm.sectionId) ?? []) : [];
    for (const learner of learners) {
      const pct = scorePct(learner.id, asm.id);
      const rawScore = Math.round((pct / 100) * asm.maxScore * 10) / 10;
      const percentageScore = (rawScore / asm.maxScore) * 100;
      scoreRows.push({
        assessmentId: asm.id,
        studentId: null,
        rosterId: learner.id,
        rawScore,
        percentageScore,
      });
    }
  }

  // Existing scores (idempotency).
  const existingScores = DRY
    ? []
    : await prisma.studentGrade.findMany({
        where: { assessmentId: { in: assessments.map((a) => a.id) } },
        select: { assessmentId: true, rosterId: true },
      });
  const existingKeys = new Set(existingScores.map((s) => `${s.assessmentId}::${s.rosterId}`));
  const toInsert = scoreRows.filter((r) => !existingKeys.has(`${r.assessmentId}::${r.rosterId}`));

  // Count planned finals: unique (rosterId, subjectId, termId) with >=1 assessment.
  const finalKeys = new Map<string, { rosterId: string; subjectId: string; termId: string; subjectName: string; termNumber: number }>();
  for (const asm of assessments) {
    if (!asm.sectionId) continue;
    const gc = asm.gradeComponent;
    for (const learner of rostersBySection.get(asm.sectionId) ?? []) {
      const key = `${learner.id}|${gc.subjectId}|${gc.termId}`;
      if (!finalKeys.has(key)) {
        finalKeys.set(key, {
          rosterId: learner.id,
          subjectId: gc.subjectId,
          termId: gc.termId,
          subjectName: gc.subject.name,
          termNumber: gc.term.termNumber,
        });
      }
    }
  }

  console.log(
    `Scope: ${year.name} · ${teachers.length} advisers · ${assessments.length} assessments · ` +
      `${rosters.length} roster learners across ${sectionIds.length} sections`,
  );
  console.log(`Scores planned=${scoreRows.length} · new=${toInsert.length} · finals planned=${finalKeys.size} · DRY=${DRY}`);
  for (const t of teachers) console.log(`  ${t.fullName} <${t.email}>`);

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  // 1. Insert scores in chunks.
  const CHUNK = 500;
  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    const res = await prisma.studentGrade.createMany({
      data: toInsert.slice(i, i + CHUNK),
      skipDuplicates: true,
    });
    inserted += res.count;
  }

  // 2. Recompute FinalGrade per roster learner + subject + term.
  // Group by section to scope assessments (all seeded assessments are
  // section-scoped).
  const allScores = await prisma.studentGrade.findMany({
    where: { assessmentId: { in: assessments.map((a) => a.id) } },
    select: { assessmentId: true, rosterId: true, rawScore: true },
  });
  const scoreByKey = new Map<string, number>();
  for (const s of allScores) {
    if (s.rosterId) scoreByKey.set(`${s.assessmentId}::${s.rosterId}`, s.rawScore);
  }

  const assessmentsBySectionSubjectTerm = new Map<string, typeof assessments>();
  for (const asm of assessments) {
    const gc = asm.gradeComponent;
    const key = `${asm.sectionId}|${gc.subjectId}|${gc.termId}`;
    const list = assessmentsBySectionSubjectTerm.get(key) ?? [];
    list.push(asm);
    assessmentsBySectionSubjectTerm.set(key, list);
  }

  // Weight lookup per subject + term + componentType.
  const weightRows = await prisma.gradeComponent.findMany({
    where: { subjectId: { in: [...new Set(assessments.map((a) => a.gradeComponent.subjectId))] } },
    select: { subjectId: true, termId: true, componentType: true, weightPercentage: true },
  });
  const weightByKey = new Map<string, number>();
  for (const w of weightRows) {
    weightByKey.set(`${w.subjectId}|${w.termId}|${w.componentType}`, w.weightPercentage);
  }

  let finals = 0;
  const COMPONENTS: ComponentType[] = ["WRITTEN_WORK", "PERFORMANCE_TASK", "EXAM"];
  for (const fk of finalKeys.values()) {
    // Find the learner's section through the roster.
    const learner = rosters.find((r) => r.id === fk.rosterId);
    const sectionId = learner?.sectionId ?? null;
    if (!sectionId) continue;
    const list = assessmentsBySectionSubjectTerm.get(`${sectionId}|${fk.subjectId}|${fk.termId}`) ?? [];
    const evidence: CategoryEvidence[] = COMPONENTS.map((type) => {
      const compAssessments = list.filter((a) => a.gradeComponent.componentType === type);
      const encoded = compAssessments.filter((a) => scoreByKey.has(`${a.id}::${fk.rosterId}`));
      return {
        componentType: type,
        weightPercentage: weightByKey.get(`${fk.subjectId}|${fk.termId}|${type}`) ?? 0,
        earned: encoded.reduce((s, a) => s + (scoreByKey.get(`${a.id}::${fk.rosterId}`) ?? 0), 0),
        possible: encoded.reduce((s, a) => s + a.maxScore, 0),
        assessmentCount: compAssessments.length,
        encodedCount: encoded.length,
      };
    });
    const result = computeSubjectGrade(evidence);
    if (result.computedAverage === null || result.transmutedGrade === null || !result.remarks) continue;
    await prisma.finalGrade.upsert({
      where: {
        rosterId_subjectId_termId: {
          rosterId: fk.rosterId,
          subjectId: fk.subjectId,
          termId: fk.termId,
        },
      },
      create: {
        studentId: null,
        rosterId: fk.rosterId,
        subjectId: fk.subjectId,
        termId: fk.termId,
        computedAverage: result.computedAverage,
        transmutedGrade: result.transmutedGrade,
        remarks: result.remarks,
        lockStatus: "unlocked",
      },
      update: {
        computedAverage: result.computedAverage,
        transmutedGrade: result.transmutedGrade,
        remarks: result.remarks,
      },
    });
    finals += 1;
  }

  console.log(`\nDone — ${inserted} new scores written (${scoreRows.length} total) and ${finals} final grades upserted.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
