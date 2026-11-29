import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { cache } from "../../lib/cache.js";
import { etag } from "../../lib/etag.js";
import { CACHE_TAGS, CACHE_TTLS } from "../../lib/cacheTags.js";
import { scopedYearId } from "../../lib/termScope.js";
import { resolveActiveTermId } from "../../services/risk.js";
import { getPrincipalNavQueues } from "../../services/principal/navCounts.service.js";

const router = Router();

/**
 * Principal sidebar badge queues. Kept separate from every page payload so the
 * rail can poll a tiny `{id, v}` map instead of the full dashboards — the dot
 * means "new or updated since you last opened that page".
 */
router.get(
  "/nav-counts",
  requireAuth,
  requireRole("principal"),
  cache({
    tags: [
      CACHE_TAGS.principal,
      CACHE_TAGS.overview,
      CACHE_TAGS.adm,
      CACHE_TAGS.referrals,
      CACHE_TAGS.interventions,
      CACHE_TAGS.grades,
      CACHE_TAGS.attendance,
      CACHE_TAGS.anecdotal,
      CACHE_TAGS.risk,
      CACHE_TAGS.sections,
      CACHE_TAGS.academics,
      CACHE_TAGS.notifications,
    ],
    // Must not outlive one poll: a cached row would leave the dot dark for a
    // whole interval after the data already changed. The realtime channel sets
    // `x-zentra-fresh`, which bypasses the read in the same tick as the write.
    ttl: CACHE_TTLS.counts,
  }),
  etag(),
  async (req, res, next) => {
    try {
      res.json(
        await getPrincipalNavQueues({
          userId: req.user!.id,
          termId: await resolveActiveTermId(req),
          schoolYearId: await scopedYearId(req),
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);

export default router;
