import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the 2026 Philippine national holidays that fall inside the active
 * school year (Proclamation No. 1006, s. 2025 + Eid proclamations) as
 * whole-day NoClassDay rows — visible on /admin/attendance/no-class-days.
 *
 * Only 2026 dates inside the school year window are seeded (no 2027
 * holidays, no weekend-only holidays, no local/regional proclamations).
 *
 *   npx tsx prisma/seed-no-class-days-2026.ts           # dry run
 *   npx tsx prisma/seed-no-class-days-2026.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const HOLIDAYS_2026: { date: string; reason: string }[] = [
  { date: "2026-06-12", reason: "Independence Day" },
  { date: "2026-08-21", reason: "Ninoy Aquino Day" },
  { date: "2026-08-31", reason: "National Heroes Day" },
  { date: "2026-11-02", reason: "All Souls' Day" },
  { date: "2026-11-30", reason: "Bonifacio Day" },
  { date: "2026-12-08", reason: "Feast of the Immaculate Conception" },
  { date: "2026-12-24", reason: "Christmas Eve" },
  { date: "2026-12-25", reason: "Christmas Day" },
  { date: "2026-12-30", reason: "Rizal Day" },
  { date: "2026-12-31", reason: "Last Day of the Year" },
];

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");
  const admin = await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } });
  if (!admin) throw new Error("No admin user found — seed the admin account first.");

  const startKey = year.startDate.toISOString().slice(0, 10);
  const endKey = year.endDate.toISOString().slice(0, 10);
  console.log(`Scope: ${year.name} (${startKey} → ${endKey}) · DRY=${DRY}`);

  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const h of HOLIDAYS_2026) {
    if (h.date < startKey || h.date > endKey) {
      console.log(`  skip ${h.date} (${h.reason}) — outside school year window`);
      skipped += 1;
      continue;
    }
    const date = new Date(`${h.date}T00:00:00Z`);
    const existing = await prisma.noClassDay.findUnique({ where: { date }, select: { id: true, reason: true, scope: true } });
    if (DRY) {
      if (existing) {
        if (existing.reason === h.reason && existing.scope === "whole_day") skipped += 1;
        else updated += 1;
      } else created += 1;
      continue;
    }
    if (existing) {
      if (existing.reason === h.reason && existing.scope === "whole_day") {
        skipped += 1;
        continue;
      }
      await prisma.noClassDay.update({
        where: { id: existing.id },
        data: { reason: h.reason, scope: "whole_day", schoolYearId: year.id },
      });
      updated += 1;
    } else {
      await prisma.noClassDay.create({
        data: { date, scope: "whole_day", reason: h.reason, schoolYearId: year.id, createdBy: admin.id },
      });
      created += 1;
    }
    console.log(`  ${existing ? "updated" : "created"} ${h.date} — ${h.reason}`);
  }

  console.log(`No-class days: ${created} created, ${updated} updated, ${skipped} unchanged/skipped.`);
  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
