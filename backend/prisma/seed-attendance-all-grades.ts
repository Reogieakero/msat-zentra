import "dotenv/config";
import { PrismaClient, type RiskLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { subjectAverageAttendance } from "../src/services/attendance.rate.service.js";
import { levelFromFlags } from "../src/services/risk.js";
import { blocksPeriod, noClassContextForTerm } from "../src/services/noClass.js";

/**
 * Wipe EVERY attendance row, then re-seed subject-era attendance for every
 * section of the active school year (all grade levels, G7-G12) and every term
 * whose meetups have already elapsed.
 *
 * Why: the previous dataset only had rows for a few sections, so desks that
 * filter by grade showed "no attendance yet" for the rest.
 *
 * Term 2 is seeded as a demo risk term: a deterministic ~30% of the roster in
 * each section sits at ~30% presence, which lands below the 80% attendance
 * cutoff and therefore raises the attendance risk flag for those learners.
 * Every other learner / term sits comfortably at 88-97%.
 *
 * Rows mirror the published section timetable (one row per learner x period
 * slot, weekdays only, administrator no-class days skipped). After writing,
 * every learner's attendance flag is refreshed from the real computation
 * (`subjectAverageAttendance`) and a baseline `RiskSnapshot` is written when
 * the learner has none for that term.
 *
 *   npx tsx prisma/seed-attendance-all-grades.ts           # dry run
 *   npx tsx prisma/seed-attendance-all-grades.ts --apply   # wipe + write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;
const RISK_TERM = 2;
/** Share of learners per section put at ~30% presence in the risk term. */
const LOW_SHARE = 0.3;
const LOW_RATE = 0.3;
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

/** Deterministic FNV-1a string hash -> 32-bit seed. */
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
      rosterEntries: { select: { id: true, lrn: true }, orderBy: { lrn: "asc" } },
      students: { select: { userId: true, lrn: true }, orderBy: { lrn: "asc" } },
    },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  if (sections.length === 0) throw new Error("No sections found — seed sections first.");

  const learnersOf = (s: (typeof sections)[number]) => [
    ...s.rosterEntries.map((r) => ({ kind: "roster" as const, key: `roster:${r.id}`, id: r.id, lrn: r.lrn })),
    ...s.students.map((p) => ({ kind: "profile" as const, key: p.userId, id: p.userId, lrn: p.lrn })),
  ];

  const totalLearners = sections.reduce((n, s) => n + s.rosterEntries.length + s.students.length, 0);
  if (totalLearners === 0) throw new Error("No learners in any section — seed rosters/profile learners first.");

  console.log(`Scope: ${year.name} · terms ${targetTerms.map((t) => t.termNumber).join(", ")} · DRY=${DRY}`);
  console.log(
    `Sections: ${sections.length} · learners: ${totalLearners} (${sections.reduce((n, s) => n + s.rosterEntries.length, 0)} roster, ${sections.reduce((n, s) => n + s.students.length, 0)} profile)`,
  );
  console.log(
    `Term ${RISK_TERM}: ~${Math.round(LOW_SHARE * 100)}% of each section's learners at ~${Math.round(LOW_RATE * 100)}% presence (below the 80% attendance-risk cutoff).`,
  );

  const existing = await prisma.attendanceRecord.count();
  console.log(`Attendance rows in the database now: ${existing}`);
  if (DRY) {
    console.log("DRY RUN — nothing wiped or written. Re-run with --apply.");
  } else {
    const deleted = await prisma.attendanceRecord.deleteMany({});
    console.log(`Wiped ${deleted.count} attendance row(s).`);
  }

  for (const term of targetTerms) {
    if (!term.startDate) continue;
    const startKey = dayKey(term.startDate);
    const endRawKey = term.endDate ? dayKey(term.endDate) : todayKey;
    const endKey = endRawKey < todayKey ? endRawKey : todayKey;
    if (startKey > endKey) continue;

    const { map: noClassMap, config } = await noClassContextForTerm(term.id);
    const dayKeys = eachDayKey(startKey, endKey);
    const isRiskTerm = term.termNumber === RISK_TERM;

    const timetableEntries = await prisma.sectionTimetableEntry.findMany({
      where: {
        sectionId: { in: sections.map((s) => s.id) },
        termId: term.id,
        status: { in: ["APPROVED", "SUBMITTED"] },
      },
      select: {
        sectionId: true,
        subjectId: true,
        day: true,
        period: true,
        teacherName: { select: { userId: true } },
      },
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

    for (const section of sections) {
      const sectionEntries = entriesBySection.get(section.id) ?? [];
      if (sectionEntries.length === 0) {
        console.log(`  T${term.termNumber} ${section.gradeLevel} ${section.name}: no published timetable — skipped`);
        continue;
      }

      const learners = learnersOf(section);
      if (learners.length === 0) continue;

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
        const meetups = entriesByDay.get(weekdayRaw) ?? [];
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

      // Decide a status per learner x subject x date.
      const statusByLearnerSubjectDate = new Map<string, AttendanceStatus>();
      for (const learner of learners) {
        const isLow = isRiskTerm && seedOf(`${year.id}|${term.termNumber}|${learner.key}`) % 100 < LOW_SHARE * 100;
        for (const [subjectId, dates] of datesBySubject) {
          const next = rng(seedOf(`${term.termNumber}|${year.id}|${learner.lrn}|${subjectId}`));
          const rate = isLow ? LOW_RATE + (next() - 0.5) * 0.06 : 0.9 + next() * 0.07;
          let presentCount = Math.round(dates.length * rate);
          if (isLow) presentCount = Math.min(presentCount, Math.floor(dates.length * 0.33));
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
            statusByLearnerSubjectDate.set(`${learner.key}|${subjectId}|${order[i]!}`, status);
          }
        }
      }

      const rows: {
        studentId: string | null;
        rosterId: string | null;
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
          for (const learner of learners) {
            const status = statusByLearnerSubjectDate.get(`${learner.key}|${meetup.subjectId}|${dk}`) ?? "present";
            rows.push({
              studentId: learner.kind === "profile" ? learner.id : null,
              rosterId: learner.kind === "roster" ? learner.id : null,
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
          `  [dry] T${term.termNumber} ${section.gradeLevel} ${section.name}: would write ${rows.length} rows for ${learners.length} learners`,
        );
      } else {
        let written = 0;
        for (let i = 0; i < rows.length; i += CHUNK) {
          const res = await prisma.attendanceRecord.createMany({ data: rows.slice(i, i + CHUNK), skipDuplicates: true });
          written += res.count;
        }
        console.log(
          `  T${term.termNumber} ${section.gradeLevel} ${section.name}: wrote ${written} rows for ${learners.length} learners`,
        );
      }
      termRows += rows.length;
    }

    console.log(`Term ${term.termNumber}: ${termRows} row(s) ${DRY ? "would be written" : "written"}.`);
  }

  if (DRY) return;

  // Refresh attendance flags + baseline snapshots from the real computation.
  for (const term of targetTerms) {
    const averages = await subjectAverageAttendance(sections.map((s) => s.id), term.id);
    let flagged = 0;
    let withData = 0;

    const setFlags = (flags: { academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean }) => {
      const riskCount = (flags.academicFlag ? 1 : 0) + (flags.attendanceFlag ? 1 : 0) + (flags.behavioralFlag ? 1 : 0);
      const riskLevel: RiskLevel = levelFromFlags(flags);
      return { riskCount, riskLevel };
    };

    for (const section of sections) {
      for (const roster of section.rosterEntries) {
        const entry = averages.get(`roster:${roster.id}`);
        const attendanceFlag = entry != null && entry.average < 0.8;
        if (entry != null) withData += 1;
        if (attendanceFlag) flagged += 1;
        const current = await prisma.studentRoster.findUnique({
          where: { id: roster.id },
          select: { academicFlag: true, behavioralFlag: true },
        });
        const flags = {
          academicFlag: current?.academicFlag ?? false,
          attendanceFlag,
          behavioralFlag: current?.behavioralFlag ?? false,
        };
        const { riskCount, riskLevel } = setFlags(flags);
        await prisma.studentRoster.update({
          where: { id: roster.id },
          data: { ...flags, riskCount, riskLevel },
        });
        await upsertSnapshot({ rosterId: roster.id, studentId: null, termId: term.id, flags, riskCount, riskLevel });
      }
      for (const profile of section.students) {
        const entry = averages.get(profile.userId);
        const attendanceFlag = entry != null && entry.average < 0.8;
        if (entry != null) withData += 1;
        if (attendanceFlag) flagged += 1;
        const current = await prisma.studentProfile.findUnique({
          where: { userId: profile.userId },
          select: { academicFlag: true, behavioralFlag: true },
        });
        const flags = {
          academicFlag: current?.academicFlag ?? false,
          attendanceFlag,
          behavioralFlag: current?.behavioralFlag ?? false,
        };
        const { riskCount, riskLevel } = setFlags(flags);
        await prisma.studentProfile.update({
          where: { userId: profile.userId },
          data: { ...flags, riskCount, riskLevel },
        });
        await upsertSnapshot({ rosterId: null, studentId: profile.userId, termId: term.id, flags, riskCount, riskLevel });
      }
    }

    console.log(
      `Term ${term.termNumber} risk refresh: ${flagged}/${totalLearners} attendance-flagged (${((flagged / totalLearners) * 100).toFixed(1)}%), ${withData} with attendance data.`,
    );
  }
}

async function upsertSnapshot(args: {
  rosterId: string | null;
  studentId: string | null;
  termId: string;
  flags: { academicFlag: boolean; attendanceFlag: boolean; behavioralFlag: boolean };
  riskCount: number;
  riskLevel: RiskLevel;
}) {
  const where = args.rosterId
    ? { rosterId: args.rosterId, termId: args.termId }
    : { studentId: args.studentId, termId: args.termId };
  const existing = await prisma.riskSnapshot.findFirst({
    where,
    orderBy: { snapshotDate: "desc" },
    select: { id: true },
  });
  if (existing) {
    await prisma.riskSnapshot.update({
      where: { id: existing.id },
      data: {
        riskLevel: args.riskLevel,
        riskLevelRaw: args.riskLevel,
        riskLevelFinal: args.riskLevel,
        attendanceFlag: args.flags.attendanceFlag,
        attendanceFlagRaw: args.flags.attendanceFlag,
        riskCount: args.riskCount,
      },
    });
    return;
  }
  await prisma.riskSnapshot.create({
    data: {
      studentId: args.studentId,
      rosterId: args.rosterId,
      riskLevel: args.riskLevel,
      riskLevelRaw: args.riskLevel,
      riskLevelFinal: args.riskLevel,
      academicFlag: args.flags.academicFlag,
      attendanceFlag: args.flags.attendanceFlag,
      behavioralFlag: args.flags.behavioralFlag,
      academicFlagRaw: args.flags.academicFlag,
      attendanceFlagRaw: args.flags.attendanceFlag,
      behavioralFlagRaw: args.flags.behavioralFlag,
      riskCount: args.riskCount,
      termId: args.termId,
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
