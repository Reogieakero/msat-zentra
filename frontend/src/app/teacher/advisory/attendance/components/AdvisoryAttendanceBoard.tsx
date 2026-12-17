"use client";

import { BookOpen, CalendarClock, KanbanSquare } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import boardStyles from "../../list/components/advisory-insight-board.module.css";

export interface AttendanceMatrixSubject {
  id: string;
  name: string;
  code: string;
}

export interface AttendanceMatrixStudent {
  studentId: string;
  name: string;
  lrn: string;
  /** Persisted sprite mascot (StudentMascot pool); null falls back to the derived one. */
  mascot: string | null;
  /** Transferees are rated from their enlistment date, not the term start. */
  learnerType?: "regular" | "transferee" | null;
  rates: Record<string, number | null>;
  /** Elapsed meetups in this learner's own window, per subject. */
  meetups?: Record<string, number>;
  /** Meetups attended out of `meetups`, per subject. */
  presentMeetups?: Record<string, number>;
}

/** Mean present rate across subjects that actually have marks. */
export function attendanceOverall(
  rates: Record<string, number | null>,
  subjectCount: number,
): number | null {
  if (subjectCount === 0) return null;
  const values = Object.values(rates).filter(
    (r): r is number => typeof r === "number" && Number.isFinite(r),
  );
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function attendanceRateClass(rate: number | null): string {
  if (rate === null) return "text-muted-foreground";
  if (rate >= 0.9) return "text-green-600 dark:text-green-500";
  if (rate >= 0.75) return "text-amber-600 dark:text-amber-500";
  return "text-red-600 dark:text-red-500";
}

function attendanceBarClass(rate: number): string {
  if (rate >= 0.9) return "bg-green-500";
  if (rate >= 0.75) return "bg-amber-500";
  return "bg-red-500";
}

function attendanceDot(rate: number): string {
  if (rate >= 0.9) return "#22c55e";
  if (rate >= 0.75) return "#f59e0b";
  return "#ef4444";
}

/**
 * Right-side attendance board. Same kanban look as the advisory list's
 * Student insight board: amber header pills, a plain section with an
 * uppercase lane head, and a 4-per-row card grid of subject lanes.
 */
export function AdvisoryAttendanceBoard({
  student,
  subjects,
  bare = false,
}: {
  student: AttendanceMatrixStudent | null;
  subjects: AttendanceMatrixSubject[];
  bare?: boolean;
}) {
  if (!student) {
    return (
      <div
        className={`${boardStyles.board} ${bare ? boardStyles.bare : ""}`}
        aria-label="Student attendance"
      >
        <header className={boardStyles.boardHead}>
          <span className={boardStyles.boardIcon} aria-hidden>
            <KanbanSquare size={18} />
          </span>
          <div className="min-w-0">
            <h2 className={boardStyles.boardTitle}>Student attendance</h2>
            <p className={boardStyles.boardSub}>Select a row on the left to inspect</p>
          </div>
        </header>
        <p className={boardStyles.empty}>No student selected.</p>
      </div>
    );
  }

  const overall = attendanceOverall(student.rates, subjects.length);
  const hasMarks = overall !== null;
  const overallPct = overall === null ? null : Math.round(overall * 100);

  return (
    <div
      className={`${boardStyles.board} ${bare ? boardStyles.bare : ""}`}
      aria-label={`Attendance for ${student.name}`}
    >
      <header className={boardStyles.boardHead}>
        <span className={boardStyles.boardIcon} aria-hidden>
          <CalendarClock size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className={boardStyles.boardTitle}>Student attendance</h2>
          <p className={boardStyles.boardSub}>
            Overall present rate and meetups per subject
          </p>
        </div>
        <GlassCard className="shrink-0" intensity={4}>
          <div className={boardStyles.statusCard}>
            <span className={boardStyles.statusLabel}>Overall present rate</span>
            <span
              className={`${boardStyles.statusValue} ${boardStyles.statusBig} ${attendanceRateClass(overall)}`}
            >
              {hasMarks ? `${overallPct}%` : "No data"}
            </span>
          </div>
        </GlassCard>
      </header>

      <section className={boardStyles.plainSection} aria-label="Present rate per subject">
        <header className={boardStyles.laneHead}>
          <span
            className={boardStyles.laneDot}
            style={{ background: overall !== null ? attendanceDot(overall) : "#f59e0b" }}
            aria-hidden
          />
          <h3 className={boardStyles.laneTitle}>Present rate per subject</h3>
        </header>
        {subjects.length === 0 ? (
          <p className={boardStyles.empty}>No subjects linked to this section yet.</p>
        ) : (
          <ul className={boardStyles.dataList} key={student.studentId}>
            <li className={boardStyles.dataListHead} aria-hidden>
              <span>Subject</span>
              <span>Code</span>
              <span className="text-right">Present rate</span>
              <span className="text-right">Meetups</span>
            </li>
            {subjects.map((subject) => {
              const rate = student.rates[subject.id] ?? null;
              const pct = rate === null ? null : Math.round(rate * 100);
              const meetups = student.meetups?.[subject.id] ?? 0;
              const attended = student.presentMeetups?.[subject.id] ?? 0;
              return (
                <li key={subject.id} className={boardStyles.dataRow}>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={boardStyles.colIcon} aria-hidden>
                      <BookOpen size={18} />
                    </span>
                    <span
                      className="block truncate text-[13px] font-semibold text-foreground"
                      title={subject.name}
                    >
                      {subject.name}
                    </span>
                  </span>
                  <span className="truncate text-[12px] font-medium text-muted-foreground" title={subject.code}>
                    {subject.code}
                  </span>
                  <span
                    className="flex items-center justify-end gap-2"
                    aria-label={
                      pct === null
                        ? `${subject.name} has no attendance marks yet`
                        : `${subject.name} present rate ${pct} percent`
                    }
                  >
                    {rate === null ? (
                      <span className="text-[12px] text-muted-foreground">No marks yet</span>
                    ) : (
                      <>
                        <span className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
                          <span
                            className={`block h-full rounded-full ${attendanceBarClass(rate)}`}
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                        <span className={`text-[12px] font-semibold tabular-nums ${attendanceRateClass(rate)}`}>
                          {pct}%
                        </span>
                      </>
                    )}
                  </span>
                  <span className="text-right text-[12px] tabular-nums text-muted-foreground">
                    {meetups === 0
                      ? "No meetups elapsed yet"
                      : `${attended} of ${meetups} meetup${meetups === 1 ? "" : "s"} present`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
