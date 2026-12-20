import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { signAccess, signRefresh, verifyRefresh } from "../../lib/jwt.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutToRole } from "../../lib/notify.js";
import { encryptContact } from "../../lib/contact-crypto.js";
import { withNameSuffix } from "./name.js";
import { recordLogin } from "../presence.service.js";
import {
  KNOWN_ROLES,
  gradeBandForRole,
  roleKindToRoles,
} from "../../modules/auth/auth.repository.js";

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  suffix?: string;
  role: "student" | "parent" | "subject_teacher" | "adviser";
  contactNumber?: string;
  lrn?: string;
  employeeId?: string;
  department?: string;
  /**
   * Skip the admin "awaiting approval" fan-out on creation. Mobile student
   * sign-up is two steps, so the account is only announced once its LRN is
   * attached (otherwise the desk gets a "grade unknown" row first).
   */
  deferNotify?: boolean;
}

export async function register(input: RegisterInput) {
  const { email, password, fullName, suffix, role, contactNumber, lrn } = input;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError(409, "EMAIL_EXISTS", "Email already registered");

  const isTeacher = role === "subject_teacher" || role === "adviser";
  const requestedEmployeeId = isTeacher ? input.employeeId?.trim() || null : null;
  if (requestedEmployeeId) {
    const taken = await prisma.staffProfile.findUnique({
      where: { employeeId: requestedEmployeeId },
      select: { userId: true },
    });
    if (taken) {
      throw new AppError(
        409,
        "EMPLOYEE_ID_TAKEN",
        "That employee ID is already registered. Leave it blank and the administrator will assign one.",
      );
    }
  }

  const passwordHash = await argon2.hash(password);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName: withNameSuffix(fullName, suffix),
      role,
      contactNumber: encryptContact(contactNumber),
      lrn: role === "student" ? lrn ?? null : null,
      status: "pending",
      // Teachers get a staff profile at sign-up so the approving desk can see
      // their employee ID and department alongside the account request.
      ...(isTeacher
        ? {
            staffProfile: {
              create: {
                employeeId: requestedEmployeeId ?? `T-${randomUUID().slice(0, 8)}`,
                department: input.department?.trim() || null,
                // Teachers share their learner data with other allowed desks
                // (guidance, nurse, coordinators, principal) as soon as the
                // account is approved.
                shareStudentData: true,
                shareUpdatedAt: new Date(),
              },
            },
          }
        : {}),
      // Guardians need their profile row: the parent ↔ learner link table's FK
      // points at it, so a link request would fail without it.
      ...(role === "parent" ? { parentProfile: { create: {} } } : {}),
    },
  });

  if (!input.deferNotify) void notifyPendingSignup(user);
  return { id: user.id, email: user.email, role: user.role, status: user.status };
}

/**
 * Finish a mobile student sign-up by attaching the LRN (and optional contact
 * number) to the pending account the first step created. The caller proves
 * ownership with a signup token, so no password is re-sent.
 */
export async function completeStudentSignup(
  userId: string,
  input: { lrn: string; contactNumber?: string },
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(401, "INVALID_SIGNUP_TOKEN", "This sign-up is no longer valid. Start again.");
  }
  if (user.status !== "pending" || user.role !== "student") {
    throw new AppError(409, "SIGNUP_NOT_PENDING", "This account is not awaiting student details.");
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      lrn: input.lrn.trim(),
      contactNumber: encryptContact(input.contactNumber) ?? user.contactNumber,
    },
  });

  await writeAudit({
    userId: updated.id,
    actionType: "update",
    sourceTable: "users",
    sourceId: updated.id,
    reason: "Mobile student sign-up details completed",
  });

  void notifyPendingSignup(updated);
  return { status: "pending" as const, id: updated.id, email: updated.email };
}

/**
 * Tell the right desk(s) about a student sign-up awaiting approval. Shared by
 * the password register form and the Google sign-up flow so both route the
 * same way (grade resolved from the roster, both desks when unknown).
 */
