import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Enlists 30 realistic roster-only learners (no login account) in the G7
 * "Ilang-Ilang" section for the active school year (SY 2026-2027).
 *
 * These are attendance-list entries only: no StudentProfile/User is created
 * and no grades, assessments or finals are written, so the subject teacher's
 * gradebook stays empty.
 *
 *   npx tsx prisma/seed-ilang-ilang-30.ts            # dry run
 *   npx tsx prisma/seed-ilang-ilang-30.ts --apply    # write
 *
 * Idempotent: a learner already enlisted under the same LRN in that school
 * year is left untouched, so re-running only tops up what is missing.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");

const SECTION_NAME = "Ilang-Ilang";
const GRADE = "G7" as const;
const LRN_PREFIX = "13600126";
const TARGET = 30;

// Realistic Filipino names in "First Middle Last" form.
const NAMES = [
  "Alyssa Marie Bautista",
  "John Paul Dela Cruz",
  "Kyla Denise Mendoza",
  "Mark Anthony Reyes",
  "Nicole Anne Santos",
  "Joshua Miguel Garcia",
  "Angelica Rose Torres",
  "Christian Jay Flores",
  "Patricia Mae Ramos",
  "Daniel James Castillo",
  "Samantha Nicole Villanueva",
  "Rafael Luis Ocampo",
  "Bea Andrea Aquino",
  "Gabriel Angelo Gonzales",
  "Jasmine Faith Ferrer",
  "Kevin Lorenz Salazar",
  "Hannah Grace Mercado",
  "Paolo Vincent Aguilar",
  "Chloe Isabelle Domingo",
  "Adrian Carlo Navarro",
  "Mikaela Joy Pascual",
  "Lorenzo Miguel Rivera",
  "Danica Rose Fernandez",
  "Joaquin Antonio Lim",
  "Trisha Anne Delos Reyes",
  "Ethan Gabriel Cruz",
  "Andrea Nicole Padilla",
  "Matthew Ryan Soriano",
  "Camille Joy Velasco",
  "Nathaniel James Roxas",
];

function mintLinkCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let body = "";
  for (let i = 0; i < 5; i += 1) body += chars[Math.floor(Math.random() * chars.length)];
  return `LNK-${body}`;
}

async function uniqueLinkCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const code = mintLinkCode();
    const clash = await prisma.studentRoster.findUnique({
      where: { linkCode: code },
      select: { id: true },
    });
    if (!clash) return code;
  }
  throw new Error("Could not mint a unique learner link code");
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({
      where: { isActive: true },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true },
    })) ??
    (await prisma.schoolYear.findFirst({
      where: { name: { contains: "2026-2027" } },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true },
    }));
  if (!year) throw new Error("No school year found — seed the calendar first.");

  const section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, gradeLevel: GRADE, schoolYearId: year.id },
    select: { id: true, name: true, adviserId: true },
  });
  if (!section) {
    throw new Error(
      `Section ${SECTION_NAME} (${GRADE}) not found in ${year.name}. Run npm run prisma:seed:sections-per-grade -- --apply first.`,
    );
  }

  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });
  const firstTermId = terms[0]?.id ?? null;

  const existing = await prisma.studentRoster.findMany({
    where: { schoolYearId: year.id },
    select: { lrn: true, sectionId: true, fullName: true },
  });
  const byLrn = new Map(existing.map((r) => [r.lrn, r]));
  const sectionCount = existing.filter((r) => r.sectionId === section.id).length;

  console.log(
    `Scope: ${year.name} · ${section.name} (${GRADE}) · adviser ${section.adviserId ?? "unset"} · ` +
      `existing roster ${sectionCount} · target ${TARGET} · ${APPLY ? "APPLY" : "DRY RUN"}`,
  );

  let created = 0;
  let skipped = 0;
  for (let i = 0; i < TARGET; i += 1) {
    const lrn = `${LRN_PREFIX}${String(i + 1).padStart(4, "0")}`;
    const fullName = NAMES[i]!;
    const found = byLrn.get(lrn);
    if (found) {
      skipped += 1;
      console.log(`  = ${lrn} ${fullName} (already enlisted${found.sectionId === section.id ? "" : " in another section, left as-is"})`);
      continue;
    }
    if (!APPLY) {
      created += 1;
      console.log(`  + ${lrn} ${fullName}`);
      continue;
    }
    await prisma.studentRoster.create({
      data: {
        lrn,
        fullName,
        gradeLevel: GRADE,
        sectionId: section.id,
        schoolYearId: year.id,
        enlistedTermId: firstTermId,
        learnerType: "regular",
        linkCode: await uniqueLinkCode(),
        linkCodeIssuedAt: new Date(),
      },
    });
    created += 1;
    console.log(`  + ${lrn} ${fullName}`);
  }

  console.log(
    `${APPLY ? "Done" : "Dry run"}: ${created} new, ${skipped} already present, ` +
      `${sectionCount + created} learner(s) in ${section.name}. No accounts or grades were written.`,
  );
  if (!APPLY) console.log("Re-run with --apply to write.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
