import "dotenv/config";
import { PrismaClient, type GradeLevel, type TimetableStatus } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Re-seed the SY section timetables with a CONFLICT-FREE grid:
 *  - every section gets all 8 periods Mon–Fri filled with its grade subjects;
 *  - each (grade, subject) is taught by ONE catalog teacher across both sections;
 *  - no teacher is ever double-booked in the same term/day/period;
 *  - every teacher stays within the desk workload caps
 *    (max 6 periods/day, max 30 periods/week).
 *
 * Each grade gets 3 dedicated account-less teachers (18 total; 6 new names are
 * added to the TeacherName catalog when missing). Grids are identical across
 * the year's terms so the shared-across-terms setting stays consistent.
 *
 *   npx tsx prisma/seed-timetable-conflict-free.ts           # dry run
 *   npx tsx prisma/seed-timetable-conflict-free.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GRADES: GradeLevel[] = ["G7", "G8", "G9", "G10", "G11", "G12"];
const DAYS = [1, 2, 3, 4, 5];
const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7];
const DAILY_CAP = 6;
const WEEKLY_CAP = 30;

const NEW_TEACHERS = [
  "Rosa Dela Cruz",
  "Juan Carlos Martinez",
  "Beatriz Lim",
  "Ernesto Padilla",
  "Imelda Soriano",
  "Fernando Castillo",
];

const JHS_ORDER = ["FIL", "ENG", "MATH", "SCI", "AP", "ESP", "MAPEH", "TLE"];

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "T";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return `${first}${last}`.toUpperCase().replace(/[^A-Z]/g, "") || "T";
}