export async function notifyPendingSignup(user: {
  id: string;
  fullName: string;
  email: string;
  role?: string;
  lrn?: string | null;
}) {
  try {
    const lrn = user.lrn ?? null;
    let gradeLevel: string | null = null;
    if (lrn) {
      const roster = await prisma.studentRoster.findFirst({
        where: { lrn },
        select: { gradeLevel: true },
        orderBy: { schoolYearId: "desc" },
      });
      gradeLevel = roster?.gradeLevel ?? null;
    }
    // Every sign-up is reviewed by the administrator now — the registry desks
    // no longer own account approval.
    const message =
      user.role === "subject_teacher" || user.role === "adviser"
        ? `New teacher sign-up: ${user.fullName} (${user.email}) — awaiting administrator approval.`
        : user.role === "parent"
          ? `New parent/guardian sign-up: ${user.fullName} (${user.email}) — awaiting approval.`
          : gradeLevel
            ? `New ${gradeLevel} sign-up: ${user.fullName} (LRN ${lrn ?? "—"}) — awaiting approval.`
            : `New sign-up (grade unknown): ${user.fullName} (LRN ${lrn ?? "—"}) — awaiting approval. ` +
              `Check the grade & LRN against school records first.`;
    await fanoutToRole("admin", {
      sourceTable: "users",
      action: "pending_signup",
      message,
      sourceId: user.id,
    });
  } catch {
    // Notification fan-out is best-effort; the pending row still exists.
  }
}

export interface LoginInput {
  email: string;
  password: string;
  /**
   * Portal the form belongs to. The unified /login form omits it, so the
   * account's own role decides which desk it enters (credentials are still
   * verified against that account). Administrators must use their own portal.
   */
  role?: "student" | "staff" | "parent" | "admin";
  /** Public caller IP, when known — feeds the administrator presence globe. */
  ip?: string | null;
}

export async function login(input: LoginInput) {
  const { email, password, role, ip } = input;
  // Case-insensitive so an address typed with a capital first letter still
  // reaches the account (Google already lowercases its emails; teacher sign-up
  // normalises too, but the login field is free text).
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });
  if (!user) throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials");

  // Web portals still enforce their requested role. Unified sign-in accepts
  // any known non-admin account; the administrator only enters through
  // `/login/admin`, which sends `role: "admin"`.
  const allowedRoles = role === undefined
    ? KNOWN_ROLES.filter((known) => known !== "admin")
    : roleKindToRoles[role] ?? [];
  if (!KNOWN_ROLES.includes(user.role) || !allowedRoles.includes(user.role)) {
    throw new AppError(403, "ROLE_MISMATCH", "This account cannot sign in through this portal.");
  }

  const ok = await argon2.verify(user.passwordHash, password);
  if (!ok) throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials");

  // Only reveal the account state once the password is proven, so the message
  // can't be used to probe addresses. The mobile client has dedicated copy for
  // both codes; pending learners/parents otherwise saw "wrong password".
  if (user.status !== "active") {
    if (user.status === "suspended") {
      throw new AppError(
        403,
        "ACCOUNT_SUSPENDED",
        "This account is suspended. Contact the school office for help.",
      );
    }
    throw new AppError(
      403,
      "ACCOUNT_PENDING",
      "This account is waiting for school approval.",
    );
  }

  await recordLogin(user.id, ip ?? null);
  return issueSession(user);
}

/**
 * Mint the app's own session for a user (access + refresh). Shared by password
 * login and Google sign-in so both issue identical tokens/claims.
 */
export function issueSession(user: { id: string; role: string }) {
  const band = gradeBandForRole(user.role);
  const accessToken = signAccess({ sub: user.id, role: user.role, gradeBand: band as never });
  const refreshToken = signRefresh({ sub: user.id });
  return { accessToken, refreshToken, role: user.role };
}

export async function refreshTokens(refreshToken: string, ip?: string | null) {
  let payload: { sub: string };
  try {
    payload = verifyRefresh(refreshToken);
  } catch {
    throw new AppError(401, "INVALID_REFRESH", "Invalid refresh token");
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new AppError(401, "INVALID_REFRESH", "User not found");
  // Refresh is the silent heartbeat of an open tab, so it also refreshes
  // presence — fire-and-forget so token rotation is never slowed down. It is
  // not a sign-in, so it does not count on the login-activity chart.
  void recordLogin(user.id, ip ?? null, false);
  const band = gradeBandForRole(user.role);
  const access = signAccess({ sub: user.id, role: user.role, gradeBand: band as never });
  const refresh = signRefresh({ sub: user.id });
  return { accessToken: access, refreshToken: refresh };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(401, "UNAUTHORIZED", "Account not found");
  const ok = await argon2.verify(user.passwordHash, currentPassword);
  if (!ok) throw new AppError(403, "WRONG_PASSWORD", "Current password is incorrect");
  if (currentPassword === newPassword) {
    throw new AppError(400, "SAME_PASSWORD", "New password must be different from the current one");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await argon2.hash(newPassword) },
  });
  await writeAudit({
    userId: user.id,
    actionType: "update",
    sourceTable: "users",
    sourceId: user.id,
    reason: "Account changed own password",
  });
  return { changed: true };
}
