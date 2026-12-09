import "dotenv/config";
import { PrismaClient, type GradeLevel, type TimetableStatus } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the DepEd section / teacher-catalog / timetable spine for the active
 * school year. Run AFTER `prisma/seed-subjects-deped.ts` (the subject catalog
 * must exist first).
 *
 *   npx tsx prisma/seed-deped-sections-timetable.ts           # dry run
 *   npx tsx prisma/seed-deped-sections-timetable.ts --apply   # write
 *
 * What it creates:
 *   - 2 sections per grade level (G7–G12), 12 total, unassigned advisers with
 *     a fresh advisory code;
 *   - 10 teacher display names in the administrator's "Add Teachers" catalog
 *     — no User accounts, emails or passwords (TeacherName rows only);
 *   - one weekly timetable grid per section per term (Mon–Fri × 8 periods),
 *     subject placed every slot, the matching teacher name attached, and every
 *     row published (status APPROVED) so the principal desk and the admin
 *     workspace both see a live grid;
 *   - an active ScheduleConfig for the school year when none exists.
 *
 * Idempotent: existing sections (name + grade + year), teacher names and
 * timetable slots are skipped, so a re-run only tops up what is missing.
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];

// Two realistic section names per grade (DepEd-style, Mati School of Arts and Trades).
const SECTIONS: Record<GradeLevel, string[]> = {
  G7: ["Sampaguita", "Ilang-Ilang"],
  G8: ["Narra", "Molave"],
  G9: ["Acacia", "Kamagong"],
  G10: ["Mabini", "Bonifacio"],
  G11: ["Rizal", "Del Pilar"],
  G12: ["Luna", "Aguinaldo"],
};

// Administrator's teacher display-name catalog — deliberately account-less.
const TEACHERS = [
  "Maria Elena Santos",
  "Jose Miguel Reyes",
  "Ana Marie Cruz",
  "Pedro Bautista",
  "Sofia Garcia",
  "Rafael Mendoza",
  "Carmen Flores",
  "Antonio Villanueva",
  "Lucia Ramos",
  "Miguel Ocampo",
];

const DAYS = [1, 2, 3, 4, 5]; // Mon–Fri
const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7]; // 8 periods/day

const JHS_ORDER = ["FIL", "ENG", "MATH", "SCI", "AP", "ESP", "MAPEH", "TLE"];

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "T";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return `${first}${last}`.toUpperCase().replace(/[^A-Z]/g, "") || "T";
}

