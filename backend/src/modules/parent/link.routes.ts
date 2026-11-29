import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  cancelLearnerLink,
  listParentLinkRequests,
  requestLearnerLink,
} from "../../services/parent/link.service.js";
import { linkRequestSchema } from "./link.schemas.js";

const router = Router();

/**
 * Guardian learner-link requests.
 *
 * A parent files an LRN-based request here; it stays invisible to portal reads
 * (`ParentStudentLink.approvedBy = null`) until the administrator approves it
 * from the Pending approvals desk (`/api/admin/link-requests/:id/approve`).
 * Approval fanouts a notification so the parent workspace can refetch.
 */
router.use(requireAuth, requireRole("parent"));

router.get("/link-requests", async (req, res, next) => {
  try {
    res.json({ requests: await listParentLinkRequests(req.user!.id) });
  } catch (e) {
    next(e);
  }
});

router.post("/link-requests", validate("body", linkRequestSchema), async (req, res, next) => {
  try {
    const body = req.body as { lrn: string; relationship: string };
    res.status(201).json({ request: await requestLearnerLink(req.user!.id, body) });
  } catch (e) {
    next(e);
  }
});

router.delete("/link-requests/:id", async (req, res, next) => {
  try {
    await cancelLearnerLink(req.user!.id, String(req.params.id));
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

export default router;
