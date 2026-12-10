import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { cache } from "../../lib/cache.js";
import { etag } from "../../lib/etag.js";
import { CACHE_TAGS, CACHE_TTLS } from "../../lib/cacheTags.js";
import { TEACHER_ROLES } from "./advisory.repository.js";
import { listTeacherScopeYears } from "../../services/teacher/scopeYears.service.js";

const router = Router();

/**
 * School years this login can actually work in, with whether it is the
 * adviser there or just teaching a load. Drives the teacher settings scope
 * card and the automatic default school year of the desk.
 */
router.get(
  "/scope-years",
  requireAuth,
  requireRole(...TEACHER_ROLES),
  cache({ ttl: CACHE_TTLS.semiStatic, tags: [CACHE_TAGS.teacher, CACHE_TAGS.sections] }),
  etag(),
  async (req, res, next) => {
    try {
      res.json(await listTeacherScopeYears(req.user!.id));
    } catch (e) {
      next(e);
    }
  },
);

export default router;
