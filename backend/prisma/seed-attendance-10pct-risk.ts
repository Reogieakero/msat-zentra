import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { subjectAverageAttendance } from "../src/services/attendance.rate.service.js";
import { blocksPeriod, noClassContextForTerm } from "../src/services/noClass.js";

/**
 * Seed subject-era attendance for every roster-only learner in the active
 * school year so that ~10% of the student population lands below the 80%
 * attendance-risk cutoff in every term that has elapsed meetups (term 1 and
 * term 2 for SY 2026-2027). Future terms are skipped because they have no
 * elapsed meetups yet.
 *
 * - Rows mirror the published section timetable (one row per learner × period
 *   slot, weekdays only, administrator no-class days skipped) with
 *   `status: present|absent|late|excused`.
 * - The at-risk cohort is a deterministic, evenly spread 10% of roster
 *   learners (e.g. 15 of 150); each gets ~62–74% subject presence. Everyone
 *   else gets ~90–99%.
 * - After writing, each roster learner's risk flags are refreshed from the
 *   real attendance computation (`subjectAverageAttendance`) and a baseline
 *   `RiskSnapshot` is written when the learner has none for that term. This
 *   avoids the intervention/notification side effects of the full risk engine.
 *
 * Idempotent: a section+term that already has attendance rows is skipped, so
 * re-running never duplicates or rewrites rows.
 *
 *   npx tsx prisma/seed-attendance-10pct-risk.ts           # dry run
 *   npx tsx prisma/seed-attendance-10pct-risk.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;
const RISK_SHARE = 0.1;
const CHUNK = 1000;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function eachDayKey(startKey: string, endKey: string): string[] {
  const out: string[] = [];
  let cursor = new Date(`${startKey}T00:00:00Z`).getTime();
  const end = new Date(`${endKey}T00:00:00Z`).getTime();
  while (cursor <= end) {
    out.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86_400_000;
  }
  return out;
}

/** Deterministic FNV-1a string hash → 32-bit seed. */
function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], next: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

