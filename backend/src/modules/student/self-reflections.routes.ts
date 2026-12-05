import { Router, type Request } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../lib/errors.js";
import { resolveActiveTermId } from "../../lib/term-resolve.js";
import { resolvePortalTerm } from "../../lib/portalAccess.js";
import {
  listStudentSelfReflections,
  submitStudentSelfReflectionLink,
  submitStudentSelfReflectionPhysical,
  uploadStudentSelfReflection,
  type SelfReflectionCtx,
  type SubmissionFile,
} from "../../services/student/selfReflections.service.js";
import {
  selfReflectionLinkSchema,
  selfReflectionPhysicalSchema,
  selfReflectionQuerySchema,
  selfReflectionUploadSchema,
} from "./self-reflections.schemas.js";

const router = Router();

/** Reflections are PDF/Word or a photo of a handwritten page; 10 MB. */
const reflectionUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split(".").pop()?.toLowerCase() ?? "";
    const ok =
      [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "image/jpeg",
        "image/png",
        "image/webp",
      ].includes(file.mimetype) ||
      ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"].includes(ext);
    if (ok) cb(null, true);
    else
      cb(
        new AppError(
          400,
          "INVALID_FILE",
          "Only PDF, Word, or image files are accepted",
        ),
      );
  },
});

async function ctxOf(req: Request): Promise<SelfReflectionCtx> {
  const raw = req.query.termId;
  const wanted =
    typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
  const activeTermId = await resolveActiveTermId();
  const term = await resolvePortalTerm(wanted, activeTermId);
  return {
    userId: req.user!.id,
    termId: term.id,
    schoolYearId: term.schoolYearId,
    activeTermId,
  };
}

router.get(
  "/self-reflection",
  requireAuth,
  requireRole("student"),
  validate("query", selfReflectionQuerySchema),
  async (req, res, next) => {
    try {
      res.json(await listStudentSelfReflections(await ctxOf(req)));
    } catch (e) {
      next(e);
    }
  },
);

/** Link entry — the reflection lives in Google Docs/Drive or another URL. */
router.post(
  "/self-reflection",
  requireAuth,
  requireRole("student"),
  validate("body", selfReflectionLinkSchema),
  async (req, res, next) => {
    try {
      const body = req.body as {
        submissionUrl: string;
        remarks?: string | null;
      };
      const id = await submitStudentSelfReflectionLink(await ctxOf(req), {
        submissionUrl: body.submissionUrl,
        remarks: body.remarks ?? null,
      });
      res.status(201).json({ id });
    } catch (e) {
      next(e);
    }
  },
);

/** "Handed it in person" — a written reflection given to the adviser. */
router.post(
  "/self-reflection/physical",
  requireAuth,
  requireRole("student"),
  validate("body", selfReflectionPhysicalSchema),
  async (req, res, next) => {
    try {
      const body = req.body as { remarks?: string | null };
      const id = await submitStudentSelfReflectionPhysical(await ctxOf(req), {
        remarks: body.remarks ?? null,
      });
      res.status(201).json({ id });
    } catch (e) {
      next(e);
    }
  },
);

/** Upload a PDF/Word/photo entry (kind=file) or a hand-in proof. */
router.post(
  "/self-reflection/upload",
  requireAuth,
  requireRole("student"),
  reflectionUpload.single("file"),
  async (req, res, next) => {
    try {
      const parsed = selfReflectionUploadSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid reflection",
        );
      }
      const file = (req as unknown as { file?: SubmissionFile }).file;
      const id = await uploadStudentSelfReflection(
        await ctxOf(req),
        {
          kind: parsed.data.kind ?? "file",
          remarks: parsed.data.remarks ? parsed.data.remarks.trim() : null,
        },
        file,
      );
      res.status(201).json({ id });
    } catch (e) {
      next(e);
    }
  },
);

export default router;
