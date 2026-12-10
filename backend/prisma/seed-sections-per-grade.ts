import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed exactly TWO sections per grade level (G7–G12, 12 total) for the active
 * school year. Sections only — no teachers, timetables or learners.
 *
 *   npx tsx prisma/seed-sections-per-grade.ts           # dry run
 *   npx tsx prisma/seed-sections-per-grade.ts --apply   # write
 *
 * Idempotent: an existing section with the same (name, grade, school year) is
 * skipped, so a re-run only tops up what is missing.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];

// Two realistic DepEd-style section names per grade.
const SECTIONS: Record<GradeLevel, string[]> = {
  G7: ["Sampaguita", "Ilang-Ilang"],
  G8: ["Narra", "Molave"],
  G9: ["Acacia", "Kamagong"],
  G10: ["Mabini", "Bonifacio"],
  G11: ["Rizal", "Del Pilar"],
  G12: ["Luna", "Aguinaldo"],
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

  console.log(`Scope: ${year.name} (${year.id.slice(0, 8)}) · DRY=${DRY}`);

  let created = 0;
  let skipped = 0;
  for (const grade of GRADES) {
    for (const name of SECTIONS[grade]) {
      const existing = await prisma.section.findFirst({
        where: { name, gradeLevel: grade, schoolYearId: year.id },
        select: { id: true },
      });
      if (existing) {
        skipped += 1;
        continue;
      }
      if (DRY) {
        created += 1;
        continue;
      }
      await prisma.section.create({
        data: { name, gradeLevel: grade, schoolYearId: year.id, adviserId: null, adviserCode: await mintAdviserCode() },
      });
      created += 1;
    }
  }

  console.log(`Sections: ${created + skipped} total (${created} new, ${skipped} existing).`);
  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
