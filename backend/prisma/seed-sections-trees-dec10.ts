import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed exactly TWO sections per grade level (G7–G12, 12 total) for the active
 * school year on /admin/academics/schedule/sections, named after Philippine
 * trees/plants, with audit entries stamped
 * December 10, 2026 · 10:03 local (seconds staggered within that minute).
 *
 *   npx tsx prisma/seed-sections-trees-dec10.ts           # dry run
 *   npx tsx prisma/seed-sections-trees-dec10.ts --apply   # write
 *
 * Idempotent by (name, gradeLevel, schoolYearId): existing sections are kept,
 * and an audit row is only added when that section has none yet.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];

// Two native Philippine tree/plant names per grade.
const SECTIONS: Record<GradeLevel, string[]> = {
  G7: ["Sampaguita", "Ilang-Ilang"],
  G8: ["Narra", "Molave"],
  G9: ["Acacia", "Kamagong"],
  G10: ["Lauan", "Dao"],
  G11: ["Banaba", "Balete"],
  G12: ["Yakal", "Tindalo"],
};

async function mintAdviserCode(): Promise<string> {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let body = "";
    for (let i = 0; i < 5; i += 1) body += chars[Math.floor(Math.random() * chars.length)];
    const code = `ADV-${body}`;
    const clash = await prisma.section.findUnique({ where: { adviserCode: code }, select: { id: true } });
    if (!clash) return code;
  }
  throw new Error("Could not mint a unique adviser code");
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  // Selected term at Dec 10, 2026 is Term 2; only used in the audit wording.
  const term = await prisma.term.findFirst({
    where: { schoolYearId: year.id, termNumber: 2 },
    select: { termNumber: true },
  });

  console.log(`Scope: ${year.name} (${year.id.slice(0, 8)}) · DRY=${DRY}`);

  let created = 0;
  let logged = 0;
  let skipped = 0;
  let n = 0;
  for (const grade of GRADES) {
    for (const name of SECTIONS[grade]) {
      const loggedAt = new Date(2026, 11, 10, 10, 3, n % 60); // Dec 10, 2026 · 10:03 local
      n += 1;
      const existing = await prisma.section.findFirst({
        where: { name, gradeLevel: grade, schoolYearId: year.id },
        select: { id: true, name: true },
      });
      if (DRY) {
        console.log(`${existing ? "Exists" : "Would create"}: ${grade} ${name} + audit at ${loggedAt.toLocaleString()}`);
        continue;
      }
      let row: { id: string; name: string };
      if (existing) {
        row = existing;
        skipped += 1;
      } else {
        row = await prisma.section.create({
          data: {
            name,
            gradeLevel: grade,
            schoolYearId: year.id,
            adviserId: null,
            adviserCode: await mintAdviserCode(),
          },
          select: { id: true, name: true },
        });
        created += 1;
      }

      const hasLog = await prisma.auditLog.findFirst({
        where: { sourceTable: "sections", sourceId: row.id },
        select: { id: true },
      });
      if (hasLog) continue;
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          actionType: "create",
          sourceTable: "sections",
          sourceId: row.id,
          reason: `Administrator created section ${row.name} for ${year.name}${term ? ` · Term ${term.termNumber}` : ""}`,
          newValue: { name, gradeLevel: grade, schoolYearId: year.id },
          createdAt: loggedAt,
        },
      });
      logged += 1;
    }
  }

  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
  else console.log(`Sections: ${created} created, ${skipped} existing · ${logged} audit rows written.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
