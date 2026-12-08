import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { DEPED_JHS_WEIGHTS, computeFinalGrade } from "../src/services/grading.js";
import type { ComponentType } from "../src/generated/prisma/client.js";

/**
 * Seeds a complete Grade 7 advisory for adviser@zentra.test:
 *
 *   - a G7 section (Sampaguita) advised by that account
 *   - the 8 DepEd G7 core subjects, assigned to the adviser every term
 *   - a published (APPROVED) weekly timetable for every term
 *   - 5 enrolled students (login + profile + roster)
 *   - components/assessments/scores and a locked FinalGrade per student,
 *     subject and term
 *
 * Idempotent: finds-or-creates every row, fills missing scores and re-locks
 * finals. Run with `--dry-run` to preview.
 *
 *   npx tsx prisma/seed-adviser-grade7.ts [--dry-run]
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const DRY = process.argv.includes("--dry-run");

const ADVISER_EMAIL = "adviser@zentra.test";
const SECTION_NAME = "Sampaguita";
const STUDENT_PASSWORD = "Student2025!";
const DAYS = [1, 2, 3, 4, 5];
const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7];

const SUBJECTS: { code: string; name: string; weights: "LANG" | "MATH" }[] = [
  { code: "MATH7", name: "Mathematics 7", weights: "MATH" },
  { code: "ENG7", name: "English 7", weights: "LANG" },
  { code: "SCI7", name: "Science 7", weights: "MATH" },
  { code: "FIL7", name: "Filipino 7", weights: "LANG" },
  { code: "AP7", name: "Araling Panlipunan 7", weights: "LANG" },
  { code: "ESP7", name: "Edukasyon sa Pagpapakatao 7", weights: "LANG" },
  { code: "MAPEH7", name: "MAPEH 7", weights: "LANG" },
  { code: "TLE7", name: "TLE 7", weights: "LANG" },
];

const STUDENTS = [
  { lrn: "107000000001", fullName: "Maria Clara Santos", email: "g7.student1@zentra.test" },
  { lrn: "107000000002", fullName: "Jose Miguel Reyes", email: "g7.student2@zentra.test" },
  { lrn: "107000000003", fullName: "Ana Sofia Dela Cruz", email: "g7.student3@zentra.test" },
  { lrn: "107000000004", fullName: "Luis Gabriel Mendoza", email: "g7.student4@zentra.test" },
  { lrn: "107000000005", fullName: "Isabella Mae Ramos", email: "g7.student5@zentra.test" },
];

const COMPONENTS: { type: ComponentType; titles: string[]; max: number }[] = [
  { type: "WRITTEN_WORK", titles: ["Quiz 1", "Quiz 2"], max: 50 },
  { type: "PERFORMANCE_TASK", titles: ["Task 1", "Task 2"], max: 100 },
  { type: "EXAM", titles: ["Midterm", "Finals"], max: 100 },
];

const WEIGHTS: Record<"LANG" | "MATH", { WRITTEN_WORK: number; PERFORMANCE_TASK: number; EXAM: number }> = {
  LANG: { ...DEPED_JHS_WEIGHTS[0].weights },
  MATH: { ...DEPED_JHS_WEIGHTS[1].weights },
};

function hash01(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function targetPct(key: string): number {
  const r = hash01(key);
  if (r < 0.7) return 86 + r * (12 / 0.7); // 86–98
  if (r < 0.92) return 80 + ((r - 0.7) / 0.22) * 6; // 80–86
  return 77 + ((r - 0.92) / 0.08) * 3; // 77–80
}

function assessmentPct(studentKey: string, asmKey: string, base: number): number {
  const jitter = hash01(`${studentKey}::${asmKey}`) * 8 - 3;
  return Math.min(100, Math.max(70, Math.round((base + jitter) * 10) / 10));
}

function termDate(termStart: Date | null, termIndex: number, offset: number): Date {
  const base = termStart ? new Date(termStart) : new Date();
  base.setDate(base.getDate() + offset + termIndex);
  base.setHours(9, 0, 0, 0);
  return base;
}

async function main() {
  const adviser = await prisma.user.findUnique({
    where: { email: ADVISER_EMAIL },
    select: { id: true, fullName: true, role: true },
  });
  if (!adviser) {
    throw new Error(`${ADVISER_EMAIL} not found — run \`npm run prisma:seed:roles\` first.`);
  }
  if (adviser.role !== "adviser") {
    throw new Error(`${ADVISER_EMAIL} has role "${adviser.role}", expected "adviser".`);
  }

  const schoolYear = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });
  if (!schoolYear) throw new Error("No active school year — run the base seed first.");

  const terms = await prisma.term.findMany({
    where: { schoolYearId: schoolYear.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true, startDate: true },
  });
  if (terms.length === 0) throw new Error("No terms for the active school year.");

  console.log(`Adviser: ${adviser.fullName} <${ADVISER_EMAIL}>`);
  console.log(`Scope: ${schoolYear.name} · ${terms.length} term(s) · DRY=${DRY}`);

  // ---- 1. G7 section advised by the account ----
  let section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, schoolYearId: schoolYear.id },
    select: { id: true, adviserId: true },
  });
  if (!section) {
    if (!DRY) {
      section = await prisma.section.create({
        data: {
          name: SECTION_NAME,
          gradeLevel: "G7",
          schoolYearId: schoolYear.id,
          adviserId: adviser.id,
          adviserLabel: adviser.fullName,
        },
        select: { id: true, adviserId: true },
      });
    } else {
      section = { id: "(dry-section)", adviserId: adviser.id };
    }
    console.log(`+ created section ${SECTION_NAME} (G7)`);
  } else if (section.adviserId !== adviser.id) {
    if (!DRY) {
      await prisma.section.update({
        where: { id: section.id },
        data: { adviserId: adviser.id, adviserLabel: adviser.fullName },
      });
    }
    console.log(`~ set adviser of ${SECTION_NAME} to ${ADVISER_EMAIL}`);
  }
  if (!DRY) {
    await prisma.staffProfile.updateMany({
      where: { userId: adviser.id },
      data: { isAdviser: true },
    });
  }

  // ---- 2. Subjects ----
  const subjectRows: { id: string; code: string; name: string; weights: "LANG" | "MATH" }[] = [];
  for (const s of SUBJECTS) {
    if (DRY) {
      subjectRows.push({ id: `dry-${s.code}`, ...s });
      continue;
    }
    const row = await prisma.subject.upsert({
      where: { code_gradeLevel: { code: s.code, gradeLevel: "G7" } },
      update: { name: s.name },
      create: { code: s.code, name: s.name, gradeLevel: "G7", category: "CORE" },
      select: { id: true },
    });
    subjectRows.push({ id: row.id, ...s });
  }

  // ---- 3. Schedule config + timetable (published) ----
  if (!DRY) {
    const config = await prisma.scheduleConfig.findFirst({
      where: { schoolYearId: schoolYear.id },
      select: { id: true },
    });
    if (!config) {
      await prisma.scheduleConfig.create({
        data: { schoolYearId: schoolYear.id, name: "Default", isActive: true },
      });
    }
  }

  // One display-name catalog row for the adviser, linked to the login.
  let teacherNameId: string | null = null;
  if (!DRY) {
    const byUser = await prisma.teacherName.findUnique({
      where: { userId: adviser.id },
      select: { id: true },
    });
    if (byUser) {
      teacherNameId = byUser.id;
    } else {
      const byName = await prisma.teacherName.findUnique({
        where: { name: adviser.fullName },
        select: { id: true, userId: true },
      });
      if (byName && !byName.userId) {
        teacherNameId = byName.id;
        await prisma.teacherName.update({
          where: { id: byName.id },
          data: { userId: adviser.id },
        });
      } else if (!byName) {
        const created = await prisma.teacherName.create({
          data: { name: adviser.fullName, userId: adviser.id },
          select: { id: true },
        });
        teacherNameId = created.id;
      } else {
        // The display name is already owned by another login — give the
        // adviser their own catalog row rather than stealing that one.
        const created = await prisma.teacherName.create({
          data: { name: `${adviser.fullName} (Adviser)`, userId: adviser.id },
          select: { id: true },
        });
        teacherNameId = created.id;
      }
    }
  }

  // ---- 4. Students: login + profile + roster ----
  const passwordHash = DRY ? "dry" : await argon2.hash(STUDENT_PASSWORD);
  const learners: { studentId: string; rosterId: string; lrn: string; fullName: string }[] = [];
  for (const s of STUDENTS) {
    if (DRY) {
      learners.push({ studentId: `dry-user-${s.lrn}`, rosterId: `dry-roster-${s.lrn}`, lrn: s.lrn, fullName: s.fullName });
      continue;
    }
    const user = await prisma.user.upsert({
      where: { email: s.email },
      update: { fullName: s.fullName, role: "student", passwordHash, status: "active" },
      create: { email: s.email, fullName: s.fullName, role: "student", passwordHash, status: "active" },
      select: { id: true },
    });
    await prisma.studentProfile.upsert({
      where: { userId: user.id },
      update: { lrn: s.lrn, gradeLevel: "G7", sectionId: section.id },
      create: { userId: user.id, lrn: s.lrn, gradeLevel: "G7", sectionId: section.id },
    });
    const roster = await prisma.studentRoster.upsert({
      where: { lrn_schoolYearId: { lrn: s.lrn, schoolYearId: schoolYear.id } },
      update: { fullName: s.fullName, gradeLevel: "G7", sectionId: section.id },
      create: {
        lrn: s.lrn,
        fullName: s.fullName,
        gradeLevel: "G7",
        sectionId: section.id,
        schoolYearId: schoolYear.id,
        enlistedTermId: terms[0]?.id ?? null,
      },
      select: { id: true },
    });
    learners.push({ studentId: user.id, rosterId: roster.id, lrn: s.lrn, fullName: s.fullName });
  }

  // ---- 5. Assignments, timetable, teacher grants per term ----
  let assignmentCount = 0;
  let timetableCount = 0;
  for (const term of terms) {
    for (const subject of subjectRows) {
      if (DRY) {
        assignmentCount++;
        continue;
      }
      await prisma.teacherSubjectAssignment.upsert({
        where: {
          teacherId_subjectId_sectionId_termId: {
            teacherId: adviser.id,
            subjectId: subject.id,
            sectionId: section.id,
            termId: term.id,
          },
        },
        update: {},
        create: {
          teacherId: adviser.id,
          subjectId: subject.id,
          sectionId: section.id,
          termId: term.id,
        },
      });
      assignmentCount++;
    }

    for (const day of DAYS) {
      for (const period of PERIODS) {
        const subject = subjectRows[((day - 1) * PERIODS.length + period) % subjectRows.length];
        if (DRY) {
          timetableCount++;
          continue;
        }
        await prisma.sectionTimetableEntry.upsert({
          where: {
            sectionId_termId_day_period: {
              sectionId: section.id,
              termId: term.id,
              day,
              period,
            },
          },
          update: { subjectId: subject.id, status: "APPROVED", teacherNameId },
          create: {
            sectionId: section.id,
            subjectId: subject.id,
            termId: term.id,
            day,
            period,
            status: "APPROVED",
            teacherNameId,
            submittedBy: adviser.id,
            submittedAt: new Date(),
            reviewedBy: adviser.id,
            reviewedAt: new Date(),
          },
        });
        timetableCount++;
      }
    }

    if (!DRY) {
      await prisma.teacherTermGrant.upsert({
        where: { userId_termId: { userId: adviser.id, termId: term.id } },
        update: {},
        create: { userId: adviser.id, termId: term.id, via: "adviser" },
      });
    }
  }

  // ---- 6. Gradebook + locked finals per student, subject, term ----
  const stats = { components: 0, assessments: 0, scores: 0, finals: 0 };
  for (const subject of subjectRows) {
    const weights = WEIGHTS[subject.weights];
    for (const [termIndex, term] of terms.entries()) {
      const componentIds: { id: string; type: ComponentType }[] = [];
      for (const c of COMPONENTS) {
        if (DRY) {
          componentIds.push({ id: `dry-${subject.code}-${term.termNumber}-${c.type}`, type: c.type });
          continue;
        }
        const comp = await prisma.gradeComponent.upsert({
          where: {
            subjectId_termId_componentType: {
              subjectId: subject.id,
              termId: term.id,
              componentType: c.type,
            },
          },
          update: { weightPercentage: weights[c.type] },
          create: {
            subjectId: subject.id,
            termId: term.id,
            componentType: c.type,
            weightPercentage: weights[c.type],
          },
          select: { id: true },
        });
        componentIds.push({ id: comp.id, type: c.type });
        stats.components++;
      }

      const assessments: { id: string; type: ComponentType; title: string; max: number }[] = [];
      let order = 0;
      for (const c of COMPONENTS) {
        const compId = componentIds.find((x) => x.type === c.type)!.id;
        for (const title of c.titles) {
          order += 1;
          if (DRY) {
            assessments.push({ id: `dry-${subject.code}-${term.termNumber}-${c.type}-${title}`, type: c.type, title, max: c.max });
            continue;
          }
          const existing = await prisma.assessment.findFirst({
            where: { gradeComponentId: compId, sectionId: section.id, title },
            select: { id: true, maxScore: true },
          });
          if (existing) {
            assessments.push({ id: existing.id, type: c.type, title, max: existing.maxScore });
            continue;
          }
          const created = await prisma.assessment.create({
            data: {
              gradeComponentId: compId,
              sectionId: section.id,
              title,
              maxScore: c.max,
              dateGiven: termDate(term.startDate, termIndex, order * 5),
              createdBy: adviser.id,
            },
            select: { id: true, maxScore: true },
          });
          assessments.push({ id: created.id, type: c.type, title, max: created.maxScore });
          stats.assessments++;
        }
      }

      for (const learner of learners) {
        const learnerKey = learner.studentId;
        const base = targetPct(`${learnerKey}::${subject.id}::${term.id}`);

        const scoreRows = assessments.map((asm) => {
          const pct = assessmentPct(learnerKey, asm.id, base);
          return {
            assessmentId: asm.id,
            studentId: learner.studentId,
            rosterId: null,
            rawScore: Math.round((pct / 100) * asm.max * 10) / 10,
            percentageScore: pct,
          };
        });

        if (!DRY) {
          const existing = await prisma.studentGrade.findMany({
            where: { assessmentId: { in: assessments.map((a) => a.id) }, studentId: learner.studentId },
            select: { assessmentId: true },
          });
          const taken = new Set(existing.map((e) => e.assessmentId));
          const fresh = scoreRows.filter((s) => !taken.has(s.assessmentId));
          if (fresh.length > 0) {
            const res = await prisma.studentGrade.createMany({ data: fresh, skipDuplicates: true });
            stats.scores += res.count;
          }
        }

        const componentAverages = COMPONENTS.map((c) => {
          const rows = scoreRows.filter((s) => assessments.find((a) => a.id === s.assessmentId)!.type === c.type);
          const average = rows.length > 0 ? rows.reduce((sum, r) => sum + r.percentageScore, 0) / rows.length : 0;
          return { weightPercentage: weights[c.type], average };
        });
        const final = computeFinalGrade(componentAverages);

        if (!DRY) {
          await prisma.finalGrade.upsert({
            where: {
              studentId_subjectId_termId: {
                studentId: learner.studentId,
                subjectId: subject.id,
                termId: term.id,
              },
            },
            update: {
              computedAverage: Math.round(final.computedAverage * 100) / 100,
              transmutedGrade: final.transmutedGrade,
              remarks: final.remarks,
              lockStatus: "locked",
              lockedBy: adviser.id,
              lockedAt: new Date(),
            },
            create: {
              studentId: learner.studentId,
              rosterId: null,
              subjectId: subject.id,
              termId: term.id,
              computedAverage: Math.round(final.computedAverage * 100) / 100,
              transmutedGrade: final.transmutedGrade,
              remarks: final.remarks,
              lockStatus: "locked",
              lockedBy: adviser.id,
              lockedAt: new Date(),
            },
          });
          stats.finals++;
        }
      }
    }
    console.log(`  ${subject.code} · ${subject.name} — ${terms.length} term(s), ${learners.length} learner(s)`);
  }

  console.log(
    DRY
      ? "[dry] no writes performed"
      : `done: section=${SECTION_NAME}, assignments=${assignmentCount}, timetable=${timetableCount}, ` +
          `students=${learners.length}, components=${stats.components}, assessments=${stats.assessments}, ` +
          `scores=${stats.scores}, lockedFinals=${stats.finals}`,
  );
  console.log(`Login: ${ADVISER_EMAIL} (adviser) · students: g7.student1..5@zentra.test / ${STUDENT_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