type AttendanceStatus = "present" | "absent" | "late" | "excused";

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");

  const allTerms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true, startDate: true, endDate: true },
  });
  if (allTerms.length === 0) throw new Error(`School year ${year.name} has no terms.`);

  const todayKey = dayKey(new Date());
  const targetTerms = allTerms.filter((t) => {
    if (!t.startDate) return false;
    const startKey = dayKey(t.startDate);
    const endKey = t.endDate ? dayKey(t.endDate) : todayKey;
    const clippedEnd = endKey < todayKey ? endKey : todayKey;
    return startKey <= clippedEnd;
  });
  if (targetTerms.length === 0) throw new Error("No term has elapsed meetups yet — nothing to seed.");

  const admin = await prisma.user.findFirst({ where: { role: "admin" }, select: { id: true } });
  if (!admin) throw new Error("No admin user found — seed the admin account first.");

  const sections = await prisma.section.findMany({
    where: { schoolYearId: year.id },
    select: {
      id: true,
      name: true,
      gradeLevel: true,
      adviserId: true,
      rosterEntries: { select: { id: true, lrn: true, fullName: true }, orderBy: { lrn: "asc" } },
    },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  if (sections.length === 0) throw new Error("No sections found — seed sections first.");

  const allRosters = sections
    .flatMap((s) => s.rosterEntries.map((r) => ({ ...r, sectionId: s.id })))
    .sort((a, b) => a.lrn.localeCompare(b.lrn) || a.id.localeCompare(b.id));
  if (allRosters.length === 0) throw new Error("No roster learners found — run seed-section-rosters first.");

  const riskCount = Math.max(1, Math.floor(allRosters.length * RISK_SHARE));
  const atRiskIds = new Set<string>();
  for (let i = 0; i < riskCount; i += 1) {
    const idx = Math.min(allRosters.length - 1, Math.floor(((i + 0.5) * allRosters.length) / riskCount));
    atRiskIds.add(allRosters[idx]!.id);
  }

  console.log(`Scope: ${year.name} · terms ${targetTerms.map((t) => t.termNumber).join(", ")} · DRY=${DRY}`);
  console.log(`Roster learners: ${allRosters.length} · at-risk cohort: ${atRiskIds.size} (${((atRiskIds.size / allRosters.length) * 100).toFixed(1)}%)`);

  const attendanceByTermSection = new Map<string, number>();

  for (const term of targetTerms) {
    if (!term.startDate) continue;
    const startKey = dayKey(term.startDate);
    const endRawKey = term.endDate ? dayKey(term.endDate) : todayKey;
    const endKey = endRawKey < todayKey ? endRawKey : todayKey;
    if (startKey > endKey) continue;

    const { map: noClassMap, config } = await noClassContextForTerm(term.id);
    const dayKeys = eachDayKey(startKey, endKey);

    const timetableEntries = await prisma.sectionTimetableEntry.findMany({
      where: {
        sectionId: { in: sections.map((s) => s.id) },
        termId: term.id,
        status: { in: ["APPROVED", "SUBMITTED"] },
      },
      select: { sectionId: true, subjectId: true, day: true, period: true, teacherName: { select: { userId: true } } },
      orderBy: [{ day: "asc" }, { period: "asc" }],
    });
    const entriesBySection = new Map<string, typeof timetableEntries>();
    for (const e of timetableEntries) {
      const list = entriesBySection.get(e.sectionId) ?? [];
      list.push(e);
      entriesBySection.set(e.sectionId, list);
    }

    const assignments = await prisma.teacherSubjectAssignment.findMany({
      where: { termId: term.id, sectionId: { in: sections.map((s) => s.id) } },
      select: { id: true, sectionId: true, subjectId: true },
    });
    const assignmentByKey = new Map(assignments.map((a) => [`${a.sectionId}|${a.subjectId}`, a.id]));

    let termRows = 0;
    let termSkippedSections = 0;

    for (const section of sections) {
      if (section.rosterEntries.length === 0) continue;
      const key = `${term.id}|${section.id}`;
      const existing = await prisma.attendanceRecord.count({ where: { termId: term.id, sectionId: section.id } });
      attendanceByTermSection.set(key, existing);
      if (existing > 0) {
        termSkippedSections += 1;
        continue;
      }

      const sectionEntries = entriesBySection.get(section.id) ?? [];
      if (sectionEntries.length === 0) continue;

      // Elapsed meetup dates per subject, exactly like elapsedSubjectMeetupDates.
      const datesBySubject = new Map<string, string[]>();
      const entriesByDay = new Map<number, typeof sectionEntries>();
      for (const e of sectionEntries) {
        const list = entriesByDay.get(e.day) ?? [];
        list.push(e);
        entriesByDay.set(e.day, list);
      }
      for (const dk of dayKeys) {
        const weekdayRaw = new Date(`${dk}T00:00:00Z`).getUTCDay();
        if (weekdayRaw === 0 || weekdayRaw === 6) continue;
        const day = weekdayRaw; // 1=Mon .. 5=Fri
        const meetups = entriesByDay.get(day) ?? [];
        if (meetups.length === 0) continue;
        const cancellation = noClassMap.get(dk);
        const active = meetups.filter((m) => !blocksPeriod(cancellation, config, m.period));
        if (active.length === 0) continue;
        const seen = new Set<string>();
        for (const m of active) {
          if (seen.has(m.subjectId)) continue;
          seen.add(m.subjectId);
          const list = datesBySubject.get(m.subjectId) ?? [];
          list.push(dk);
          datesBySubject.set(m.subjectId, list);
        }
      }

      // Decide a status per learner × subject × date.
      const statusByLearnerSubjectDate = new Map<string, AttendanceStatus>();
      for (const learner of section.rosterEntries) {
        const isRisk = atRiskIds.has(learner.id);
        for (const [subjectId, dates] of datesBySubject) {
          const next = rng(seedOf(`${term.termNumber}|${year.id}|${learner.lrn}|${subjectId}`));
          // Risk learners sit clearly below 0.80; everyone else clears it comfortably.
          const rate = isRisk ? 0.62 + next() * 0.12 : 0.9 + next() * 0.09;
          let presentCount = Math.round(dates.length * rate);
          if (isRisk) presentCount = Math.min(presentCount, Math.floor(dates.length * 0.74));
          else presentCount = Math.max(presentCount, Math.ceil(dates.length * 0.86));
          const order = shuffle(dates, next);
          for (let i = 0; i < order.length; i += 1) {
            let status: AttendanceStatus;
            if (i < presentCount) {
              status = "present";
            } else {
              const roll = next();
              status = roll < 0.85 ? "absent" : roll < 0.95 ? "late" : "excused";
            }
            statusByLearnerSubjectDate.set(`${learner.id}|${subjectId}|${order[i]!}`, status);
          }
        }
      }

      const rows: {
        studentId: string | null;
        rosterId: string;
        sectionId: string;
        termId: string;
        date: Date;
        session: "AM";
        status: AttendanceStatus;
        recordedBy: string;
        subjectId: string;
        assignmentId: string | null;
        slot: number;
      }[] = [];

      for (const dk of dayKeys) {
        const weekdayRaw = new Date(`${dk}T00:00:00Z`).getUTCDay();
        if (weekdayRaw === 0 || weekdayRaw === 6) continue;
        const meetups = entriesByDay.get(weekdayRaw) ?? [];
        if (meetups.length === 0) continue;
        const cancellation = noClassMap.get(dk);
        const active = meetups.filter((m) => !blocksPeriod(cancellation, config, m.period));
        if (active.length === 0) continue;
        const date = new Date(`${dk}T00:00:00Z`);
        for (const meetup of active) {
          const recordedBy = meetup.teacherName?.userId ?? section.adviserId ?? admin.id;
          const assignmentId = assignmentByKey.get(`${section.id}|${meetup.subjectId}`) ?? null;
          for (const learner of section.rosterEntries) {
            const status = statusByLearnerSubjectDate.get(`${learner.id}|${meetup.subjectId}|${dk}`) ?? "present";
            rows.push({
              studentId: null,
              rosterId: learner.id,
              sectionId: section.id,
              termId: term.id,
              date,
              session: "AM",
              status,
              recordedBy,
              subjectId: meetup.subjectId,
              assignmentId,
              slot: meetup.period + 1,
            });
          }
        }
      }

      if (DRY) {
        console.log(
          `  [dry] T${term.termNumber} ${section.gradeLevel} ${section.name}: would write ${rows.length} rows for ${section.rosterEntries.length} learners`,
        );
      } else {
        let written = 0;
        for (let i = 0; i < rows.length; i += CHUNK) {
          const res = await prisma.attendanceRecord.createMany({ data: rows.slice(i, i + CHUNK), skipDuplicates: true });
          written += res.count;
        }
        console.log(
          `  T${term.termNumber} ${section.gradeLevel} ${section.name}: wrote ${written} rows for ${section.rosterEntries.length} learners`,
        );
      }
      termRows += rows.length;
    }

    console.log(
      `Term ${term.termNumber}: ${termSkippedSections} section(s) skipped (already have attendance), ${termRows} row(s) ${DRY ? "would be written" : "written"}.`,
    );
  }

  if (DRY) {
    console.log("DRY RUN — nothing written. Re-run with --apply.");
    return;
  }

  // Refresh risk flags + baseline snapshots from the real attendance computation.
  for (const term of targetTerms) {
    const sectionIds = sections.map((s) => s.id);
    const averages = await subjectAverageAttendance(sectionIds, term.id);
    let flagged = 0;
    let withData = 0;
    for (const roster of allRosters) {
      const entry = averages.get(`roster:${roster.id}`);
      const average = entry?.average ?? null;
      const attendanceFlag = average != null && average < 0.8;
      if (average != null) withData += 1;
      if (attendanceFlag) flagged += 1;
      const riskCount = attendanceFlag ? 1 : 0;
      const riskLevel = attendanceFlag ? "Moderate" : "Low";
      await prisma.studentRoster.update({
        where: { id: roster.id },
        data: {
          academicFlag: false,
          attendanceFlag,
          behavioralFlag: false,
          riskCount,
          riskLevel,
        },
      });
      const existingSnapshot = await prisma.riskSnapshot.findFirst({
        where: { rosterId: roster.id, termId: term.id },
        select: { id: true },
      });
      if (!existingSnapshot) {
        await prisma.riskSnapshot.create({
          data: {
            studentId: null,
            rosterId: roster.id,
            riskLevel,
            riskLevelRaw: riskLevel,
            riskLevelFinal: riskLevel,
            academicFlag: false,
            attendanceFlag,
            behavioralFlag: false,
            academicFlagRaw: false,
            attendanceFlagRaw: attendanceFlag,
            behavioralFlagRaw: false,
            riskCount,
            termId: term.id,
          },
        });
      }
    }
    console.log(
      `Term ${term.termNumber} risk refresh: ${flagged}/${allRosters.length} attendance-flagged (${((flagged / allRosters.length) * 100).toFixed(1)}%), ${withData} with attendance data.`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
