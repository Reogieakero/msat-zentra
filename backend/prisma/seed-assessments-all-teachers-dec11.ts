import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { DEPED_SHS_WEIGHTS } from "../src/services/grading.js";
// (dateGiven per term is derived from ASSESSMENTS below)

/**
 * Seed 3–5 assessments (5 here: 2 Written Work · 2 Performance Task · 1 Exam)
 * for every gradebook class (TeacherSubjectAssignment) of every teacher account,
 * in terms 1 and 2 only of the active school year (term 3 is left without
 * seeded assessments).
 *
 * Creation audits (actor = the class's teacher) are stamped Dec 11, 2026
 * between 1:00 PM and 2:00 PM local, spread evenly over the whole run.
 *
 *   npx tsx prisma/seed-assessments-all-teachers-dec11.ts           # dry run
 *   npx tsx prisma/seed-assessments-all-teachers-dec11.ts --apply   # write
 *
 * Idempotent by section + gradeComponent + title (and audit by assessment id).
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

/**
 * Only these four original advisers get assessments seeded (the rest of the
 * adviser accounts stay without assessments).
 */
const TARGET_ADVISER_EMAILS = [
  "sharonrose.agbas@gmail.com",
  "maecindy@gmail.com",
  "nicolejay30@gmail.com",
  "jamayma.bastian@gmail.com",
];

type ComponentType = "WRITTEN_WORK" | "PERFORMANCE_TASK" | "EXAM";