async function ensureTeacher(name: string, usedCodes: Set<string>): Promise<string> {
  const existing = await prisma.teacherName.findUnique({ where: { name }, select: { id: true } });
  if (existing) return existing.id;
  if (DRY) return `(dry:${name})`;
  let n = 101;
  let code = "";
  for (;;) {
    const candidate = `${initials(name)}-${n}`;
    if (!usedCodes.has(candidate)) {
      code = candidate;
      break;
    }
    n += 1;
  }
  const row = await prisma.teacherName.create({ data: { name, code }, select: { id: true } });
  usedCodes.add(code);
  return row.id;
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
  console.log(`Scope: ${year.name} (${year.id.slice(0, 8)}) · ${terms.length} term(s) · shared=${year.scheduleSharedAcrossTerms} · DRY=${DRY}`);

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id },
    select: { id: true, name: true, gradeLevel: true },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  const subjects = await prisma.subject.findMany({
    select: { id: true, code: true, name: true, gradeLevel: true },
  });

  for (const g of GRADES) {
    const secs = sections.filter((s) => s.gradeLevel === g);
    if (secs.length !== 2) throw new Error(`${g}: expected 2 sections, found ${secs.length} — run seed-sections-per-grade first.`);
    if (sortSubjects(g, subjects.filter((s) => s.gradeLevel === g)).length === 0) {
      throw new Error(`${g}: no subjects — run seed-subjects-deped first.`);
    }
  }

  // ---- Teacher catalog: 18 account-less names (3 per grade) ------------
  const existingTeachers = await prisma.teacherName.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
  const usedCodes = new Set(existingTeachers.map((t) => t.code));
  const teacherIdByName = new Map(existingTeachers.map((t) => [t.name, t.id]));
  for (const name of NEW_TEACHERS) {
    if (!teacherIdByName.has(name)) {
      teacherIdByName.set(name, await ensureTeacher(name, usedCodes));
    }
  }
  const allTeacherIds = [...new Set([...existingTeachers.map((t) => t.id), ...teacherIdByName.values()])];
  const teacherNameById = new Map(existingTeachers.map((t) => [t.id, t.name]));
  for (const [name, id] of teacherIdByName) {
    if (!teacherNameById.has(id)) teacherNameById.set(id, name);
  }
  if (allTeacherIds.length < 18) {
    throw new Error(`Need at least 18 teachers in the catalog, found ${allTeacherIds.length}.`);
  }
  // Keep existing 12 first, then the new ones, then any extras.
  const orderedTeachers: { id: string; name: string }[] = [];
  const seenTeacher = new Set<string>();
  for (const t of existingTeachers) {
    if (!seenTeacher.has(t.id)) {
      seenTeacher.add(t.id);
      orderedTeachers.push({ id: t.id, name: t.name });
    }
  }
  for (const name of NEW_TEACHERS) {
    const id = teacherIdByName.get(name)!;
    if (!seenTeacher.has(id)) {
      seenTeacher.add(id);
      orderedTeachers.push({ id, name });
    }
  }

  type Slot = { sectionId: string; subjectId: string; teacherNameId: string; day: number; period: number };
  const weekSlots: Slot[] = [];

  // 3 dedicated teachers per grade → no cross-grade sharing, so no clashes
  // across grade levels are possible.
  for (let gi = 0; gi < GRADES.length; gi += 1) {
    const grade = GRADES[gi]!;
    const gradeTeachers = orderedTeachers.slice(gi * 3, gi * 3 + 3);
    const secs = sections.filter((s) => s.gradeLevel === grade); // [A, B]
    const subs = sortSubjects(grade, subjects.filter((s) => s.gradeLevel === grade));

    let subjectIdxToTeacher: (typeof gradeTeachers)[number][];
    if (subs.length === 8) {
      // JHS: 8 subjects × 5 per week (one per day). Topics grouped so no two
      // subjects in a teacher's group differ by 4 mod 8 (the A/B shift), which
      // guarantees the two sections never share a period for the same teacher.
      subjectIdxToTeacher = [
        gradeTeachers[0]!, gradeTeachers[0]!, gradeTeachers[0]!,
        gradeTeachers[1]!, gradeTeachers[1]!, gradeTeachers[1]!,
        gradeTeachers[2]!, gradeTeachers[2]!,
      ];
    } else if (subs.length === 17) {
      // SHS: rotation covers indices 0..39 mod 17 → 0..5 appear 3×/week,
      // 6..16 twice. Groups avoid diff-8 mod 17 pairs; loads are 30 / 26 / 24.
      subjectIdxToTeacher = [
        gradeTeachers[0]!, gradeTeachers[0]!, gradeTeachers[0]!, gradeTeachers[0]!, gradeTeachers[0]!,
        gradeTeachers[1]!, gradeTeachers[1]!, gradeTeachers[1]!, gradeTeachers[1]!, gradeTeachers[1]!, gradeTeachers[1]!,
        gradeTeachers[2]!, gradeTeachers[2]!, gradeTeachers[2]!, gradeTeachers[2]!, gradeTeachers[2]!, gradeTeachers[2]!,
      ];
    } else {
      throw new Error(`${grade}: unexpected subject count ${subs.length} for the conflict-free layout.`);
    }

    const n = subs.length;
    for (const day of DAYS) {
      for (const period of PERIODS) {
        for (let si = 0; si < secs.length; si += 1) {
          const section = secs[si]!;
          let idx: number;
          if (n === 8) {
            // A: (period + day) mod 8 · B: shifted by 4 periods.
            idx = (period + day + (si === 0 ? 0 : 4)) % 8;
          } else {
            // A: linear 40-slot rotation · B: shifted by 8 positions.
            idx = (8 * (day - 1) + period + (si === 0 ? 0 : 8)) % n;
          }
          const subject = subs[idx]!;
          const teacher = subjectIdxToTeacher[idx]!;
          weekSlots.push({ sectionId: section.id, subjectId: subject.id, teacherNameId: teacher.id, day, period });
        }
      }
    }
  }

  // ---- Verify the weekly grid before writing ---------------------------
  const busy = new Map<string, string>();
  const daily = new Map<string, number>();
  const weekly = new Map<string, number>();
  const conflicts: string[] = [];
  for (const s of weekSlots) {
    const t = s.teacherNameId;
    const slotKey = `${t}:${s.day}:${s.period}`;
    const prev = busy.get(slotKey);
    if (prev && prev !== s.sectionId) conflicts.push(`double-booked ${teacherNameById.get(t)} day ${s.day} period ${s.period}`);
    busy.set(slotKey, s.sectionId);
    daily.set(`${t}:${s.day}`, (daily.get(`${t}:${s.day}`) ?? 0) + 1);
    weekly.set(t, (weekly.get(t) ?? 0) + 1);
  }
  for (const [k, n] of daily) if (n > DAILY_CAP) conflicts.push(`daily cap exceeded ${k} (${n})`);
  for (const [t, n] of weekly) if (n > WEEKLY_CAP) conflicts.push(`weekly cap exceeded ${teacherNameById.get(t)} (${n})`);

  console.log(`Weekly grid: ${weekSlots.length} slots (${sections.length} sections × ${DAYS.length} days × ${PERIODS.length} periods).`);
  const perTeacher = [...weekly.entries()].map(([t, n]) => `${teacherNameById.get(t)}:${n}`).join(", ");
  console.log(`Teacher weekly loads: ${perTeacher}`);
  if (conflicts.length > 0) {
    console.error(`Verification failed (${conflicts.length}):`);
    for (const c of conflicts.slice(0, 20)) console.error(`  - ${c}`);
    throw new Error("Conflict-free verification failed — nothing written.");
  }
  console.log("Verification: 0 teacher conflicts · 0 daily/weekly workload cap overages.");

  if (DRY) {
    console.log(`DRY RUN — would replace timetable with ${weekSlots.length * terms.length} slots across ${terms.length} term(s). Re-run with --apply.`);
    return;
  }

  const sectionIds = sections.map((s) => s.id);
  const termIds = terms.map((t) => t.id);
  const now = new Date();
  const rows = terms.flatMap((term) =>
    weekSlots.map((s) => ({
      sectionId: s.sectionId,
      subjectId: s.subjectId,
      termId: term.id,
      day: s.day,
      period: s.period,
      teacherNameId: s.teacherNameId,
      status: "APPROVED" as TimetableStatus,
      submittedBy: admin?.id ?? null,
      submittedAt: now,
      reviewedBy: admin?.id ?? null,
      reviewedAt: now,
    })),
  );

  const removed = await prisma.sectionTimetableEntry.deleteMany({
    where: { sectionId: { in: sectionIds }, termId: { in: termIds } },
  });
  console.log(`Removed ${removed.count} old slot(s).`);

  let written = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const res = await prisma.sectionTimetableEntry.createMany({ data: rows.slice(i, i + 500), skipDuplicates: true });
    written += res.count;
  }
  console.log(`Timetable: wrote ${written} published slot(s) across ${terms.length} term(s).`);
  console.log("Done — conflict-free section timetables seeded.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
