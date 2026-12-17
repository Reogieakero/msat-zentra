/**
 * Stage 3 — grade components, assessments (regular + ADM audience), scores and
 * final grades for Terms 1 & 2. Term 1 finals are locked; Term 2 is ongoing.
 */
import crypto from "node:crypto";
import { prisma, rng, TERMS, weightsFor, atUTC, addDays } from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult, LearnerSpec, SectionWithLearners } from "./stage2-learners.js";

const TRANSMUTATION: { min: number; grade: number }[] = [
  { min: 100, grade: 100 }, { min: 98.4, grade: 99 }, { min: 96.8, grade: 98 },
  { min: 95.2, grade: 97 }, { min: 93.6, grade: 96 }, { min: 92.0, grade: 95 },
  { min: 90.4, grade: 94 }, { min: 88.8, grade: 93 }, { min: 87.2, grade: 92 },
  { min: 85.6, grade: 91 }, { min: 84.0, grade: 90 }, { min: 82.4, grade: 89 },
  { min: 80.8, grade: 88 }, { min: 79.2, grade: 87 }, { min: 77.6, grade: 86 },
  { min: 76.0, grade: 85 }, { min: 74.4, grade: 84 }, { min: 72.8, grade: 83 },
  { min: 71.2, grade: 82 }, { min: 69.6, grade: 81 }, { min: 68.0, grade: 80 },
  { min: 66.4, grade: 79 }, { min: 64.8, grade: 78 }, { min: 63.2, grade: 77 },
  { min: 61.6, grade: 76 }, { min: 60.0, grade: 75 }, { min: 56.0, grade: 74 },
  { min: 52.0, grade: 73 }, { min: 48.0, grade: 72 }, { min: 44.0, grade: 71 },
  { min: 40.0, grade: 70 }, { min: 36.0, grade: 69 }, { min: 32.0, grade: 68 },
  { min: 28.0, grade: 67 }, { min: 24.0, grade: 66 }, { min: 20.0, grade: 65 },
  { min: 16.0, grade: 64 }, { min: 12.0, grade: 63 }, { min: 8.0, grade: 62 },
  { min: 4.0, grade: 61 }, { min: 0, grade: 60 },
];
export function transmute(v: number): number {
  const c = Math.min(100, Math.max(0, v));
  for (const r of TRANSMUTATION) if (c >= r.min) return r.grade;
  return 60;
}

export interface GradebookResult {
  termAverages: Map<string, number>; // `${learnerId}|${termId}` -> avg transmuted
  subjectFinals: Map<string, { subjectId: string; subjectName: string; grade: number }[]>;
  assessmentCount: number;
  gradeCount: number;
  finalCount: number;
}

interface AsmDef {
  id: string;
  componentType: "WRITTEN_WORK" | "PERFORMANCE_TASK" | "EXAM";
  title: string;
  maxScore: number;
  dateGiven: Date;
  audience: "regular" | "adm";
  subjectId: string;
  sectionId: string;
  termId: string;
  createdBy: string;
  gradeComponentId: string;
}

const ASM_PLAN: { ctype: "WRITTEN_WORK" | "PERFORMANCE_TASK" | "EXAM"; label: string; max: number; weekOffset: number }[] = [
  { ctype: "WRITTEN_WORK", label: "Written Work 1", max: 20, weekOffset: 14 },
  { ctype: "WRITTEN_WORK", label: "Written Work 2", max: 30, weekOffset: 42 },
  { ctype: "PERFORMANCE_TASK", label: "Performance Task 1", max: 30, weekOffset: 28 },
  { ctype: "PERFORMANCE_TASK", label: "Performance Task 2", max: 40, weekOffset: 63 },
  { ctype: "EXAM", label: "Term Examination", max: 60, weekOffset: 88 },
];

