import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { invalidateTags } from "../../lib/cache.js";
import { validate } from "../../middleware/validate.js";
import { scopedTermRow } from "../../lib/termScope.js";
import { resolveActiveTermId } from "../../services/risk.js";
import { FILER_ROLES, OCFORM01_ROLES } from "./anecdotal.repository.js";
import {
  createSchema,
  fileFolderSchema,
  followupSchema,
  referSchema,
  updateSchema,
} from "./anecdotal.schemas.js";
import {
  addFollowup,
  createRecord,
  deleteRecord,
  exportRecord,
  exportRecordPdf,
  fileIntoFolder,
  getRecordDetail,
  getRecordsHeatmap,
  getRecordsSummary,
  getReferable,
  referRecord,
  restoreRecord,
  updateRecord,
} from "../../services/anecdotal/records.service.js";
import { listMine } from "../../services/anecdotal/folders.service.js";

const router = Router();

function ctxOf(req: { user?: { id: string; role: string }; termScope?: { termId: string } | null }) {
  return {
    userId: req.user!.id,
    role: req.user!.role,
    termId: req.termScope?.termId ?? null,
  };
}

router.post(
  "/",
  requireAuth,
  // A section adviser can still carry the `subject_teacher` role (advisory
  // sections are claimed in settings); `createRecord` checks the actual
  // `Section.adviserId` link instead of the JWT role.
  requireRole(...FILER_ROLES),
  validate("body", createSchema),
  async (req, res, next) => {
    try {
      const body = req.body as {
        studentId: string;
        sectionId: string;
        observationDatetime: string;
        descriptionOfIncident: string;
        descriptionOfLocation?: string;
        notesRecommendationsActions?: string;
        classPerformance?: string;
        attendanceSummary?: string;
        category: "behavioral" | "bullying" | "academic" | "attendance" | "health";
        confidentialityLevel: "restricted" | "confidential";
        folderId?: string;
      };
      const result = await createRecord(ctxOf(req), {
        studentId: body.studentId,
        sectionId: body.sectionId,
        observationDatetime: body.observationDatetime,
        descriptionOfIncident: body.descriptionOfIncident,
        descriptionOfLocation: body.descriptionOfLocation,
        notesRecommendationsActions: body.notesRecommendationsActions,
        classPerformance: body.classPerformance,
        attendanceSummary: body.attendanceSummary,
        category: body.category,
        confidentialityLevel: body.confidentialityLevel,
        folderId: body.folderId,
      });
      await invalidateTags(["risk", "principal", "teacher", "overview", "guidance", "guidance-anecdotal", "guidance-risk", "nurse", "nurse-risk", "alerts", "referrals", "adm"]);
      res.status(201).json(result);
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/:id/followups",
  requireAuth,
  requireRole("adviser", "guidance_counselor", "nurse", "adm_coordinator", "principal"),
  validate("body", followupSchema),
  async (req, res, next) => {
    try {
      const followup = await addFollowup(
        ctxOf(req),
        String(req.params.id),
        (req.body as { notes: string }).notes,
      );
      await invalidateTags(["risk", "principal", "teacher", "overview", "guidance", "guidance-risk", "nurse", "nurse-risk"]);
      res.status(201).json(followup);
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/:id/refer",
  requireAuth,
  requireRole("adviser", "subject_teacher"),
  validate("body", referSchema),
  async (req, res, next) => {
    try {
      const body = req.body as {
        referredToRole: "nurse" | "guidance_counselor" | "adm_coordinator" | "principal";
        reason: string;
        consultReviewer?: "nurse" | "guidance_counselor" | "lrpc";
      };
      const termId = await resolveActiveTermId(req);
      const referral = await referRecord(ctxOf(req), String(req.params.id), {
        referredToRole: body.referredToRole,
        reason: body.reason,
        consultReviewer: body.consultReviewer,
      }, termId);

      await invalidateTags(["adm", "teacher", "guidance", "overview", "referrals", "alerts", "nurse", "nurse-overview", "nurse-alerts", "nurse-referrals", "nurse-clinic", "nurse-adm", "nurse-risk"]);
      res.status(201).json(referral);
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/records",
  requireAuth,
  requireRole("principal"),
  async (req, res, next) => {
    try {
      const activeTerm = await scopedTermRow(req);
      res.json(
        await getRecordsHeatmap({
          termId: activeTerm?.id,
          schoolYearId: activeTerm?.schoolYearId ?? null,
          schoolYearName: activeTerm?.schoolYearName ?? "",
        }),
      );
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/summary",
  requireAuth,
  requireRole("principal"),
  async (req, res, next) => {
    try {
      const activeTerm = await scopedTermRow(req);
      res.json(await getRecordsSummary({ termId: activeTerm?.id }));
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/mine",
  requireAuth,
  requireRole(...FILER_ROLES),
  async (req, res, next) => {
    try {
      res.json(
        await listMine(req.user!.id, {
          termId: req.termScope?.termId ?? null,
          schoolYearId: req.termScope?.schoolYearId ?? null,
        }),
      );
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/deleted",
  requireAuth,
  requireRole(...FILER_ROLES),
  async (req, res, next) => {
    try {
      res.json(
        await listMine(
          req.user!.id,
          {
            termId: req.termScope?.termId ?? null,
            schoolYearId: req.termScope?.schoolYearId ?? null,
          },
          { deleted: true },
        ),
      );
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/referable",
  requireAuth,
  requireRole(...FILER_ROLES),
  async (req, res, next) => {
    try {
      res.json(
        await getReferable({
          isAdviser: req.user!.role === "adviser",
          userId: req.user!.id,
          termId: req.termScope?.termId ?? null,
          overview: req.query.view === "overview",
        }),
      );
    } catch (e) {
      next(e);
    }
  }
);

router.patch(
  "/:id/folder",
  requireAuth,
  requireRole(...FILER_ROLES),
  validate("body", fileFolderSchema),
  async (req, res, next) => {
    try {
      res.json(
        await fileIntoFolder(ctxOf(req), String(req.params.id), {
          folderId: (req.body as { folderId: string | null }).folderId,
        }),
      );
    } catch (e) {
      next(e);
    }
  }
);

router.patch(
  "/:id",
  requireAuth,
  requireRole(...FILER_ROLES),
  validate("body", updateSchema),
  async (req, res, next) => {
    try {
      const result = await updateRecord(
        ctxOf(req),
        String(req.params.id),
        req.body as Parameters<typeof updateRecord>[2],
      );
      await invalidateTags(["risk", "principal", "teacher", "overview", "guidance", "guidance-anecdotal", "guidance-risk", "nurse", "nurse-risk", "alerts", "referrals", "adm"]);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

router.delete(
  "/:id",
  requireAuth,
  requireRole(...FILER_ROLES),
  async (req, res, next) => {
    try {
      const result = await deleteRecord(ctxOf(req), String(req.params.id));
      await invalidateTags(["risk", "principal", "teacher", "overview", "guidance", "guidance-anecdotal", "guidance-risk", "nurse", "nurse-risk", "alerts", "referrals", "adm"]);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/:id/restore",
  requireAuth,
  requireRole(...FILER_ROLES),
  async (req, res, next) => {
    try {
      const result = await restoreRecord(ctxOf(req), String(req.params.id));
      await invalidateTags(["risk", "principal", "teacher", "overview", "guidance", "guidance-anecdotal", "guidance-risk", "nurse", "nurse-risk", "alerts", "referrals", "adm"]);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/:id/detail",
  requireAuth,
  requireRole(...OCFORM01_ROLES),
  async (req, res, next) => {
    try {
      res.json(await getRecordDetail(ctxOf(req), String(req.params.id)));
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/:id/pdf",
  requireAuth,
  requireRole(...OCFORM01_ROLES),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await exportRecordPdf(ctxOf(req), String(req.params.id));
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.send(buffer);
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/:id/export",
  requireAuth,
  requireRole(...OCFORM01_ROLES),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await exportRecord(ctxOf(req), String(req.params.id));
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.send(buffer);
    } catch (e) {
      next(e);
    }
  }
);

export default router;
