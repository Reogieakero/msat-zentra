import "dotenv/config";
import { PrismaClient, type GradeLevel, type SubjectCategory } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

// DepEd K-12 subject catalog for Mati School of Arts and Trades, Grades 7-12.
// Subject rows are NOT school-year scoped in this schema (code + gradeLevel is
// the unique key), so this catalogue is global — seeding it once is enough for
// SY 2026-2027 and later years. Safe to re-run: rows are upserted by
// (code, gradeLevel); existing assignments/grades are never touched.
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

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
// The eight DepEd learning areas (MATATAG: Filipino, English, Mathematics,
// Science, Araling Panlipunan, Values Education / EsP, MAPEH, TLE).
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
// DepEd SHS core + applied subjects (common to all strands), plus a
// representative set of strand specialists.
const G11: SeedSubject[] = [
  // Core
  { name: "Oral Communication in Context", code: "PC11", gradeLevel: "G11", category: CORE },
  { name: "Komunikasyon at Pananaliksik sa Wika at Kulturang Pilipino", code: "FIL11", gradeLevel: "G11", category: CORE },
  { name: "General Mathematics", code: "GMM11", gradeLevel: "G11", category: CORE },
  { name: "Earth and Life Science", code: "ES11", gradeLevel: "G11", category: CORE },
  { name: "Media and Information Literacy", code: "MIL11", gradeLevel: "G11", category: CORE },
  { name: "Understanding Culture, Society and Politics", code: "UCSP11", gradeLevel: "G11", category: CORE },
  { name: "Personal Development", code: "PERDEV11", gradeLevel: "G11", category: CORE },
  { name: "21st Century Literature from the Philippines and the World", code: "LIT11", gradeLevel: "G11", category: CORE },
  { name: "Physical Education and Health 1", code: "PEH11", gradeLevel: "G11", category: CORE },
  // Applied
  { name: "Practical Research 1", code: "PR111", gradeLevel: "G11", category: APPLIED },
  { name: "Empowerment Technologies", code: "EMPTECH11", gradeLevel: "G11", category: APPLIED },
  // Specialized (selected strands)
  { name: "Pre-Calculus", code: "PRECALC11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "General Chemistry 1", code: "GENCHEM11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "General Biology 1", code: "GENBIO11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Fundamentals of Accountancy, Business and Management 1", code: "FABM11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Introduction to World Religions and Belief Systems", code: "WRBS11", gradeLevel: "G11", category: SPECIALIZED },
  { name: "Creative Industries I: Arts and Design Appreciation and Production", code: "CIAD11", gradeLevel: "G11", category: SPECIALIZED },
];

const G12: SeedSubject[] = [
  // Core
  { name: "Reading and Writing Skills", code: "RW12", gradeLevel: "G12", category: CORE },
  { name: "Pagbasa at Pagsusuri ng Iba't Ibang Teksto Tungo sa Pananaliksik", code: "PAGBASA12", gradeLevel: "G12", category: CORE },
  { name: "Contemporary Philippine Arts from the Regions", code: "ARTS12", gradeLevel: "G12", category: CORE },
  { name: "Statistics and Probability", code: "STAT12", gradeLevel: "G12", category: CORE },
  { name: "Physical Science", code: "PHY12", gradeLevel: "G12", category: CORE },
  { name: "Physical Education and Health 2", code: "PEH12", gradeLevel: "G12", category: CORE },
  // Applied
  { name: "Practical Research 2", code: "RES12", gradeLevel: "G12", category: APPLIED },
  { name: "Filipino sa Piling Larangan", code: "FIL12", gradeLevel: "G12", category: APPLIED },
  { name: "English for Academic and Professional Purposes", code: "EAPP12", gradeLevel: "G12", category: APPLIED },
  { name: "Entrepreneurship", code: "ENTREP12", gradeLevel: "G12", category: APPLIED },
  { name: "Inquiries, Investigations and Immersion", code: "IMM12", gradeLevel: "G12", category: APPLIED },
  // Specialized (selected strands)
  { name: "Basic Calculus", code: "CALC12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "General Chemistry 2", code: "GENCHEM12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "General Biology 2", code: "GENBIO12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Fundamentals of Accountancy, Business and Management 2", code: "FABM12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Trends, Networks, and Critical Thinking in the 21st Century", code: "TNCT12", gradeLevel: "G12", category: SPECIALIZED },
  { name: "Creative Industries II: Performing Arts", code: "CIPA12", gradeLevel: "G12", category: SPECIALIZED },
];

const ALL: SeedSubject[] = [...JHS, ...G11, ...G12];

async function main() {
  let created = 0;
  let updated = 0;

  for (const s of ALL) {
    const existing = await prisma.subject.findUnique({
      where: { code_gradeLevel: { code: s.code, gradeLevel: s.gradeLevel } },
      select: { id: true },
    });
    await prisma.subject.upsert({
      where: { code_gradeLevel: { code: s.code, gradeLevel: s.gradeLevel } },
      update: { name: s.name, category: s.category },
      create: s,
    });
    if (existing) updated++;
    else created++;
  }

  const byGrade = ALL.reduce<Record<string, number>>((acc, s) => {
    acc[s.gradeLevel] = (acc[s.gradeLevel] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`DepEd subject catalogue: ${ALL.length} subjects (${created} created, ${updated} updated)`);
  for (const g of ["G7", "G8", "G9", "G10", "G11", "G12"]) {
    console.log(`  ${g}: ${byGrade[g] ?? 0}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
