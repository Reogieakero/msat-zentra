/**
 * Stage 1 — teachers, sections, subjects, timetable (published), assignments,
 * teacher-name catalog, term grants, schedule config, no-class days,
 * roster confirmations.
 */
import {
  prisma, rng, makeNameGenerator, hashPassword, GRADE_LABEL, GRADE_NUM, GRADES, SECTION_HEROES,
  SUBJECTS, NO_CLASS_DAYS, TERMS, isoDay, atUTC, mainBootstrap,
} from "./ctx.js";

export interface TeacherSpec {
  id: string;
  fullName: string;
  email: string;
  password: string;
  gender: "Male" | "Female";
  role: "adviser" | "subject_teacher";
  employeeId: string;
  teacherNameId: string;
  department: string;
}
export interface SubjectSpec {
  id: string;
  name: string;
  code: string;
  category: "CORE" | "APPLIED" | "SPECIALIZED";
  gradeLevel: string;
  index: number;
}
export interface AssignmentSpec {
  teacherId: string;
  subjectId: string;
  sectionId: string;
  termId: string;
  assignmentId: string;
  subjectIndex: number;
}
export interface TimetableSlot {
  day: number; // 1=Mon..5=Fri
  period: number; // 0..3
  subjectId: string;
  teacherId: string;
}
export interface SectionSpec {
  id: string;
  name: string;
  grade: string;
  gradeNum: number;
  hero: string;
  index: number;
  adviser: TeacherSpec;
  subjects: SubjectSpec[];
  slots: TimetableSlot[];
  /** termId -> subjectId -> assignmentId/teacher */
  assignments: Record<string, Record<string, AssignmentSpec>>;
}
export interface CoreResult {
  syId: string;
  terms: Record<number, string>;
  staff: Record<string, { id: string; email: string; fullName: string }>;
  teachers: TeacherSpec[];
  advisers: TeacherSpec[];
  subjectTeachers: TeacherSpec[];
  sections: SectionSpec[];
  accounts: { role: string; fullName: string; email: string; password: string; note?: string }[];
}

const DEPARTMENTS = ["Mathematics", "English", "Science", "Filipino", "Araling Panlipunan", "MAPEH", "TLE", "Senior High School"];

