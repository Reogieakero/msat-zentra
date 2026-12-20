import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutNotification } from "../../lib/notify.js";
import { invalidateTags } from "../../lib/cache.js";
import { mascotForUnique, sectionTakenMascots } from "../mascot.js";
import { decryptContact } from "../../lib/contact-crypto.js";
import { linkProfileToRoster } from "../learnerLink.js";
import type { GradeLevel, Role } from "../../generated/prisma/client.js";
import type { AuthContext } from "./auth.types.js";

const APPROVAL_TAGS = [
  "registrar",
  "registrar-accounts",
  "registrar-overview",
  "record-keeper",
  "academics",
  "overview",
  "principal",
  "teacher",
];

export async function approveAccount(ctx: AuthContext, targetUserId: string) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new AppError(404, "USER_NOT_FOUND", "User not found");
  if (target.status === "active") throw new AppError(409, "ALREADY_ACTIVE", "User already active");

  let provisionRoster: { gradeLevel: GradeLevel; sectionId: string } | null = null;
  if (target.role === "student" && target.lrn) {

    const lrnTaken = await prisma.studentProfile.findUnique({
      where: { lrn: target.lrn },
      select: { userId: true },
    });
    if (lrnTaken && lrnTaken.userId !== target.id) {
      throw new AppError(
        409,
        "LRN_ALREADY_PROVISIONED",
        "This LRN already has a learner record created by another desk. Ask an administrator to merge the accounts before approving.",
      );
    }
    const existingProfile = await prisma.studentProfile.findUnique({
      where: { userId: target.id },
      select: { userId: true },
    });
    if (!existingProfile) {
      const roster = await prisma.studentRoster.findFirst({
        where: { lrn: target.lrn },
        orderBy: { schoolYearId: "desc" },
        select: { gradeLevel: true, sectionId: true },
      });
      if (roster) provisionRoster = roster;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: target.id },
      data: { status: "active", approvedBy: ctx.userId, approvedAt: new Date() },
    });
    if (provisionRoster && target.lrn) {
      const taken = await sectionTakenMascots(prisma, provisionRoster.sectionId);
      const mascot =
        target.fullName && target.lrn
          ? mascotForUnique(target.fullName, target.lrn, taken)
          : undefined;
      await tx.studentProfile.create({
        data: {
          userId: target.id,
          lrn: target.lrn,
          mascot,
          gradeLevel: provisionRoster.gradeLevel,
          sectionId: provisionRoster.sectionId,
        },
      });
      // Same five-table carryover used by roster linking (one implementation).
      await linkProfileToRoster(tx, target.id, target.lrn, provisionRoster);
    }
    if (target.role === "parent") {
      // Guardians approved from the pending queue may predate the profile row
      // created at sign-up; the parent ↔ learner link table's FK needs it.
      await tx.parentProfile.createMany({
        data: [{ userId: target.id }],
        skipDuplicates: true,
      });
    }
    if (target.role === "subject_teacher" || target.role === "adviser") {
      // Approved teacher desks always share learner data with other roles.
      await tx.staffProfile.upsert({
        where: { userId: target.id },
        update: { shareStudentData: true, shareUpdatedAt: new Date() },
        create: {
          userId: target.id,
          employeeId: `T-${target.id.slice(0, 8)}`,
          isAdviser: target.role === "adviser",
          shareStudentData: true,
          shareUpdatedAt: new Date(),
        },
      });
    }
    return u;
  });

  await writeAudit({
    userId: ctx.userId, actionType: "account_approval",
    sourceTable: "users", sourceId: updated.id, reason: "Account activation",
  });

  await invalidateTags(APPROVAL_TAGS);
  await fanoutNotification({
    userId: updated.id, sourceTable: "users", action: "approve",
    message: "Your account has been approved.",
  });

  void (async () => {
    try {
      const profile = target.lrn
        ? await prisma.studentProfile.findUnique({
            where: { lrn: target.lrn },
            select: { gradeLevel: true },
          })
        : null;
      const grade = profile?.gradeLevel ?? "unknown grade";
      await fanoutNotification({
        userId: ctx.userId, sourceTable: "users", action: "approve_self",
        message: `You approved ${target.fullName} (LRN ${target.lrn ?? "—"}) — ${grade}.`,
        sourceId: updated.id,
      });
    } catch {

    }
  })();
  return { id: updated.id, status: updated.status };
}

export async function rejectAccount(ctx: AuthContext, targetUserId: string, reason: string) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new AppError(404, "USER_NOT_FOUND", "User not found");
  if (target.status !== "pending")
    throw new AppError(409, "NOT_PENDING", "Only pending accounts can be rejected");

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: { status: "suspended", approvedBy: ctx.userId, approvedAt: new Date() },
  });
  await writeAudit({
    userId: ctx.userId,
    actionType: "account_approval",
    sourceTable: "users",
    sourceId: updated.id,
    reason,
    oldValue: { status: "pending" },
    newValue: { status: "suspended" },
  });
  await fanoutNotification({
    userId: updated.id,
    sourceTable: "users",
    action: "reject",
    message: "Your account request was not approved.",
  });

  await invalidateTags(APPROVAL_TAGS);
  void (async () => {
    try {
      await fanoutNotification({
        userId: ctx.userId, sourceTable: "users", action: "reject_self",
        message: `You rejected ${target.fullName} (LRN ${target.lrn ?? "—"}).`,
        sourceId: updated.id,
      });
    } catch {

    }
  })();
  return { id: updated.id, status: updated.status };
}

