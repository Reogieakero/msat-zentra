import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Fill out the remaining advisory sections on Dec 11, 2026 (11:50–12:30 local):
 *  1. create + admin-approve eight more adviser accounts (role `adviser`);
 *  2. 2 minutes later each account links its TeacherName code (gradebook link);
 *  3. 3 minutes after approval claims its section (Section.adviserId/Label)
 *     and gets TeacherSubjectAssignment rows for every timetable slot it holds;
 *  4. 5 minutes after approval enlists 7–8 roster-only learners into its
 *     section (StudentRoster + `student_roster` create audit, actor = teacher).
 *
 *   npx tsx prisma/seed-adviser-expansion-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-expansion-dec11.ts --apply   # write
 *
 * Idempotent by email / teacher name / section / LRN / audit reason.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const ADVISERS: Array<{
  fullName: string;
  email: string;
  password: string;
  employeeId: string;
  department: string;
  grade: GradeLevel;
  sectionName: string;
  students: string[];
}> = [
  {
    fullName: "Ana Marie D. Lopez",
    email: "ana.marie.lopez@gmail.com",
    password: "AnaMarie_2026!",
    employeeId: "MSAT-2026-ADV05",
    department: "Araling Panlipunan",
    grade: "G7",
    sectionName: "Sampaguita",
    students: [
      "Aaron Miguel Dizon",
      "Belle Marie Soriano",
      "Cedric James Villamor",
      "Daphne Rose Lumactod",
      "Elijah Gabriel Sarmiento",
      "Faith Angelica Mabini",
      "Gabriel Luis Taculod",
      "Hannah Nicole Baylon",
    ],
  },
  {
    fullName: "Jonathan B. Castillo",
    email: "jonathan.castillo@gmail.com",
    password: "Jonathan#133",
    employeeId: "MSAT-2026-ADV06",
    department: "MAPEH",
    grade: "G8",
    sectionName: "Narra",
    students: [
      "Adrian Paul Casimiro",
      "Bianca Sophia Delos Reyes",
      "Carlo Emmanuel Gallego",
      "Darlene Mae Alcantara",
      "Ethan Daniel Magbanua",
      "Fiona Grace Bacalso",
      "Giorgio Miguel Nolasco",
    ],
  },
  {
    fullName: "Ferdinand L. Cruz",
    email: "ferdinand.cruz@gmail.com",
    password: "Ferdinand_Cruz26",
    employeeId: "MSAT-2026-ADV07",
    department: "Araling Panlipunan",
    grade: "G9",
    sectionName: "Kamagong",
    students: [
      "Harvy James Pimentel",
      "Isabelle Claire Villareal",
      "Jerald Vincent Manalo",
      "Karla Marie Escueta",
      "Lean Miguel Alvarado",
      "Mariane Joy Cabrera",
      "Nico Angelo Fajardo",
      "Patricia Louise Zamora",
    ],
  },
  {
    fullName: "Gloryfel M. Villarrente",
    email: "gloryfel.villarrente@gmail.com",
    password: "Gloryfel_0906",
    employeeId: "MSAT-2026-ADV08",
    department: "Araling Panlipunan",
    grade: "G10",
    sectionName: "Lauan",
    students: [
      "Aldrin Joseph Quinto",
      "Camille Anne Robles",
      "Dominic Ray Samonte",
      "Ella Marie Villaraza",
      "Francis Xavier Arellano",
      "Geraldine Mae Cabusas",
      "Ivan Christopher Roble",
    ],
  },
  {
    fullName: "Erika Mae S. Villanueva",
    email: "erikamae.villanueva@gmail.com",
    password: "ErikaMae@943",
    employeeId: "MSAT-2026-ADV09",
    department: "Accountancy & Business",
    grade: "G11",
    sectionName: "Balete",
    students: [
      "Althea Nicole Marquez",
      "Brent Matthew Villanueva",
      "Chloe Annabelle Reyes",
      "Dave Laurence Tampus",
      "Erika Mae Lumapas",
      "Franz Joseph Alcantara",
      "Gena Marie Cuenco",
      "Hendrix Paul Sabellano",
    ],
  },
  {
    fullName: "Jeramie S. Awa-ao",
    email: "jeramie.awaao@gmail.com",
    password: "Jeramie_Awaao749",
    employeeId: "MSAT-2026-ADV10",
    department: "Values Education",
    grade: "G11",
    sectionName: "Banaba",
    students: [
      "Irish Jane Villar",
      "Jason Christopher Abella",
      "Karen Mae Lumactod",
      "Lloyd Gabriel Oliveros",
      "Michelle Anne Carino",
      "Neil Patrick Almario",
      "Princess Nicole Bahian",
    ],
  },
  {
    fullName: "Francisca D. Flores",
    email: "francisca.flores@gmail.com",
    password: "Francisca_799",
    employeeId: "MSAT-2026-ADV11",
    department: "Entrepreneurship",
    grade: "G12",
    sectionName: "Tindalo",
    students: [
      "Alyssa Mae Cartagena",
      "Bryan Joseph Picardal",
      "Christine Joy Dela Pena",
      "Dustin Kyle Villamor",
      "Elaiza Mae Moreno",
      "Frank Lloyd Abarquez",
      "Grace Anne Ledesma",
      "Ivan Jay Bantilan",
    ],
  },
  {
    fullName: "Mark Anthony G. Bautista",
    email: "markanthony.bautista@gmail.com",
    password: "MarkAnthony_501",
    employeeId: "MSAT-2026-ADV12",
    department: "Science",
    grade: "G12",
    sectionName: "Yakal",
    students: [
      "Jericho Miguel Adlawan",
      "Kristine Mae Alcoran",
      "Leo Dominic Manatad",
      "Marielle Anne Tabanao",
      "Nino Raphael Borja",
      "Queenie Rose Cabahug",
      "Rico James Tumanda",
    ],
  },
];

