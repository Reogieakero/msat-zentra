/**
 * Stage 2 — roster learners (30-35 per section, ~585 total, no login accounts)
 * plus the 8 ADM learner accounts (StudentProfile is required by the ADM tables).
 */
import crypto from "node:crypto";
import {
  prisma, rng, makeNameGenerator, makeLrnGenerator, hashPassword, GRADE_NUM, TERMS, BARANGAYS,
  STUDENT_PASSWORD_RULE, addDays,
} from "./ctx.js";
import { pickUniqueMascot } from "../../src/services/mascot.js";
import type { CoreResult, SectionSpec } from "./stage1-core.js";

export interface LearnerSpec {
  id: string; // StudentRoster.id
  lrn: string;
  fullName: string;
  first: string;
  last: string;
  gender: "Male" | "Female";
  grade: string;
  gradeNum: number;
  sectionId: string;
  sectionIndex: number;
  sectionName: string;
  birthdate: Date;
  address: string;
  mascot: string;
  isAdm: boolean;
  profileUserId?: string;
  studentEmail?: string;
  studentPassword?: string;
  ability: number;
  attendanceRate: number;
  behavioral: boolean;
  indexInSection: number;
}
export interface SectionWithLearners extends SectionSpec {
  learners: LearnerSpec[];
}
export interface LearnerResult {
  sections: SectionWithLearners[];
  all: LearnerSpec[];
  adm: LearnerSpec[];
  accounts: { role: string; fullName: string; email: string; password: string; note?: string }[];
}

// Sections (index in core.sections order) that host one of the 8 ADM learners.
const ADM_SECTION_INDICES = [0, 1, 3, 6, 9, 11, 12, 16];

