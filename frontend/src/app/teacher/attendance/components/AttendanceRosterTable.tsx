"use client";
import * as React from "react";
import { useTeacherInvalidate } from "../../components/use-teacher-invalidate";
import {
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type VisibilityState,
} from "@tanstack/react-table";
import { Users } from "lucide-react";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { assignUniqueMascots } from "@/app/teacher/grading/[assignmentId]/components/mascot-assignment";
import { compareSurnameFirst, formatSurnameFirst } from "@/lib/names";
import { Button } from "@/components/ui/button";
import { TeacherSearchField, searchEmptyMessage } from "@/app/teacher/components/TeacherSearchField";
import { ShimmerSkeleton } from "@/components/ui/shimmer-skeleton";
import { toast } from "@/components/ui/sonner";
import { useDock } from "@/components/dock/dock-store";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { Pill } from "@/components/ui/pill";
import { InsightCallout } from "@/components/ui/insight-callout";
import rowStyles from "@/components/ui/row-list.module.css";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/useSession";
import { useTerm } from "@/lib/term/TermContext";
import { MARKS_STALE_MS, DEFAULT_MEETUP_DAYS, fetchSheetMarks, phTodayKey, sheetMarksKey, submitSheet, useMeetupDates, useSheetMarks, useSheetOwner } from "@/services/teacher/attendance.service";
import { apiErrorMessage } from "@/lib/api/errors";
import type { SheetContext, SheetStatus } from "@/services/teacher/attendance.types";
import { MeetupBlocksCell, StatusBoxes } from "./status-boxes";
import { useRosterMarks } from "./use-roster-marks";
import { SaveAttendanceKanban } from "./save-attendance-dialog";
import boardStyles from "./attendance-sheet.module.css";
interface RosterRow {
  id: string;
  name: string;
  lrn: string;
  rate: number | null;
  status: SheetStatus | null;
  impliedAbsent?: boolean;
  admExempt: boolean;
}
export interface AttendanceLive {
  locked: boolean;
  tone: "lock" | "info";
  message: string | null;
  nowMin: number;
  todayKey: string;
  todayEnd: number | null;
}
export interface BlocksInfo {
  dates: string[];
  statusOf: (id: string, date: string) => SheetStatus | null;
  pastDue: (date: string) => boolean;
  loading: boolean;
  hasTerm: boolean;
}
const DAY_RANK: Record<SheetStatus, number> = { present: 0, excused: 1, late: 2, absent: 3 };

const EMPTY_STUDENTS: SheetContext["students"] = [];
const EMPTY_MEETUP_DATES: string[] = [];

/* Row pills mirror the overview At-Risk RowList tones. */
const PILL_BASE =
  "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[12px] font-medium";

