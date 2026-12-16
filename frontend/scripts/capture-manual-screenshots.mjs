/**
 * Captures the screenshots used by the Zentra user manual (docs/manual).
 *
 * Usage (from frontend/, with the backend on :4000 and the app on :3000):
 *   node scripts/capture-manual-screenshots.mjs
 *
 * Output: docs/assets/manual/<desk>/<slug>.jpg
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.MANUAL_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve(process.cwd(), "..", "docs", "assets", "manual");

const LOGIN = {
  admin: {
    path: "/login/admin",
    email: "admin@zentra.test",
    password: "Admin2025!",
    portalRole: "admin",
  },
  adviser: { path: "/login", email: "akeroshii@gmail.com", password: "Skadoosh#30" },
  student: {
    path: "/login",
    email: "136001260001@ilang-ilang-adm.zentra.test",
    password: "Zentra2025!",
  },
  staff: { path: "/login", email: "principal@zentra.test", password: "Zentra2025!" },
};

const DESKS = [
  {
    desk: "public",
    account: null,
    pages: [
      ["landing", "/"],
      ["login", "/login"],
      ["login-admin", "/login/admin"],
      ["register", "/register"],
      ["forgot-password", "/login/reset"],
    ],
  },
  {
    desk: "student",
    account: "student",
    pages: [["modules", "/student/modules"]],
  },
  {
    desk: "teacher",
    account: "adviser",
    pages: [
      ["overview", "/teacher/overview"],
      ["classes", "/teacher/classes"],
      ["grading", "/teacher/grading"],
      ["lock-grades", "/teacher/lock-grades"],
      ["attendance", "/teacher/attendance"],
      ["overview-students", "/teacher/overview/students"],
      ["overview-reports", "/teacher/overview/reports"],
      ["advisory-list", "/teacher/advisory/list"],
      ["advisory-attendance", "/teacher/advisory/attendance"],
      ["advisory-academics", "/teacher/advisory/academics"],
      ["anecdotal", "/teacher/anecdotal"],
      ["anecdotal-folders", "/teacher/anecdotal/folders"],
      ["referrals", "/teacher/advisory/referrals"],
      ["interventions", "/teacher/advisory/interventions"],
      ["adm-cases", "/teacher/advisory/adm-cases"],
      ["modules", "/teacher/advisory/modules"],
      ["sf10-access", "/teacher/advisory/sf10-access"],
      ["v-room", "/teacher/v-room"],
      ["chat", "/teacher/chat"],
      ["settings", "/teacher/settings"],
    ],
  },
  {
    desk: "guidance",
    account: "guidance",
    pages: [
      ["overview", "/guidance/overview"],
      ["alerts", "/guidance/alerts"],
      ["schedule", "/guidance/schedule"],
      ["interventions", "/guidance/interventions"],
      ["interventions-insights", "/guidance/interventions/insights"],
      ["referrals-adm", "/guidance/referrals/adm"],
      ["referrals-counseling", "/guidance/referrals/counseling"],
      ["anecdotal", "/guidance/anecdotal"],
      ["session-documents", "/guidance/session-documents"],
      ["risk-heatmap", "/guidance/risk/heatmap"],
      ["risk-records", "/guidance/risk/behavioral"],
      ["reports", "/guidance/reports"],
      ["settings", "/guidance/settings"],
    ],
  },
  {
    desk: "nurse",
    account: "nurse",
    pages: [
      ["overview", "/nurse/overview"],
      ["alerts", "/nurse/alerts"],
      ["schedule", "/nurse/schedule"],
      ["referrals-adm", "/nurse/referrals/adm"],
      ["referrals-clinic", "/nurse/referrals/clinic"],
      ["health-records", "/nurse/health-records"],
      ["reports", "/nurse/reports"],
      ["settings", "/nurse/settings"],
    ],
  },
  {
    desk: "coordinator",
    account: "coordinator",
    pages: [
      ["overview", "/coordinator/overview"],
      ["referrals", "/coordinator/referrals"],
      ["enrolled", "/coordinator/enrolled"],
      ["files", "/coordinator/files"],
      ["devices", "/coordinator/devices"],
      ["settings", "/coordinator/settings"],
    ],
  },
  {
    desk: "record-keeper",
    account: "record_keeper",
    pages: [
      ["overview", "/record-keeper/overview"],
      ["final-grades", "/record-keeper/final-grades"],
      ["adviser-access", "/record-keeper/adviser-access"],
      ["sf10", "/record-keeper/sf10"],
      ["sf10-review", "/record-keeper/sf10/review"],
      ["sf10-vault", "/record-keeper/sf10/vault"],
      ["sf10-upload", "/record-keeper/sf10/upload"],
      ["subjects", "/record-keeper/academics"],
      ["settings", "/record-keeper/settings"],
    ],
  },
  {
    desk: "registrar",
    account: "registrar",
    pages: [
      ["overview", "/registrar/overview"],
      ["final-grades", "/registrar/final-grades"],
      ["adviser-access", "/registrar/adviser-access"],
      ["sf10", "/registrar/sf10"],
      ["sf10-review", "/registrar/sf10/review"],
      ["sf10-vault", "/registrar/sf10/vault"],
      ["sf10-upload", "/registrar/sf10/upload"],
      ["subjects", "/registrar/academics"],
      ["settings", "/registrar/settings"],
    ],
  },
  {
    desk: "principal",
    account: "principal",
    pages: [
      ["overview", "/principal/overview"],
      ["academics", "/principal/academics"],
      ["assigning", "/principal/academics/assign"],
      ["timetable", "/principal/academics/schedule"],
      ["risk", "/principal/risk"],
      ["risk-students", "/principal/risk/students"],
      ["heatmap-attendance", "/principal/risk/heatmaps/attendance"],
      ["heatmap-academics", "/principal/risk/heatmaps/academics"],
      ["heatmap-records", "/principal/risk/heatmaps/records"],
      ["interventions", "/principal/risk/interventions"],
      ["adm-referrals", "/principal/adm/referrals/all"],
      ["adm-report", "/principal/adm"],
      ["honor-roll", "/principal/honor-roll"],
      ["settings", "/principal/settings"],
    ],
  },
  {
    desk: "admin",
    account: "admin",
    pages: [
      ["overview", "/admin/overview"],
      ["schedule", "/admin/academics/schedule"],
      ["timetable", "/admin/academics/schedule/timetable"],
      ["sections", "/admin/academics/schedule/sections"],
      ["subjects", "/admin/academics/schedule/subjects"],
      ["teachers", "/admin/academics/schedule/teachers"],
      ["configure", "/admin/academics/schedule/configure"],
      ["school-year", "/admin/academics/schedule/school-year"],
      ["publish", "/admin/academics/schedule/publish"],
      ["no-class-days", "/admin/attendance/no-class-days"],
      ["users", "/admin/users"],
      ["users-pending", "/admin/users/pending"],
      ["users-create", "/admin/users/create"],
      ["audit", "/admin/audit"],
      ["settings", "/admin/settings"],
    ],
  },
];

const CREDENTIALS = {
  guidance: { email: "guidance_counselor@zentra.test", password: "Zentra2025!" },
  nurse: { email: "nurse@zentra.test", password: "Zentra2025!" },
  coordinator: { email: "adm_coordinator@zentra.test", password: "Zentra2025!" },
  principal: { email: "principal@zentra.test", password: "Zentra2025!" },
  registrar: { email: "registrar@zentra.test", password: "Zentra2025!" },
  record_keeper: { email: "record_keeper@zentra.test", password: "Zentra2025!" },
};

const API = process.env.MANUAL_API_URL ?? "http://localhost:4000";

/**
 * Signs in through the API and stores the access token the app reads from
 * localStorage ("zentra.access"). The refresh cookie is set by the API on the
 * same host, so port 3000 sees it too. Driving the form itself is fragile
 * (react hydration, disabled submit states), so the token path is used instead.
 */
