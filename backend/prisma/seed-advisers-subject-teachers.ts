import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed 6 adviser accounts (one advising a section in each grade G7–G12) and
 * 3 plain subject-teacher accounts for SY 2026-2027.
 *
 * Each account:
 *  - is admin-approved/verified (status active + approvedBy/approvedAt),
 *    with a StaffProfile and a deterministic password;
 *  - claims one of the account-less TeacherName catalog rows (TeacherName.userId),
 *    gets a TeacherTermGrant for every term (workspace verified), and receives
 *    TeacherSubjectAssignment rows for every section+subject it teaches in the
 *    published timetable;
 *  - the 6 advisers are also set as Section.adviserId (adviserCode cleared) for
 *    one section of their grade.
 *
 * Idempotent: re-running updates the same accounts rather than duplicating.
 *
 *   npx tsx prisma/seed-advisers-subject-teachers.ts           # dry run
 *   npx tsx prisma/seed-advisers-subject-teachers.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];
// Subject teachers get a non-adviser catalog teacher from these grades.
const SUBJECT_TEACHER_GRADES: GradeLevel[] = ["G7", "G10", "G11"];

function passwordFor(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "Teacher";
  const last = (parts.length > 1 ? parts[parts.length - 1] : parts[0])!.replace(/[^A-Za-z]/g, "");
  return `${first}${last}@2026`;
}

function gmailBase(fullName: string): string {
  const parts = fullName.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "teacher";
  const last = parts.length > 1 ? parts[parts.length - 1]! : first;
  return `${first}.${last}`.replace(/[^a-z.]/g, "");
}

/** Realistic Gmail address, kept unique against every other account. */
async function uniqueGmail(fullName: string, excludeUserId: string | null): Promise<string> {
  const base = gmailBase(fullName);
  for (let n = 1; n < 100; n += 1) {
    const email = `${base}${n === 1 ? "" : n}@gmail.com`;
    const holder = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!holder || holder.id === excludeUserId) return email;
  }
  return `${base}${Date.now()}@gmail.com`;
}