const MARK_PILL: Record<SheetStatus, { label: string; tone: string }> = {
  present: { label: "Present", tone: "border-green-500 bg-green-500/10 text-green-600 dark:text-green-400" },
  absent: { label: "Absent", tone: "border-red-500 bg-red-500/10 text-red-600 dark:text-red-400" },
  late: { label: "Late", tone: "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  excused: { label: "Excused", tone: "border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-400" },
};
const UNMARKED_PILL = "border-border bg-muted text-muted-foreground";

function ratePillTone(rate: number): string {
  if (rate >= 0.9) return "border-green-500 bg-green-500/10 text-green-700 dark:text-green-400";
  if (rate >= 0.75) return "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  return "border-red-500 bg-red-500/10 text-red-700 dark:text-red-400";
}

/**
 * Board-shaped loading state for the roster. It reuses the real board shell
 * and the real `row-list` grid (status pill, `|`, mascot + name + LRN pill,
 * rate pill + four status boxes) so the header, footer, gutters and row height
 * are identical before and after the data lands.
 */
export function AttendanceRosterSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <KanbanBoard
      title="Class attendance"
      className={boardStyles.board}
      icon={
        <span className="text-amber-500" aria-hidden>
          <Users size={14} />
        </span>
      }
      actions={<ShimmerSkeleton className="h-8 w-40 rounded-[16px] sm:w-48" />}
      description={<ShimmerSkeleton className="h-3 w-72 max-w-full" />}
      footer={
        <div className="flex items-center justify-between gap-2 px-1 pb-1">
          <ShimmerSkeleton className="h-4 w-20" />
          <ShimmerSkeleton className="h-6 w-20 rounded-md" />
        </div>
      }
      ariaLabel="Loading roster"
    >
      <ul
        className={`${rowStyles.list} ${rowStyles.listBleed}`}
        style={{ "--row-list-gutter": "0.625rem" } as React.CSSProperties}
        aria-busy="true"
        aria-label="Loading roster"
      >
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className={rowStyles.row} aria-hidden>
            <ShimmerSkeleton className="h-5 w-14 rounded-md" />
            <span className={rowStyles.sep}>|</span>
            <span className={rowStyles.titleCell}>
              <ShimmerSkeleton className="h-7 w-7 shrink-0 rounded-full" />
              <ShimmerSkeleton className="h-4 w-40 max-w-[40%]" />
              <ShimmerSkeleton className="h-5 w-28 rounded-md" />
            </span>
            <span className={rowStyles.metaCell}>
              <span className="flex items-center gap-1.5">
                <ShimmerSkeleton className="h-5 w-14 rounded-md" />
                <span className={rowStyles.sep}>|</span>
                {[0, 1, 2, 3].map((box) => (
                  <ShimmerSkeleton key={box} className="h-7 w-7 rounded-md" />
                ))}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </KanbanBoard>
  );
}