export async function runStage2(core: CoreResult): Promise<LearnerResult> {
  console.log("Stage 2: roster learners + 8 ADM learner accounts…");
  const nameGen = makeNameGenerator();
  const lrnFor = makeLrnGenerator();
  const existingEmails = new Set(
    (await prisma.user.findMany({ select: { email: true } })).map((u) => u.email.toLowerCase()),
  );
  const accounts: LearnerResult["accounts"] = [];
  const sections: SectionWithLearners[] = [];
  const all: LearnerSpec[] = [];
  const adm: LearnerSpec[] = [];
  let lrnSeq = 1;

  for (let sIdx = 0; sIdx < core.sections.length; sIdx++) {
    const sec = core.sections[sIdx];
    const size = rng.int(30, 35);
    const takenMascots = new Set<string>();
    const learners: LearnerSpec[] = [];
    const admPick = ADM_SECTION_INDICES.includes(sIdx) ? rng.int(3, Math.min(8, size - 1)) : -1;

    for (let i = 0; i < size; i++) {
      const gender: "Male" | "Female" = rng.next() < 0.5 ? "Male" : "Female";
      const person = nameGen.person(gender, { skipEmail: true });
      const lrn = lrnFor(sec.gradeNum, lrnSeq++);
      const mascot = pickUniqueMascot(`${person.fullName}:${lrn}`, takenMascots);
      takenMascots.add(mascot);
      const isAdm = i === admPick;

      // Ability ~ N(83.5, 7.8); ~6% low performers.
      let ability = 83.5 + rng.gaussian() * 7.8;
      if (rng.next() < 0.06) ability -= rng.float(8, 13);
      ability = Math.max(62, Math.min(98.5, ability));

      // Attendance: ~84% at 98–99.8%, ~10% at 95.5–98%, ~6% at 84–95%.
      const roll = rng.next();
      let attendanceRate =
        roll < 0.84 ? rng.float(0.982, 0.998)
          : roll < 0.94 ? rng.float(0.955, 0.98)
            : rng.float(0.72, 0.90);
      const behavioral = isAdm || rng.next() < 0.055;

      if (isAdm) {
        ability = rng.float(79, 86);
        attendanceRate = rng.float(0.955, 0.978);
      }

      const birthYear = 2013 - (sec.gradeNum - 7);
      const birthdate = new Date(Date.UTC(
        birthYear - (rng.next() < 0.35 ? 1 : 0),
        rng.int(0, 11),
        rng.int(1, 27),
      ));

      const learner: LearnerSpec = {
        id: crypto.randomUUID(),
        lrn,
        fullName: person.fullName,
        first: person.first,
        last: person.last,
        gender,
        grade: sec.grade,
        gradeNum: sec.gradeNum,
        sectionId: sec.id,
        sectionIndex: sec.index,
        sectionName: sec.name,
        birthdate,
        address: rng.pick(BARANGAYS),
        mascot,
        isAdm,
        ability: Math.round(ability * 10) / 10,
        attendanceRate,
        behavioral,
        indexInSection: i,
      };
      if (isAdm) {
        const password = STUDENT_PASSWORD_RULE(person.first, person.last.replace(/[^A-Za-z]/g, ""));
        let email = `${person.first}.${person.last}`.toLowerCase().replace(/[^a-z.]/g, "") + `${lrn.slice(-3)}@gmail.com`;
        let n = 1;
        while (existingEmails.has(email.toLowerCase())) {
          email = `${person.first}.${person.last}${lrn.slice(-3)}${++n}@gmail.com`.toLowerCase();
        }
        existingEmails.add(email.toLowerCase());
        learner.studentEmail = email;
        learner.studentPassword = password;
        accounts.push({
          role: "student (ADM)", fullName: person.fullName, email, password,
          note: `${sec.name} — LRN ${lrn}`,
        });
      }
      learners.push(learner);
      all.push(learner);
      if (isAdm) adm.push(learner);
    }
    sections.push({ ...sec, learners });
  }

  if (adm.length !== 8) throw new Error(`Expected 8 ADM learners, got ${adm.length}`);

  // Roster rows (ALL learners, including the 8 with profiles).
  const rosterRows: any[] = all.map((l) => ({
    id: l.id,
    lrn: l.lrn,
    fullName: l.fullName,
    gradeLevel: l.grade,
    sectionId: l.sectionId,
    schoolYearId: core.syId,
    mascot: l.mascot,
    learnerType: "regular",
    riskCount: 0,
    riskLevel: "Low",
    academicFlag: false,
    attendanceFlag: false,
    behavioralFlag: false,
    createdAt: new Date("2026-06-01T08:00:00Z"),
    enlistedTermId: core.terms[1],
  }));
  for (let i = 0; i < rosterRows.length; i += 1500) {
    await prisma.studentRoster.createMany({ data: rosterRows.slice(i, i + 1500) });
  }
  console.log(`  StudentRoster: ${rosterRows.length}`);

  // Accounts + StudentProfile for the 8 ADM learners only.
  const userRows: any[] = [];
  const profileRows: any[] = [];
  for (const l of adm) {
    const userId = crypto.randomUUID();
    l.profileUserId = userId;
    const pwHash = await hashPassword(l.studentPassword!);
    userRows.push({
      id: userId,
      email: l.studentEmail!,
      passwordHash: pwHash,
      role: "student",
      fullName: l.fullName,
      contactNumber: `09${rng.int(100000000, 999999999)}`,
      lrn: l.lrn,
      status: "active",
      approvedBy: core.staff.admin.id,
      approvedAt: new Date("2026-06-03T09:00:00Z"),
      createdAt: new Date("2026-06-02T09:00:00Z"),
      lastActiveAt: new Date(Date.now() - rng.int(30, 1200) * 60_000),
      lastIp: `112.198.${rng.int(1, 250)}.${rng.int(1, 250)}`,
      lastCity: "Mati City",
      lastCountry: "PH",
      lastLat: 6.9533,
      lastLng: 126.2165,
    });
    profileRows.push({
      userId,
      lrn: l.lrn,
      gradeLevel: l.grade,
      sectionId: l.sectionId,
      birthdate: l.birthdate,
      gender: l.gender,
      address: l.address,
      mascot: l.mascot,
      riskCount: 0,
      riskLevel: "Low",
      createdAt: new Date("2026-06-03T09:00:00Z"),
    });
  }
  await prisma.user.createMany({ data: userRows });
  await prisma.studentProfile.createMany({ data: profileRows });
  console.log(`  StudentProfile/User accounts: ${userRows.length}`);

  return { sections, all, adm, accounts };
}
