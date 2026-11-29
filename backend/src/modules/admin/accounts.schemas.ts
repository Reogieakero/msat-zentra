import { z } from "zod";

/**
 * Roles the administrator may create from `/admin/users/create`.
 *
 * Administrator accounts are deliberately excluded: they are provisioned by
 * the seed/provisioning scripts, never from the console — an admin-created
 * admin would bypass the "administrator accounts are protected" rule the
 * directory already enforces.
 */
export const CREATE_ACCOUNT_ROLES = [
  "subject_teacher",
  "adviser",
  "nurse",
  "adm_coordinator",
  "guidance_counselor",
  "record_keeper",
  "registrar",
  "principal",
  "student",
  "parent",
] as const;

export type CreateAccountRole = (typeof CREATE_ACCOUNT_ROLES)[number];

const gradeLevelEnum = z.enum(["G7", "G8", "G9", "G10", "G11", "G12"]);

/** Philippine mobile number: 09XXXXXXXXX (11 digits) or +639XXXXXXXXX. */
const PH_MOBILE_PATTERN = /^(?:\+63|0)9\d{9}$/;

const contactNumberField = z
  .string()
  .trim()
  .max(30)
  .optional()
  .refine((value) => !value || PH_MOBILE_PATTERN.test(value.replace(/[\s-]/g, "")), {
    message: "Enter a valid Philippine mobile number (09XXXXXXXXX or +639XXXXXXXXX).",
  });

const suffixField = z.string().trim().max(10).optional();

export const createAccountSchema = z
  .object({
    role: z.enum(CREATE_ACCOUNT_ROLES),
    email: z.string().trim().email(),
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(2).max(120),
    suffix: suffixField,
    contactNumber: contactNumberField,

    // Staff / teacher accounts.
    employeeId: z.string().trim().max(40).optional(),
    department: z.string().trim().max(80).optional(),
    isAdviser: z.boolean().optional(),
    handledGradeLevels: z.array(gradeLevelEnum).max(6).optional(),

    // Student accounts.
    lrn: z.string().trim().min(1).max(20).optional(),
    gradeLevel: gradeLevelEnum.optional(),
    sectionId: z.string().trim().max(64).optional(),
    birthdate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date")
      .optional(),
    gender: z.string().trim().max(30).optional(),
    address: z.string().trim().max(300).optional(),

    // Parent accounts.
    occupation: z.string().trim().max(100).optional(),
    childLrns: z.array(z.string().trim().min(1).max(20)).max(10).optional(),
  })
  .superRefine((value, ctx) => {
    const isStudent = value.role === "student";
    if (isStudent) {
      if (!value.lrn) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lrn"], message: "LRN is required for a student account." });
      }
      if (!value.gradeLevel) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["gradeLevel"],
          message: "Grade level is required for a student account.",
        });
      }
    }
  });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
