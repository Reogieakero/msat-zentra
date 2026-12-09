import { randomInt } from "node:crypto";
import argon2 from "argon2";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { sendVerificationCodeEmail, type VerificationEmailPurpose } from "../../lib/mailer.js";
import {
  sendSignInOtp,
  supabaseEmailEnabled,
  verifySignInOtp,
} from "../../lib/supabaseAuthEmail.js";
import {
  signEmailProofToken,
  verifyEmailProofToken,
  type EmailProofPurpose,
} from "../../lib/jwt.js";

/**
 * Email verification codes for self-service flows.
 *
 * Two purposes share the table:
 *  - `teacher_signup` proves the address before the account row exists, so an
 *    abandoned sign-up never reaches the administrator's approval queue.
 *  - `password_reset` proves the address before a forgotten password is
 *    replaced.
 *
 * Two transports exist (see `AUTH_EMAIL_PROVIDER`):
 *  - "supabase": Supabase Auth mails and validates the 6-digit code through the
 *    project's custom SMTP, so this API never opens an SMTP socket (Render's
 *    free plan blocks 25/465/587). The table still tracks the send windows and
 *    attempt counts, but the code itself lives in Supabase, not here.
 *  - "smtp": the backend generates a hashed code and mails it via Gmail with
 *    nodemailer (`lib/mailer.ts`); locally the code is logged instead.
 *
 * Either way the proof token minted after a correct code is scoped to its
 * purpose, so a sign-up proof can never reset a password (or vice versa).
 */
export const TEACHER_SIGNUP_PURPOSE = "teacher_signup" as const;
export const PASSWORD_RESET_PURPOSE = "password_reset" as const;
export const CODE_TTL_MINUTES = 10;

// Stored in `EmailVerification.codeHash` on the Supabase transport: nothing is
// hashed locally, but the column is required and the row is what enforces the
// per-address cooldown and hourly send cap.
const SUPABASE_ROW_MARKER = "supabase-otp";

const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_WINDOW = 5;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

type VerificationPurpose = typeof TEACHER_SIGNUP_PURPOSE | typeof PASSWORD_RESET_PURPOSE;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function findUserByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
}

async function startVerification(
  rawEmail: string,
  purpose: VerificationPurpose,
  options: { mustNotExist: boolean },
) {
  const email = normalizeEmail(rawEmail);
  const existing = await findUserByEmail(email);

  if (options.mustNotExist && existing) {
    throw new AppError(
      409,
      "EMAIL_EXISTS",
      "That email already has a Zentra account. Sign in instead, or use another address.",
    );
  }
  // Password reset must not reveal whether an address has an account: answer as
  // if the mail went out and send nothing.
  if (!options.mustNotExist && !existing) {
    return { email, expiresInMinutes: CODE_TTL_MINUTES };
  }

  // Cheap hygiene: verification rows are worthless after their window.
  await prisma.emailVerification.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });

  const sends = await prisma.emailVerification.count({
    where: {
      email,
      purpose,
      createdAt: { gt: new Date(Date.now() - SEND_WINDOW_MS) },
    },
  });
  if (sends >= MAX_SENDS_PER_WINDOW) {
    throw new AppError(
      429,
      "TOO_MANY_CODES",
      "Too many verification emails were requested for this address. Try again in an hour.",
    );
  }

  const newest = await prisma.emailVerification.findFirst({
    where: { email, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (newest && Date.now() - newest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new AppError(
      429,
      "CODE_JUST_SENT",
      "A code was just sent. Check your inbox (and spam folder) before requesting another.",
    );
  }

  const useSupabase = supabaseEmailEnabled();

  if (!useSupabase) {
    const code = generateCode();
    const codeHash = await argon2.hash(code);
    const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000);

    // Invalidate any earlier live code so only the newest one works.
    await prisma.emailVerification.updateMany({
      where: { email, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const row = await prisma.emailVerification.create({
      data: { email, purpose, codeHash, expiresAt },
    });

    try {
      await sendVerificationCodeEmail({
        to: email,
        code,
        expiresInMinutes: CODE_TTL_MINUTES,
        purpose: purpose as VerificationEmailPurpose,
      });
    } catch (err) {
      // No code left the building, so the row must not linger as "sent".
      await prisma.emailVerification.delete({ where: { id: row.id } }).catch(() => undefined);
      throw err;
    }

    return { email, expiresInMinutes: CODE_TTL_MINUTES };
  }

  // Supabase owns the code. Send first, then record the send window: a failed
  // send must not start the cooldown or count against the hourly cap.
  await sendSignInOtp(email);

  await prisma.emailVerification.updateMany({
    where: { email, purpose, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  await prisma.emailVerification.create({
    data: {
      email,
      purpose,
      codeHash: SUPABASE_ROW_MARKER,
      expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000),
    },
  });

  return { email, expiresInMinutes: CODE_TTL_MINUTES };
}

async function verifyVerification(
  rawEmail: string,
  code: string,
  purpose: VerificationPurpose,
) {
  const email = normalizeEmail(rawEmail);

  const row = await prisma.emailVerification.findFirst({
    where: { email, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!row) {
    throw new AppError(
      400,
      "CODE_NOT_FOUND",
      "No active code for this email. Request a new one.",
    );
  }
  if (row.expiresAt.getTime() < Date.now()) {
    throw new AppError(400, "CODE_EXPIRED", "That code has expired. Request a new one.");
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    throw new AppError(
      429,
      "CODE_ATTEMPTS_EXCEEDED",
      "Too many incorrect attempts. Request a new code.",
    );
  }

  const ok = supabaseEmailEnabled()
    ? await (async () => {
        const result = await verifySignInOtp(email, code.trim());
        if (result === "ok") return true;
        if (result === "expired") {
          throw new AppError(400, "CODE_EXPIRED", "That code has expired. Request a new one.");
        }
        return false;
      })()
    : await argon2.verify(row.codeHash, code.trim()).catch(() => false);
  if (!ok) {
    const attempts = row.attempts + 1;
    await prisma.emailVerification.update({ where: { id: row.id }, data: { attempts } });
    const left = MAX_ATTEMPTS - attempts;
    throw new AppError(
      400,
      "INVALID_CODE",
      left > 0
        ? `That code is not correct. ${left} ${left === 1 ? "try" : "tries"} left.`
        : "That code is not correct. Request a new code.",
    );
  }

  await prisma.emailVerification.update({
    where: { id: row.id },
    data: { consumedAt: new Date() },
  });

  return { email, proofToken: signEmailProofToken(email, purpose) };
}

export function startTeacherSignup(rawEmail: string) {
  return startVerification(rawEmail, TEACHER_SIGNUP_PURPOSE, { mustNotExist: true });
}

export function verifyTeacherSignup(rawEmail: string, code: string) {
  return verifyVerification(rawEmail, code, TEACHER_SIGNUP_PURPOSE);
}

export function startPasswordReset(rawEmail: string) {
  return startVerification(rawEmail, PASSWORD_RESET_PURPOSE, { mustNotExist: false });
}

export function verifyPasswordResetCode(rawEmail: string, code: string) {
  return verifyVerification(rawEmail, code, PASSWORD_RESET_PURPOSE);
}

/** Resolve the email a proof token vouches for, or 401. */
export function readEmailProofToken(token: string, purpose: EmailProofPurpose): string {
  try {
    return verifyEmailProofToken(token, purpose).email;
  } catch {
    throw new AppError(
      401,
      "INVALID_EMAIL_PROOF",
      "Your email verification expired. Start again.",
    );
  }
}