const ASSESSMENTS: Array<{
  componentType: ComponentType;
  title: string;
  maxScore: number;
  dateOffsets: Record<number, [number, number, number]>; // termNumber -> [y,m,d] local
}> = [
  {
    componentType: "WRITTEN_WORK",
    title: "Quiz 1",
    maxScore: 20,
    dateOffsets: { 1: [2026, 6, 8], 2: [2026, 9, 7], 3: [2027, 1, 3] },
  },
  {
    componentType: "WRITTEN_WORK",
    title: "Quiz 2",
    maxScore: 20,
    dateOffsets: { 1: [2026, 6, 22], 2: [2026, 9, 21], 3: [2027, 1, 17] },
  },
  {
    componentType: "PERFORMANCE_TASK",
    title: "Performance Task 1",
    maxScore: 30,
    dateOffsets: { 1: [2026, 7, 5], 2: [2026, 10, 4], 3: [2027, 2, 3] },
  },
  {
    componentType: "PERFORMANCE_TASK",
    title: "Performance Task 2",
    maxScore: 30,
    dateOffsets: { 1: [2026, 7, 19], 2: [2026, 10, 18], 3: [2027, 2, 17] },
  },
  {
    componentType: "EXAM",
    title: "Term Examination",
    maxScore: 50,
    dateOffsets: { 1: [2026, 8, 9], 2: [2026, 11, 11], 3: [2027, 3, 17] },
  },
];

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const assignments = await prisma.teacherSubjectAssignment.findMany({
    where: {
      term: { schoolYearId: year.id, termNumber: { in: [1, 2] } },
      teacher: { email: { in: TARGET_ADVISER_EMAILS } },
    },
    include: {
      teacher: { select: { id: true, fullName: true, email: true } },
      subject: { select: { id: true, code: true, name: true } },
      section: { select: { id: true, name: true, gradeLevel: true } },
      term: { select: { id: true, termNumber: true } },
    },
    orderBy: [
      { teacher: { fullName: "asc" } },
      { term: { termNumber: "asc" } },
      { section: { gradeLevel: "asc" } },
      { section: { name: "asc" } },
      { subject: { code: "asc" } },
    ],
  });
  if (assignments.length === 0) throw new Error("No TeacherSubjectAssignment rows — link teachers first.");

  const planned = assignments.flatMap((a) =>
    ASSESSMENTS.map((def) => {
      const [y, m, d] = def.dateOffsets[a.term.termNumber] ?? [2026, 11, 11];
      return {
        assignment: a,
        def,
        dateGiven: new Date(y, m, d, 8, 0, 0),
      };
    }),
  );
  const total = planned.length;

  const teacherCounts = new Map<string, number>();
  for (const p of planned) {
    const key = `${p.assignment.teacher.fullName} <${p.assignment.teacher.email}>`;
    teacherCounts.set(key, (teacherCounts.get(key) ?? 0) + 1);
  }

  console.log(
    `Scope: ${year.name} · ${year.name}; assignments=${assignments.length} · assessments=${total} (${ASSESSMENTS.length} per class-term) · DRY=${DRY}`,
  );
  for (const [teacher, count] of teacherCounts) console.log(`  ${teacher}: ${count} assessments`);

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  // 0. Remove assessments seeded for advisers outside the target four (e.g.
  //    leftovers from the earlier all-adviser run), plus their audits.
  const targetTeacherIds = [...new Set(assignments.map((a) => a.teacherId))];
  const strayAssessments = await prisma.assessment.findMany({
    where: { createdBy: { notIn: targetTeacherIds } },
    select: { id: true },
  });
  if (strayAssessments.length > 0) {
    const strayIds = strayAssessments.map((a) => a.id);
    const CHUNK_DEL = 100;
    for (let i = 0; i < strayIds.length; i += CHUNK_DEL) {
      const slice = strayIds.slice(i, i + CHUNK_DEL);
      await prisma.auditLog.deleteMany({
        where: { sourceTable: "assessments", sourceId: { in: slice } },
      });
      await prisma.assessment.deleteMany({ where: { id: { in: slice } } });
    }
    console.log(`Removed ${strayIds.length} stray assessment(s) from non-target advisers.`);
  }

  // 1. Ensure GradeComponent rows exist for every assignment (assessment-add
  //    behaviour: SHS rows start on the DepEd SHS weights, JHS rows at 0).
  const componentIds = new Map<string, string>();
  for (const a of assignments) {
    for (const def of ASSESSMENTS) {
      const key = `${a.subjectId}|${a.termId}|${def.componentType}`;
      if (componentIds.has(key)) continue;
      let comp = await prisma.gradeComponent.findUnique({
        where: {
          subjectId_termId_componentType: {
            subjectId: a.subjectId,
            termId: a.termId,
            componentType: def.componentType,
          },
        },
        select: { id: true },
      });
      if (!comp) {
        const isShs = (a.section.gradeLevel as GradeLevel) === "G11" || a.section.gradeLevel === "G12";
        comp = await prisma.gradeComponent.create({
          data: {
            subjectId: a.subjectId,
            termId: a.termId,
            componentType: def.componentType,
            weightPercentage: isShs ? DEPED_SHS_WEIGHTS[def.componentType] : 0,
          },
          select: { id: true },
        });
      }
      componentIds.set(key, comp.id);
    }
  }

  // 2. Preload existing assessments + audits so re-runs update in place.
  const existingAssessments = await prisma.assessment.findMany({
    select: { id: true, sectionId: true, gradeComponentId: true, title: true },
  });
  const assessmentByKey = new Map(
    existingAssessments.map((a) => [`${a.sectionId}|${a.gradeComponentId}|${a.title}`, a.id]),
  );
  const existingAudits = await prisma.auditLog.findMany({
    where: { sourceTable: "assessments", actionType: "create" },
    select: { id: true, sourceId: true },
  });
  const auditBySource = new Map(existingAudits.map((a) => [a.sourceId, a.id]));

  // 3. Queue only missing assessments + missing creation audits inside
  //    Dec 11 · 1:00–2:00 PM (existing rows stay untouched, so a partial or
  //    completed run resumes quickly).
  const newAssessments: Array<{
    id: string;
    gradeComponentId: string;
    sectionId: string;
    title: string;
    maxScore: number;
    audience: "regular";
    dateGiven: Date;
    createdBy: string;
    createdAt: Date;
  }> = [];
  const newAudits: Array<{
    userId: string;
    actionType: "create";
    sourceTable: "assessments";
    sourceId: string;
    reason: string;
    newValue: Record<string, unknown>;
    createdAt: Date;
  }> = [];

  for (let i = 0; i < planned.length; i += 1) {
    const { assignment: a, def, dateGiven } = planned[i]!;
    const compId = componentIds.get(`${a.subjectId}|${a.termId}|${def.componentType}`)!;
    const key = `${a.sectionId}|${compId}|${def.title}`;
    const createdAt = new Date(2026, 11, 11, 13, 0, Math.round((i * 3600) / total));
    const reason = `Added ${def.componentType} assessment "${def.title}" to ${a.subject.name}`;

    let assessmentId = assessmentByKey.get(key);
    if (!assessmentId) {
      assessmentId = randomUUID();
      assessmentByKey.set(key, assessmentId);
      newAssessments.push({
        id: assessmentId,
        gradeComponentId: compId,
        sectionId: a.sectionId,
        title: def.title,
        maxScore: def.maxScore,
        audience: "regular",
        dateGiven,
        createdBy: a.teacherId,
        createdAt,
      });
    }

    if (!auditBySource.has(assessmentId)) {
      auditBySource.set(assessmentId, "created");
      newAudits.push({
        userId: a.teacherId,
        actionType: "create",
        sourceTable: "assessments",
        sourceId: assessmentId,
        reason,
        newValue: {
          assessmentId,
          sectionId: a.sectionId,
          sectionName: a.section.name,
          subjectId: a.subjectId,
          subjectName: a.subject.name,
          componentType: def.componentType,
          title: def.title,
          maxScore: def.maxScore,
          dateGiven: dateGiven.toISOString().slice(0, 10),
        },
        createdAt,
      });
    }
  }

  const CHUNK = 100;
  for (let i = 0; i < newAssessments.length; i += CHUNK) {
    await prisma.assessment.createMany({ data: newAssessments.slice(i, i + CHUNK) });
  }
  for (let i = 0; i < newAudits.length; i += CHUNK) {
    await prisma.auditLog.createMany({ data: newAudits.slice(i, i + CHUNK) });
  }

  console.log(
    `\nDone — ${newAssessments.length} new assessments + ${newAudits.length} new audits written (${total} planned, ${planCountExisting()} already existed).`,
  );

  function planCountExisting() {
    return total - newAssessments.length;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
