import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed ONE active ScheduleConfig preset ("Default") for the active school year
 * — the configuration shown on /admin/academics/schedule/configure.
 *
 *   npx tsx prisma/seed-schedule-config.ts           # dry run
 *   npx tsx prisma/seed-schedule-config.ts --apply   # write
 *
 * Idempotent: if the school year already has an active preset, nothing is
 * written. Also writes one matching audit-log entry (sourceTable
 * `schedule_configs`) stamped December 10, 2026 at 09:24 local time.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const CONFIG = {
  name: "Default",
  isActive: true,
  startTime: "07:30",
  periodMins: 60,
  lunchAfter: 4,
  lunchMins: 90,
  recessAmOn: false,
  recessAmAfter: 2,
  recessAmMins: 15,
  recessPmOn: false,
  recessPmAfter: 6,
  recessPmMins: 15,
};

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  console.log(`Scope: ${year.name} (${year.id.slice(0, 8)}) · DRY=${DRY}`);

  const active = await prisma.scheduleConfig.findFirst({
    where: { schoolYearId: year.id, isActive: true },
    select: { id: true, name: true },
  });
  if (active) {
    console.log(`Active preset already exists: ${active.name} (${active.id.slice(0, 8)}) — nothing written.`);
    return;
  }

  if (DRY) {
    console.log(`Would create active preset "${CONFIG.name}" (${CONFIG.startTime} · ${CONFIG.periodMins}-min periods · lunch after period ${CONFIG.lunchAfter}).`);
    console.log("DRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  // Ensure no other preset stays active.
  await prisma.scheduleConfig.updateMany({ where: { schoolYearId: year.id, isActive: true }, data: { isActive: false } });
  const row = await prisma.scheduleConfig.upsert({
    where: { schoolYearId_name: { schoolYearId: year.id, name: CONFIG.name } },
    update: CONFIG,
    create: { schoolYearId: year.id, ...CONFIG },
  });
  console.log(`Created active preset "${row.name}" (${row.id}): ${row.startTime} · ${row.periodMins}-min periods · lunch after period ${row.lunchAfter} (${row.lunchMins} min).`);

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  const existingLog = await prisma.auditLog.findFirst({
    where: { sourceTable: "schedule_configs", sourceId: row.id },
    select: { id: true },
  });
  if (existingLog) {
    console.log("Audit log entry already exists — nothing written.");
    return;
  }
  const loggedAt = new Date(2026, 11, 10, 9, 24, 0); // Dec 10, 2026 · 09:24 local
  const log = await prisma.auditLog.create({
    data: {
      userId: admin.id,
      actionType: "create",
      sourceTable: "schedule_configs",
      sourceId: row.id,
      reason: `Administrator added the school-day configuration "${row.name}"`,
      newValue: {
        name: row.name,
        isActive: row.isActive,
        startTime: row.startTime,
        periodMins: row.periodMins,
        lunchAfter: row.lunchAfter,
        lunchMins: row.lunchMins,
      },
      createdAt: loggedAt,
    },
  });
  console.log(`Logged audit entry ${log.id} at ${log.createdAt.toLocaleString()} (actor ${admin.email}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