export async function runStage3(core: CoreResult, learners: LearnerResult): Promise<GradebookResult> {
  console.log("Stage 3: gradebook (components, assessments, scores, final grades)…");
  const activeTerms = TERMS.filter((t) => t.n === 1 || t.n === 2);

  // --- GradeComponents per subject + term ---
  const componentId = new Map<string, string>();
  const componentRows: any[] = [];
  const allSubjects = new Map<string, { id: string; name: string; code: string; grade: string; category: string }>();
  for (const sec of learners.sections) for (const s of sec.subjects) allSubjects.set(s.id, { ...s, grade: sec.grade });

  for (const subj of allSubjects.values()) {
    const weights = weightsFor(subj.grade as any, subj.code);
    for (const t of activeTerms) {
      const termId = core.terms[t.n];
      for (const ctype of ["WRITTEN_WORK", "PERFORMANCE_TASK", "EXAM"] as const) {
        const id = crypto.randomUUID();
        componentId.set(`${subj.id}|${termId}|${ctype}`, id);
        componentRows.push({ id, subjectId: subj.id, termId, componentType: ctype, weightPercentage: weights[ctype] });
      }
    }
  }
  await prisma.gradeComponent.createMany({ data: componentRows });
  console.log(`  GradeComponent: ${componentRows.length}`);

  // --- Assessments + scores + finals ---
  const assessments: AsmDef[] = [];
  const studentGrades: any[] = [];
  const finalGrades: any[] = [];
  const termAverages = new Map<string, number>();
  const subjectFinals = new Map<string, { subjectId: string; subjectName: string; grade: number }[]>();

  const makeAssessments = (
    sec: SectionWithLearners, subjId: string, termId: string, termStart: Date, termN: number,
    audience: "regular" | "adm", teacherId: string, subjName: string,
  ): AsmDef[] => {
    const out: AsmDef[] = [];
    for (const plan of ASM_PLAN) {
      const id = crypto.randomUUID();
      out.push({
        id,
        componentType: plan.ctype,
        title: `${audience === "adm" ? "ADM " : ""}${plan.label} – ${subjName}`,
        maxScore: plan.max,
        dateGiven: atUTC(addDays(termStart, plan.weekOffset), 9),
        audience,
        subjectId: subjId,
        sectionId: sec.id,
        termId,
        createdBy: teacherId,
        gradeComponentId: componentId.get(`${subjId}|${termId}|${plan.ctype}`)!,
      });
    }
    return out;
  };

  // Subject offsets per section-subject (so a section's subject is a bit harder/easier).
  const subjectOffset = new Map<string, number>();

  const processLearnerSubjectTerm = (
    learner: LearnerSpec, sec: SectionWithLearners, subjectId: string, subjectName: string,
    termId: string, termN: number, asms: AsmDef[], teacherId: string,
  ) => {
    const key = `${sec.id}|${subjectId}|${termId}`;
    if (!subjectOffset.has(key)) subjectOffset.set(key, rng.gaussian() * 2.0);
    const offset = subjectOffset.get(key)!;
    let weighted = 0;
    const byComp = new Map<string, { earned: number; possible: number }>();

    for (const asm of asms) {
      const noise = rng.gaussian() * 3.2;
      const examAdj = asm.componentType === "EXAM" ? -1.2 : 0;
      let pct = learner.ability + offset + noise + examAdj;
      pct = Math.max(45, Math.min(100, pct));
      let raw = Math.round((pct / 100) * asm.maxScore * 10) / 10;
      raw = Math.max(0, Math.min(asm.maxScore, raw));
      const percentage = Math.round((raw / asm.maxScore) * 1000) / 10;
      const row: any = {
        id: crypto.randomUUID(),
        assessmentId: asm.id,
        rawScore: raw,
        percentageScore: percentage,
      };
      if (learner.isAdm) row.studentId = learner.profileUserId!;
      else row.rosterId = learner.id;
      studentGrades.push(row);
      const acc = byComp.get(asm.componentType) ?? { earned: 0, possible: 0 };
      acc.earned += percentage;
      acc.possible += 100;
      byComp.set(asm.componentType, acc);

      // keep memory bounded for half a million rows: flush every 4000
      if (studentGrades.length >= 12000) {
        // handled after loop? This function is sync; we flush outside instead.
      }
    }

    // Weighted average across components
    const weights = weightsFor(sec.grade as any, allSubjects.get(subjectId)!.code);
    for (const ctype of ["WRITTEN_WORK", "PERFORMANCE_TASK", "EXAM"] as const) {
      const acc = byComp.get(ctype);
      if (!acc || acc.possible === 0) continue;
      weighted += (acc.earned / acc.possible) * weights[ctype];
    }
    const computedAverage = Math.round(weighted * 100) / 100;
    const transmutedGrade = transmute(computedAverage);
    const remarks = transmutedGrade >= 75 ? "Passed" : "Failed";
    const finalRow: any = {
      id: crypto.randomUUID(),
      subjectId,
      termId,
      computedAverage,
      transmutedGrade,
      remarks,
      lockStatus: termN === 1 ? "locked" : "unlocked",
      lockedBy: termN === 1 ? teacherId : null,
      lockedAt: termN === 1 ? new Date("2026-09-12T10:00:00Z") : null,
      finalizedBy: termN === 1 ? teacherId : null,
      finalizedAt: termN === 1 ? new Date("2026-09-12T10:00:00Z") : null,
    };
    if (learner.isAdm) finalRow.studentId = learner.profileUserId!;
    else finalRow.rosterId = learner.id;
    finalGrades.push(finalRow);

    const ak = `${learner.id}|${termId}`;
    const prev = termAverages.get(ak);
    const list = subjectFinals.get(ak) ?? [];
    list.push({ subjectId, subjectName, grade: transmutedGrade });
    subjectFinals.set(ak, list);
    void prev;
  };

  let pendingGradeWrites = 0;
  const flushGrades = async () => {
    if (!pendingGradeWrites) return;
    await prisma.studentGrade.createMany({ data: studentGrades });
    studentGrades.length = 0;
    pendingGradeWrites = 0;
  };

  for (const sec of learners.sections) {
    for (const subj of sec.subjects) {
      // Ensure subject offset drawn once before adm/regular loops.
      for (const t of activeTerms) {
        const termId = core.terms[t.n];
        const key = `${sec.id}|${subj.id}|${termId}`;
        if (!subjectOffset.has(key)) subjectOffset.set(key, rng.gaussian() * 2.0);
      }
      for (const t of activeTerms) {
        const termId = core.terms[t.n];
        const termStart = t.start;
        const teacherId = sec.assignments[termId][subj.id].teacherId;
        const regularAsms = makeAssessments(sec, subj.id, termId, termStart, t.n, "regular", teacherId, subj.name);
        assessments.push(...regularAsms);

        const hasAdm = sec.learners.some((l) => l.isAdm);
        let admAsms: AsmDef[] = [];
        if (hasAdm) {
          admAsms = makeAssessments(sec, subj.id, termId, termStart, t.n, "adm", teacherId, subj.name);
          assessments.push(...admAsms);
        }

        for (const learner of sec.learners) {
          const asms = learner.isAdm ? admAsms : regularAsms;
          processLearnerSubjectTerm(learner, sec, subj.id, subj.name, termId, t.n, asms, teacherId);
          pendingGradeWrites++;
        }
      }
    }
    console.log(`  graded section ${sec.name} (${sec.learners.length} learners)`);
  }
  // Assessments must exist before StudentGrade rows (FK).
  await prisma.assessment.createMany({
    data: assessments.map((a) => ({
      id: a.id,
      gradeComponentId: a.gradeComponentId,
      sectionId: a.sectionId,
      title: a.title,
      maxScore: a.maxScore,
      dateGiven: a.dateGiven,
      audience: a.audience,
      createdBy: a.createdBy,
    })),
  });
  console.log(`  Assessment: ${assessments.length}`);
  for (let i = 0; i < studentGrades.length; i += 3000) {
    await prisma.studentGrade.createMany({ data: studentGrades.slice(i, i + 3000) });
  }
  console.log(`  StudentGrade: ${studentGrades.length}`);

  for (let i = 0; i < finalGrades.length; i += 2000) {
    await prisma.finalGrade.createMany({ data: finalGrades.slice(i, i + 2000) });
  }
  console.log(`  FinalGrade: ${finalGrades.length}`);

  // Compute per-learner term averages (mean of subject transmuted grades)
  for (const [ak, list] of subjectFinals) {
    const avg = list.reduce((a, b) => a + b.grade, 0) / list.length;
    termAverages.set(ak, Math.round(avg * 100) / 100);
  }

  return {
    termAverages,
    subjectFinals,
    assessmentCount: assessments.length,
    gradeCount: finalGrades.length * 0, // placeholder (grades flushed)
    finalCount: finalGrades.length,
  };
}
