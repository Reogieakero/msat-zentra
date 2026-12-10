import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Principal desk demo seed — 10 realistic learners across two adviser-shared
 * sections of the ACTIVE school year, so the principal shell has data to look
 * at immediately (overview, risk board/heatmap/students, honor roll, ADM,
 * interventions, academics + timetable).
 *
 * What it creates (idempotent):
 *   - 2 sections (G7 + G8) with a claiming adviser whose StaffProfile shares
 *     student data (the principal's visibility gate),
 *   - 10 student accounts with StudentProfile rows in those sections,
 *   - 5 subjects x 2 grades, components + assessments, StudentGrade scores,
 *   - locked FinalGrade rows (2 honor-roll candidates, 4 at-risk learners),
 *   - per-subject attendance marks (one high-attendance section, one low),
 *   - anecdotes, guidance + ADM referrals, interventions + a counseling session,
 *   - two ADM cases (certification + principal_approval),
 *   - 8 weeks of RiskSnapshot history for the trend chart,
 *   - published timetable entries per section.
 *
 * Run: npm run prisma:seed:principal-10
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const PASSWORD = "Student2025!";

type GradeLevel = "G7" | "G8";

const SUBJECTS: Record<GradeLevel, { code: string; name: string }[]> = {
  G7: [
    { code: "MATH7", name: "Mathematics 7" },
    { code: "ENG7", name: "English 7" },
    { code: "SCI7", name: "Science 7" },
    { code: "FIL7", name: "Filipino 7" },
    { code: "AP7", name: "Araling Panlipunan 7" },
  ],
  G8: [
    { code: "MATH8", name: "Mathematics 8" },
    { code: "ENG8", name: "English 8" },
    { code: "SCI8", name: "Science 8" },
    { code: "FIL8", name: "Filipino 8" },
    { code: "AP8", name: "Araling Panlipunan 8" },
  ],
};

type Learner = {
  email: string;
  lrn: string;
  fullName: string;
  grade: GradeLevel;
  section: "ilang" | "molave";
  birthdate: string;
  gender: string;
  address: string;
  /** Five subject scores, matching SUBJECTS order. */
  scores: number[];
  /** Share of subject meetups attended (0–1). */
  attendanceRate: number;
  anecdote?: { category: "behavioral" | "bullying" | "academic" | "attendance" | "health"; description: string };
  risk: "Low" | "Moderate" | "High";
  flags: { academic: boolean; attendance: boolean; behavioral: boolean };
};

const LEARNERS: Learner[] = [
  {
    email: "cristina.dizon@student.zentra.test",
    lrn: "136208010001",
    fullName: "Ma. Cristina B. Dizon",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-03-14",
    gender: "Female",
    address: "Purok 3, Brgy. Central, Mati City, Davao Oriental",
    scores: [97, 98, 96, 97, 96],
    attendanceRate: 1,
    risk: "Low",
    flags: { academic: false, attendance: false, behavioral: false },
  },
  {
    email: "johnpaul.maturan@student.zentra.test",
    lrn: "136208010002",
    fullName: "John Paul R. Maturan",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-07-02",
    gender: "Male",
    address: "Purok 1, Brgy. Dahican, Mati City, Davao Oriental",
    scores: [88, 90, 87, 89, 88],
    attendanceRate: 0.92,
    risk: "Low",
    flags: { academic: false, attendance: false, behavioral: false },
  },
  {
    email: "angelamae.lumactod@student.zentra.test",
    lrn: "136208010003",
    fullName: "Angela Mae S. Lumactod",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-11-21",
    gender: "Female",
    address: "Purok 5, Brgy. Mayo, Mati City, Davao Oriental",
    scores: [85, 84, 86, 87, 85],
    attendanceRate: 0.7,
    risk: "Moderate",
    flags: { academic: false, attendance: true, behavioral: false },
  },
  {
    email: "kervinjay.abad@student.zentra.test",
    lrn: "136208010004",
    fullName: "Kervin Jay D. Abad",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-05-09",
    gender: "Male",
    address: "Purok 2, Brgy. Sainz, Mati City, Davao Oriental",
    scores: [71, 72, 70, 73, 71],
    attendanceRate: 0.55,
    anecdote: {
      category: "behavioral",
      description:
        "Repeatedly disrupted the Mathematics class and refused to return the module he borrowed from a classmate.",
    },
    risk: "High",
    flags: { academic: true, attendance: true, behavioral: true },
  },
  {
    email: "lovely.pineda@student.zentra.test",
    lrn: "136208010005",
    fullName: "Lovely Grace T. Pineda",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-09-30",
    gender: "Female",
    address: "Purok 4, Brgy. Matiao, Mati City, Davao Oriental",
    scores: [85, 86, 84, 87, 85],
    attendanceRate: 0.9,
    risk: "Low",
    flags: { academic: false, attendance: false, behavioral: false },
  },
  {
    email: "marlon.bacalso@student.zentra.test",
    lrn: "136208010006",
    fullName: "Marlon E. Bacalso",
    grade: "G7",
    section: "ilang",
    birthdate: "2013-01-18",
    gender: "Male",
    address: "Purok 6, Brgy. Central, Mati City, Davao Oriental",
    scores: [77, 78, 76, 79, 77],
    attendanceRate: 0.58,
    anecdote: {
      category: "attendance",
      description:
        "Missed several Science classes in the same week without informing his adviser; family cited transportation costs.",
    },
    risk: "High",
    flags: { academic: false, attendance: true, behavioral: true },
  },
  {
    email: "shaira.ungab@student.zentra.test",
    lrn: "136208020007",
    fullName: "Shaira D. Ungab",
    grade: "G8",
    section: "molave",
    birthdate: "2012-04-25",
    gender: "Female",
    address: "Purok 2, Brgy. Badas, Mati City, Davao Oriental",
    scores: [95, 94, 96, 93, 95],
    attendanceRate: 1,
    risk: "Low",
    flags: { academic: false, attendance: false, behavioral: false },
  },
  {
    email: "clyde.tamayo@student.zentra.test",
    lrn: "136208020008",
    fullName: "Clyde Vincent O. Tamayo",
    grade: "G8",
    section: "molave",
    birthdate: "2012-08-12",
    gender: "Male",
    address: "Purok 3, Brgy. Don Salvador Lopez, Mati City, Davao Oriental",
    scores: [82, 83, 81, 84, 82],
    attendanceRate: 0.88,
    risk: "Low",
    flags: { academic: false, attendance: false, behavioral: false },
  },
  {
    email: "nino.bautista@student.zentra.test",
    lrn: "136208020009",
    fullName: "Nino Anthony C. Bautista",
    grade: "G8",
    section: "molave",
    birthdate: "2012-11-03",
    gender: "Male",
    address: "Purok 1, Brgy. Tagabakid, Mati City, Davao Oriental",
    scores: [72, 74, 73, 75, 73],
    attendanceRate: 0.9,
    risk: "Moderate",
    flags: { academic: true, attendance: false, behavioral: false },
  },
  {
    email: "jessa.salazar@student.zentra.test",
    lrn: "136208020010",
    fullName: "Jessa Mae L. Salazar",
    grade: "G8",
    section: "molave",
    birthdate: "2012-06-19",
    gender: "Female",
    address: "Purok 5, Brgy. Libudon, Mati City, Davao Oriental",
    scores: [81, 82, 80, 83, 82],
    attendanceRate: 0.68,
    anecdote: {
      category: "attendance",
      description:
        "Absent for four consecutive days after the barangay flood; adviser endorsed her for ADM support.",
    },
    risk: "High",
    flags: { academic: false, attendance: true, behavioral: true },
  },
];

const COMPONENTS = [
  { type: "WRITTEN_WORK" as const, weight: 20 },
  { type: "PERFORMANCE_TASK" as const, weight: 40 },
  { type: "EXAM" as const, weight: 40 },
];

const d = (iso: string) => new Date(`${iso}T08:00:00.000Z`);
const addDays = (base: Date, days: number) => new Date(base.getTime() + days * 86_400_000);

function pickTerm(terms: { id: string; termNumber: number; startDate: Date | null; endDate: Date | null }[]) {
  const today = new Date().toISOString().slice(0, 10);
  const day = (v: Date | null, fallback: string) =>
    v ? v.toISOString().slice(0, 10) : fallback;
  return (
    terms.find((t) => day(t.startDate, "0000-01-01") <= today && today <= day(t.endDate, "9999-12-31")) ??
    terms[0] ??
    null
  );
}

async function main() {
  const year = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true, terms: { orderBy: { termNumber: "asc" } } },
  });
  if (!year) throw new Error("No active school year — seed the school first.");
  const term = pickTerm(year.terms);
  if (!term) throw new Error(`Active school year ${year.name} has no terms.`);

  // ---- Staff: two teacher accounts double as the section advisers ---------
  const adviserAccount =
    (await prisma.user.findFirst({
      where: { email: "akeroshii@gmail.com" },
      select: { id: true, fullName: true },
    })) ??
    (await prisma.user.findFirst({
      where: { role: "subject_teacher", status: "active" },
      select: { id: true, fullName: true },
    }));
  if (!adviserAccount) throw new Error("No active teacher account to act as adviser.");
  const secondAdviser =
    (await prisma.user.findFirst({
      where: { email: "jeslito.geverola@dorsu.edu.ph" },
      select: { id: true, fullName: true },
    })) ??
    (await prisma.user.findFirst({
      where: { role: "subject_teacher", status: "active", id: { not: adviserAccount.id } },
      select: { id: true, fullName: true },
    }));
  if (!secondAdviser) throw new Error("Need a second active teacher account for the G8 adviser.");

  // Principals only see learner data from sections whose adviser opted in.
  for (const teacher of [adviserAccount, secondAdviser]) {
    await prisma.staffProfile.upsert({
      where: { userId: teacher.id },
      update: { shareStudentData: true },
      create: {
        userId: teacher.id,
        employeeId: `T-${teacher.id.slice(0, 8)}`,
        shareStudentData: true,
      },
    });
  }

  const coordinator = await prisma.user.findFirst({
    where: { role: "adm_coordinator" },
    select: { id: true, fullName: true },
  });
  const guidance = await prisma.user.findFirst({
    where: { role: "guidance_counselor" },
    select: { id: true },
  });
  const principal = await prisma.user.findFirst({
    where: { role: "principal" },
    select: { id: true },
  });
  if (!coordinator || !guidance || !principal) {
    throw new Error("Missing coordinator/guidance/principal role accounts.");
  }

  // ---- Sections -----------------------------------------------------------
  async function ensureSection(name: string, gradeLevel: GradeLevel, adviserId: string, adviserLabel: string) {
    const existing = await prisma.section.findFirst({
      where: { schoolYearId: year.id, name },
      select: { id: true },
    });
    if (existing) {
      return prisma.section.update({
        where: { id: existing.id },
        data: { gradeLevel, adviserId, adviserLabel },
        select: { id: true, name: true },
      });
    }
    return prisma.section.create({
      data: { name, gradeLevel, schoolYearId: year.id, adviserId, adviserLabel },
      select: { id: true, name: true },
    });
  }

  const ilang = await ensureSection("Ilang-Ilang", "G7", adviserAccount.id, adviserAccount.fullName);
  const molave = await ensureSection("Molave", "G8", secondAdviser.id, secondAdviser.fullName);
  const sectionOf = { ilang: ilang.id, molave: molave.id };
  const adviserOf = { ilang: adviserAccount.id, molave: secondAdviser.id };

  // ---- Subjects, components, assessments + teacher assignments ------------
  const subjectByGrade = new Map<GradeLevel, { id: string; code: string; name: string }[]>();
  for (const grade of ["G7", "G8"] as GradeLevel[]) {
    const rows = [];
    for (const subject of SUBJECTS[grade]) {
      rows.push(
        await prisma.subject.upsert({
          where: { code_gradeLevel: { code: subject.code, gradeLevel: grade } },
          update: { name: subject.name },
          create: { code: subject.code, name: subject.name, gradeLevel: grade, category: "CORE" },
          select: { id: true, code: true, name: true },
        }),
      );
    }
    subjectByGrade.set(grade, rows);
  }

  const sectionForGrade = { G7: ilang.id, G8: molave.id };
  const adviserForGrade = { G7: adviserAccount.id, G8: secondAdviser.id };

  for (const grade of ["G7", "G8"] as GradeLevel[]) {
    const sectionId = sectionForGrade[grade];
    const teacherId = adviserForGrade[grade];
    for (const subject of subjectByGrade.get(grade)!) {
      await prisma.teacherSubjectAssignment.upsert({
        where: {
          teacherId_subjectId_sectionId_termId: {
            teacherId,
            subjectId: subject.id,
            sectionId,
            termId: term.id,
          },
        },
        update: {},
        create: { teacherId, subjectId: subject.id, sectionId, termId: term.id },
      });
      for (const component of COMPONENTS) {
        await prisma.gradeComponent.upsert({
          where: {
            subjectId_termId_componentType: {
              subjectId: subject.id,
              termId: term.id,
              componentType: component.type,
            },
          },
          update: { weightPercentage: component.weight },
          create: {
            subjectId: subject.id,
            termId: term.id,
            componentType: component.type,
            weightPercentage: component.weight,
          },
        });
      }
    }
  }

  // ---- Students -----------------------------------------------------------
  const passwordHash = await argon2.hash(PASSWORD);
  const learnerIds: string[] = [];
  const learnerByEmail = new Map<string, Learner & { userId: string }>();

  for (const learner of LEARNERS) {
    const user = await prisma.user.upsert({
      where: { email: learner.email },
      update: {
        fullName: learner.fullName,
        role: "student",
        status: "active",
        lrn: learner.lrn,
        passwordHash,
      },
      create: {
        email: learner.email,
        passwordHash,
        role: "student",
        fullName: learner.fullName,
        lrn: learner.lrn,
        status: "active",
        approvedBy: principal.id,
        approvedAt: new Date(),
      },
      select: { id: true },
    });

    await prisma.studentProfile.upsert({
      where: { userId: user.id },
      update: {
        lrn: learner.lrn,
        gradeLevel: learner.grade,
        sectionId: sectionOf[learner.section],
        birthdate: d(learner.birthdate),
        gender: learner.gender,
        address: learner.address,
        riskLevel: learner.risk,
        academicFlag: learner.flags.academic,
        attendanceFlag: learner.flags.attendance,
        behavioralFlag: learner.flags.behavioral,
        riskCount: Number(learner.flags.academic) + Number(learner.flags.attendance) + Number(learner.flags.behavioral),
      },
      create: {
        userId: user.id,
        lrn: learner.lrn,
        gradeLevel: learner.grade,
        sectionId: sectionOf[learner.section],
        birthdate: d(learner.birthdate),
        gender: learner.gender,
        address: learner.address,
        riskLevel: learner.risk,
        academicFlag: learner.flags.academic,
        attendanceFlag: learner.flags.attendance,
        behavioralFlag: learner.flags.behavioral,
        riskCount: Number(learner.flags.academic) + Number(learner.flags.attendance) + Number(learner.flags.behavioral),
      },
    });

    learnerIds.push(user.id);
    learnerByEmail.set(learner.email, { userId: user.id, ...learner });
  }

  // Re-runs: clear only this demo cohort's dependent rows (never touch others).
  const staleReferrals = await prisma.referral.findMany({
    where: { studentId: { in: learnerIds }, termId: term.id },
    select: { id: true },
  });
  const staleReferralIds = staleReferrals.map((r) => r.id);
  if (staleReferralIds.length > 0) {
    await prisma.counselingSession.deleteMany({ where: { referralId: { in: staleReferralIds } } });
    await prisma.admLearnerProfile.deleteMany({ where: { referralId: { in: staleReferralIds } } });
    await prisma.referral.deleteMany({ where: { id: { in: staleReferralIds } } });
  }
  await prisma.intervention.deleteMany({ where: { studentId: { in: learnerIds }, termId: term.id } });
  await prisma.anecdotalRecord.deleteMany({
    where: { studentId: { in: learnerIds }, termId: term.id },
  });
  await prisma.studentGrade.deleteMany({ where: { studentId: { in: learnerIds } } });
  await prisma.finalGrade.deleteMany({ where: { studentId: { in: learnerIds }, termId: term.id } });
  await prisma.attendanceRecord.deleteMany({ where: { studentId: { in: learnerIds }, termId: term.id } });
  await prisma.riskSnapshot.deleteMany({ where: { studentId: { in: learnerIds }, termId: term.id } });

  // ---- Grades (components -> StudentGrade -> locked FinalGrade) -----------
  const attendanceBase = d("2026-09-01");
  for (const learner of LEARNERS) {
    const { userId } = learnerByEmail.get(learner.email)!;
    const subjects = subjectByGrade.get(learner.grade)!;
    const sectionId = sectionOf[learner.section];
    const teacherId = adviserOf[learner.section];

    for (let i = 0; i < subjects.length; i++) {
      const subject = subjects[i]!;
      const score = learner.scores[i]!;
      const components = await prisma.gradeComponent.findMany({
        where: { subjectId: subject.id, termId: term.id },
        select: { id: true, componentType: true },
      });
      for (const component of components) {
        const title = `${component.componentType === "WRITTEN_WORK" ? "Written Work" : component.componentType === "PERFORMANCE_TASK" ? "Performance Task" : "Quarterly Exam"} — ${subject.name}`;
        const assessment =
          (await prisma.assessment.findFirst({
            where: {
              gradeComponentId: component.id,
              sectionId,
              title,
            },
            select: { id: true },
          })) ??
          (await prisma.assessment.create({
            data: {
              gradeComponentId: component.id,
              sectionId,
              title,
              maxScore: 100,
              dateGiven: attendanceBase,
              createdBy: teacherId,
            },
            select: { id: true },
          }));
        await prisma.studentGrade.create({
          data: {
            assessmentId: assessment.id,
            studentId: userId,
            rawScore: score,
            percentageScore: score,
          },
        });
      }

      await prisma.finalGrade.upsert({
        where: { studentId_subjectId_termId: { studentId: userId, subjectId: subject.id, termId: term.id } },
        update: {
          computedAverage: score,
          transmutedGrade: score,
          remarks: score >= 75 ? "Passed" : "Failed",
          lockStatus: "locked",
          lockedBy: teacherId,
          lockedAt: new Date(),
          finalizedBy: teacherId,
          finalizedAt: new Date(),
        },
        create: {
          studentId: userId,
          subjectId: subject.id,
          termId: term.id,
          computedAverage: score,
          transmutedGrade: score,
          remarks: score >= 75 ? "Passed" : "Failed",
          lockStatus: "locked",
          lockedBy: teacherId,
          lockedAt: new Date(),
          finalizedBy: teacherId,
          finalizedAt: new Date(),
        },
      });

      // 10 subject meetups; attendanceRate decides how many are present.
      const presentCount = Math.round(learner.attendanceRate * 10);
      for (let day = 0; day < 10; day++) {
        const date = addDays(attendanceBase, day);
        await prisma.attendanceRecord.create({
          data: {
            studentId: userId,
            sectionId,
            subjectId: subject.id,
            termId: term.id,
            date,
            session: "AM",
            slot: 1,
            status: day < presentCount ? "present" : "absent",
            recordedBy: teacherId,
          },
        });
      }
    }
  }

  // ---- Anecdotes / referrals / interventions / ADM -----------------------
  const anecdoteByLearner = new Map<string, string>();
  for (const learner of LEARNERS) {
    if (!learner.anecdote) continue;
    const { userId } = learnerByEmail.get(learner.email)!;
    const record = await prisma.anecdotalRecord.create({
      data: {
        studentId: userId,
        observerId: adviserOf[learner.section],
        sectionId: sectionOf[learner.section],
        observationDatetime: addDays(attendanceBase, 2),
        descriptionOfIncident: learner.anecdote.description,
        descriptionOfLocation: "Classroom",
        notesRecommendationsActions:
          "Adviser spoke with the learner and informed the guardian. Endorsed for follow-up support.",
        classPerformance: learner.risk === "High" ? "Needs consistent follow-up" : "Fair",
        attendanceSummary: `${Math.round(learner.attendanceRate * 100)}% present this term`,
        termId: term.id,
        category: learner.anecdote.category,
        confidentialityLevel: "restricted",
      },
      select: { id: true },
    });
    anecdoteByLearner.set(learner.email, record.id);
  }

  // Guidance referral for Kervin; ADM referrals for Kervin and Jessa.
  const kervin = learnerByEmail.get("kervinjay.abad@student.zentra.test")!;
  const jessa = learnerByEmail.get("jessa.salazar@student.zentra.test")!;
  const marlon = learnerByEmail.get("marlon.bacalso@student.zentra.test")!;
  const nino = learnerByEmail.get("nino.bautista@student.zentra.test")!;

  const kervinAnecdote = anecdoteByLearner.get(kervin.email)!;
  const jessaAnecdote = anecdoteByLearner.get(jessa.email)!;

  const guidanceReferral = await prisma.referral.create({
    data: {
      anecdotalRecordId: kervinAnecdote,
      referredToRole: "guidance_counselor",
      referredBy: adviserOf.ilang,
      reason: "Repeated classroom disruption and declining output; needs counseling support.",
      status: "in_progress",
      priority: "high",
      intakeNotes: "Learner is responsive but needs a consistent check-in schedule.",
      acceptedAt: addDays(attendanceBase, 3),
      studentId: kervin.userId,
      termId: term.id,
    },
    select: { id: true },
  });
  await prisma.counselingSession.create({
    data: {
      referralId: guidanceReferral.id,
      sessionType: "individual",
      scheduledAt: addDays(attendanceBase, 5),
      venue: "Guidance Office",
      status: "completed",
      sessionNotes: "Discussed classroom behavior, family routine and a weekly check-in plan.",
      outcome: "Learner agreed to a two-week check-in schedule.",
      completedAt: addDays(attendanceBase, 5),
      createdBy: guidance.id,
    },
  });

  const admReferralKervin = await prisma.referral.create({
    data: {
      anecdotalRecordId: kervinAnecdote,
      referredToRole: "adm_coordinator",
      referredBy: adviserOf.ilang,
      reason: "Frequent absences and incomplete modules; family requested flexible learning support.",
      status: "in_progress",
      referralFormReady: true,
      studentId: kervin.userId,
      termId: term.id,
    },
    select: { id: true },
  });
  const admReferralJessa = await prisma.referral.create({
    data: {
      anecdotalRecordId: jessaAnecdote,
      referredToRole: "adm_coordinator",
      referredBy: adviserOf.molave,
      reason: "Prolonged absence after the flood; ADM certification needed to keep her enrolled.",
      status: "in_progress",
      referralFormReady: true,
      studentId: jessa.userId,
      termId: term.id,
    },
    select: { id: true },
  });

  const admKervin = await prisma.admLearnerProfile.create({
    data: {
      studentId: kervin.userId,
      referralId: admReferralKervin.id,
      eligibilityStatus: "eligible",
      stage: "certification",
      preparedBy: coordinator.id,
      certificationDetails: {
        summary: "Learner qualifies for ADM after return-to-school conference with the guardian.",
        recommendations: ["Weekly module release", "Guidance check-in", "Attendance monitoring"],
      },
      termId: term.id,
      confidentialityLevel: "restricted",
    },
    select: { id: true },
  });
  const admJessa = await prisma.admLearnerProfile.create({
    data: {
      studentId: jessa.userId,
      referralId: admReferralJessa.id,
      eligibilityStatus: "eligible",
      stage: "principal_approval",
      preparedBy: coordinator.id,
      certificationDetails: {
        summary: "Certified for ADM due to flood displacement; parent meeting and home visit completed.",
        recommendations: ["Printed module packets", "Weekly adviser monitoring", "Guidance follow-up"],
      },
      termId: term.id,
      confidentialityLevel: "restricted",
    },
    select: { id: true },
  });

  await prisma.admParentMeeting.create({
    data: {
      admLearnerProfileId: admJessa.id,
      recordedBy: coordinator.id,
      meetingDatetime: addDays(attendanceBase, 1),
      venue: "school",
      attended: true,
      parentConfirmedAt: addDays(attendanceBase, 1),
      minutesOfMeeting:
        "Guardian confirmed the family is temporarily staying with relatives. Agreed to weekly module pick-up and a home visit schedule.",
      attendees: [
        { name: "Mrs. Rosalie L. Salazar", role: "parent/guardian" },
        { name: "Ms. Richelle Anne V. Lopoz", role: "guidance counselor" },
        { name: "Mrs. Jocelyn D. Bentulan", role: "nurse" },
      ],
    },
  });
  await prisma.admModule.createMany({
    data: [
      {
        admLearnerProfileId: admJessa.id,
        moduleName: "English 8 — Module 1",
        releaseDate: addDays(attendanceBase, 2),
        dueDate: addDays(attendanceBase, 9),
        submitted: true,
        submissionDate: addDays(attendanceBase, 8),
        recordedBy: secondAdviser.id,
      },
      {
        admLearnerProfileId: admJessa.id,
        moduleName: "Mathematics 8 — Module 1",
        releaseDate: addDays(attendanceBase, 2),
        dueDate: addDays(attendanceBase, 9),
        submitted: false,
        recordedBy: secondAdviser.id,
      },
    ],
  });

  // ---- Interventions + one counseling session ----------------------------
  const interventions = [
    {
      studentId: kervin.userId,
      riskLevelAtFlag: "High" as const,
      recommendedAction: "Weekly guidance check-in and parent-teacher conference.",
      priority: "high",
      termId: term.id,
    },
    {
      studentId: marlon.userId,
      riskLevelAtFlag: "High" as const,
      recommendedAction: "Attendance follow-up with the adviser and home visit.",
      priority: "high",
      termId: term.id,
    },
    {
      studentId: nino.userId,
      riskLevelAtFlag: "Moderate" as const,
      recommendedAction: "Subject tutoring in Mathematics and English.",
      priority: "medium",
      termId: term.id,
    },
  ];
  for (const item of interventions) {
    const created = await prisma.intervention.create({
      data: {
        ...item,
        assignedTo: guidance.id,
        assignedAt: new Date(),
        approvalStatus: "approved",
        outcomeStatus: "ongoing",
        intakeNotes: "Opened from the principal live risk cohort.",
      },
      select: { id: true, studentId: true },
    });
    if (created.studentId === kervin.userId) {
      await prisma.counselingSession.create({
        data: {
          interventionId: created.id,
          sessionType: "individual",
          scheduledAt: addDays(attendanceBase, 6),
          venue: "Guidance Office",
          status: "completed",
          sessionNotes: "Reviewed coping strategies and agreed on weekly attendance check-ins.",
          outcome: "Ongoing monitoring",
          completedAt: addDays(attendanceBase, 6),
          createdBy: guidance.id,
        },
      });
    }
  }

  // ---- Risk snapshots (8 weekly points for the trend chart) --------------
  for (const learner of LEARNERS) {
    const { userId } = learnerByEmail.get(learner.email)!;
    const riskCount =
      Number(learner.flags.academic) + Number(learner.flags.attendance) + Number(learner.flags.behavioral);
    for (let week = 0; week < 8; week++) {
      await prisma.riskSnapshot.create({
        data: {
          studentId: userId,
          termId: term.id,
          riskLevel: learner.risk,
          riskLevelRaw: learner.risk,
          riskLevelFinal: learner.risk,
          academicFlag: learner.flags.academic,
          attendanceFlag: learner.flags.attendance,
          behavioralFlag: learner.flags.behavioral,
          academicFlagRaw: learner.flags.academic,
          attendanceFlagRaw: learner.flags.attendance,
          behavioralFlagRaw: learner.flags.behavioral,
          riskCount,
          snapshotDate: addDays(attendanceBase, week * 7),
        },
      });
    }
  }

  // ---- Published timetable (principal schedule is read-only) -------------
  for (const grade of ["G7", "G8"] as GradeLevel[]) {
    const sectionId = sectionForGrade[grade];
    const subjects = subjectByGrade.get(grade)!;
    for (let day = 1; day <= 5; day++) {
      const subject = subjects[(day - 1) % subjects.length]!;
      await prisma.sectionTimetableEntry.upsert({
        where: { sectionId_termId_day_period: { sectionId, termId: term.id, day, period: 1 } },
        update: { subjectId: subject.id, status: "APPROVED" },
        create: {
          sectionId,
          subjectId: subject.id,
          termId: term.id,
          day,
          period: 1,
          status: "APPROVED",
          submittedBy: adviserForGrade[grade],
          submittedAt: new Date(),
          reviewedBy: principal.id,
          reviewedAt: new Date(),
        },
      });
    }
  }

  await invalidateTags([
    "overview",
    "principal",
    "risk",
    "academics",
    "adm",
    "interventions",
    "referrals",
    "honor-roll",
    "attendance",
  ]);

  console.log(
    [
      `Principal demo seeded — ${year.name}, Term ${term.termNumber}`,
      `Sections: ${ilang.name} (G7, adviser ${adviserAccount.fullName}), ${molave.name} (G8, adviser ${secondAdviser.fullName})`,
      `Learners: ${LEARNERS.length} (2 honor-roll candidates, 4 at-risk with interventions)`,
      `ADM cases: 2 (certification, principal approval)`,
      `Accounts: student password ${PASSWORD}`,
    ].join("\n"),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
