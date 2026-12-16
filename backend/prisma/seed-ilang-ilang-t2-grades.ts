import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import {
  DEPED_JHS_WEIGHTS,
  computeFinalGrade,
} from "../src/services/grading.js";
import type { ComponentType } from "../src/generated/prisma/client.js";

/**
 * Fills the Term 2 gradebook for the G7 "Ilang-Ilang" section on four core
 * subjects: Mathematics 7, English 7, Science 7 and Filipino 7.
 *
 * For each of the four subjects this seed:
 *   1. Creates a demo subject-teacher login and links it to the section's
 *      existing teacher-list code (MS-101, CF-107, MO-110, JR-102), so the
 *      teacher enters the desk with the same code the Master Teacher issued.
 *   2. Grants the teacher access to the 2nd term (TeacherTermGrant, `via: code`).
 *   3. Creates the Term 2 assignment, grade components and 8 assessments
 *      (3 written works, 3 performance tasks, 2 exams).
 *   4. Writes a score for every one of the 30 Ilang-Ilang roster learners and
 *      locks each learner's final grade as `locked` by that subject teacher.
 *
 * Learner rows follow the dual-identity rule: a learner with a StudentProfile
 * is scored by `studentId`, a roster-only learner by `rosterId`.
 *
 * Idempotent: teacher logins, links, grants, assignments and components are
 * upserted; missing assessments/scores/finals are added and finals are
 * re-locked. Run with `--dry-run` to preview.
 *
 *   npx tsx prisma/seed-ilang-ilang-t2-grades.ts            # write
 *   npx tsx prisma/seed-ilang-ilang-t2-grades.ts --dry-run  # preview
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const DRY = process.argv.includes("--dry-run");

const SECTION_NAME = "Ilang-Ilang";
const GRADE = "G7" as const;
const TERM_NUMBER = 2;
const STAFF_PASSWORD = "Zentra2025!";
const EMAIL_DOMAIN = "zentra.test";

type WeightProfile = "LANG" | "MATH";

const SUBJECTS: {
  code: string;
  name: string;
  teacherName: string;
  teacherCode: string;
  email: string;
  weights: WeightProfile;
}[] = [
  {
    code: "MATH7",
    name: "Mathematics 7",
    teacherName: "Maria Elena Santos",
    teacherCode: "MS-101",
    email: `teacher.ms101@${EMAIL_DOMAIN}`,
    weights: "MATH",
  },
  {
    code: "ENG7",
    name: "English 7",
    teacherName: "Carmen Flores",
    teacherCode: "CF-107",
    email: `teacher.cf107@${EMAIL_DOMAIN}`,
    weights: "LANG",
  },
  {
    code: "SCI7",
    name: "Science 7",
    teacherName: "Miguel Ocampo",
    teacherCode: "MO-110",
    email: `teacher.mo110@${EMAIL_DOMAIN}`,
    weights: "MATH",
  },
  {
    code: "FIL7",
    name: "Filipino 7",
    teacherName: "Jose Miguel Reyes",
    teacherCode: "JR-102",
    email: `teacher.jr102@${EMAIL_DOMAIN}`,
    weights: "LANG",
  },
];

const WEIGHTS: Record<WeightProfile, { WRITTEN_WORK: number; PERFORMANCE_TASK: number; EXAM: number }> = {
  LANG: { ...DEPED_JHS_WEIGHTS[0].weights },
  MATH: { ...DEPED_JHS_WEIGHTS[1].weights },
};

const COMPONENTS: { type: ComponentType; titles: string[]; max: number }[] = [
  { type: "WRITTEN_WORK", titles: ["Quiz 1", "Quiz 2", "Quiz 3"], max: 50 },
  { type: "PERFORMANCE_TASK", titles: ["Performance Task 1", "Performance Task 2", "Performance Task 3"], max: 100 },
  { type: "EXAM", titles: ["Midterm Exam", "Final Exam"], max: 100 },
];

function hash01(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Target term rating per learner+subject, then jitter each assessment around it. */
function targetPct(key: string): number {
  const r = hash01(key);
  if (r < 0.62) return 87 + r * (11 / 0.62); // 87–98
  if (r < 0.86) return 79 + ((r - 0.62) / 0.24) * 8; // 79–87
  return 74 + ((r - 0.86) / 0.14) * 5; // 74–79
}

