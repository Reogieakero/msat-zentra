import express from "express";
import helmet from "helmet";
import cors from "cors";
import { pinoHttp } from "pino-http";
import { getEnv } from "./config/env.js";
import { errorHandler, notFound } from "./lib/errors.js";
import { logger } from "./lib/pino.js";
import { pushConfigured } from "./lib/push.js";
import { authLimiter } from "./middleware/rateLimit.js";
import { perfLog } from "./lib/perf.js";

import authRoutes from "./modules/auth/auth.routes.js";
import mobileAuthRoutes from "./modules/auth/mobile.routes.js";
import { attachTermScope } from "./middleware/termScope.js";
import gradesRoutes from "./modules/grades/grades.routes.js";
import attendanceRoutes from "./modules/attendance/attendance.routes.js";
import anecdotalRoutes from "./modules/anecdotal/anecdotal.routes.js";
import referralsRoutes from "./modules/referrals/referrals.routes.js";
import interventionsRoutes from "./modules/interventions/interventions.routes.js";
import admRoutes from "./modules/adm/adm.routes.js";
import sf10Routes from "./modules/sf10/sf10.routes.js";
import riskRoutes from "./modules/risk/risk.routes.js";
import notificationsRoutes from "./modules/notifications/notifications.routes.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import overviewRoutes from "./modules/overview/overview.routes.js";
import academicsRoutes from "./modules/academics/academics.routes.js";
import reportsRoutes from "./modules/reports/reports.routes.js";
import registrarRoutes from "./modules/registrar/registrar.routes.js";
import registrarAcademicsRoutes from "./modules/registrar/academics.routes.js";
import recordKeeperRoutes from "./modules/record-keeper/record-keeper.routes.js";
import recordKeeperAcademicsRoutes from "./modules/record-keeper/academics.routes.js";
import teacherRoutes from "./modules/teacher/teacher.routes.js";
import gradeFlagsRoutes from "./modules/teacher/grade-flags.routes.js";
import advisoryRoutes from "./modules/teacher/advisory.routes.js";
import gradingRoutes from "./modules/teacher/grading.routes.js";
import termContextRoutes from "./modules/teacher/term-context.routes.js";
import guidanceRoutes from "./modules/guidance/guidance.routes.js";
import nurseRoutes from "./modules/nurse/nurse.routes.js";
import principalRoutes from "./modules/principal/principal.routes.js";
import principalNavCountsRoutes from "./modules/principal/navCounts.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import adminAccountsRoutes from "./modules/admin/accounts.routes.js";
import adminScheduleRoutes from "./modules/admin/schedule.routes.js";
import sessionsRoutes from "./modules/sessions/sessions.routes.js";
import studentRoutes from "./modules/student/modules.routes.js";
import studentSelfReflectionRoutes from "./modules/student/self-reflections.routes.js";
import studentPortalRoutes from "./modules/student/portal.routes.js";
import parentPortalRoutes from "./modules/parent/portal.routes.js";
import parentLinkRoutes from "./modules/parent/link.routes.js";

export function createApp() {
  const env = getEnv();
  const app = express();
  // Presence geolocation needs the real client IP when the API sits behind a
  // reverse proxy. Only trust forwarded headers when explicitly configured (or
  // in production, where the deployment is expected to be proxied).
  if (env.TRUST_PROXY) {
    app.set(
      "trust proxy",
      /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY,
    );
  } else if (env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
  }
  app.use(helmet());
  // WEB_ORIGIN may list several browser origins (comma-separated): split hosting
  // commonly exposes more than one alias for the same deployment (a Vercel
  // project, for example, answers on both <project>-<team>.vercel.app and a
  // short <project>-<suffix>.vercel.app). Credentials (the refresh cookie) are
  // only sent when the request's Origin is echoed back exactly, so every alias
  // the desk can be opened from has to be listed.
  const allowedOrigins = [env.WEB_ORIGIN, env.MOBILE_ORIGIN]
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  if (env.NODE_ENV !== "test") {
    app.use(
      pinoHttp({
        logger,

        autoLogging: { ignore: (req) => req.url === "/health" },
      })
    );
  }

  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  // Request timing + payload-size instrumentation (no PII).
  app.use("/api", perfLog);

  // Liveness only: Render restarts the instance when its health check fails,
  // and a DB round trip here (pooler reconnect or event-loop starvation on the
  // free 0.1 CPU instance) sometimes takes >5s, sending the container into a
  // restart loop that surfaces as browser 502/CORS bursts. API routes still
  // fail on their own if the database is actually down.
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", push: pushConfigured() });
  });

  app.use("/api/auth", authLimiter, authRoutes);
  // Native app auth: same services, tokens in the body instead of cookies.
  app.use("/api/mobile/auth", authLimiter, mobileAuthRoutes);

  app.use("/api", attachTermScope);
  app.use("/api/grades", gradesRoutes);
  app.use("/api/attendance", attendanceRoutes);
  app.use("/api/anecdotal", anecdotalRoutes);
  app.use("/api/referrals", referralsRoutes);
  app.use("/api/interventions", interventionsRoutes);
  app.use("/api/adm", admRoutes);
  app.use("/api/sf10", sf10Routes);
  app.use("/api/risk", riskRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/audit", auditRoutes);
  app.use("/api/overview", overviewRoutes);
  app.use("/api/academics", academicsRoutes);
  app.use("/api/reports", reportsRoutes);
app.use("/api/registrar", registrarRoutes);
app.use("/api/registrar/academics", registrarAcademicsRoutes);
app.use("/api/record-keeper", recordKeeperRoutes);
app.use("/api/record-keeper/academics", recordKeeperAcademicsRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/teacher/grade-flags", gradeFlagsRoutes);
app.use("/api/teacher/advisory", advisoryRoutes);
app.use("/api/teacher/grading", gradingRoutes);
app.use("/api/teacher", termContextRoutes);
  app.use("/api/guidance", guidanceRoutes);
  app.use("/api/nurse", nurseRoutes);
  app.use("/api/principal", principalNavCountsRoutes);
  app.use("/api/principal", principalRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/admin/accounts", adminAccountsRoutes);
  app.use("/api/admin/schedule", adminScheduleRoutes);
  app.use("/api/my-sessions", sessionsRoutes);
  app.use("/api/student", studentRoutes);
  app.use("/api/student", studentSelfReflectionRoutes);
  app.use("/api/student", studentPortalRoutes);
  app.use("/api/parent", parentLinkRoutes);
  app.use("/api/parent", parentPortalRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
