import { Router } from "express";
import lifecycleRoutes from "./lifecycle.routes.js";
import recordsRoutes from "./records.routes.js";
import submissionsRoutes from "./submissions.routes.js";

const router = Router();

router.use(recordsRoutes);
router.use(lifecycleRoutes);
router.use(submissionsRoutes);

export default router;
