"use client";

import {
  AlertTriangle,
  BookOpen,
  CalendarCheck2,
  GraduationCap,
} from "lucide-react";
import { Pill } from "@/components/ui/pill";
import { StatDeck } from "@/components/ui/stat-deck";
import type {
  CoordinatorCaseAcademics,
  CoordinatorCaseAcademicSubject,
} from "@/services/coordinator/coordinator.types";
import styles from "./coordinator-referral-detail-overlay.module.css";

function percent(value: number | null): string {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

function gradeValue(row: CoordinatorCaseAcademicSubject): number | null {
  return row.transmutedGrade ?? row.computedAverage;
}

function gradeTone(value: number | null): "good" | "warn" | "bad" | "muted" {
  if (value == null) return "muted";
  if (value < 75) return "bad";
  if (value < 85) return "warn";
  return "good";
}

function attendanceTone(
  value: number | null,
): "good" | "warn" | "bad" | "muted" {
  if (value == null) return "muted";
  if (value < 0.8) return "bad";
  if (value < 0.9) return "warn";
  return "good";
}

function termLabel(academics: CoordinatorCaseAcademics): string {
  const term = academics.term;
  if (!term) return "Case term";
  return `Term ${term.termNumber} · ${term.schoolYear}`;
}

/**
 * Read-only academic snapshot for the ADM case drawer: the learner's final
 * grades for the case term and the attendance marks behind them, per subject.
 * The coordinator uses it to judge the case without leaving the referral.
 */
export function CoordinatorCaseAcademicsPanel({
  academics,
  student,
  lrn,
  section,
  grade,
}: {
  academics: CoordinatorCaseAcademics | null;
  student: string;
  lrn: string;
  section: string;
  grade: string;
}) {
  if (!academics) {
    return (
      <p className={styles.formEmpty}>
        No academic record is available for {student || "this learner"} yet.
      </p>
    );
  }

  const { attendance, subjects } = academics;
  const hasAnyRecord = academics.hasGrades || attendance.hasMarks;

  const gradedRows = subjects.filter((row) => gradeValue(row) != null);
  const attendanceRows = subjects.filter((row) => row.attendance.total > 0);
  const atRiskRows = subjects.filter((row) => {
    const grade = gradeValue(row);
    return (
      (grade != null && grade < 75) ||
      (row.attendanceRate != null && row.attendanceRate < 0.8)
    );
  });

  const attendanceRatePct =
    attendance.rate == null ? "—" : Math.round(attendance.rate * 100);
  const averageTone = gradeTone(academics.average);
  const attendanceSummaryTone = attendanceTone(attendance.rate);

  const segments = (
    [
      ["present", attendance.present],
      ["late", attendance.late],
      ["excused", attendance.excused],
      ["absent", attendance.absent],
    ] as const
  )
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({
      status,
      count,
      share: attendance.total > 0 ? (count / attendance.total) * 100 : 0,
    }));

  return (
    <div className={styles.academics}>
      <div className={styles.academicsHead}>
        <p className={styles.academicsTitle}>Academic snapshot</p>
        <Pill tone="neutral" className="shrink-0">
          Read-only
        </Pill>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
        <span>
          LRN:{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {lrn || "—"}
          </span>
        </span>
        <span aria-hidden className="text-border">
          |
        </span>
        <span>
          Section:{" "}
          <span className="font-semibold text-foreground">
            {section || "—"}
          </span>
        </span>
        <span aria-hidden className="text-border">
          |
        </span>
        <span>
          Grade level:{" "}
          <span className="font-semibold text-foreground">{grade || "—"}</span>
        </span>
        <span aria-hidden className="text-border">
          |
        </span>
        <span>
          Term:{" "}
          <span className="font-semibold text-foreground">
            {academics.term ? termLabel(academics) : "—"}
          </span>
        </span>
      </p>

      <StatDeck
        ariaLabel={`Academic snapshot for ${student || "the learner"}`}
        columns={4}
        items={[
          {
            key: "average",
            icon: GraduationCap,
            label: "Term average",
            unit: academics.average == null ? "" : "/100",
            value:
              academics.average == null
                ? "—"
                : Number(academics.average.toFixed(2)),
            hint:
              gradedRows.length > 0
                ? `Across ${gradedRows.length} recorded ${
                    gradedRows.length === 1 ? "subject" : "subjects"
                  }`
                : "No grades recorded",
            tone:
              averageTone === "bad"
                ? "red"
                : averageTone === "warn"
                  ? "amber"
                  : averageTone === "good"
                    ? "green"
                    : undefined,
            meter:
              academics.average == null
                ? undefined
                : Math.max(0, Math.min(100, academics.average)),
          },
          {
            key: "attendance",
            icon: CalendarCheck2,
            label: "Attendance",
            unit: attendance.rate == null ? "" : "%",
            value: attendanceRatePct,
            hint: attendance.hasMarks
              ? `${attendance.present} present of ${attendance.total} meetups`
              : "No meetups yet",
            tone:
              attendanceSummaryTone === "bad"
                ? "red"
                : attendanceSummaryTone === "warn"
                  ? "amber"
                  : attendanceSummaryTone === "good"
                    ? "green"
                    : undefined,
            meter:
              attendance.rate == null
                ? undefined
                : Math.round(attendance.rate * 100),
          },
          {
            key: "subjects",
            icon: BookOpen,
            label: "Subjects on record",
            unit: subjects.length === 1 ? "subject" : "subjects",
            value: subjects.length,
            hint: `${gradedRows.length} with grades · ${attendanceRows.length} with attendance`,
          },
          {
            key: "attention",
            icon: AlertTriangle,
            label: "Needs attention",
            unit: atRiskRows.length === 1 ? "subject" : "subjects",
            value: atRiskRows.length,
            hint:
              atRiskRows.length > 0
                ? "Grade or attendance below cut-off"
                : "All clear at the cut-off",
            tone: atRiskRows.length > 0 ? "red" : "green",
          },
        ]}
      />

      {attendance.hasMarks ? (
        <div className={styles.attendanceCard}>
          <div className={styles.attendanceCardHead}>
            <p className={styles.academicsSectionTitle}>
              Attendance composition
            </p>
            <span className={styles.attendanceOverall}>
              {percent(attendance.rate)}
            </span>
          </div>
          <div
            className={styles.attendanceBar}
            role="img"
            aria-label={`Attendance: ${attendance.present} present, ${attendance.late} late, ${attendance.excused} excused, ${attendance.absent} absent out of ${attendance.total} meetups`}
          >
            {segments.map((segment) => (
              <span
                key={segment.status}
                className={styles.attendanceBarSegment}
                data-tone={segment.status}
                style={{ width: `${segment.share}%` }}
              />
            ))}
          </div>
          <div className={styles.attendanceLegend}>
            {segments.map((segment) => (
              <span
                key={segment.status}
                className={styles.attendanceChip}
                data-tone={segment.status}
              >
                <span className={styles.attendanceChipDot} aria-hidden />
                {segment.status[0].toUpperCase() + segment.status.slice(1)}{" "}
                {segment.count}
              </span>
            ))}
            {attendance.legacy.total > 0 ? (
              <span className={styles.academicNote}>
                Includes {attendance.legacy.total} legacy AM/PM mark
                {attendance.legacy.total === 1 ? "" : "s"} with no subject.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {hasAnyRecord ? (
        <div className={styles.academicTableWrap}>
          <table className={styles.academicTable}>
            <thead>
              <tr>
                <th scope="col">Subject</th>
                <th scope="col">Grade</th>
                <th scope="col">Attendance</th>
              </tr>
            </thead>
            <tbody>
              {subjects.map((row) => {
                const value = gradeValue(row);
                const tone = gradeTone(value);
                const rowAttendanceTone = attendanceTone(row.attendanceRate);
                const atRisk =
                  (value != null && value < 75) ||
                  (row.attendanceRate != null && row.attendanceRate < 0.8);
                return (
                  <tr key={row.subjectId} data-risk={atRisk || undefined}>
                    <td>
                      <span className={styles.academicSubject}>
                        {row.subjectName}
                      </span>
                      {row.subjectCode ? (
                        <span className={styles.academicSubjectCode}>
                          {row.subjectCode}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <div className={styles.gradeCell}>
                        <span
                          className={styles.academicGrade}
                          data-tone={tone}
                        >
                          {value == null ? "—" : value.toFixed(2)}
                        </span>
                        {value == null ? (
                          <span className={styles.academicMuted}>No grade</span>
                        ) : (
                          <Pill
                            tone={row.isFinal ? "green" : "neutral"}
                            label="Grade status"
                          >
                            {row.isFinal ? "Final" : "In progress"}
                          </Pill>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className={styles.attendanceCell}>
                        <div className={styles.attendanceCellTop}>
                          <span
                            className={styles.academicAttendanceRate}
                            data-tone={rowAttendanceTone}
                          >
                            {percent(row.attendanceRate)}
                          </span>
                          <span className={styles.academicCounts}>
                            {row.attendance.total > 0
                              ? `${row.attendance.present}/${row.attendance.total} present`
                              : "No marks"}
                          </span>
                        </div>
                        <span className={styles.miniTrack} aria-hidden>
                          <span
                            className={styles.miniTrackFill}
                            data-tone={rowAttendanceTone}
                            style={{
                              width: `${
                                row.attendanceRate == null
                                  ? 0
                                  : Math.round(row.attendanceRate * 100)
                              }%`,
                            }}
                          />
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.formEmpty}>
          No grades or attendance recorded for this learner in the case term
          yet.
        </p>
      )}
    </div>
  );
}
