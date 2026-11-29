"use client";

import * as React from "react";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { Pill } from "@/components/ui/pill";
import { SectionWorkspaceTable } from "@/app/admin/academics/schedule/components/section-workspace-table";
import { ScheduleTemplateGrid } from "@/app/admin/academics/schedule/components/ScheduleTemplateGrid";
import type { SlotValue } from "@/app/admin/academics/schedule/components/SlotEntryDialog";
import { buildTimetable, type DayConfig } from "@/components/schedule/schedule-time";
import {
  SECTION_CARD_STATUS_META,
  sectionCardStatus,
} from "@/components/schedule/SectionScheduleCard";
import { scheduleTone } from "@/lib/labels/status-tone";

export interface PrincipalScheduleEntry {
  day: number;
  period: number;
  status: "DRAFT" | "SUBMITTED" | "APPROVED";
  subject: { id: string; name: string; code: string; category: string };
  teacherName: { id: string; name: string } | null;
}

export interface PrincipalScheduleSection {
  id: string;
  name: string;
  gradeLevel: string;
  adviser: { fullName: string } | null;
  _count: { students: number };
  timetableEntries: PrincipalScheduleEntry[];
}

/** The principal never edits a grid — both handlers are inert. */
const NOOP = () => {};
const NO_CONFLICTS = new Set<string>();
const NO_STAGED = new Set<string>();

function gradeNumber(grade: string): number {
  return Number(grade.replace(/\D/g, "")) || 0;
}

/**
 * Principal timetable desk — the administrator's timetable workspace in
 * read-only form: the section list table opens a section's published weekly
 * grid inline, on this route. There is no add/edit/publish action here; the
 * administrator desk owns the grid.
 */
export function ScheduleWorkspace({
  sections,
  config,
  section,
  onOpen,
  onBackToList,
}: {
  sections: PrincipalScheduleSection[];
  config: DayConfig | null;
  /** The section whose grid is open, or null for the list. */
  section: PrincipalScheduleSection | null;
  onOpen: (id: string) => void;
  onBackToList: () => void;
}) {
  const rows = React.useMemo(() => (config ? buildTimetable(config) : []), [config]);

  const cells = React.useMemo(() => {
    const next: Record<string, SlotValue | null> = {};
    for (const entry of section?.timetableEntries ?? []) {
      next[`${entry.day}:${entry.period}`] = {
        subjectId: entry.subject.id,
        teacherNameId: entry.teacherName?.id ?? null,
      };
    }
    return next;
  }, [section]);

  const subjects = React.useMemo(() => {
    const map = new Map<string, PrincipalScheduleEntry["subject"]>();
    for (const entry of section?.timetableEntries ?? []) {
      map.set(entry.subject.id, entry.subject);
    }
    return Array.from(map.values());
  }, [section]);

  const teachers = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string | null }>();
    for (const entry of section?.timetableEntries ?? []) {
      if (!entry.teacherName) continue;
      map.set(entry.teacherName.id, { ...entry.teacherName, code: null });
    }
    return Array.from(map.values());
  }, [section]);

  // One-subject-one-teacher ownership, so the read-only slot shows the teacher
  // that owns the subject instead of a blank line.
  const subjectTeacherMap = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const entry of section?.timetableEntries ?? []) {
      if (!entry.teacherName) continue;
      const list = map[entry.subject.id] ?? [];
      if (!list.includes(entry.teacherName.id)) list.push(entry.teacherName.id);
      map[entry.subject.id] = list;
    }
    return map;
  }, [section]);

  if (!section) {
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              aria-hidden
            >
              <CalendarDays size={14} />
            </span>
            <p className="text-[13px] leading-tight font-semibold">Section workspace</p>
          </div>
        </div>

        <SectionWorkspaceTable
          sections={sections}
          activeId=""
          activeLabel="Open grid"
          onSelect={onOpen}
        />
      </div>
    );
  }

  const status = sectionCardStatus(section.timetableEntries);
  const statusMeta = SECTION_CARD_STATUS_META[status];
  const slotCount = section.timetableEntries.length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <Button
          variant="outline"
          className="h-6 shrink-0 gap-1 px-2 text-[12px]"
          onClick={onBackToList}
          title="Back to the section list"
        >
          <ArrowLeft size={12} aria-hidden />
          Section list
        </Button>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5" role="status">
          <Pill tone={scheduleTone(status)} label="Timetable status">
            {statusMeta.label}
          </Pill>
        </span>
      </div>

      {!config ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load the school-day configuration for this term.
        </p>
      ) : (
        <KanbanBoard
          title={`Timetable — ${section.name} | Grade ${gradeNumber(section.gradeLevel)}`}
          icon={
            <span className="text-amber-500" aria-hidden>
              <CalendarDays size={14} />
            </span>
          }
          count={`${slotCount} slot${slotCount === 1 ? "" : "s"}`}
          ariaLabel="Timetable slots"
          boardLabel={`${section.name} timetable, ${slotCount} published slot${
            slotCount === 1 ? "" : "s"
          }`}
          footer={
            <p className="px-1 text-xs text-muted-foreground">
              Published timetable — the official record for this term. This desk is read-only;
              the administrator edits and publishes the grid.
            </p>
          }
        >
          <ScheduleTemplateGrid
            rows={rows}
            cells={cells}
            subjects={subjects}
            teachers={teachers}
            subjectTeacherMap={subjectTeacherMap}
            conflictedCells={NO_CONFLICTS}
            stagedKeys={NO_STAGED}
            isLocked
            saving={false}
            onChange={NOOP}
            onClear={NOOP}
          />
        </KanbanBoard>
      )}
    </>
  );
}