interface AttendanceRosterTableProps {
  date: string;
  subjectId: string | undefined;
  assignmentId?: string;
  slot: number;
  roster?: { ctx: SheetContext | null; pending: boolean; error: boolean; requestedSectionId?: string | null };
  meetupDays?: number[];
  live: AttendanceLive;
  blocksMode: boolean;
  onBlocksModeChange: (value: boolean) => void;
  /** Render the save action in the host drawer's footer instead of the board. */
  externalSave?: boolean;
  onSaveStateChange?: (state: {
    open: () => void;
    count: number;
    disabled: boolean;
  }) => void;
}
export function AttendanceRosterTable({ date, subjectId, assignmentId, slot, roster, meetupDays = DEFAULT_MEETUP_DAYS as unknown as number[], live, blocksMode, onBlocksModeChange, externalSave = false, onSaveStateChange }: AttendanceRosterTableProps) {
  const invalidateTeacher = useTeacherInvalidate();
  const queryClient = useQueryClient();
  const session = useSession();
  const { activeTerm } = useTerm();
  const teacherId = session?.sub ?? null;
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;
  const sectionId = roster?.ctx?.sectionId ?? null;
  const hasSection = !!sectionId;
  const marksQuery = useSheetMarks(date, subjectId, slot, sectionId);
  // One teacher owns a meetup: if someone else already saved this sheet, it is
  // read-only here (the API answers 409 MEETUP_TAKEN if a save slips through).
  const ownerQuery = useSheetOwner(date, subjectId, slot, sectionId);
  const ownedByOther = ownerQuery.data?.mine === false;
  const ownerName = ownerQuery.data?.submittedBy?.name ?? "another teacher";
  // The parent rebuilds the roster wrapper per render — read through to the
  // stable query-backed students array so downstream memos stay settled.
  const students = roster?.ctx?.students ?? EMPTY_STUDENTS;
  // Unique mascot per student — same pool/assignment as the gradebook
  // encode + score views so sprites stay stable per student.
  const mascotById = React.useMemo(
    () =>
      assignUniqueMascots(
        students.map((s) => ({ id: s.studentId, name: s.name, lrn: s.lrn })),
      ),
    [students],
  );
  const serverMarks = React.useMemo(() => marksQuery.data ?? {}, [marksQuery.data]);
  const switchingSection = !!roster?.requestedSectionId && sectionId !== roster.requestedSectionId;
  // With keepPreviousData, switching subject/slot/date serves the previous
  // sheet as placeholder — treat that as loading so the skeleton shows
  // instead of flashing the wrong sheet's marks. Same-key background
  // revalidates (real data present, not placeholder) render normally.
  const marksLoading =
    (marksQuery.fetchStatus !== "idle" && marksQuery.isPending) || marksQuery.isPlaceholderData;
  const loading = switchingSection || (roster?.pending ?? false) || marksLoading;
  const loadError = (roster?.error ?? false) || (hasSection && marksQuery.isError);
  const sheetKey = `${date}|${sectionId ?? "none"}|${subjectId ?? "none"}|${slot}`;
  const { marks, setMarks, pick, merged } = useRosterMarks(sheetKey, serverMarks);
  const dock = useDock();
  const dockRef = React.useRef(dock);
  React.useEffect(() => {
    dockRef.current = dock;
  }, [dock]);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const openSave = React.useCallback(() => {
    if (live.locked || ownedByOther) return;
    setSaveError(null);
    setSaveOpen(true);
  }, [live.locked, ownedByOther]);
  // Bulk mark every regular (non-ADM) learner on this sheet. Marks land in the
  // same dirty delta as individual picks, so nothing is saved until Save.
  const markAll = React.useCallback(
    (status: SheetStatus) => {
      setMarks((prev) => {
        const next = { ...prev };
        for (const s of students) {
          if (s.admExempt) continue;
          next[s.studentId] = status;
        }
        return next;
      });
    },
    [students, setMarks],
  );
  const { days: subjectDays, dateKeys, isPending: meetupPending, hasTerm: hasMeetupTerm } = useMeetupDates(sectionId ?? undefined, subjectId, meetupDays);
  const meetupDates = dateKeys ?? EMPTY_MEETUP_DATES;
  // Prefetch prev/next meetup dates so picker hops render instantly from
  // cache. Skips entries that are already fresh; save-path invalidation
  // (attendance-sheet-marks prefix) clears these on submit.
  // meetupDates identity is memoized upstream — depend on a joined key so a
  // new array with the same dates can't retrigger prefetches every render.
  const meetupDatesKey = meetupDates.join("|");
  React.useEffect(() => {
    if (!teacherId || !subjectId || !sectionId || meetupDates.length === 0) return;
    const idx = meetupDates.indexOf(date);
    if (idx < 0) return;
    for (const neighbor of [meetupDates[idx - 1], meetupDates[idx + 1]]) {
      if (!neighbor) continue;
      const key = sheetMarksKey(teacherId, neighbor, subjectId, slot, sectionId, termKey);
      const state = queryClient.getQueryState(key);
      if (state && Date.now() - state.dataUpdatedAt < MARKS_STALE_MS) continue;
      void queryClient.prefetchQuery({
        queryKey: key,
        queryFn: () => fetchSheetMarks(`${neighbor}T00:00:00Z`, subjectId, slot, sectionId),
        staleTime: MARKS_STALE_MS,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, teacherId, termKey, date, meetupDatesKey, subjectId, slot, sectionId]);
  const dayStatusByStudent = React.useMemo(() => {
    const map = new Map<string, Map<string, SheetStatus>>();
    for (const r of subjectDays?.records ?? []) {
      let m = map.get(r.key);
      if (!m) {
        m = new Map<string, SheetStatus>();
        map.set(r.key, m);
      }
      const prev = m.get(r.date);
      if (!prev || DAY_RANK[r.status] > DAY_RANK[prev]) m.set(r.date, r.status);
    }
    return map;
  }, [subjectDays]);
  const dayStatusOf = React.useCallback((id: string, day: string): SheetStatus | null => dayStatusByStudent.get(id)?.get(day) ?? null, [dayStatusByStudent]);
  const liveTodayKey = live.todayKey;
  const liveTodayEnd = live.todayEnd;
  const liveNowMin = live.nowMin;
  const blocksInfo = React.useMemo<BlocksInfo>(() => ({
    dates: meetupDates,
    statusOf: dayStatusOf,
    pastDue: (day: string) => day < liveTodayKey || (day === liveTodayKey && liveTodayEnd !== null && liveNowMin >= liveTodayEnd),
    loading: meetupPending,
    hasTerm: hasMeetupTerm,
  }), [meetupDates, dayStatusOf, meetupPending, hasMeetupTerm, liveTodayKey, liveTodayEnd, liveNowMin]);
  const data = React.useMemo<RosterRow[]>(() => {
    const elapsed = subjectDays?.elapsedDates
      ? subjectDays.elapsedDates
      : meetupDates.filter((d) => d <= live.todayKey);
    // Missing record means absent once the subject time is done: any past
    // meetup date, or today once today's class has ended.
    const sheetPastDue =
      date < live.todayKey ||
      (date === live.todayKey && live.todayEnd !== null && live.nowMin >= live.todayEnd);
    const ordered = [...students].sort((a, b) => {
      // Signed ADM cases sit under the list — they are attendance-exempt and
      // should never split the regular roster's surname order.
      const admA = a.admExempt ? 1 : 0;
      const admB = b.admExempt ? 1 : 0;
      if (admA !== admB) return admA - admB;
      return compareSurnameFirst(a.name, b.name);
    });
    return ordered.map((s) => {
      const admExempt = s.admExempt ?? false;
      const days = dayStatusByStudent.get(s.studentId);
      let present = 0;
      for (const d of elapsed) {
        if (days?.get(d) === "present") present += 1;
      }
      // Real saved status first; when nothing was ever recorded and the
      // meetup time has passed, display absent (implied, not saved).
      const saved = merged[s.studentId] ?? null;
      const impliedAbsent = saved === null && sheetPastDue;
      return { id: s.studentId, name: formatSurnameFirst(s.name), lrn: s.lrn, rate: admExempt || elapsed.length === 0 ? null : present / elapsed.length, status: admExempt ? null : saved ?? (sheetPastDue ? "absent" : null), impliedAbsent: admExempt ? false : impliedAbsent, admExempt };
    });
  }, [students, merged, meetupDates, dayStatusByStudent, live.todayKey, live.todayEnd, live.nowMin, date]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  // Data arrives surname-sorted; the header only filters by name now.
  const columns = React.useMemo<ColumnDef<RosterRow>[]>(
    () => [{ accessorKey: "name" }],
    [],
  );
  const effectiveVisibility = React.useMemo<VisibilityState>(
    () =>
      (blocksMode
        ? { name: true, rate: false, status: false, blocks: true }
        : { name: true, rate: true, status: true, blocks: false }) as VisibilityState,
    [blocksMode],
  );
  const table = useReactTable({ data, columns, getRowId: (row) => row.id, onColumnFiltersChange: setColumnFilters, getCoreRowModel: getCoreRowModel(), getFilteredRowModel: getFilteredRowModel(), state: { columnFilters, columnVisibility: effectiveVisibility } });
  // Dirty-only: send just the rows the teacher actually changed since the last
  // save (local pick differs from the server mark). Unmarked rows are never
  // submitted.
  const delta = React.useMemo(
    () =>
      data.filter(
        (d): d is RosterRow & { status: SheetStatus } =>
          !d.admExempt &&
          d.status !== null && marks[d.id] !== undefined && marks[d.id] !== serverMarks[d.id],
      ),
    [data, marks, serverMarks],
  );
  const deltaBreakdown = React.useMemo(() => {
    const c: Record<SheetStatus, number> = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const d of delta) c[d.status] += 1;
    return (Object.keys(c) as SheetStatus[]).filter((s) => c[s] > 0).map((s) => `${c[s]} ${s}`).join(", ");
  }, [delta]);
  // The drawer owns the save action when `externalSave` is set, so hand it the
  // current count/disabled state instead of rendering a second footer button.
  React.useEffect(() => {
    if (!externalSave || !onSaveStateChange) return;
    onSaveStateChange({
      open: openSave,
      count: delta.length,
      disabled: live.locked || ownedByOther || delta.length === 0,
    });
  }, [externalSave, onSaveStateChange, openSave, delta.length, live.locked, ownedByOther]);
  async function handleSaveConfirm() {
    const ctx = roster?.ctx ?? null;
    if (!ctx || !subjectId || saving) return;
    if (ownedByOther) {
      setSaveError(`This meetup was already submitted by ${ownerName} — one teacher per meetup.`);
      return;
    }
    if (delta.length === 0) {
      setSaveError("No changes to save — update at least one status first.");
      return;
    }
    // Shared Dock opens this tick and keeps settling even if the user
    // navigates away mid-flight.
    const count = delta.length;
    const summary = deltaBreakdown;
    let taskId: string | null = null;
    try {
      taskId = dockRef.current.startTask({ kind: "attendance-save", title: "Saving attendance", description: `Saving ${count} record${count === 1 ? "" : "s"}…`, total: count });
    } catch {
      taskId = null;
    }
    setSaveOpen(false);
    setSaveError(null);
    setSaving(true);
    try {
      const result = await submitSheet({ sectionId: ctx.sectionId, termId: ctx.termId, date: `${date}T00:00:00Z`, subjectId, assignmentId, slot, records: delta.map((d) => ({ studentId: d.id, status: d.status })) });
      setMarks({});
      try {
        if (taskId) dockRef.current.completeTask(taskId, `${result.count} record${result.count === 1 ? "" : "s"} submitted${summary ? ` · ${summary}` : ""}`);
      } catch {
        /* ignore */
      }
      invalidateTeacher.marks();
      toast.success({ title: "Attendance saved", description: `${result.count} record${result.count === 1 ? "" : "s"} submitted.` });
    } catch (err) {
      const message = apiErrorMessage(err, "Could not save attendance. Try again.");
      const code =
        (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error
          ?.code ?? null;
      try {
        if (taskId) dockRef.current.failTask(taskId, message);
      } catch {
        /* ignore */
      }
      setSaveError(message);
      toast.error({ title: "Could not save attendance", description: message });
      if (code === "TERM_NOT_VERIFIED") {
        // The server is authoritative on grants: snap local grant state to
        // truth so the verify gate appears (marks stay local, nothing lost).
        void queryClient.invalidateQueries({ queryKey: ["teacher-schedule-me"] });
        invalidateTeacher.schedule();
      }
    } finally {
      setSaving(false);
    }
  }
  const boardIcon = (
    <span className="text-amber-500" aria-hidden>
      <Users size={14} />
    </span>
  );
  const sheetDesc = ownedByOther
    ? `Submitted by ${ownerName} — one teacher per meetup, this sheet is read-only.`
    : live.locked && live.message
      ? live.message
      : date === phTodayKey()
        ? "Mark today's sheet for this subject and section."
        : `Viewing the ${date} sheet for this subject and section.`;
  const rows = table.getRowModel().rows;
  const nameFilter = (table.getColumn("name")?.getFilterValue() as string) ?? "";
  if (loading) {
    return (
      <section aria-label="Class attendance" className="flex min-w-0 flex-col gap-3">
        <AttendanceRosterSkeleton />
      </section>
    );
  }
  if (loadError) {
    return (<p role="alert" className="text-sm text-destructive">Could not load the class roster.</p>);
  }
  const headerActions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <TeacherSearchField
        className="w-60"
        placeholder="Search students…"
        value={(table.getColumn("name")?.getFilterValue() as string) ?? ""}
        onChange={(next) => table.getColumn("name")?.setFilterValue(next)}
        aria-label="Filter students"
      />
      {!blocksMode ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-6 px-2.5 text-xs"
            onClick={() => markAll("present")}
            disabled={live.locked || ownedByOther}
            title="Mark every learner present on this sheet"
          >
            Present all
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-6 px-2.5 text-xs"
            onClick={() => markAll("absent")}
            disabled={live.locked || ownedByOther}
            title="Mark every learner absent on this sheet"
          >
            Absent all
          </Button>
        </>
      ) : null}
    </div>
  );
  return (
    <section aria-label="Class attendance" className="flex min-w-0 flex-col gap-3">
      <KanbanBoard
        title="Class attendance"
        className={boardStyles.board}
        bare
        icon={boardIcon}
        actions={data.length === 0 ? undefined : headerActions}
        description={sheetDesc}
        footer={
          data.length === 0 || externalSave ? undefined : (
            <div className="flex items-center justify-end gap-2 px-1 pb-1">
              <Button size="sm" className="h-6 px-2.5 text-xs" onClick={openSave} disabled={live.locked || ownedByOther || delta.length === 0} title={ownedByOther ? `Submitted by ${ownerName} — one teacher per meetup` : delta.length === 0 ? "Update at least one status to enable saving" : undefined}>Save{delta.length > 0 ? ` (${delta.length})` : ""}</Button>
            </div>
          )
        }
      >
        {data.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-1 py-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted" aria-hidden="true"><Users size={24} className="text-muted-foreground" /></span>
            <p className="font-medium">No students yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Students will appear here once they are enlisted in this section.</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex w-full justify-center px-1 py-6">
            <InsightCallout role="status" className="w-full max-w-xl text-left">
              {searchEmptyMessage(nameFilter, "students")}
            </InsightCallout>
          </div>
        ) : (
          <ul
            key={nameFilter}
            className={`${rowStyles.list} ${rowStyles.rowsIn} ${rowStyles.listBleed}`}
            style={{ "--row-list-gutter": "0.625rem" } as React.CSSProperties}
            aria-label="Class attendance roster"
          >
            {rows.map((row, index) => {
              const r = row.original;
              const pill = r.status ? MARK_PILL[r.status] : null;
              const pillLabel = pill ? pill.label : "Unmarked";
              const pct = r.rate === null ? "—" : `${Math.round(r.rate * 1000) / 10}%`;
              return (
                <li
                  key={r.id}
                  className={rowStyles.row}
                  style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
                  aria-label={`${r.name}, ${pillLabel}, ${r.admExempt ? "attendance exempt" : `attendance ${pct}`}`}
                >
                  {!blocksMode || pill ? (
                    <span className={`${PILL_BASE} w-fit max-w-full justify-center ${pill ? pill.tone : UNMARKED_PILL}`}>
                      {pillLabel}
                    </span>
                  ) : (
                    <span aria-hidden />
                  )}
                  <span className={rowStyles.sep} aria-hidden>
                    |
                  </span>
                  <span className={rowStyles.titleCell}>
                    <StudentMascot
                      name={r.name}
                      seed={r.lrn}
                      character={mascotById.get(r.id)}
                      size={28}
                    />
                    <span className={rowStyles.titleStack}>
                      <span className={rowStyles.title} title={r.name}>
                        {r.name}
                      </span>
                      <span
                        className={`${rowStyles.subtitle} tabular-nums`}
                        title={`LRN ${r.lrn}`}
                      >
                        {r.lrn}
                      </span>
                    </span>
                    {r.admExempt ? (
                      <Pill
                        tone="amber"
                        label="ADM case"
                        title="Signed ADM case — seat-time attendance is exempt; module work is the evidence"
                        className="shrink-0"
                      >
                        ADM
                      </Pill>
                    ) : null}
                  </span>
                  <span className={rowStyles.metaCell}>
                    {r.admExempt ? (
                      <span className="text-xs italic text-muted-foreground">
                        Exempt — not marked
                      </span>
                    ) : blocksMode ? (
                      <span className="w-[22.5rem] max-w-full flex-none">
                        <MeetupBlocksCell
                          dates={blocksInfo.dates}
                          statusOf={blocksInfo.statusOf}
                          pastDue={blocksInfo.pastDue}
                          loading={blocksInfo.loading}
                          hasTerm={blocksInfo.hasTerm}
                          studentId={r.id}
                        />
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                        <span
                          className={`${PILL_BASE} w-14 shrink-0 justify-center gap-1 tabular-nums ${r.rate === null ? UNMARKED_PILL : ratePillTone(r.rate)}`}
                          title={r.rate === null ? "No meetups yet" : `Attendance rate ${pct}`}
                        >
                          {pct}
                        </span>
                        <span className={rowStyles.sep} aria-hidden>
                          |
                        </span>
                        <StatusBoxes
                          value={r.status}
                          onPick={(s) => pick(r.id, s)}
                          disabled={live.locked || ownedByOther}
                          impliedAbsent={r.impliedAbsent}
                        />
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </KanbanBoard>
      <SaveAttendanceKanban open={saveOpen} saving={saving} saveError={saveError} count={delta.length} onClose={() => setSaveOpen(false)} onConfirm={() => void handleSaveConfirm()} />
    </section>
  );
}