export async function runStage1(core: Awaited<ReturnType<typeof mainBootstrap>>): Promise<CoreResult> {
  console.log("Stage 1: core academic structure…");
  const nameGen = makeNameGenerator();
  const accounts: CoreResult["accounts"] = [];

  // --- 48 teachers: 18 advisers + 30 subject teachers ---
  const teachers: TeacherSpec[] = [];
  const advisers: TeacherSpec[] = [];
  const subjectTeachers: TeacherSpec[] = [];
  const teacherRows: any[] = [];
  const teacherNameRows: any[] = [];
  const teacherNameIdByKey = new Map<string, string>();

  let seq = 1;
  const addTeacher = async (role: "adviser" | "subject_teacher", forceGender?: "Male" | "Female") => {
    const gender = forceGender ?? (rng.next() < 0.5 ? "Male" : "Female");
    const person = nameGen.person(gender);
    const passwordHash = await hashPassword(person.password);
    const employeeId = `MSAT-${new Date().getFullYear()}-${String(seq).padStart(4, "0")}`;
    const id = crypto.randomUUID();
    const teacherNameId = crypto.randomUUID();
    const row = {
      id,
      email: person.email,
      passwordHash,
      role,
      fullName: person.fullName,
      contactNumber: `09${rng.int(100000000, 999999999)}`,
      status: "active",
      approvedBy: core.staff.admin.id,
      approvedAt: new Date("2026-05-20T09:00:00Z"),
      createdAt: new Date("2026-05-18T08:00:00Z"),
      lastActiveAt: new Date(Date.now() - rng.int(1, 300) * 60_000),
      lastIp: `112.198.${rng.int(1, 250)}.${rng.int(1, 250)}`,
      lastCity: "Mati City",
      lastCountry: "PH",
      lastLat: 6.9533 + rng.float(-0.02, 0.02),
      lastLng: 126.2165 + rng.float(-0.02, 0.02),
    };
    const spec: TeacherSpec = {
      id, fullName: person.fullName, email: person.email, password: person.password,
      gender, role, employeeId, teacherNameId,
      department: DEPARTMENTS[(seq - 1) % DEPARTMENTS.length],
    };
    teacherRows.push(row);
    teacherNameRows.push({
      id: teacherNameId,
      name: person.fullName,
      code: `MSAT-T-${String(seq).padStart(3, "0")}`,
      userId: id,
      attendanceVerifiedAt: new Date("2026-06-05T08:00:00Z"),
    });
    teacherNameIdByKey.set(id, teacherNameId);
    accounts.push({ role, fullName: person.fullName, email: person.email, password: person.password });
    teachers.push(spec);
    if (role === "adviser") advisers.push(spec); else subjectTeachers.push(spec);
    seq++;
    return spec;
  };

  for (let i = 0; i < 18; i++) await addTeacher("adviser");
  for (let i = 0; i < 30; i++) await addTeacher("subject_teacher");

  await prisma.user.createMany({ data: teacherRows });
  await prisma.teacherName.createMany({ data: teacherNameRows });
  await prisma.staffProfile.createMany({
    data: teachers.map((t) => ({
      userId: t.id,
      employeeId: t.employeeId,
      department: t.department,
      isAdviser: t.role === "adviser",
      handledGradeLevels: [],
      shareStudentData: t.role === "adviser",
      shareUpdatedAt: t.role === "adviser" ? new Date("2026-06-01T08:00:00Z") : null,
      signatureImageUrl: null,
    })),
  });

  // --- Subjects (catalog per grade) ---
  const subjectByGrade: Record<string, SubjectSpec[]> = {};
  const subjectRows: any[] = [];
  for (const grade of GRADES) {
    subjectByGrade[grade] = [];
    SUBJECTS[grade].forEach((s, idx) => {
      const id = crypto.randomUUID();
      subjectByGrade[grade].push({ id, name: s.name, code: s.code, category: s.category, gradeLevel: grade, index: idx });
      subjectRows.push({ id, name: s.name, code: s.code, gradeLevel: grade, category: s.category });
    });
  }
  await prisma.subject.createMany({ data: subjectRows });

  // --- Sections, timetable, assignments ---
  const sections: SectionSpec[] = [];
  const sectionRows: any[] = [];
  const timetableRows: any[] = [];
  const assignmentRows: any[] = [];
  const grantRows: any[] = [];
  let subjectTeacherCursor = 0;
  let adviserIdx = 0;
  let sectionCounter = 0;

  for (const grade of GRADES) {
    const gradeNum = GRADE_NUM[grade];
    const subjects = subjectByGrade[grade];
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const adviser = advisers[adviserIdx++];
      const hero = SECTION_HEROES[grade][sIdx];
      const sectionId = crypto.randomUUID();
      const name = hero;
      sectionCounter++;
      sectionRows.push({
        id: sectionId,
        name,
        gradeLevel: grade,
        schoolYearId: core.syId,
        adviserId: adviser.id,
        adviserLabel: adviser.fullName,
        adviserCode: null,
      });

      // Which teacher handles each subject in this section?
      const subjectTeacherMap = new Map<string, TeacherSpec>();
      subjects.forEach((subj, idx) => {
        if (idx === 0 || idx === 1) subjectTeacherMap.set(subj.id, adviser);
        else {
          subjectTeacherMap.set(subj.id, subjectTeachers[subjectTeacherCursor % subjectTeachers.length]);
          subjectTeacherCursor++;
        }
      });

      // Weekly grid: 5 days x 4 periods = 20 slots, balanced across subjects, no same-day duplicate.
      const targetCounts = subjects.map((_, idx) => {
        const base = Math.floor(20 / subjects.length);
        const extra = 20 - base * subjects.length;
        return base + (idx < extra ? 1 : 0);
      });
      const remaining = [...targetCounts];
      const slots: TimetableSlot[] = [];
      for (let day = 1; day <= 5; day++) {
        const order = subjects
          .map((_, idx) => idx)
          .filter((idx) => remaining[idx] > 0)
          .sort((a, b) => remaining[b] - remaining[a] || a - b)
          .slice(0, 4);
        // fill if fewer than 4 remaining somehow
        for (let p = 0; p < 4; p++) {
          const subjIdx = order[p];
          if (subjIdx === undefined) continue;
          remaining[subjIdx]--;
          const subj = subjects[subjIdx];
          const teacher = subjectTeacherMap.get(subj.id)!;
          slots.push({ day, period: p, subjectId: subj.id, teacherId: teacher.id });
        }
      }

      // assignments for both terms
      const assignments: Record<string, Record<string, AssignmentSpec>> = {};
      for (const term of TERMS.filter((t) => t.n === 1 || t.n === 2)) {
        const termId = core.terms[term.n];
        assignments[termId] = {};
        for (const subj of subjects) {
          const teacher = subjectTeacherMap.get(subj.id)!;
          const assignmentId = crypto.randomUUID();
          assignments[termId][subj.id] = {
            teacherId: teacher.id, subjectId: subj.id, sectionId, termId, assignmentId, subjectIndex: subj.index,
          };
          assignmentRows.push({
            id: assignmentId, teacherId: teacher.id, subjectId: subj.id, sectionId, termId,
          });
        }
      }

      // timetable rows for each term (same weekly pattern)
      for (const term of TERMS.filter((t) => t.n === 1 || t.n === 2)) {
        const termId = core.terms[term.n];
        for (const slot of slots) {
          timetableRows.push({
            sectionId, subjectId: slot.subjectId, termId,
            day: slot.day, period: slot.period,
            teacherNameId: teacherNameIdByKey.get(slot.teacherId) ?? null,
            status: "APPROVED",
            submittedBy: adviser.id,
            submittedAt: new Date("2026-06-01T08:00:00Z"),
            reviewedBy: core.staff.principal.id,
            reviewedAt: new Date("2026-06-02T08:00:00Z"),
            reviewNote: "Published for SY 2026-2027",
          });
        }
      }

      sections.push({
        id: sectionId, name, grade, gradeNum, hero, index: sIdx, adviser,
        subjects, slots, assignments,
      });
    }
  }

  await prisma.section.createMany({ data: sectionRows });
  await prisma.teacherSubjectAssignment.createMany({ data: assignmentRows });
  await prisma.sectionTimetableEntry.createMany({ data: timetableRows });

  // --- Term grants for every teacher for Term 1 and Term 2 ---
  for (const t of teachers) {
    for (const term of TERMS.filter((x) => x.n === 1 || x.n === 2)) {
      grantRows.push({
        userId: t.id,
        termId: core.terms[term.n],
        via: t.role === "adviser" ? "adviser" : "code",
        teacherNameId: t.teacherNameId,
        attendanceVerifiedAt: new Date("2026-06-05T08:00:00Z"),
        createdAt: new Date("2026-06-05T08:00:00Z"),
      });
    }
  }
  await prisma.teacherTermGrant.createMany({ data: grantRows });

  // --- Schedule config (year-scoped) ---
  await prisma.scheduleConfig.create({
    data: {
      schoolYearId: core.syId,
      name: "Regular Day",
      isActive: true,
      startTime: "07:30",
      periodMins: 60,
      lunchAfter: 4,
      lunchMins: 60,
      recessAmOn: true,
      recessAmAfter: 2,
      recessAmMins: 15,
      recessPmOn: false,
    },
  });

  // --- No-class days ---
  await prisma.noClassDay.createMany({
    data: NO_CLASS_DAYS.map((d) => ({
      date: new Date(`${d.date}T00:00:00Z`),
      scope: d.scope ?? "whole_day",
      reason: d.reason,
      schoolYearId: core.syId,
      createdBy: core.staff.admin.id,
    })),
  });

  // --- Roster confirmations (adviser per term, kinds roster + classes) ---
  const confirmations: any[] = [];
  for (const sec of sections) {
    for (const term of TERMS.filter((t) => t.n === 1 || t.n === 2)) {
      for (const kind of ["roster", "classes"]) {
        confirmations.push({
          userId: sec.adviser.id,
          termId: core.terms[term.n],
          kind,
          rosterFingerprint: `${sec.id}:${kind}:${term.n}:${rng.int(10000, 99999)}`,
          sameAsPrevious: true,
          acknowledgedAt: term.n === 1 ? new Date("2026-06-08T08:00:00Z") : new Date("2026-09-16T08:00:00Z"),
        });
      }
    }
  }
  await prisma.termRosterConfirmation.createMany({ data: confirmations });

  console.log(`Stage 1 done: teachers=${teachers.length}, sections=${sections.length}, subjects=${subjectRows.length}, timetable=${timetableRows.length}, assignments=${assignmentRows.length}`);
  return { syId: core.syId, terms: core.terms, staff: core.staff, teachers, advisers, subjectTeachers, sections, accounts };
}
