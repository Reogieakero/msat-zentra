import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed TWO whole-day no-class days for the active school year on
 * /admin/attendance/no-class-days — Christmas Eve (Dec 24) and Christmas Day
 * (Dec 25), 2026 — with audit rows stamped December 10, 2026 · 10:50 local.
 *
 *   npx tsx prisma/seed-noclass-2-dec10.ts           # dry run
 *   npx tsx prisma/seed-noclass-2-dec10.ts --apply   # write
 *
 * Idempotent by date: existing rows are kept, and an audit row is only added
 * when that no-class day has none yet.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const DAYS = [
  { date: "2026-12-24", reason: "Christmas Eve", seconds: 0 },
  { date: "2026-12-25", reason: "Christmas Day", seconds: 30 },
];

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  console.log(`Scope: ${year.name} · DRY=${DRY}`);

  for (const d of DAYS) {
    const loggedAt = new Date(2026, 11, 10, 10, 50, d.seconds); // Dec 10, 2026 · 10:50 local
    const date = new Date(`${d.date}T00:00:00Z`);
    const existing = await prisma.noClassDay.findUnique({ where: { date }, select: { id: true, reason: true, scope: true } });

    if (DRY) {
      console.log(
        `${existing ? "Exists" : "Would create"}: ${d.date} whole_day — ${d.reason} + audit at ${loggedAt.toLocaleString()}`,
      );
      continue;
    }

    let row: { id: string };
    if (existing) {
      row = existing;
      console.log(`Exists: ${d.date} — ${existing.reason}`);
    } else {
      row = await prisma.noClassDay.create({
        data: {
          date,
          scope: "whole_day",
          reason: d.reason,
          schoolYearId: year.id,
          createdBy: admin.id,
          createdAt: loggedAt,
          updatedAt: loggedAt,
        },
        select: { id: true },
      });
      console.log(`Created: ${d.date} whole_day — ${d.reason}`);
    }

    const hasLog = await prisma.auditLog.findFirst({
      where: { sourceTable: "NoClassDay", sourceId: row.id },
      select: { id: true },
    });
    if (hasLog) {
      console.log("  audit already present — skipped");
      continue;
    }
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        actionType: "no_class_day_create",
        sourceTable: "NoClassDay",
        sourceId: row.id,
        reason: `No class on ${d.date} (whole_day): ${d.reason}`,
        newValue: { date: d.date, scope: "whole_day", reason: d.reason },
        createdAt: loggedAt,
      },
    });
    console.log(`  logged audit at ${loggedAt.toLocaleString()}`);
  }

  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
