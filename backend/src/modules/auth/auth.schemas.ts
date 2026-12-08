import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";

/**
 * Philippine mobile number: 09XXXXXXXXX (11 digits) or +639XXXXXXXXX.
 * Spaces/hyphens are stripped before matching so users can type
 * "0917-123-4567" or "+63 917 123 4567".
 */
export const PH_MOBILE_PATTERN = /^(?:\+63|0)9\d{9}$/;

const contactNumberField = z
  .string()
  .trim()
  .max(30)
  .optional()
  .refine((value) => !value || PH_MOBILE_PATTERN.test(value.replace(/[\s-]/g, "")), {
    message: "Enter a valid Philippine mobile number (09XXXXXXXXX or +639XXXXXXXXX).",
  });

/** Name extension (Jr., Sr., II, III, …). */
const suffixField = z.string().trim().max(10).optional();

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(1),
  suffix: suffixField,
  role: z.enum(["student", "parent", "subject_teacher", "adviser"]),
  contactNumber: contactNumberField,
  lrn: z.string().optional(),
  employeeId: z.string().trim().max(40).optional(),
  department: z.string().trim().max(80).optional(),
});

/**
 * Teacher self sign-up in three requests: prove the email with a code, then
 * submit the personal details. The account is only created by the last step, so
 * nothing half-built reaches the administrator's approval queue.
 */
export const teacherSignupStartSchema = z.object({
  email: z.string().email(),
});

export const teacherSignupVerifySchema = z.object({
  email: z.string().email(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from the email."),
});

export const teacherSignupCompleteSchema = z.object({
  proofToken: z.string().min(1),
  password: z.string().min(8),
  fullName: z.string().trim().min(1).max(120),
  suffix: suffixField,
  contactNumber: contactNumberField,
  employeeId: z.string().trim().max(40).optional(),
  department: z.string().trim().max(80).optional(),
});

/** Forgot password: the code proves the email before a new password is set. */
export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const passwordResetVerifySchema = z.object({
  email: z.string().email(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from the email."),
});

export const passwordResetSchema = z.object({
  proofToken: z.string().min(1),
  password: z.string().min(8),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  // Optional: the unified /login form has no portal picker, so the account's
  // own role decides which desk it enters. The per-portal pages still send it.
  role: z.enum(["student", "staff", "parent", "admin"]).optional(),
  // "Remember me": persist the refresh cookie across browser restarts. Omitting
  // it keeps the pre-existing behaviour (persistent).
  remember: z.boolean().optional().default(true),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

/**
 * Mobile student sign-up, step 1: account identity only. The LRN is collected
 * in a second request (students sign up as `student`, never staff/parent) so
 * the account is only announced to the administrator once its details are in.
 */
export const mobileRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().trim().min(1).max(120),
  suffix: suffixField,
  contactNumber: contactNumberField,
});

/** Mobile student sign-up, step 2: the details step, proven by the signup token. */
export const mobileCompleteSignupSchema = z.object({
  signupToken: z.string().min(1),
  lrn: z.string().trim().min(1).max(20),
  contactNumber: contactNumberField,
});

/** Mobile sign-in. Same rule as the unified web /login: role decides itself. */
export const mobileLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  role: z.enum(["student", "staff", "parent"]).optional(),
});

export const mobileRefreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const mobileLogoutSchema = z.object({
  refreshToken: z.string().optional(),
});

export const approveSchema = z.object({ userId: z.string().min(1) });

export const rejectSchema = z.object({ reason: z.string().min(1) });

/** Google flows: the browser posts the Supabase access token it obtained. */
export const googleExchangeSchema = z.object({
  supabaseAccessToken: z.string().min(1),
  // Omitted by the unified /login page: sign-in then accepts whichever role the
  // verified email owns. Sign-up still needs a portal (it decides the new role).
  role: z.enum(["student", "parent", "staff"]).optional(),
  // Sign-in never creates accounts; only an explicit sign-up does.
  intent: z.enum(["login", "signup"]).optional().default("login"),
});

export const googleCompleteSchema = z.object({
  supabaseAccessToken: z.string().min(1),
  lrn: z.string().trim().min(1).max(20),
  contactNumber: z.string().trim().max(30).optional(),
});

/** Second half of a Google teacher sign-up (personal details). */
export const googleCompleteStaffSchema = z.object({
  supabaseAccessToken: z.string().min(1),
  fullName: z.string().trim().min(1).max(120),
  suffix: suffixField,
  contactNumber: contactNumberField,
  employeeId: z.string().trim().max(40).optional(),
  department: z.string().trim().max(80).optional(),
});

/** Pending-accounts list validation: page/pageSize capped at 15. */
export const pendingAccountsQuerySchema = paginationQuerySchema().extend({
  role: z.string().trim().max(40).optional(),
});
