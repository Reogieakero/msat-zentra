import "dotenv/config";
import { PrismaClient, type GradeLevel, type SubjectCategory } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the DepEd subject catalog for Grades 7–12 into the admin schedule
 * catalog (/admin/academics/schedule/subjects) and write one audit-log row per
 * subject (sourceTable `subjects`, action `create`), stamped December 10,
 * 2026 starting 09:44 local, advancing 2 minutes per grade level:
 * G7 09:44 · G8 09:46 · G9 09:48 · G10 09:50 · G11 09:52 · G12 09:54.
 *
 *   npx tsx prisma/seed-subjects-g7-12-dec10.ts           # dry run
 *   npx tsx prisma/seed-subjects-g7-12-dec10.ts --apply   # write
 *
 * Idempotent by (code, gradeLevel): existing subjects are kept; an audit row
 * is only added when that subject has none yet.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

type SeedSubject = {
  name: string;
  code: string;
  gradeLevel: GradeLevel;
  category: SubjectCategory;
};

const CORE: SubjectCategory = "CORE";
const APPLIED: SubjectCategory = "APPLIED";
const SPECIALIZED: SubjectCategory = "SPECIALIZED";

// --- Junior High School (Grades 7-10) -------------------------------------
const JHS_LEARNING_AREAS = [
  { base: "Filipino", code: "FIL" },
  { base: "English", code: "ENG" },
  { base: "Mathematics", code: "MATH" },
  { base: "Science", code: "SCI" },
  { base: "Araling Panlipunan", code: "AP" },
  { base: "Edukasyon sa Pagpapakatao", code: "ESP" },
  { base: "MAPEH", code: "MAPEH" },
  { base: "Technology and Livelihood Education", code: "TLE" },
] as const;

const JHS_GRADES: { grade: GradeLevel; n: number }[] = [
  { grade: "G7", n: 7 },
  { grade: "G8", n: 8 },
  { grade: "G9", n: 9 },
  { grade: "G10", n: 10 },
];

const JHS: SeedSubject[] = JHS_GRADES.flatMap(({ grade, n }) =>
  JHS_LEARNING_AREAS.map((s) => ({
    name: `${s.base} ${n}`,
    code: `${s.code}${n}`,
    gradeLevel: grade,
    category: CORE,
  })),
);

// --- Senior High School (Grades 11-12) ------------------------------------
const G11: SeedSubject[] = [
  { name: "Oral Communication in Context", code: "PC11", gradeLevel: "G11", category: CORE },
  { name: "Komunikasyon at Pananaliksik sa Wika at Kulturang Pilipino", code: "FIL11", gradeLevel: "G11", category: CORE },
  { name: "General Mathematics", code: "GMM11", gradeLevel: "G11", category: CORE },
  { name: "Earth and Life Science", code: "ES11", gradeLevel: "G11", category: CORE },
  { name: "Media and Information Literacy", code: "MIL11", gradeLevel: "G11", category: CORE },
  { name: "Understanding Culture, Society and Politics", code: "UCSP11", gradeLevel: "G11", category: CORE },
  { name: "Personal Development", code: "PERDEV11", gradeLevel: "G11", category: CORE },
  { name: "21st Century Literature from the Philippines and the World", code: "LIT11", gradeLevel: "G11", category: CORE },
  { name: "Physical Education and Health 1", code: "PEH11", gradeLevel: "G11", category: CORE },
  { name: "Practical Research 1", code: "PR111", gradeLevel: "G11", category: APPLIED },
  { name: "Empowerment Technologies", code: "EMPTECH11", gradeLevel: "G11", category: APPLIED },
  { name: "Pre-Calculus", code: "PRECALC11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "General Chemistry 1", code: "GENCHEM11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "General Biology 1", code: "GENBIO11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Fundamentals of Accountancy, Business and Management 1", code: "FABM11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Introduction to World Religions and Belief Systems", code: "WRBS11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Creative Industries I: Arts and Design Appreciation and Production", code: "CIAD11", gradeLevel: "G11", category: SPECIALIZED },
];

