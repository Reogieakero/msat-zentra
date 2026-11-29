import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { invalidateTags } from "../../lib/cache.js";
import { deskForRole } from "../../lib/roles.js";
import { TEACHER_ROLES } from "../teacher/advisory.repository.js";
import {
  approveSubmission,
  getSubmission,
  listSubmissions,
  rejectSubmission,
  submissionPreview,
  submitSf10Version,
} from "../../services/sf10/submissions.service.js";

const router = Router();

function ctxOf(req: { user?: { id: string; role: string } }) {
  return { userId: req.user!.id, role: req.user!.role };
}

const SF10_TAGS = [
  "teacher",
  "adviser-access",
  "registrar",
  "registrar-sf10",
  "registrar-overview",
  "record-keeper",
  "record-keeper-sf10",
  "overview",
  "principal",
];

const submitSchema = z.object({
  sectionId: z.string().trim().min(1).max(64),
  lrn: z.string().trim().min(1).max(32),
  recordId: z.string().trim().min(1).max(64),
  versionNumber: z.number().int().min(1),
});

const rejectSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

/** Adviser → banded registry desk: send one auto-fill version for review. */
router.post(
  "/submissions",
  requireAuth,
  requireRole(...TEACHER_ROLES),
  validate("body", submitSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof submitSchema>;
      const result = await submitSf10Version(ctxOf(req), {
        ...body,
        termNumber: req.termScope?.termNumber ?? null,
      });
      await invalidateTags(SF10_TAGS);
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  },
);

/** Registry review queue / vault: submissions for the caller's own desk. */
router.get(
  "/submissions",
  requireAuth,
  requireRole("principal", "registrar", "record_keeper"),
  async (req, res, next) => {
    try {
      const desk = req.user!.role === "principal" ? null : deskForRole(req.user!.role);
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 15, 1), 100);
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const status =
        req.query.status === "pending" ||
        req.query.status === "approved" ||
        req.query.status === "rejected"
          ? req.query.status
          : null;
      res.json(await listSubmissions({ desk, status, page, pageSize, q }));
    } catch (e) {
      next(e);
    }
  },
);

/** One submission — the vault's full-page preview reads it by id. */
router.get(
  "/submissions/:id",
  requireAuth,
  requireRole("principal", "registrar", "record_keeper"),
  async (req, res, next) => {
    try {
      res.json(await getSubmission(ctxOf(req), String(req.params.id)));
    } catch (e) {
      next(e);
    }
  },
);

/** Inline preview of the sent render (XLSX is served as a PDF so it opens, not downloads). */
router.get(
  "/submissions/:id/render",
  requireAuth,
  requireRole("principal", "registrar", "record_keeper"),
  async (req, res, next) => {
    try {
      const result = await submissionPreview(ctxOf(req), String(req.params.id));
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Content-Disposition", `inline; filename="${result.fileName}"`);
      res.setHeader("Cache-Control", "private, max-age=60");
      res.send(result.buffer);
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/submissions/:id/approve",
  requireAuth,
  requireRole("registrar", "record_keeper", "principal"),
  async (req, res, next) => {
    try {
      const result = await approveSubmission(ctxOf(req), String(req.params.id));
      await invalidateTags(SF10_TAGS);
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/submissions/:id/reject",
  requireAuth,
  requireRole("registrar", "record_keeper", "principal"),
  validate("body", rejectSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof rejectSchema>;
      const result = await rejectSubmission(ctxOf(req), String(req.params.id), body.note ?? null);
      await invalidateTags(SF10_TAGS);
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

export default router;