function assessmentPct(studentKey: string, asmKey: string, base: number): number {
  const jitter = hash01(`${studentKey}::${asmKey}`) * 8 - 3; // -3..+5
  return Math.min(100, Math.max(70, Math.round((base + jitter) * 10) / 10));
}

function termDate(termStart: Date | null, order: number): Date {
  const base = termStart ? new Date(termStart) : new Date("2026-09-16T00:00:00Z");
  base.setDate(base.getDate() + order * 5);
  base.setHours(9, 0, 0, 0);
  return base;
}

async function main() {
  const schoolYear = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });
  if (!schoolYear) throw new Error("No active school year — run the base seed first.");

  const term = await prisma.term.findFirst({
    where: { schoolYearId: schoolYear.id, termNumber: TERM_NUMBER },
    select: { id: true, termNumber: true, startDate: true },
  });
  if (!term) throw new Error(`Term ${TERM_NUMBER} not found in ${schoolYear.name}.`);

  const section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, gradeLevel: GRADE, schoolYearId: schoolYear.id },
    select: { id: true, name: true, adviserId: true },
  });
  if (!section) {
    throw new Error(
      `Section ${SECTION_NAME} (${GRADE}) not found in ${schoolYear.name} — run prisma:seed:sections-per-grade first.`,
    );
  }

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
  const learners = roster.map((r) => ({
    rosterId: r.id,
    lrn: r.lrn,
    name: r.fullName,
    studentId: profileByLrn.get(r.lrn) ?? null,
  }));

  console.log(
    `${schoolYear.name} · Term ${term.termNumber} · ${section.name} (${GRADE}) · ` +
      `${learners.length} learner(s) (${learners.filter((l) => l.studentId).length} with account) · ` +
      `${DRY ? "DRY RUN" : "APPLY"}`,
  );

  const passwordHash = DRY ? "dry" : await argon2.hash(STAFF_PASSWORD);
  const stats = {
    teachers: 0,
    links: 0,
    grants: 0,
    assignments: 0,
    components: 0,
    assessments: 0,
    scores: 0,
    finals: 0,
  };

  for (const subject of SUBJECTS) {
    const subjectRow = await prisma.subject.findUnique({
      where: { code_gradeLevel: { code: subject.code, gradeLevel: GRADE } },
      select: { id: true, code: true, name: true },
    });
    if (!subjectRow) {
      throw new Error(
        `Subject ${subject.code} (${GRADE}) not found — run prisma:seed:sections-per-grade / subjects seed first.`,
      );
    }

    const teacherName = await prisma.teacherName.findFirst({
      where: { code: subject.teacherCode },
      select: { id: true, name: true, code: true, userId: true },
    });
    if (!teacherName) {
      throw new Error(`Teacher-list code ${subject.teacherCode} not found for ${subject.code}.`);
    }

    // ---- 1. Demo teacher login ----
    let teacherId = teacherName.userId;
    if (teacherId) {
      const owner = await prisma.user.findUnique({
        where: { id: teacherId },
        select: { email: true },
      });
      if (owner?.email !== subject.email) {
        throw new Error(
          `Code ${subject.teacherCode} is already linked to ${owner?.email ?? teacherId}; refusing to steal it.`,
        );
      }
    } else if (!DRY) {
      const user = await prisma.user.upsert({
        where: { email: subject.email },
        update: {
          fullName: teacherName.name,
          role: "subject_teacher",
          passwordHash,
          status: "active",
        },
        create: {
          email: subject.email,
          fullName: teacherName.name,
          role: "subject_teacher",
          passwordHash,
          status: "active",
        },
        select: { id: true },
      });
      teacherId = user.id;
      await prisma.staffProfile.upsert({
        where: { userId: teacherId },
        update: {
          isAdviser: false,
          department: "Academic",
          handledGradeLevels: [GRADE],
          shareStudentData: true,
          shareUpdatedAt: new Date(),
        },
        create: {
          userId: teacherId,
          employeeId: `ILANG-${subject.teacherCode}`,
          isAdviser: false,
          department: "Academic",
          handledGradeLevels: [GRADE],
          shareStudentData: true,
          shareUpdatedAt: new Date(),
        },
      });
      // A re-run may find the profile already there (share kept ON).
      await prisma.staffProfile.update({
        where: { userId: teacherId },
        data: { shareStudentData: true, shareUpdatedAt: new Date() },
      });
      stats.teachers += 1;
    } else {
      const existing = await prisma.user.findUnique({
        where: { email: subject.email },
        select: { id: true },
      });
      teacherId = existing?.id ?? null;
    }

    if (!teacherId) {
      console.log(`  [dry] would create ${subject.email} and link code ${subject.teacherCode}`);
      continue;
    }

    // ---- 2. Link the teacher-list row + enter the term ----
    if (!DRY) {
      if (!teacherName.userId) {
        await prisma.teacherName.update({
          where: { id: teacherName.id },
          data: { userId: teacherId },
        });
        stats.links += 1;
      }
      await prisma.teacherTermGrant.upsert({
        where: { userId_termId: { userId: teacherId, termId: term.id } },
        update: { via: "code", teacherNameId: teacherName.id, attendanceVerifiedAt: new Date() },
        create: {
          userId: teacherId,
          termId: term.id,
          via: "code",
          teacherNameId: teacherName.id,
          attendanceVerifiedAt: new Date(),
        },
      });
      stats.grants += 1;

      // Term 2 assignment so the class shows on the teacher's desk.
      await prisma.teacherSubjectAssignment.upsert({
        where: {
          teacherId_subjectId_sectionId_termId: {
            teacherId,
            subjectId: subjectRow.id,
            sectionId: section.id,
            termId: term.id,
          },
        },
        update: {},
        create: {
          teacherId,
          subjectId: subjectRow.id,
          sectionId: section.id,
          termId: term.id,
        },
      });
      stats.assignments += 1;
    }

    const weights = WEIGHTS[subject.weights];

    // ---- 3. Grade components + 8 assessments ----
    const componentIds: { id: string; type: ComponentType }[] = [];
    for (const c of COMPONENTS) {
      if (DRY) {
        componentIds.push({ id: `dry-${subject.code}-${c.type}`, type: c.type });
        continue;
      }
      const comp = await prisma.gradeComponent.upsert({
        where: {
          subjectId_termId_componentType: {
            subjectId: subjectRow.id,
            termId: term.id,
            componentType: c.type,
          },
        },
        update: { weightPercentage: weights[c.type] },
        create: {
          subjectId: subjectRow.id,
          termId: term.id,
          componentType: c.type,
          weightPercentage: weights[c.type],
        },
        select: { id: true },
      });
      componentIds.push({ id: comp.id, type: c.type });
      stats.components += 1;
    }

    const assessments: { id: string; type: ComponentType; title: string; max: number; order: number }[] = [];
    let order = 0;
    for (const c of COMPONENTS) {
      const compId = componentIds.find((x) => x.type === c.type)!.id;
      for (const title of c.titles) {
        order += 1;
        if (DRY) {
          assessments.push({
            id: `dry-${subject.code}-${c.type}-${title}`,
            type: c.type,
            title,
            max: c.max,
            order,
          });
          continue;
        }
        const existing = await prisma.assessment.findFirst({
          where: { gradeComponentId: compId, sectionId: section.id, title },
          select: { id: true, maxScore: true },
        });
        if (existing) {
          assessments.push({ id: existing.id, type: c.type, title, max: existing.maxScore, order });
          continue;
        }
        const created = await prisma.assessment.create({
          data: {
            gradeComponentId: compId,
            sectionId: section.id,
            title,
            maxScore: c.max,
            dateGiven: termDate(term.startDate, order),
            createdBy: teacherId,
          },
          select: { id: true, maxScore: true },
        });
        assessments.push({ id: created.id, type: c.type, title, max: created.maxScore, order });
        stats.assessments += 1;
      }
    }

    // ---- 4. Scores for all 30 learners + locked final grade ----
    const existingGrades = DRY
      ? []
      : await prisma.studentGrade.findMany({
          where: { assessmentId: { in: assessments.map((a) => a.id) } },
          select: { assessmentId: true, studentId: true, rosterId: true },
        });
    const taken = new Set(
      existingGrades.map((g) => `${g.assessmentId}::${g.studentId ?? g.rosterId ?? ""}`),
    );

    for (const learner of learners) {
      const learnerKey = learner.studentId ?? learner.rosterId;
      const base = targetPct(`${learnerKey}::${subjectRow.id}::${term.id}`);

      const scoreRows: {
        assessmentId: string;
        studentId: string | null;
        rosterId: string | null;
        rawScore: number;
        percentageScore: number;
      }[] = [];

      for (const asm of assessments) {
        const pct = assessmentPct(learnerKey, asm.id, base);
        if (taken.has(`${asm.id}::${learnerKey}`)) continue;
        scoreRows.push({
          assessmentId: asm.id,
          studentId: learner.studentId,
          rosterId: learner.studentId ? null : learner.rosterId,
          rawScore: Math.round((pct / 100) * asm.max * 10) / 10,
          percentageScore: pct,
        });
      }

      if (!DRY && scoreRows.length > 0) {
        const res = await prisma.studentGrade.createMany({ data: scoreRows });
        stats.scores += res.count;
      }

      // Fully populate the scorecard even when some rows already existed.
      const allScores = assessments.map((asm) => {
        const row = scoreRows.find((s) => s.assessmentId === asm.id);
        return {
          type: asm.type,
          percentageScore: row ? row.percentageScore : assessmentPct(learnerKey, asm.id, base),
        };
      });

      const componentAverages = COMPONENTS.map((c) => {
        const rows = allScores.filter((s) => s.type === c.type);
        const average =
          rows.length > 0 ? rows.reduce((sum, r) => sum + r.percentageScore, 0) / rows.length : 0;
        return { weightPercentage: weights[c.type], average };
      });
      const final = computeFinalGrade(componentAverages);

      if (DRY) continue;

      const existingFinal = await prisma.finalGrade.findFirst({
        where: {
          subjectId: subjectRow.id,
          termId: term.id,
          OR: [
            ...(learner.studentId ? [{ studentId: learner.studentId }] : []),
            { rosterId: learner.rosterId },
          ],
        },
        select: { id: true },
      });
      const data = {
        computedAverage: Math.round(final.computedAverage * 100) / 100,
        transmutedGrade: final.transmutedGrade,
        remarks: final.remarks,
        lockStatus: "locked" as const,
        lockedBy: teacherId,
        lockedAt: new Date(),
      };
      if (existingFinal) {
        await prisma.finalGrade.update({ where: { id: existingFinal.id }, data });
      } else {
        await prisma.finalGrade.create({
          data: {
            studentId: learner.studentId,
            rosterId: learner.studentId ? null : learner.rosterId,
            subjectId: subjectRow.id,
            termId: term.id,
            ...data,
          },
        });
      }
      stats.finals += 1;
    }

    console.log(
      `  ${subject.code} · ${subject.name} — code ${subject.teacherCode} → ${subject.email} — ` +
        `${assessments.length} assessments, ${learners.length} learners${DRY ? " [dry]" : ""}`,
    );
  }

  console.log(
    DRY
      ? "[dry] no writes performed"
      : `Done — teachers=${stats.teachers}, links=${stats.links}, grants=${stats.grants}, ` +
          `assignments=${stats.assignments}, components=${stats.components}, ` +
          `assessments=${stats.assessments}, scores=${stats.scores}, finals=${stats.finals} (all locked)`,
  );
  if (!DRY) {
    console.log("");
    console.log(`Teacher login password for all four: ${STAFF_PASSWORD}`);
    for (const s of SUBJECTS) {
      console.log(`  ${s.code.padEnd(6)} ${s.email.padEnd(26)} code ${s.teacherCode}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
