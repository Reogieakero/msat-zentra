import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { buildUniqueNames, LAST, MI, FEMALE_FIRST, MALE_FIRST } from "./data/filipino-names.js";

/**
 * Seed 10–15 roster-only learners (StudentRoster rows, NO login accounts and
 * no StudentProfile) into every section of the active school year.
 *
 * Idempotent: a section that already has roster rows is skipped, so a re-run
 * only tops up sections that are still empty.
 *
 *   npx tsx prisma/seed-section-rosters.ts           # dry run
 *   npx tsx prisma/seed-section-rosters.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

// 10–15 learners per section (deterministic, varied sizes).
const TARGET_SIZES = [12, 11, 14, 13, 15, 10, 12, 14, 11, 13, 15, 10];

function gradeNum(grade: GradeLevel): number {
  return Number(grade.slice(1));
}

// Build a larger pool of unique Filipino names, then take disjoint slices so no
// two sections share a learner name.
function buildNamePool(count: number): string[] {
  const pool = buildUniqueNames(count + 50);
  if (pool.length >= count) return pool;
  const out = [...pool];
  const seen = new Set(out);
  for (const last of LAST) {
    for (const first of [...MALE_FIRST, ...FEMALE_FIRST]) {
      for (const mi of MI) {
        const name = `${first} ${mi}. ${last}`;
        if (seen.has(name)) continue;
        seen.add(name);
        out.push(name);
        if (out.length >= count) return out;
      }
    }
  }
  return out;
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });
  if (terms.length === 0) throw new Error(`School year ${year.name} has no terms.`);
  const term1Id = terms[0]!.id;

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id },
    select: {
      id: true,
      name: true,
      gradeLevel: true,
      adviser: { select: { fullName: true } },
      _count: { select: { rosterEntries: true } },
    },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  if (sections.length === 0) throw new Error("No sections found — seed sections first.");

  console.log(`Scope: ${year.name} · ${sections.length} section(s) · DRY=${DRY}`);

  const totalNeeded = sections.reduce((sum, s, i) => sum + (s._count.rosterEntries > 0 ? 0 : TARGET_SIZES[i % TARGET_SIZES.length]!), 0);
  const namePool = buildNamePool(totalNeeded + 5);
  let nameCursor = 0;

  // Avoid LRN clashes with anything already in the roster/profile tables.
  const usedLrns = new Set<string>();
  const existingRosterLrns = await prisma.studentRoster.findMany({ select: { lrn: true } });
  for (const r of existingRosterLrns) usedLrns.add(r.lrn);
  const existingProfileLrns = await prisma.studentProfile.findMany({ select: { lrn: true } });
  for (const r of existingProfileLrns) usedLrns.add(r.lrn);

  let totalCreated = 0;

  for (let si = 0; si < sections.length; si += 1) {
    const section = sections[si]!;
    if (section._count.rosterEntries > 0) {
      console.log(`  skip ${section.gradeLevel} ${section.name} — already has ${section._count.rosterEntries} roster learner(s)`);
      continue;
    }
    const size = TARGET_SIZES[si % TARGET_SIZES.length]!;
    const rows: {
      lrn: string;
      fullName: string;
      gradeLevel: GradeLevel;
      sectionId: string;
      schoolYearId: string;
      learnerType: "regular";
      riskCount: number;
      riskLevel: "Low";
      academicFlag: boolean;
      attendanceFlag: boolean;
      behavioralFlag: boolean;
      enlistedTermId: string;
    }[] = [];

    const gnum = gradeNum(section.gradeLevel);
    for (let i = 0; i < size; i += 1) {
      // Deterministic 12-digit DepEd-style LRN: 1 + grade (2) + 9-digit sequence.
      let seq = 202600000 + si * 100 + i + 1;
      let lrn = `1${String(gnum).padStart(2, "0")}${String(seq).padStart(9, "0")}`;
      while (usedLrns.has(lrn)) {
        seq += 1;
        lrn = `1${String(gnum).padStart(2, "0")}${String(seq).padStart(9, "0")}`;
      }
      usedLrns.add(lrn);
      const fullName = namePool[nameCursor++] ?? `Learner ${lrn.slice(-4)}`;
      rows.push({
        lrn,
        fullName,
        gradeLevel: section.gradeLevel,
        sectionId: section.id,
        schoolYearId: year.id,
        learnerType: "regular",
        riskCount: 0,
        riskLevel: "Low",
        academicFlag: false,
        attendanceFlag: false,
        behavioralFlag: false,
        enlistedTermId: term1Id,
      });
    }

    if (DRY) {
      console.log(`  would add ${size} roster learners to ${section.gradeLevel} ${section.name} (adviser: ${section.adviser?.fullName ?? "none"})`);
    } else {
      await prisma.studentRoster.createMany({ data: rows });
      console.log(`  added ${size} roster learners to ${section.gradeLevel} ${section.name} (adviser: ${section.adviser?.fullName ?? "none"})`);
    }
    totalCreated += size;
  }

  console.log(`Roster-only learners: ${totalCreated} ${DRY ? "would be created" : "created"} (no login accounts).`);
  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
