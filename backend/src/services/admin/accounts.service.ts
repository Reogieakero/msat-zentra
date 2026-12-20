import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { invalidateTags } from "../../lib/cache.js";
import { fanoutNotification } from "../../lib/notify.js";
import { encryptContact } from "../../lib/contact-crypto.js";
import { GRADE_BAND_7_10 } from "../../lib/roles.js";
import { withNameSuffix } from "../auth/name.js";
import { mascotForUnique, sectionTakenMascots } from "../mascot.js";
import type { GradeLevel, Role } from "../../generated/prisma/client.js";
import type { CreateAccountInput } from "../../modules/admin/accounts.schemas.js";

export interface AdminAccountContext {
  userId: string;
  schoolYearId: string | null;
}

const STAFF_CREATE_ROLES: Role[] = [
  "subject_teacher",
  "adviser",
  "nurse",
  "adm_coordinator",
  "guidance_counselor",
  "record_keeper",
  "registrar",
  "principal",
];

function isStaffRole(role: string): boolean {
  return (STAFF_CREATE_ROLES as string[]).includes(role);
}

/** Default grade band a registry desk works, shown as `handledGradeLevels`. */
function defaultHandledGrades(role: string): GradeLevel[] {
  if (role === "record_keeper") return [...GRADE_BAND_7_10];
  if (role === "registrar") return ["G11", "G12"];
  return [];
}

/**
 * Sections a new student can be filed into: the administrator steers the term,
 * so this is the school year currently selected in the console (falling back to
 * the active year). Inactive years are never offered.
 */
export async function listAccountFormOptions(ctx: AdminAccountContext) {
  const yearId =
    ctx.schoolYearId ??
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, select: { id: true } }))?.id ??
    null;
  const sections = yearId
    ? await prisma.section.findMany({
        where: { schoolYearId: yearId },
        select: { id: true, name: true, gradeLevel: true },
        orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
      })
    : [];
  return { schoolYearId: yearId, sections };
}

/**
 * Administrator-created account. Unlike self sign-up there is no pending
 * queue: the administrator is the approver, so the row lands `active`.
 * Role-specific profile rows are written in the same transaction so a failure
 * can never leave a user without its profile.
 */