const G12: SeedSubject[] = [
  { name: "Reading and Writing Skills", code: "RW12", gradeLevel: "G12", category: CORE },
  { name: "Pagbasa at Pagsusuri ng Iba't Ibang Teksto Tungo sa Pananaliksik", code: "PAGBASA12", gradeLevel: "G12", category: CORE },
  { name: "Contemporary Philippine Arts from the Regions", code: "ARTS12", gradeLevel: "G12", category: CORE },
  { name: "Statistics and Probability", code: "STAT12", gradeLevel: "G12", category: CORE },
  { name: "Physical Science", code: "PHY12", gradeLevel: "G12", category: CORE },
  { name: "Physical Education and Health 2", code: "PEH12", gradeLevel: "G12", category: CORE },
  { name: "Practical Research 2", code: "RES12", gradeLevel: "G12", category: APPLIED },
  { name: "Filipino sa Piling Larangan", code: "FIL12", gradeLevel: "G12", category: APPLIED },
  { name: "English for Academic and Professional Purposes", code: "EAPP12", gradeLevel: "G12", category: APPLIED },
  { name: "Entrepreneurship", code: "ENTREP12", gradeLevel: "G12", category: APPLIED },
  { name: "Inquiries, Investigations and Immersion", code: "IMM12", gradeLevel: "G12", category: APPLIED },
  { name: "Basic Calculus", code: "CALC12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "General Chemistry 2", code: "GENCHEM12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "General Biology 2", code: "GENBIO12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Fundamentals of Accountancy, Business and Management 2", code: "FABM12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Trends, Networks, and Critical Thinking in the 21st Century", code: "TNCT12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Creative Industries II: Performing Arts", code: "CIPA12", gradeLevel: "G12", category: SPECIALIZED },
];

const ALL: SeedSubject[] = [...JHS, ...G11, ...G12];

async function main() {
  console.log(`DRY=${DRY} · ${ALL.length} subjects (G7–G12)`);

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  const GRADE_ORDER: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];
  const perGradeIndex = new Map<GradeLevel, number>();

  let created = 0;
  let logged = 0;
  for (let i = 0; i < ALL.length; i += 1) {
    const s = ALL[i]!;
    const gradeIdx = GRADE_ORDER.indexOf(s.gradeLevel);
    const inGrade = perGradeIndex.get(s.gradeLevel) ?? 0;
    perGradeIndex.set(s.gradeLevel, inGrade + 1);
    const loggedAt = new Date(2026, 11, 10, 9, 44 + gradeIdx * 2, inGrade % 60);
    const existing = await prisma.subject.findUnique({
      where: { code_gradeLevel: { code: s.code, gradeLevel: s.gradeLevel } },
      select: { id: true, name: true },
    });
    if (DRY) {
      console.log(`${existing ? "Exists" : "Would create"}: ${s.gradeLevel} ${s.code} ${s.name} + audit at ${loggedAt.toLocaleString()}`);
      continue;
    }
    const row = existing
      ? existing
      : await prisma.subject.create({
          data: s,
          select: { id: true, name: true },
        });
    if (!existing) created += 1;

    const hasLog = await prisma.auditLog.findFirst({
      where: { sourceTable: "subjects", sourceId: row.id },
      select: { id: true },
    });
    if (hasLog) {
      await prisma.auditLog.update({ where: { id: hasLog.id }, data: { createdAt: loggedAt } });
      continue;
    }
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        actionType: "create",
        sourceTable: "subjects",
        sourceId: row.id,
        reason: `Administrator created subject ${row.name}`,
        newValue: { name: s.name, code: s.code, gradeLevel: s.gradeLevel, category: s.category },
        createdAt: loggedAt,
      },
    });
    logged += 1;
  }

  if (!DRY) {
    const byGrade = ALL.reduce<Record<string, number>>((acc, s) => {
      acc[s.gradeLevel] = (acc[s.gradeLevel] ?? 0) + 1;
      return acc;
    }, {});
    console.log(`Done: ${created} created, ${logged} audit rows · ${JSON.stringify(byGrade)}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