function departmentFor(code: string): string {
  if (code.startsWith("MATH")) return "Mathematics";
  if (code.startsWith("ENG") || code.startsWith("LIT") || code.startsWith("EAPP") || code.startsWith("RW") || code.startsWith("PC")) return "English";
  if (code.startsWith("SCI") || code.startsWith("ES") || code.startsWith("GENBIO") || code.startsWith("GENCHEM") || code.startsWith("PHY")) return "Science";
  if (code.startsWith("FIL") || code.startsWith("PAGBASA")) return "Filipino";
  if (code.startsWith("AP") || code.startsWith("UCSP")) return "Araling Panlipunan";
  if (code.startsWith("ESP") || code.startsWith("PERDEV")) return "Values Education";
  if (code.startsWith("MAPEH") || code.startsWith("PEH")) return "MAPEH";
  if (code.startsWith("TLE")) return "TLE";
  return "Senior High School";
}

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
  if (terms.length === 0) throw new Error(`School year ${year.name} has no terms.`);
  const admin = await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } });
  if (!admin) throw new Error("No admin user found — seed the admin account first.");

  console.log(`Scope: ${year.name} · ${terms.length} term(s) · DRY=${DRY}`);

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id },
    select: { id: true, name: true, gradeLevel: true },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });

  type Candidate = { teacherNameId: string; name: string; code: string | null; distinctSubjects: number };
  const candidatesBySection = new Map<string, Candidate[]>();

  async function candidatesFor(sectionId: string, termId: string): Promise<Candidate[]> {
    const key = `${sectionId}|${termId}`;
    const cached = candidatesBySection.get(key);
    if (cached) return cached;
    const rows = await prisma.sectionTimetableEntry.groupBy({
      by: ["teacherNameId", "subjectId"],
      where: { sectionId, termId, status: "APPROVED", teacherNameId: { not: null } },
    });
    const subjectsByTeacher = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!r.teacherNameId) continue;
      const set = subjectsByTeacher.get(r.teacherNameId) ?? new Set<string>();
      set.add(r.subjectId);
      subjectsByTeacher.set(r.teacherNameId, set);
    }
    const names = await prisma.teacherName.findMany({
      where: { id: { in: [...subjectsByTeacher.keys()] } },
      select: { id: true, name: true, code: true },
    });
    const nameById = new Map(names.map((n) => [n.id, n]));
    const list = [...subjectsByTeacher.entries()]
      .map(([id, set]) => {
        const n = nameById.get(id);
        return {
          teacherNameId: id,
          name: n?.name ?? "Teacher",
          code: n?.code ?? null,
          distinctSubjects: set.size,
        };
      })
      .sort((a, b) => b.distinctSubjects - a.distinctSubjects || a.name.localeCompare(b.name));
    candidatesBySection.set(key, list);
    return list;
  }

  type Plan = {
    role: "adviser" | "subject_teacher";
    email: string;
    existingUserId: string | null;
    grade: GradeLevel;
    sectionId: string | null;
    teacherNameId: string;
    fullName: string;
    subjectCode: string;
    employeeId: string;
    password: string;
  };

  async function linkedUserId(teacherNameId: string): Promise<string | null> {
    const row = await prisma.teacherName.findUnique({ where: { id: teacherNameId }, select: { userId: true } });
    return row?.userId ?? null;
  }

  const plans: Plan[] = [];
  const usedTeacherNames = new Set<string>();

  // ---- 6 advisers: one section per grade --------------------------------
  for (let gi = 0; gi < GRADES.length; gi += 1) {
    const grade = GRADES[gi]!;
    const gradeSections = sections.filter((s) => s.gradeLevel === grade);
    if (gradeSections.length === 0) throw new Error(`${grade}: no sections — seed sections first.`);
    const section = gradeSections[0]!; // alphabetical: one section per grade
    const candidates = await candidatesFor(section.id, terms[0]!.id);
    const pick = candidates.find((c) => !usedTeacherNames.has(c.teacherNameId));
    if (!pick) throw new Error(`${grade}: no catalog teacher with timetable slots found in ${section.name}.`);
    usedTeacherNames.add(pick.teacherNameId);
    const codeRow = await prisma.sectionTimetableEntry.findFirst({
      where: { sectionId: section.id, termId: terms[0]!.id, teacherNameId: pick.teacherNameId },
      select: { subject: { select: { code: true } } },
    });
    const existingUserId = await linkedUserId(pick.teacherNameId);
    plans.push({
      role: "adviser",
      email: await uniqueGmail(pick.name, existingUserId),
      existingUserId,
      grade,
      sectionId: section.id,
      teacherNameId: pick.teacherNameId,
      fullName: pick.name,
      subjectCode: codeRow?.subject.code ?? "",
      employeeId: `MSAT-2026-ADV${String(gi + 1).padStart(2, "0")}`,
      password: passwordFor(pick.name),
    });
  }

  // ---- 3 subject teachers (one non-adviser catalog teacher each) --------
  for (let si = 0; si < SUBJECT_TEACHER_GRADES.length; si += 1) {
    const grade = SUBJECT_TEACHER_GRADES[si]!;
    const section = sections.find((s) => s.gradeLevel === grade)!;
    const candidates = await candidatesFor(section.id, terms[0]!.id);
    const pick = candidates.find((c) => !usedTeacherNames.has(c.teacherNameId));
    if (!pick) throw new Error(`${grade}: no unused catalog teacher with timetable slots found.`);
    usedTeacherNames.add(pick.teacherNameId);
    const codeRow = await prisma.sectionTimetableEntry.findFirst({
      where: { sectionId: section.id, termId: terms[0]!.id, teacherNameId: pick.teacherNameId },
      select: { subject: { select: { code: true } } },
    });
    const existingUserId = await linkedUserId(pick.teacherNameId);
    plans.push({
      role: "subject_teacher",
      email: await uniqueGmail(pick.name, existingUserId),
      existingUserId,
      grade,
      sectionId: null,
      teacherNameId: pick.teacherNameId,
      fullName: pick.name,
      subjectCode: codeRow?.subject.code ?? "",
      employeeId: `MSAT-2026-SUB${String(si + 1).padStart(2, "0")}`,
      password: passwordFor(pick.name),
    });
  }

  console.log("Planned accounts:");
  for (const p of plans) {
    const sec = p.sectionId ? sections.find((s) => s.id === p.sectionId) : null;
    console.log(
      `  [${p.role}] ${p.fullName} <${p.email}> pw=${p.password} · teacherName=${p.teacherNameId.slice(0, 8)}` +
        `${sec ? ` · adviser of ${p.grade} ${sec.name}` : ` · subject teacher (${p.grade})`}`,
    );
  }

  if (DRY) {
    console.log("DRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  const now = new Date();
  const summary: string[] = [];

  for (const p of plans) {
    const passwordHash = await argon2.hash(p.password, { type: argon2.argon2id });
    const department = departmentFor(p.subjectCode);
    const isAdviser = p.role === "adviser";

    // Guard: catalog row must not already belong to a different login.
    const tn = await prisma.teacherName.findUnique({
      where: { id: p.teacherNameId },
      select: { id: true, userId: true, name: true },
    });
    if (!tn) throw new Error(`TeacherName ${p.teacherNameId} not found`);
    if (tn.userId && tn.userId !== p.existingUserId) {
      throw new Error(`Teacher catalog row ${tn.name} is already linked to another account (${tn.userId}).`);
    }
    const emailTaken = await prisma.user.findUnique({ where: { email: p.email }, select: { id: true } });
    if (emailTaken && emailTaken.id !== p.existingUserId) {
      throw new Error(`Email ${p.email} is already used by another account.`);
    }

    const user = p.existingUserId
      ? await prisma.user.update({
          where: { id: p.existingUserId },
          data: {
            email: p.email,
            fullName: p.fullName,
            role: p.role,
            passwordHash,
            status: "active",
            approvedBy: admin.id,
            approvedAt: now,
          },
          select: { id: true, email: true, fullName: true, role: true },
        })
      : await prisma.user.create({
          data: {
            email: p.email,
            passwordHash,
            fullName: p.fullName,
            role: p.role,
            status: "active",
            approvedBy: admin.id,
            approvedAt: now,
            createdAt: now,
          },
          select: { id: true, email: true, fullName: true, role: true },
        });

    // StaffProfile (employeeId unique — fall back to a suffixed ID if taken).
    let employeeId = p.employeeId;
    const empHolder = await prisma.staffProfile.findUnique({ where: { employeeId }, select: { userId: true } });
    if (empHolder && empHolder.userId !== user.id) employeeId = `${p.employeeId}-${user.id.slice(0, 4).toUpperCase()}`;
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      update: {
        department,
        isAdviser,
        handledGradeLevels: [p.grade],
        shareStudentData: isAdviser,
        shareUpdatedAt: isAdviser ? now : null,
      },
      create: {
        userId: user.id,
        employeeId,
        department,
        isAdviser,
        handledGradeLevels: [p.grade],
        shareStudentData: isAdviser,
        shareUpdatedAt: isAdviser ? now : null,
      },
    });

    // Claim the catalog TeacherName row + verified per-term grants.
    await prisma.teacherName.update({
      where: { id: p.teacherNameId },
      data: { userId: user.id, attendanceVerifiedAt: now },
    });
    for (const term of terms) {
      await prisma.teacherTermGrant.upsert({
        where: { userId_termId: { userId: user.id, termId: term.id } },
        update: { via: isAdviser ? "adviser" : "code", teacherNameId: p.teacherNameId, attendanceVerifiedAt: now },
        create: {
          userId: user.id,
          termId: term.id,
          via: isAdviser ? "adviser" : "code",
          teacherNameId: p.teacherNameId,
          attendanceVerifiedAt: now,
          createdAt: now,
        },
      });
    }

    // Section + subject links: TeacherSubjectAssignment for every timetable
    // class this catalog teacher runs in each term.
    let assignmentCount = 0;
    for (const term of terms) {
      const entries = await prisma.sectionTimetableEntry.findMany({
        where: { termId: term.id, teacherNameId: p.teacherNameId, status: "APPROVED" },
        select: { sectionId: true, subjectId: true },
        distinct: ["sectionId", "subjectId"],
      });
      for (const e of entries) {
        await prisma.teacherSubjectAssignment.upsert({
          where: {
            teacherId_subjectId_sectionId_termId: {
              teacherId: user.id,
              subjectId: e.subjectId,
              sectionId: e.sectionId,
              termId: term.id,
            },
          },
          update: {},
          create: { teacherId: user.id, subjectId: e.subjectId, sectionId: e.sectionId, termId: term.id },
        });
        assignmentCount += 1;
      }
    }

    // Advisers own one section per grade.
    if (isAdviser && p.sectionId) {
      await prisma.section.update({
        where: { id: p.sectionId },
        data: { adviserId: user.id, adviserLabel: p.fullName, adviserCode: null },
      });
    }

    // Approval audit trail (once per account).
    const priorAudit = await prisma.auditLog.findFirst({
      where: { actionType: "account_approval", sourceTable: "users", sourceId: user.id },
      select: { id: true },
    });
    if (!priorAudit) {
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          actionType: "account_approval",
          sourceTable: "users",
          sourceId: user.id,
          reason: `Approved ${p.fullName} (${p.role}) — seeded account`,
        },
      });
    }

    summary.push(
      `${p.role === "adviser" ? "ADVISER" : "SUBJECT TEACHER"} | ${p.email} | ${p.password} | ${p.fullName} | ` +
        `${p.sectionId ? `adviser of ${p.grade} ${sections.find((s) => s.id === p.sectionId)?.name}` : `subject teacher (${p.grade})`} | ` +
        `${assignmentCount} section-subject assignment rows (3 terms) | teacher code ${tn ? (await prisma.teacherName.findUnique({ where: { id: p.teacherNameId }, select: { code: true } }))?.code : "?"}`,
    );
  }

  console.log("\nCreated/updated accounts:");
  for (const line of summary) console.log(`  ${line}`);
  console.log(`\nDone: ${plans.filter((p) => p.role === "adviser").length} adviser accounts + ${plans.filter((p) => p.role === "subject_teacher").length} subject-teacher accounts.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
