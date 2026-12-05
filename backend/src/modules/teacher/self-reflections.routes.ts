import { Router, type Request } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { resolveActiveTermId } from "../../services/risk.js";
import { TEACHER_ROLES } from "./advisory.repository.js";
import { adviserSelfReflectionsQuerySchema } from "./advisory-self-reflections.schemas.js";
import {
  listAdviserSelfReflections,
  type ReflectionLearnerStatus,
} from "../../services/advisory/selfReflections.service.js";
import type { AdvisoryContext } from "../../services/advisory/advisory.types.js";

const router = Router();

async function ctxOf(req: Request): Promise<AdvisoryContext> {
  return {
    userId: req.user!.id,
    role: req.user!.role,
    termId: await resolveActiveTermId(req),
    schoolYearId: req.termScope?.schoolYearId ?? null,
  };
}

router.get(
  "/self-reflections",
  requireAuth,
  requireRole(...TEACHER_ROLES),
  validate("query", adviserSelfReflectionsQuerySchema),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as {
        page: number;
        pageSize: number;
        sectionId?: string;
        status?: ReflectionLearnerStatus;
      };
      res.json(await listAdviserSelfReflections(await ctxOf(req), query));
    } catch (e) {
      next(e);
    }
  },
);

export default router;
