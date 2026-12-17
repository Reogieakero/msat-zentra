"use client";

import { BookOpen, KanbanSquare } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import boardStyles from "../../list/components/advisory-insight-board.module.css";
import type { AdviseeRow } from "@/services/teacher/advisory.types";

export interface GradeSubject {
  name: string;
  code: string;
}

export function gradeOf(student: AdviseeRow, subject: string): number | null {
  const g = (student.liveGrades ?? []).find((x) => x.subject === subject);
  return g ? g.average : null;
}

export function generalAverageOf(
  student: AdviseeRow,
  subjects: { name: string }[],
): number | null {
  const values: number[] = [];
  for (const s of subjects) {
    const v = gradeOf(student, s.name);
    if (v !== null) values.push(v);
  }
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function academicRiskOf(
  student: AdviseeRow,
  subjects: { name: string }[],
): "Low" | "Moderate" | null {
  const average = generalAverageOf(student, subjects);
  if (average === null) return null;
  return average < 75 ? "Moderate" : "Low";
}

/**
 * Right-side grades board. Same kanban look as the advisory list's Student
 * insight board and the attendance board: amber header pills, a plain section
 * with an uppercase lane head, and a 4-per-row card grid of subject lanes.
 */
export function AdvisoryGradesBoard({
  student,
  subjects,
  bare = false,
}: {
  student: AdviseeRow | null;
  subjects: GradeSubject[];
  bare?: boolean;
}) {
  if (!student) {
    return (
      <div
        className={`${boardStyles.board} ${bare ? boardStyles.bare : ""}`}
        aria-label="Student grades"
      >
        <header className={boardStyles.boardHead}>
          <span className={boardStyles.boardIcon} aria-hidden>
            <KanbanSquare size={18} />
          </span>
          <div className="min-w-0">
            <h2 className={boardStyles.boardTitle}>Student grades</h2>
            <p className={boardStyles.boardSub}>Select a row on the left to inspect</p>
          </div>
        </header>
        <p className={boardStyles.empty}>No student selected.</p>
      </div>
    );
  }

  const average = generalAverageOf(student, subjects);
  const dotColor =
    average === null
      ? "#f59e0b"
      : average >= 90
        ? "#22c55e"
        : average >= 80
          ? "#f59e0b"
          : "#ef4444";

  return (
    <div
      className={`${boardStyles.board} ${bare ? boardStyles.bare : ""}`}
      aria-label={`Grades for ${student.name}`}
    >
      <header className={boardStyles.boardHead}>
        <span className={boardStyles.boardIcon} aria-hidden>
          <BookOpen size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className={boardStyles.boardTitle}>Student grades</h2>
          <p className={boardStyles.boardSub}>
            Overall average and live grades per subject
          </p>
        </div>
        <GlassCard className="shrink-0" intensity={4}>
          <div className={boardStyles.statusCard}>
            <span className={boardStyles.statusLabel}>Overall average</span>
            <span
              className={`${boardStyles.statusValue} ${boardStyles.statusBig} ${
                average === null
                  ? "text-muted-foreground"
                  : average >= 90
                    ? "text-green-600 dark:text-green-500"
                    : average >= 80
                      ? "text-amber-600 dark:text-amber-500"
                      : "text-red-600 dark:text-red-500"
              }`}
            >
              {average === null ? "No data" : average.toFixed(1)}
            </span>
          </div>
        </GlassCard>
      </header>

      <section className={boardStyles.plainSection} aria-label="Live average per subject">
        <header className={boardStyles.laneHead}>
          <span
            className={boardStyles.laneDot}
            style={{ background: dotColor }}
            aria-hidden
          />
          <h3 className={boardStyles.laneTitle}>Live average per subject</h3>
        </header>
        {subjects.length === 0 ? (
          <p className={boardStyles.empty}>No subjects linked to this section yet.</p>
        ) : (
          <ul className={boardStyles.dataList} key={student.studentId}>
            <li className={boardStyles.dataListHead} aria-hidden>
              <span>Subject</span>
              <span>Code</span>
              <span className="text-right">Live average</span>
              <span className="text-right">Source</span>
            </li>
            {subjects.map((subject) => {
              const value = gradeOf(student, subject.name);
              const connected = value !== null;
              return (
                <li
                  key={subject.name}
                  className={boardStyles.dataRow}
                  aria-label={
                    connected
                      ? `${subject.name} live average ${value.toFixed(1)}`
                      : `${subject.name}: not connected`
                  }
                >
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
                    className={`text-right text-[13px] font-semibold tabular-nums ${
                      connected ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {connected ? value.toFixed(1) : "—"}
                  </span>
                  <span className="text-right text-[12px] text-muted-foreground">
                    {connected ? "Live average of recorded scores" : "Not connected"}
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