function lrnCode(grade: GradeLevel, seq: number): string {
  return `1${String(Number(grade.slice(1))).padStart(2, "0")}${String(seq).padStart(9, "0")}`;
}

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000);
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
  const enlistTerm = terms.find((t) => t.termNumber === 2) ?? terms[0] ?? null;
  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found.");

  console.log(`Scope: ${year.name} · ${ADVISERS.length} advisers · DRY=${DRY}`);

  for (let i = 0; i < ADVISERS.length; i += 1) {
    const a = ADVISERS[i]!;
    const approvedAt = new Date(2026, 11, 11, 11, 50 + i * 3, 0); // 11:50 · 11:53 · … · 12:11
    const codeLinkAt = addMinutes(approvedAt, 2);
    const claimAt = addMinutes(approvedAt, 3);
    const enlistAt = addMinutes(approvedAt, 5);

    const teacher = await prisma.teacherName.findUnique({ where: { name: a.fullName } });
    if (!teacher) throw new Error(`Missing teacher name ${a.fullName}`);
    const section = await prisma.section.findFirst({
      where: { schoolYearId: year.id, gradeLevel: a.grade, name: a.sectionName },
      select: { id: true, name: true, gradeLevel: true, adviserCode: true },
    });
    if (!section) throw new Error(`Missing section ${a.grade} ${a.sectionName}`);

    const entries = await prisma.sectionTimetableEntry.findMany({
      where: { teacherNameId: teacher.id },
      select: {
        termId: true,
        sectionId: true,
        subjectId: true,
        subject: { select: { code: true } },
      },
    });
    const pairs = new Map<
      string,
      { termId: string; sectionId: string; subjectId: string; subjectCode: string }
    >();
    for (const e of entries) {
      pairs.set(`${e.termId}|${e.sectionId}|${e.subjectId}`, {
        termId: e.termId,
        sectionId: e.sectionId,
        subjectId: e.subjectId,
        subjectCode: e.subject.code,
      });
    }
    const subjectCodes = [...new Set([...pairs.values()].map((p) => p.subjectCode))].sort();

    console.log(
      `\n${a.fullName} <${a.email}> pw=${a.password} · ${teacher.code} · ${section.gradeLevel} ${section.name} (${section.adviserCode}) · approve ${approvedAt.toLocaleTimeString()} → code ${codeLinkAt.toLocaleTimeString()} → claim ${claimAt.toLocaleTimeString()} → ${a.students.length} roster ${enlistAt.toLocaleTimeString()}`,
    );
    console.log(`   subjects: ${subjectCodes.join(", ")}`);
    if (DRY) continue;

    // 1. Account + admin approval.
    const existing =
      (await prisma.user.findUnique({ where: { email: a.email } })) ??
      (teacher.userId ? await prisma.user.findUnique({ where: { id: teacher.userId } }) : null) ??
      (await prisma.user.findFirst({ where: { fullName: a.fullName, role: "adviser" } }));
    const passwordHash = await argon2.hash(a.password, { type: argon2.argon2id });
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: {
            email: a.email,
            fullName: a.fullName,
            role: "adviser",
            passwordHash,
            status: "active",
            approvedBy: admin.id,
            approvedAt,
            createdAt: approvedAt,
          },
          select: { id: true },
        })
      : await prisma.user.create({
          data: {
            email: a.email,
            passwordHash,
            fullName: a.fullName,
            role: "adviser",
            status: "active",
            approvedBy: admin.id,
            approvedAt,
            createdAt: approvedAt,
          },
          select: { id: true },
        });

    let employeeId = a.employeeId;
    const empHolder = await prisma.staffProfile.findUnique({ where: { employeeId }, select: { userId: true } });
    if (empHolder && empHolder.userId !== user.id) {
      employeeId = `${a.employeeId}-${user.id.slice(0, 4).toUpperCase()}`;
    }
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      update: {
        department: a.department,
        isAdviser: true,
        handledGradeLevels: [a.grade],
        shareStudentData: true,
        shareUpdatedAt: claimAt,
      },
      create: {
        userId: user.id,
        employeeId,
        department: a.department,
        isAdviser: true,
        handledGradeLevels: [a.grade],
        shareStudentData: true,
        shareUpdatedAt: claimAt,
      },
    });

    const priorApproval = await prisma.auditLog.findFirst({
      where: { sourceTable: "users", sourceId: user.id, actionType: "account_approval" },
      select: { id: true },
    });
    if (priorApproval) {
      await prisma.auditLog.update({
        where: { id: priorApproval.id },
        data: { userId: admin.id, createdAt: approvedAt },
      });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          actionType: "account_approval",
          sourceTable: "users",
          sourceId: user.id,
          reason: "Administrator created an adviser account",
          newValue: { email: a.email, role: "adviser", status: "active" },
          createdAt: approvedAt,
        },
      });
    }

    // 2. Teacher code link (gradebook) — 2 minutes after approval.
    await prisma.teacherName.update({
      where: { id: teacher.id },
      data: { userId: user.id, attendanceVerifiedAt: codeLinkAt },
    });
    for (const term of terms) {
      await prisma.teacherTermGrant.upsert({
        where: { userId_termId: { userId: user.id, termId: term.id } },
        update: { via: "adviser", teacherNameId: teacher.id, attendanceVerifiedAt: codeLinkAt },
        create: {
          userId: user.id,
          termId: term.id,
          via: "adviser",
          teacherNameId: teacher.id,
          attendanceVerifiedAt: codeLinkAt,
          createdAt: codeLinkAt,
        },
      });
    }
    const codeLinkReason = `Teacher linked login to teacher list entry ${a.fullName} (${teacher.code})`;
    const codeAudit = await prisma.auditLog.findFirst({
      where: { sourceTable: "teacher_names", sourceId: teacher.id, reason: codeLinkReason },
      select: { id: true },
    });
    if (codeAudit) {
      await prisma.auditLog.update({
        where: { id: codeAudit.id },
        data: { userId: user.id, createdAt: codeLinkAt },
      });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actionType: "update",
          sourceTable: "teacher_names",
          sourceId: teacher.id,
          reason: codeLinkReason,
          newValue: { teacherNameId: teacher.id, userId: user.id, code: teacher.code },
          createdAt: codeLinkAt,
        },
      });
    }

    // 3. Claim section + subject assignments — 3 minutes after approval.
    await prisma.section.update({
      where: { id: section.id },
      data: { adviserId: user.id, adviserLabel: a.fullName },
    });
    for (const p of pairs.values()) {
      await prisma.teacherSubjectAssignment.upsert({
        where: {
          teacherId_subjectId_sectionId_termId: {
            teacherId: user.id,
            subjectId: p.subjectId,
            sectionId: p.sectionId,
            termId: p.termId,
          },
        },
        update: {},
        create: {
          teacherId: user.id,
          subjectId: p.subjectId,
          sectionId: p.sectionId,
          termId: p.termId,
        },
      });
    }
    const claimReason = `Teacher claimed advisory section ${section.name} (${section.adviserCode}) and linked subject codes ${subjectCodes.join(", ")}`;
    const claimAudit = await prisma.auditLog.findFirst({
      where: {
        sourceTable: "sections",
        sourceId: section.id,
        reason: { startsWith: "Teacher claimed advisory section " },
      },
      select: { id: true },
    });
    if (claimAudit) {
      await prisma.auditLog.update({
        where: { id: claimAudit.id },
        data: { userId: user.id, reason: claimReason, createdAt: claimAt },
      });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actionType: "update",
          sourceTable: "sections",
          sourceId: section.id,
          reason: claimReason,
          newValue: {
            sectionId: section.id,
            sectionCode: section.adviserCode,
            adviserId: user.id,
            adviserName: a.fullName,
            teacherCode: teacher.code,
            subjectCodes,
          },
          createdAt: claimAt,
        },
      });
    }

    // 4. Enlist 7–8 roster-only learners — 5 minutes after approval.
    for (let j = 0; j < a.students.length; j += 1) {
      const fullName = a.students[j]!;
      const seq = 202600000 + (4 + i) * 100 + j + 1;
      const lrn = lrnCode(a.grade, seq);
      const linkCode = `LNK-${seq.toString(36).toUpperCase().slice(-5)}`;
      const existingRoster = await prisma.studentRoster.findUnique({
        where: { lrn_schoolYearId: { lrn, schoolYearId: year.id } },
        select: { id: true },
      });
      let rosterId: string;
      if (existingRoster) {
        await prisma.studentRoster.update({
          where: { id: existingRoster.id },
          data: {
            fullName,
            gradeLevel: a.grade,
            sectionId: section.id,
            enlistedTermId: enlistTerm?.id ?? null,
            learnerType: "regular",
            createdAt: enlistAt,
            linkCode,
            linkCodeIssuedAt: enlistAt,
            linkCodeRevokedAt: null,
          },
        });
        rosterId = existingRoster.id;
      } else {
        const created = await prisma.studentRoster.create({
          data: {
            lrn,
            fullName,
            gradeLevel: a.grade,
            sectionId: section.id,
            schoolYearId: year.id,
            learnerType: "regular",
            enlistedTermId: enlistTerm?.id ?? null,
            createdAt: enlistAt,
            linkCode,
            linkCodeIssuedAt: enlistAt,
          },
        });
        rosterId = created.id;
      }

      const reason = `Enlisted ${fullName} (${lrn}) to ${section.name}`;
      await prisma.auditLog.deleteMany({
        where: {
          sourceTable: "student_roster",
          sourceId: rosterId,
          actionType: "create",
          reason: { startsWith: "Enlisted ", not: reason },
        },
      });
      const rosterAudit = await prisma.auditLog.findFirst({
        where: { sourceTable: "student_roster", sourceId: rosterId, actionType: "create", reason },
        select: { id: true },
      });
      if (rosterAudit) {
        await prisma.auditLog.update({
          where: { id: rosterAudit.id },
          data: { userId: user.id, createdAt: enlistAt },
        });
      } else {
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            actionType: "create",
            sourceTable: "student_roster",
            sourceId: rosterId,
            reason,
            newValue: {
              studentName: fullName,
              lrn,
              sectionId: section.id,
              sectionName: section.name,
              sectionCode: section.adviserCode,
            },
            createdAt: enlistAt,
          },
        });
      }
    }
  }

  if (DRY) console.log("\nDRY RUN — nothing written. Re-run with --apply.");
  else console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