function codeFor(name: string, used: Set<string>, start: number): string {
  let n = start;
  for (;;) {
    const candidate = `${initials(name)}-${n}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    n += 1;
  }
}

function sortSubjects<T extends { code: string; name: string }>(grade: GradeLevel, rows: T[]): T[] {
  if (grade === "G7" || grade === "G8" || grade === "G9" || grade === "G10") {
    return [...rows].sort((a, b) => {
      const ai = JHS_ORDER.findIndex((p) => a.code.startsWith(p));
      const bi = JHS_ORDER.findIndex((p) => b.code.startsWith(p));
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.code.localeCompare(b.code);
    });
  }
  return [...rows].sort((a, b) => a.name.localeCompare(b.name));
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

  const admin = await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } });
  console.log(`Scope: ${year.name} (${year.id.slice(0, 8)}) · ${terms.length} term(s) · DRY=${DRY}`);

  // ---- 1. Subject catalog (must already exist) --------------------------
  const subjects = await prisma.subject.findMany({
    select: { id: true, code: true, name: true, gradeLevel: true },
  });
  if (subjects.length === 0) {
    throw new Error("No subjects found — run `npx tsx prisma/seed-subjects-deped.ts` first.");
  }
  const subjectsByGrade = new Map<GradeLevel, typeof subjects>();
  for (const g of GRADES) {
    const rows = sortSubjects(g, subjects.filter((s) => s.gradeLevel === g));
    if (rows.length === 0) throw new Error(`No subjects for ${g} — seed the DepEd catalog first.`);
    subjectsByGrade.set(g, rows);
  }
  console.log(`Subjects: ${subjects.length} (${GRADES.map((g) => `${g}:${subjectsByGrade.get(g)!.length}`).join(", ")})`);

  // ---- 2. Sections (2 per grade) ---------------------------------------
  const createdSections: { id: string; name: string; gradeLevel: GradeLevel }[] = [];
  let secAdded = 0;
  for (const grade of GRADES) {
    for (const name of SECTIONS[grade]) {
      const existing = await prisma.section.findFirst({
        where: { name, gradeLevel: grade, schoolYearId: year.id },
        select: { id: true, name: true, gradeLevel: true },
      });
      if (existing) {
        createdSections.push(existing);
        continue;
      }
      if (DRY) {
        createdSections.push({ id: `(dry:${grade}:${name})`, name, gradeLevel: grade });
        secAdded += 1;
        continue;
      }
      const code = await mintAdviserCode();
      const row = await prisma.section.create({
        data: { name, gradeLevel: grade, schoolYearId: year.id, adviserId: null, adviserCode: code },
        select: { id: true, name: true, gradeLevel: true },
      });
      createdSections.push(row);
      secAdded += 1;
    }
  }
  console.log(`Sections: ${createdSections.length} (${secAdded} new)`);

  // ---- 3. Teacher display-name catalog (no accounts) -------------------
  const usedCodes = new Set(
    (await prisma.teacherName.findMany({ select: { code: true } }))
      .map((t) => t.code)
      .filter((c): c is string => !!c),
  );
  const teacherIds: string[] = [];
  let teacherAdded = 0;
  for (let i = 0; i < TEACHERS.length; i += 1) {
    const name = TEACHERS[i]!;
    const existing = await prisma.teacherName.findUnique({ where: { name }, select: { id: true } });
    if (existing) {
      teacherIds.push(existing.id);
      continue;
    }
    if (DRY) {
      teacherIds.push(`(dry:teacher:${i})`);
      teacherAdded += 1;
      continue;
    }
    const row = await prisma.teacherName.create({
      data: { name, code: codeFor(name, usedCodes, 101 + i) },
      select: { id: true },
    });
    teacherIds.push(row.id);
    teacherAdded += 1;
  }
  console.log(`Teachers (catalog only, no accounts): ${teacherIds.length} (${teacherAdded} new)`);

  // ---- 4. Active schedule config ---------------------------------------
  const activeConfig = await prisma.scheduleConfig.findFirst({
    where: { schoolYearId: year.id, isActive: true },
    select: { id: true },
  });
  if (!activeConfig && !DRY) {
    await prisma.scheduleConfig.create({ data: { schoolYearId: year.id, isActive: true } });
    console.log("ScheduleConfig: created active default (07:30 start · 60-min periods).");
  } else if (!activeConfig) {
    console.log("ScheduleConfig: would create active default.");
  } else {
    console.log("ScheduleConfig: active preset already present.");
  }

  // ---- 5. Timetable grids (all terms) ----------------------------------
  // Deterministic subject → teacher mapping per grade so one subject always
  // runs with the same catalog teacher inside a grade.
  const teacherByGradeSubject = new Map<string, string>();
  for (let gi = 0; gi < GRADES.length; gi += 1) {
    const grade = GRADES[gi]!;
    subjectsByGrade.get(grade)!.forEach((s, si) => {
      teacherByGradeSubject.set(`${grade}:${s.id}`, teacherIds[(gi * 3 + si) % teacherIds.length]!);
    });
  }

  const existingSlots = new Set(
    (
      await prisma.sectionTimetableEntry.findMany({
        where: { sectionId: { in: createdSections.filter((s) => !s.id.startsWith("(dry")).map((s) => s.id) } },
        select: { sectionId: true, termId: true, day: true, period: true },
      })
    ).map((e) => `${e.sectionId}|${e.termId}|${e.day}|${e.period}`),
  );

  type EntryRow = {
    sectionId: string;
    subjectId: string;
    termId: string;
    day: number;
    period: number;
    teacherNameId: string | null;
    status: TimetableStatus;
    submittedBy: string | null;
    submittedAt: Date | null;
    reviewedBy: string | null;
    reviewedAt: Date | null;
  };
  const rows: EntryRow[] = [];
  const now = new Date();

  for (let gi = 0; gi < GRADES.length; gi += 1) {
    const grade = GRADES[gi]!;
    const gradeSubjects = subjectsByGrade.get(grade)!;
    const n = gradeSubjects.length;
    const sectionsOfGrade = createdSections.filter((s) => s.gradeLevel === grade);
    for (let si = 0; si < sectionsOfGrade.length; si += 1) {
      const section = sectionsOfGrade[si]!;
      const offset = (gi * 3 + si * Math.floor(n / 2)) % n;
      for (const term of terms) {
        for (const day of DAYS) {
          for (const period of PERIODS) {
            const key = `${section.id}|${term.id}|${day}|${period}`;
            if (existingSlots.has(key)) continue;
            const base = (day - 1) * PERIODS.length + period;
            const subject = gradeSubjects[(base + offset) % n]!;
            rows.push({
              sectionId: section.id,
              subjectId: subject.id,
              termId: term.id,
              day,
              period,
              teacherNameId: teacherByGradeSubject.get(`${grade}:${subject.id}`) ?? null,
              status: "APPROVED",
              submittedBy: admin?.id ?? null,
              submittedAt: now,
              reviewedBy: admin?.id ?? null,
              reviewedAt: now,
            });
          }
        }
      }
    }
  }

  if (DRY) {
    console.log(`Timetable: ${rows.length} slot(s) would be added across ${terms.length} term(s).`);
    console.log("DRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  let written = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const res = await prisma.sectionTimetableEntry.createMany({ data: chunk, skipDuplicates: true });
    written += res.count;
  }
  console.log(`Timetable: added ${written} published slot(s) across ${terms.length} term(s).`);

  const perSection = await prisma.sectionTimetableEntry.groupBy({
    by: ["sectionId"],
    where: { sectionId: { in: createdSections.map((s) => s.id) } },
    _count: { _all: true },
  });
  console.log(`Verify: ${perSection.length} section(s) with timetable rows.`);
  console.log("Done — DepEd sections, 10 account-less teachers and section timetables seeded.");
}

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

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
