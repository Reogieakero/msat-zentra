import { z } from "zod";

/** Same http/https rule as the module-answer links. */
const reflectionUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (value) => /^https?:\/\//i.test(value),
    "Link must start with http:// or https://",
  );

export const selfReflectionQuerySchema = z.object({
  /** Browse a historical term; defaults to the active one server-side. */
  termId: z.string().trim().min(1).optional(),
});

/** Learner pastes a link to their reflection (Google Docs, Drive, etc.). */
export const selfReflectionLinkSchema = z.object({
  submissionUrl: reflectionUrlSchema,
  remarks: z.string().trim().max(1000).nullable().optional(),
});

/** Multipart attachment: an uploaded file/photo or proof of a hand-in. */
export const selfReflectionUploadSchema = z.object({
  kind: z.enum(["file", "physical"]).optional(),
  remarks: z.string().trim().max(1000).optional(),
});

/** The learner handed a written reflection to the adviser in person. */
export const selfReflectionPhysicalSchema = z.object({
  remarks: z.string().trim().max(1000).nullable().optional(),
});