async function signIn(page, account) {
  const creds =
    account === "admin" || account === "adviser" || account === "student"
      ? LOGIN[account]
      : { path: "/login", ...CREDENTIALS[account] };

  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 120000 });

  let result = { ok: false, body: {} };
  for (let attempt = 0; attempt < 4; attempt += 1) {
    result = await page.evaluate(
      async ({ api, creds }) => {
        try {
          const response = await fetch(`${api}/api/auth/login`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: creds.email,
              password: creds.password,
              ...(creds.portalRole ? { role: creds.portalRole } : {}),
            }),
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) return { ok: false, body };
          localStorage.setItem("zentra.access", body.accessToken);
          return { ok: true, role: body.role };
        } catch (error) {
          return { ok: false, body: { message: String(error) } };
        }
      },
      { api: API, creds },
    );

    if (result.ok) break;
    console.log(`login retry ${attempt + 1} for ${creds.email}`);
    await page.waitForTimeout(5000);
  }

  if (!result.ok) {
    throw new Error(`login failed for ${creds.email}: ${JSON.stringify(result.body)}`);
  }

  await page.waitForTimeout(500);
}

const browser = await chromium.launch();
let captured = 0;

// Optional filter so a single desk can be re-captured without redoing the rest:
//   MANUAL_DESKS=teacher,nurse node scripts/capture-manual-screenshots.mjs
const deskFilter = (process.env.MANUAL_DESKS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const desksToCapture = deskFilter.length
  ? DESKS.filter((entry) => deskFilter.includes(entry.desk))
  : DESKS;

for (const entry of desksToCapture) {
  const dir = path.join(OUT, entry.desk);
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  if (entry.account) {
    try {
      await signIn(page, entry.account);
    } catch (error) {
      console.log(`SKIP desk ${entry.desk}: ${error.message.split("\n")[0]}`);
      await context.close();
      continue;
    }
  }

  for (const [slug, route] of entry.pages) {
    try {
      let overlay = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await page.goto(BASE + route, { waitUntil: "domcontentloaded", timeout: 120000 });
        await page.waitForLoadState("networkidle").catch(() => {});
        // Most desks mark their loading state with aria-busy; wait for it to
        // clear so the screenshot shows data, not shimmer placeholders.
        await page
          .locator('[aria-busy="true"]')
          .first()
          .waitFor({ state: "detached", timeout: 20000 })
          .catch(() => {});
        // Skeleton placeholders are the clearest "still loading" signal.
        await page
          .locator('[data-slot="skeleton"]')
          .first()
          .waitFor({ state: "detached", timeout: 25000 })
          .catch(() => {});
        await page.waitForTimeout(5000);
        overlay = (await page.locator('[role="alertdialog"]').count()) > 0;
        if (!overlay) break;
        // A transient failed request (dev recompile, dropped connection) opens
        // the status overlay; give it a moment and load the page again.
        console.log(`retry ${entry.desk}/${slug} (status overlay)`);
        await page.waitForTimeout(4000);
      }
      if (overlay) {
        console.log(`WARN ${entry.desk}/${slug}: screenshot may include the status overlay`);
      }
      await page.screenshot({
        path: path.join(dir, `${slug}.jpg`),
        type: "jpeg",
        quality: 82,
      });
      captured += 1;
      console.log(`ok   ${entry.desk}/${slug}`);
      await page.waitForTimeout(700);
    } catch (error) {
      console.log(`FAIL ${entry.desk}/${slug}: ${error.message.split("\n")[0]}`);
    }
  }

  await context.close();
}

await browser.close();
console.log(`\nCaptured ${captured} screenshots into ${OUT}`);
