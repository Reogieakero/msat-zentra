/**
 * Stage 4 — per-subject attendance for Terms 1 & 2, matching the published
 * timetable slots. Most learners attend ~98% of the time; a few are lower.
 */
import crypto from "node:crypto";
import { prisma, rng, TERMS, schoolDaysForTerm, isoDay } from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult } from "./stage2-learners.js";

export interface AttendanceResult {
  stats: Map<string, { present: number; total: number }>; // `${learnerId}|${termId}`
  totalRows: number;
  dailyAbsenceDates: Map<string, string[]>; // learnerId -> ISO dates absent (for reports)
}

export async function runStage4(core: CoreResult, learners: LearnerResult): Promise<AttendanceResult> {
  console.log("Stage 4: attendance…");
  const activeTerms = TERMS.filter((t) => t.n === 1 || t.n === 2);
  const stats = new Map<string, { present: number; total: number }>();
  const dailyAbsenceDates = new Map<string, string[]>();
  let buffer: any[] = [];
  let totalRows = 0;

  const flush = async () => {
    if (!buffer.length) return;
    await prisma.attendanceRecord.createMany({ data: buffer });
    totalRows += buffer.length;
    buffer = [];
  };

  for (const term of activeTerms) {
    const termId = core.terms[term.n];
    const days = schoolDaysForTerm(term.n);
    console.log(`  Term ${term.n}: ${days.length} school days`);

    for (const day of days) {
      const dow = day.getUTCDay(); // 1..5
      // Prepare per-section slots for this weekday
      for (const sec of learners.sections) {
        const slots = sec.slots.filter((s) => s.day === dow);
        if (!slots.length) continue;
        const assignments = sec.assignments[termId];

        // Daily disposition for every learner in the section (correlated across subjects).
        for (const learner of sec.learners) {
          const roll = rng.next();
          const absenceP = (1 - learner.attendanceRate) * 0.85;
          const lateP = (1 - learner.attendanceRate) * 0.1;
          let status: "present" | "absent" | "late" | "excused" = "present";
          if (roll < absenceP) status = "absent";
          else if (roll < absenceP + lateP) status = "late";
          else if (roll < absenceP + lateP + (1 - learner.attendanceRate) * 0.05) status = "excused";

          const statKey = `${learner.id}|${termId}`;
          const st = stats.get(statKey) ?? { present: 0, total: 0 };
          if (status === "absent") {
            const arr = dailyAbsenceDates.get(learner.id) ?? [];
            arr.push(isoDay(day));
            dailyAbsenceDates.set(learner.id, arr);
          }

          for (const slot of slots) {
            const assignment = assignments[slot.subjectId];
            const row: any = {
              id: crypto.randomUUID(),
              sectionId: sec.id,
              date: day,
              session: "AM",
              status,
              recordedBy: assignment.teacherId,
              termId,
              subjectId: slot.subjectId,
              assignmentId: assignment.assignmentId,
              slot: 1,
            };
            if (learner.isAdm) row.studentId = learner.profileUserId!;
            else row.rosterId = learner.id;
            buffer.push(row);
            st.total++;
            if (status === "present") st.present++;
          }
          stats.set(statKey, st);
          if (buffer.length >= 8000) await flush();
        }
      }
    }
    await flush();
    console.log(`  Term ${term.n} attendance flushed (total rows so far: ${totalRows})`);
  }

  const present = [...stats.values()].reduce((a, b) => a + b.present, 0);
  const total = [...stats.values()].reduce((a, b) => a + b.total, 0);
  console.log(`  AttendanceRecord: ${totalRows} (overall present ${((present / total) * 100).toFixed(2)}%)`);
  return { stats, totalRows, dailyAbsenceDates };
}
