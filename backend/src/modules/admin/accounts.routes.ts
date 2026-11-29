import { Router, type Request } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { createAccount, listAccountFormOptions } from "../../services/admin/accounts.service.js";
import { createAccountSchema } from "./accounts.schemas.js";

const router = Router();

// Only the administrator console may provision accounts; every other role is
// school-provisioned by this desk (or self-registers into the pending queue).
router.use(requireAuth, requireRole("admin"));

function ctxOf(req: Request) {
  return {
    userId: req.user!.id,
    schoolYearId: req.termScope?.schoolYearId ?? null,
  };
}

/** Sections + active school year for the create-account form pickers. */
router.get("/options", async (req, res, next) => {
  try {
    res.json(await listAccountFormOptions(ctxOf(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/", validate("body", createAccountSchema), async (req, res, next) => {
  try {
    res.status(201).json(await createAccount(ctxOf(req), req.body));
  } catch (e) {
    next(e);
  }
});

export default router;
