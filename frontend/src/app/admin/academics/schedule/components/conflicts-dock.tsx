"use client";

import { Fragment, useState } from "react";
import { AlertTriangle, CalendarDays, ChevronDown, ChevronUp, Clock3, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WEEK_LABELS_FULL } from "@/services/teacher/schedule";
import { buildTimetable, formatClock, type DayConfig } from "@/components/schedule/schedule-time";
import type { TemplateConflict } from "./use-schedule-conflicts";

const MAX_ROWS = 8;

/** "7:30–8:30 AM" — the clock window that slot occupies, so the warning reads like a timetable. */
function slotRange(config: DayConfig | null | undefined, period: number): string | null {
  if (!config) return null;
  const row = buildTimetable(config).find((r) => r.kind === "period" && r.periodIndex === period);
  if (!row || row.kind !== "period") return null;
  const start = formatClock(row.startMin);
  const end = formatClock(row.endMin);
  const suffix = end.slice(-2);
  const startTime = start.slice(0, -3);
  const endTime = end.slice(0, -3);
  return `${startTime}–${endTime} ${suffix}`;
}

function Subject({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>;
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded border border-border bg-muted/50 px-1 py-px font-medium text-foreground">
      {children}
    </span>
  );
}

function joinNodes(nodes: React.ReactNode[]): React.ReactNode {
  return nodes.map((n, i) => (
    <Fragment key={i}>
      {i > 0 ? (i === nodes.length - 1 ? (nodes.length > 2 ? ", and " : " and ") : ", ") : null}
      {n}
    </Fragment>
  ));
}

function describeConflict(c: TemplateConflict): React.ReactNode {
  if (c.sections.length === 0) {
    return <>Has a conflict in this slot.</>;
  }
  const subjects = [...new Set(c.sections.map((s) => s.subjectName))];
  if (subjects.length === 1) {
    return (
      <>
        Teaches <Subject>{subjects[0]}</Subject> in both{" "}
        {joinNodes(c.sections.map((s) => <Section key={s.sectionId}>{s.sectionName}</Section>))}.
      </>
    );
  }
  return (
    <>
      Double-booked with{" "}
      {joinNodes(
        c.sections.map((s) => (
          <span key={s.sectionId} className="inline-flex items-center gap-1">
            <Subject>{s.subjectName}</Subject>
            <Section>{s.sectionName}</Section>
          </span>
        )),
      )}
      .
    </>
  );
}

interface Props {
  conflicts: TemplateConflict[];
  dayConfig?: DayConfig | null;
}

export function ConflictsDock({ conflicts, dayConfig }: Props) {
  const [minimized, setMinimized] = useState(false);
  const [hidden, setHidden] = useState(false);

  if (conflicts.length === 0 || hidden) return null;

  const shown = conflicts.slice(0, MAX_ROWS);
  const rest = conflicts.length - shown.length;
  const teacherCount = new Set(conflicts.map((c) => c.teacherNameId)).size;
  const dayCount = new Set(conflicts.map((c) => c.day)).size;
  const title = "Teacher time conflicts (warn-allow — already saved)";

  return (
    <div
      className="fixed bottom-4 left-4 z-[45] flex w-80 flex-col overflow-hidden rounded-lg border border-amber-500/35 bg-card text-card-foreground shadow-xl shadow-black/10 sm:w-96"
      role="alert"
      aria-live="polite"
      aria-label={title}
    >
      <div className="flex items-center gap-2.5 border-b border-amber-500/25 bg-gradient-to-r from-amber-500/12 via-amber-500/5 to-transparent px-3 py-2.5">
        <span
          aria-hidden
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        >
          <AlertTriangle size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-sans text-xs font-semibold text-foreground" title={title}>
            Teacher time conflicts
          </p>
          <p className="truncate font-sans text-xs text-muted-foreground">
            Warn-allow · already saved
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-sans text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
          {conflicts.length}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 shrink-0 px-2"
          onClick={() => setMinimized((m) => !m)}
          aria-label={minimized ? "Expand time conflicts" : "Minimize time conflicts"}
        >
          {minimized ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 shrink-0 px-2"
          onClick={() => setHidden(true)}
          aria-label="Dismiss time conflicts"
        >
          <X size={14} aria-hidden />
        </Button>
      </div>

      {!minimized ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/70 bg-muted/30 px-3 py-1.5 font-sans text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Users size={12} aria-hidden className="text-amber-600 dark:text-amber-400" />
              <span className="font-semibold tabular-nums text-foreground">{teacherCount}</span>
              {teacherCount === 1 ? "teacher" : "teachers"}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={12} aria-hidden className="text-amber-600 dark:text-amber-400" />
              <span className="font-semibold tabular-nums text-foreground">{dayCount}</span>
              {dayCount === 1 ? "day" : "days"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock3 size={12} aria-hidden className="text-amber-600 dark:text-amber-400" />
              <span className="font-semibold tabular-nums text-foreground">{conflicts.length}</span>
              {conflicts.length === 1 ? "slot" : "slots"}
            </span>
          </div>

          <div className="h-64 space-y-1.5 overflow-y-auto p-2">
            <ul className="space-y-1.5">
              {shown.map((c) => {
                const weekday = WEEK_LABELS_FULL[c.day - 1] ?? `Day ${c.day}`;
                const range = slotRange(dayConfig, c.period);
                return (
                  <li
                    key={`${c.teacherNameId}:${c.day}:${c.period}`}
                    className="grid grid-cols-[4.75rem_1fr] gap-2 rounded-md border border-border/70 bg-background/60 px-2 py-1.5"
                  >
                    <div className="flex flex-col gap-0.5 border-r border-border/60 pr-2">
                      <span className="font-sans text-xs font-semibold text-amber-700 dark:text-amber-400">
                        {weekday}
                      </span>
                      <span className="font-sans text-xs tabular-nums text-muted-foreground">
                        {range ?? `Period ${c.period + 1}`}
                      </span>
                    </div>
                    <p className="min-w-0 font-sans text-xs leading-relaxed text-muted-foreground">
                      <span className="font-semibold text-foreground">{c.teacherName}</span>{" "}
                      {describeConflict(c)}
                    </p>
                  </li>
                );
              })}
            </ul>
            {rest > 0 ? (
              <p className="px-1 pb-0.5 font-sans text-xs text-muted-foreground">…and {rest} more</p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