export interface PendingQuery {
  band: GradeLevel[];
  roleFilter: string;
  q: string;
  page?: number;
  pageSize?: number;
  hasPaging: boolean;
}

export async function listPending(query: PendingQuery) {
  const { band, roleFilter, q, page, pageSize, hasPaging } = query;

  // Self-registered teachers (`role=staff`) are not banded: both desks review
  // the same queue and either may activate the account.
  const STAFF_SELF_ROLES: Role[] = ["subject_teacher", "adviser"];
  const roleWhere =
    roleFilter === "staff" ? { in: STAFF_SELF_ROLES } : (roleFilter as Role);

  const [profiled, bare, rosterSections] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { gradeLevel: { in: band }, user: { status: "pending", role: roleWhere } },
      select: {
        userId: true,
        lrn: true,
        gradeLevel: true,
        birthdate: true,
        address: true,
        photoUrl: true,
        section: { select: { name: true } },
        user: {
          select: { id: true, fullName: true, email: true, contactNumber: true, status: true, createdAt: true },
        },
      },
      orderBy: { user: { createdAt: "asc" } },
    }),
    prisma.user.findMany({
      where: {
        status: "pending",
        role: roleWhere,
        studentProfile: null,
      },
      select: { id: true, role: true, fullName: true, email: true, contactNumber: true, lrn: true, status: true, createdAt: true,
        staffProfile: { select: { employeeId: true, department: true } } },
      orderBy: { createdAt: "asc" },
    }),

    prisma.studentRoster.findMany({
      where: { gradeLevel: { in: band } },
      select: { lrn: true, section: { select: { name: true } } },
    }),
  ]);

  const rosterSectionByLrn = new Map<string, string>();
  for (const r of rosterSections) rosterSectionByLrn.set(r.lrn, r.section?.name ?? "—");

  const students = profiled.map((s) => ({
    id: s.user.id,
    role: "student",
    lrn: s.lrn,
    employeeId: null as string | null,
    department: null as string | null,
    name: s.user.fullName,
    gradeLevel: s.gradeLevel as GradeLevel | string,
    section: rosterSectionByLrn.get(s.lrn) ?? s.section?.name ?? "—",
    email: s.user.email,
    contactNumber: decryptContact(s.user.contactNumber) ?? "—",
    birthdate: s.birthdate ? s.birthdate.toISOString().slice(0, 10) : "—",
    address: s.address ?? "—",
    imageUrl: s.photoUrl ?? null,
    status: s.user.status,
    requestedAt: s.user.createdAt.toISOString(),
  }));

  const bareLrns = [...new Set(bare.map((u) => u.lrn).filter((l): l is string => !!l))];
  const bareRosters =
    bareLrns.length > 0
      ? await prisma.studentRoster.findMany({
          where: { lrn: { in: bareLrns } },
          select: {
            lrn: true,
            gradeLevel: true,
            schoolYearId: true,
            section: { select: { name: true } },
          },
        })
      : [];
  const latestBareRoster = new Map<string, (typeof bareRosters)[number]>();
  for (const r of bareRosters) {
    const prev = latestBareRoster.get(r.lrn);
    if (!prev || r.schoolYearId > prev.schoolYearId) latestBareRoster.set(r.lrn, r);
  }

  for (const u of bare) {
    let gradeLevel: string = "—";
    let section = "—";
    if (u.lrn) {
      const roster = latestBareRoster.get(u.lrn);
      if (roster) {
        if (!band.includes(roster.gradeLevel)) continue;
        gradeLevel = roster.gradeLevel;
        section = roster.section?.name ?? "—";
      }
    }
    students.push({
      id: u.id,
      role: u.role,
      lrn: u.lrn ?? "—",
      employeeId: u.staffProfile?.employeeId ?? null,
      department: u.staffProfile?.department ?? null,
      name: u.fullName,
      gradeLevel,
      section,
      email: u.email,
      contactNumber: decryptContact(u.contactNumber) ?? "—",
      birthdate: "—",
      address: "—",
      imageUrl: null,
      status: u.status,
      requestedAt: u.createdAt.toISOString(),
    });
  }

  const unfilteredTotal = students.length;
  const matched = q
    ? students.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.lrn.toLowerCase().includes(q) ||
          s.section.toLowerCase().includes(q) ||
          (s.email ?? "").toLowerCase().includes(q),
      )
    : students;
  if (!hasPaging) {
    return { students };
  }
  const safePage = Math.max(1, page !== undefined && Number.isFinite(page) ? Math.floor(page) : 1);
  const safeSize = Math.min(Math.max(1, pageSize !== undefined && Number.isFinite(pageSize) ? Math.floor(pageSize) : 15), 15);
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const clamped = Math.min(safePage, totalPages);
  return {
    students: matched.slice((clamped - 1) * safeSize, clamped * safeSize),
    total,
    unfilteredTotal,
    page: clamped,
    pageSize: safeSize,
  };
}