export async function createAccount(ctx: AdminAccountContext, input: CreateAccountInput) {
  const email = input.email.trim();
  const fullName = withNameSuffix(input.fullName, input.suffix);
  const isStaff = isStaffRole(input.role);

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError(409, "EMAIL_EXISTS", "An account already uses this email address.");

  let employeeId = input.employeeId?.trim() ?? "";
  if (isStaff) {
    if (!input.employeeId?.trim()) {
      // StaffProfile.employeeId is required + unique; mint a placeholder the
      // administrator can change later rather than blocking account creation.
      employeeId = `EMP-${randomUUID().slice(0, 8).toUpperCase()}`;
    } else {
      const taken = await prisma.staffProfile.findUnique({
        where: { employeeId: input.employeeId.trim() },
        select: { userId: true },
      });
      if (taken) {
        throw new AppError(409, "EMPLOYEE_ID_TAKEN", "That employee ID is already used by another staff account.");
      }
      employeeId = input.employeeId.trim();
    }
  }

  let section: { id: string; gradeLevel: GradeLevel } | null = null;
  if (input.role === "student") {
    const lrnTaken = await prisma.studentProfile.findUnique({ where: { lrn: input.lrn }, select: { userId: true } });
    const rosterTaken = await prisma.studentRoster.findFirst({
      where: { lrn: input.lrn },
      select: { id: true },
    });
    if (lrnTaken || rosterTaken) {
      throw new AppError(409, "LRN_EXISTS", "That LRN already has a learner account or roster entry.");
    }
    if (input.sectionId) {
      const found = await prisma.section.findUnique({
        where: { id: input.sectionId },
        select: { id: true, gradeLevel: true, schoolYearId: true },
      });
      if (!found) throw new AppError(400, "SECTION_NOT_FOUND", "That section does not exist.");
      if (ctx.schoolYearId && found.schoolYearId !== ctx.schoolYearId) {
        throw new AppError(400, "SECTION_OUT_OF_YEAR", "That section does not belong to the selected school year.");
      }
      if (found.gradeLevel !== input.gradeLevel) {
        throw new AppError(400, "SECTION_GRADE_MISMATCH", "Pick a section that matches the student's grade level.");
      }
      section = { id: found.id, gradeLevel: found.gradeLevel };
    }
  }

  let childProfiles: { userId: string; fullName: string }[] = [];
  if (input.role === "parent" && input.childLrns?.length) {
    const lrns = [...new Set(input.childLrns.map((l) => l.trim()).filter(Boolean))];
    const rows = await prisma.studentProfile.findMany({
      where: { lrn: { in: lrns } },
      select: { userId: true, lrn: true, user: { select: { fullName: true } } },
    });
    const foundLrns = new Set(rows.map((r) => r.lrn));
    const missing = lrns.filter((l) => !foundLrns.has(l));
    if (missing.length > 0) {
      throw new AppError(400, "CHILD_NOT_FOUND", `No student account found for LRN ${missing.join(", ")}.`);
    }
    childProfiles = rows.map((r) => ({ userId: r.userId, fullName: r.user.fullName }));
  }

  const passwordHash = await argon2.hash(input.password);
  const gradeLevel = input.gradeLevel as GradeLevel | undefined;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        role: input.role as Role,
        contactNumber: encryptContact(input.contactNumber),
        lrn: input.role === "student" ? input.lrn!.trim() : null,
        status: "active",
        approvedBy: ctx.userId,
        approvedAt: new Date(),
      },
    });

    if (isStaff) {
      const isAdviserAccount = input.isAdviser ?? input.role === "adviser";
      await tx.staffProfile.create({
        data: {
          userId: user.id,
          employeeId: employeeId,
          department: input.department?.trim() || null,
          isAdviser: isAdviserAccount,
          // Every teacher desk shares learner data with the other allowed
          // roles by default (adviser, subject teacher, guidance, nurse, …).
          shareStudentData: true,
          shareUpdatedAt: new Date(),
          handledGradeLevels:
            input.handledGradeLevels && input.handledGradeLevels.length > 0
              ? (input.handledGradeLevels as GradeLevel[])
              : defaultHandledGrades(input.role),
        },
      });
    }

    if (input.role === "student") {
      const taken = section ? await sectionTakenMascots(tx, section.id) : new Set<string>();
      await tx.studentProfile.create({
        data: {
          userId: user.id,
          lrn: input.lrn!.trim(),
          gradeLevel: gradeLevel!,
          sectionId: section?.id ?? null,
          mascot: mascotForUnique(fullName, input.lrn!.trim(), taken),
          birthdate: input.birthdate ? new Date(`${input.birthdate}T00:00:00.000Z`) : null,
          gender: input.gender?.trim() || null,
          address: input.address?.trim() || null,
        },
      });
    }

    if (input.role === "parent") {
      await tx.parentProfile.create({
        data: {
          userId: user.id,
          address: input.address?.trim() || null,
          occupation: input.occupation?.trim() || null,
        },
      });
      for (const child of childProfiles) {
        await tx.parentStudentLink.create({
          data: {
            parentId: user.id,
            studentId: child.userId,
            relationship: "Guardian",
            approvedBy: ctx.userId,
          },
        });
      }
    }

    return user;
  });

  await writeAudit({
    userId: ctx.userId,
    actionType: "account_approval",
    sourceTable: "users",
    sourceId: created.id,
    reason: `Administrator created a ${input.role} account`,
    newValue: { email, role: input.role, status: "active" },
  });

  await invalidateTags([
    "registrar",
    "registrar-accounts",
    "registrar-overview",
    "record-keeper",
    "academics",
    "overview",
    "principal",
    "teacher",
    "directory",
  ]);

  void fanoutNotification({
    userId: created.id,
    sourceTable: "users",
    action: "approve",
    message: "Your Zentra account was created by the school administrator.",
  });

  return {
    id: created.id,
    email: created.email,
    role: created.role,
    fullName: created.fullName,
    status: created.status,
  };
}
