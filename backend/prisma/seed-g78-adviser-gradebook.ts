import "dotenv/config";
import { PrismaClient, type ComponentType } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { computeSubjectGrade } from "../src/services/grading.js";
import { blocksSession, noClassContextForTerm } from "../src/services/noClass.js";

/**
 * Seed the two adviser-owned sections (G7 Ilang-Ilang / G8 Molave) so their
 * advisees (StudentRoster learners, no accounts) have a complete gradebook and
 * a small attendance history:
 *
 *   - Grade components (Written Work 20% / Performance Task 40% / Exam 40%)
 *     for every subject taught in the section, every term of the active year.
 *   - 2 assessments per component per subject x section x term, scoped with
 *     `Assessment.sectionId` and the `regular` audience.
 *   - StudentGrade scores for every advisee, and the matching FinalGrade row
 *     computed with `computeSubjectGrade` (same weights/transmutation as the API).
 *   - 10 attendance records per advisee in the current term (term 2), one per
 *     school day (weekdays only, administrator no-class days skipped), each
 *     linked to that day's scheduled subject.
 *
 * Idempotent: components/assessments are looked up before creating, grades are
 * upserted, final grades are upserted, and the attendance block is only written
 * when the roster learner has no attendance rows for that term yet.
 *
 *   npx tsx prisma/seed-g78-adviser-gradebook.ts           # dry run
 *   npx tsx prisma/seed-g78-adviser-gradebook.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const COMPONENTS: { type: ComponentType; weight: number }[] = [
  { type: "WRITTEN_WORK", weight: 20 },
  { type: "PERFORMANCE_TASK", weight: 40 },
  { type: "EXAM", weight: 40 },
];

const ASSESSMENTS: Record<ComponentType, { title: string; max: number }[]> = {
  WRITTEN_WORK: [
    { title: "Quiz 1", max: 50 },
    { title: "Quiz 2", max: 50 },
  ],
  PERFORMANCE_TASK: [
    { title: "Performance Task 1", max: 100 },
    { title: "Performance Task 2", max: 100 },
  ],
  EXAM: [
    { title: "Midterm Exam", max: 100 },
    { title: "Final Exam", max: 100 },
  ],
};

const ATTENDANCE_RECORDS_PER_LEARNER = 10;
const ATTENDANCE_TERM_NUMBER = 2;

function hash01(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Base subject average for a learner (0-100), deterministic. */
function baseAverage(learnerKey: string, subjectId: string): number {
  const r = hash01(`${learnerKey}::${subjectId}::base`);
  if (r < 0.75) return 84 + r * (14 / 0.75); // 84-98
  if (r < 0.9) return 75 + ((r - 0.75) / 0.15) * 8.5; // 75-83.5
  return 68 + ((r - 0.9) / 0.1) * 6.5; // 68-74.5 (below passing)
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true, startDate: true, endDate: true },
  });
  if (terms.length === 0) throw new Error(`School year ${year.name} has no terms.`);

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id, adviserId: { not: null }, gradeLevel: { in: ["G7", "G8"] } },
    select: {
      id: true,
      name: true,
      gradeLevel: true,
      adviserId: true,
      rosterEntries: { select: { id: true, lrn: true, fullName: true }, orderBy: { lrn: "asc" } },
      students: { select: { userId: true, lrn: true } },
    },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  if (sections.length === 0) throw new Error("No adviser-owned G7/G8 sections found.");

  console.log(`Scope: ${year.name} · DRY=${DRY}`);
  for (const s of sections) {
    console.log(`  ${s.gradeLevel} ${s.name}: ${s.rosterEntries.length} roster advisees (adviser ${s.adviserId})`);
  }

  let componentsCreated = 0;
  let assessmentsCreated = 0;
  let studentGradesWritten = 0;
  let finalGradesWritten = 0;
  let attendanceWritten = 0;

  for (const section of sections) {
    const learners = [
      ...section.rosterEntries.map((r) => ({ kind: "roster" as const, key: `roster:${r.id}`, id: r.id })),
      ...section.students.map((p) => ({ kind: "profile" as const, key: p.userId, id: p.userId })),
    ];
    if (learners.length === 0) continue;

    for (const term of terms) {
      const assignments = await prisma.teacherSubjectAssignment.findMany({
        where: { sectionId: section.id, termId: term.id },
        select: { id: true, subjectId: true, teacherId: true, subject: { select: { name: true } } },
        orderBy: { subjectId: "asc" },
      });
      if (assignments.length === 0) continue;

      // ---- Components + assessments + scores + final grades -------------
      for (const assignment of assignments) {
        const components: { id: string; type: ComponentType; weight: number }[] = [];
        for (const def of COMPONENTS) {
          if (DRY) {
            const ex = await prisma.gradeComponent.findUnique({
              where: {
                subjectId_termId_componentType: {
                  subjectId: assignment.subjectId,
                  termId: term.id,
                  componentType: def.type,
                },
              },
              select: { id: true },
            });
            if (ex) components.push({ id: ex.id, type: def.type, weight: def.weight });
            continue;
          }
          const comp = await prisma.gradeComponent.upsert({
            where: {
              subjectId_termId_componentType: {
                subjectId: assignment.subjectId,
                termId: term.id,
                componentType: def.type,
              },
            },
            update: { weightPercentage: def.weight },
            create: {
              subjectId: assignment.subjectId,
              termId: term.id,
              componentType: def.type,
              weightPercentage: def.weight,
            },
            select: { id: true },
          });
          components.push({ id: comp.id, type: def.type, weight: def.weight });
          componentsCreated += 1;
        }
        if (components.length === 0) continue;

        const startMs = (term.startDate ?? new Date(`${year.startDate.toISOString().slice(0, 10)}T00:00:00Z`)).getTime();
        const endMs = (term.endDate ?? new Date()).getTime();
        const span = Math.max(86_400_000, endMs - startMs);

        const subjectAssessments: {
          id: string | null;
          componentType: ComponentType;
          title: string;
          max: number;
        }[] = [];
        let ai = 0;
        for (const comp of components) {
          for (const asmDef of ASSESSMENTS[comp.type]) {
            const dateGiven = new Date(startMs + Math.floor((span * ((ai + 1) / 7)) / 86_400_000) * 86_400_000 + 9 * 3_600_000);
            ai += 1;
            if (DRY) {
              const ex = await prisma.assessment.findFirst({
                where: { gradeComponentId: comp.id, sectionId: section.id, title: asmDef.title },
                select: { id: true },
              });
              subjectAssessments.push({ id: ex?.id ?? null, componentType: comp.type, title: asmDef.title, max: asmDef.max });
              continue;
            }
            let assessment = await prisma.assessment.findFirst({
              where: { gradeComponentId: comp.id, sectionId: section.id, title: asmDef.title },
              select: { id: true },
            });
            if (!assessment) {
              assessment = await prisma.assessment.create({
                data: {
                  gradeComponentId: comp.id,
                  sectionId: section.id,
                  title: asmDef.title,
                  maxScore: asmDef.max,
                  dateGiven,
                  audience: "regular",
                  createdBy: assignment.teacherId,
                },
                select: { id: true },
              });
              assessmentsCreated += 1;
            }
            subjectAssessments.push({ id: assessment.id, componentType: comp.type, title: asmDef.title, max: asmDef.max });
          }
        }

        if (DRY) {
          console.log(
            `  [dry] T${term.termNumber} ${section.gradeLevel} ${section.name} ${assignment.subject.name}: ${components.length} components, ${subjectAssessments.length} assessments, ${learners.length} learners`,
          );
          continue;
        }

        // Scores per learner, then final grade from the same computation as the API.
        for (const learner of learners) {
          const base = baseAverage(learner.key, assignment.subjectId);
          const earnedByType = new Map<ComponentType, { earned: number; possible: number; count: number; encoded: number }>();

          for (const asm of subjectAssessments) {
            if (!asm.id) continue;
            const jitter = (hash01(`${learner.key}::${asm.id}::score`) - 0.5) * 8; // +-4 points
            const pct = Math.min(100, Math.max(0, Math.round((base + jitter) * 10) / 10));
            const rawScore = Math.round((pct / 100) * asm.max * 10) / 10;
            const percentageScore = Math.round((rawScore / asm.max) * 1000) / 10;

            await prisma.studentGrade.upsert({
              where:
                learner.kind === "roster"
                  ? { assessmentId_rosterId: { assessmentId: asm.id, rosterId: learner.id } }
                  : { assessmentId_studentId: { assessmentId: asm.id, studentId: learner.id } },
              update: { rawScore, percentageScore },
              create: {
                assessmentId: asm.id,
                studentId: learner.kind === "profile" ? learner.id : null,
                rosterId: learner.kind === "roster" ? learner.id : null,
                rawScore,
                percentageScore,
              },
            });
            studentGradesWritten += 1;

            const bucket = earnedByType.get(asm.componentType) ?? { earned: 0, possible: 0, count: 0, encoded: 0 };
            bucket.earned += rawScore;
            bucket.possible += asm.max;
            bucket.count += 1;
            bucket.encoded += 1;
            earnedByType.set(asm.componentType, bucket);
          }

          const evidence = components.map((c) => {
            const b = earnedByType.get(c.type)!;
            return {
              componentType: c.type,
              weightPercentage: c.weight,
              earned: b.earned,
              possible: b.possible,
              assessmentCount: b.count,
              encodedCount: b.encoded,
            };
          });
          const computed = computeSubjectGrade(evidence);
          if (computed.computedAverage == null || computed.transmutedGrade == null) continue;

          await prisma.finalGrade.upsert({
            where:
              learner.kind === "roster"
                ? { rosterId_subjectId_termId: { rosterId: learner.id, subjectId: assignment.subjectId, termId: term.id } }
                : { studentId_subjectId_termId: { studentId: learner.id, subjectId: assignment.subjectId, termId: term.id } },
            update: {
              computedAverage: computed.computedAverage,
              transmutedGrade: computed.transmutedGrade,
              remarks: computed.remarks,
            },
            create: {
              studentId: learner.kind === "profile" ? learner.id : null,
              rosterId: learner.kind === "roster" ? learner.id : null,
              subjectId: assignment.subjectId,
              termId: term.id,
              computedAverage: computed.computedAverage,
              transmutedGrade: computed.transmutedGrade,
              remarks: computed.remarks,
            },
          });
          finalGradesWritten += 1;
        }
      }
    }

    // ---- Attendance: exactly 10 school-day records per advisee -----------
    const attTerm = terms.find((t) => t.termNumber === ATTENDANCE_TERM_NUMBER) ?? terms[terms.length - 1]!;
    const { map: noClassMap, config } = await noClassContextForTerm(attTerm.id);
    const startKey = dayKey(attTerm.startDate ?? year.startDate);
    const todayKey = dayKey(new Date());
    const endCandidate = dayKey(attTerm.endDate ?? new Date());
    const endKey = endCandidate < todayKey ? endCandidate : todayKey;

    // Walk backwards from the last day of the term/ today collecting school days.
    const schoolDays: string[] = [];
    for (
      let cursor = new Date(`${endKey}T00:00:00Z`).getTime();
      cursor >= new Date(`${startKey}T00:00:00Z`).getTime() && schoolDays.length < ATTENDANCE_RECORDS_PER_LEARNER;
      cursor -= 86_400_000
    ) {
      const dk = new Date(cursor).toISOString().slice(0, 10);
      const dow = new Date(`${dk}T00:00:00Z`).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      if (blocksSession(noClassMap.get(dk), "AM")) continue;
      schoolDays.push(dk);
    }
    if (schoolDays.length < ATTENDANCE_RECORDS_PER_LEARNER) {
      throw new Error(
        `Only ${schoolDays.length} school days found in term ${attTerm.termNumber} for ${section.name}; need ${ATTENDANCE_RECORDS_PER_LEARNER}.`,
      );
    }

    const ttEntries = await prisma.sectionTimetableEntry.findMany({
      where: { sectionId: section.id, termId: attTerm.id, status: { in: ["APPROVED", "SUBMITTED"] } },
      select: { day: true, period: true, subjectId: true, teacherName: { select: { userId: true } } },
      orderBy: [{ day: "asc" }, { period: "asc" }],
    });
    const ttByDay = new Map<number, typeof ttEntries>();
    for (const e of ttEntries) {
      const list = ttByDay.get(e.day) ?? [];
      list.push(e);
      ttByDay.set(e.day, list);
    }

    const assignments = await prisma.teacherSubjectAssignment.findMany({
      where: { sectionId: section.id, termId: attTerm.id },
      select: { id: true, subjectId: true },
    });
    const assignmentBySubject = new Map(assignments.map((a) => [a.subjectId, a.id]));

    if (DRY) {
      console.log(
        `  [dry] T${attTerm.termNumber} ${section.gradeLevel} ${section.name}: ${ATTENDANCE_RECORDS_PER_LEARNER} attendance rows x ${learners.length} learners on school days ${schoolDays.at(-1)} .. ${schoolDays[0]}`,
      );
      continue;
    }

    for (const learner of learners) {
      const existing = await prisma.attendanceRecord.count({
        where: {
          termId: attTerm.id,
          ...(learner.kind === "roster" ? { rosterId: learner.id } : { studentId: learner.id }),
        },
      });
      if (existing > 0) continue;

      for (const dk of schoolDays) {
        const dow = new Date(`${dk}T00:00:00Z`).getUTCDay();
        const dayEntries = ttByDay.get(dow) ?? [];
        const fallback = ttEntries[0];
        const meetup = dayEntries[(hash01(`${learner.key}::${dk}::pick`) * dayEntries.length) | 0] ?? fallback;
        if (!meetup) continue;

        const roll = hash01(`${learner.key}::${dk}::status`);
        const status = roll < 0.88 ? "present" : roll < 0.94 ? "late" : roll < 0.98 ? "absent" : "excused";

        await prisma.attendanceRecord.create({
          data: {
            studentId: learner.kind === "profile" ? learner.id : null,
            rosterId: learner.kind === "roster" ? learner.id : null,
            sectionId: section.id,
            date: new Date(`${dk}T00:00:00Z`),
            session: "AM",
            status,
            recordedBy: meetup.teacherName?.userId ?? section.adviserId!,
            termId: attTerm.id,
            subjectId: meetup.subjectId,
            assignmentId: assignmentBySubject.get(meetup.subjectId) ?? null,
            slot: meetup.period + 1,
          },
        });
        attendanceWritten += 1;
      }
    }
  }

  console.log(
    `${DRY ? "[dry] " : ""}Done: components=${componentsCreated}, assessments=${assessmentsCreated}, studentGrades=${studentGradesWritten}, finalGrades=${finalGradesWritten}, attendance=${attendanceWritten}`,
  );
  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
