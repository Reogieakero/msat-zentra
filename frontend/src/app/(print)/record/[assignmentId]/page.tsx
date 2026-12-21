"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { ArrowLeft, BookOpenText, Check, ChevronDown, ImageDown, Layers, Loader2, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { KanbanBoard, KanbanBoardEmpty } from "@/components/ui/kanban-board";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { apiErrorMessage } from "@/lib/api/errors";
import { useSession } from "@/lib/auth/useSession";
import { useTerm } from "@/lib/term/TermContext";
import {
  COMPONENT_ORDER,
  computeSubjectGrade,
  gradeLabel,
  subjectEvidence,
} from "@/services/teacher/grading.compute";
import {
  classDetailKey,
  submitScore,
  submitScores,
  useClassDetail,
} from "@/services/teacher/grading.service";
import type { ClassAssessment, ClassComponent, ClassDetail } from "@/services/teacher/grading.types";
import { useTeacherOverviewGradebook } from "@/services/teacher/overview.service";
import { gradebookSlug } from "@/lib/gradebookSlug";
import { LockGradesButton } from "@/app/teacher/grading/[assignmentId]/components/LockGradesButton";
import { AddAssessmentSaveProvider } from "@/app/teacher/grading/[assignmentId]/components/add-assessment-save-context";
import { DeleteAssessmentSaveProvider } from "@/app/teacher/grading/[assignmentId]/components/delete-assessment-save-context";
import { WeightsSaveProvider } from "@/app/teacher/grading/[assignmentId]/components/weights-save-context";
import { assignUniqueMascots } from "../../../teacher/grading/[assignmentId]/components/mascot-assignment";
import { RecordTools, type RecordToolPanel } from "./RecordTools";
import styles from "./record-sheet.module.css";

function decodeParam(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const SHORT: Record<string, string> = {
  WRITTEN_WORK: "WW",
  PERFORMANCE_TASK: "PT",
  EXAM: "E",
};

const CAT_HEAD: Record<string, string> = {
  WRITTEN_WORK: styles.catHeadWW,
  PERFORMANCE_TASK: styles.catHeadPT,
  EXAM: styles.catHeadE,
};

const CAT_SUB: Record<string, string> = {
  WRITTEN_WORK: styles.catSubWW,
  PERFORMANCE_TASK: styles.catSubPT,
  EXAM: styles.catSubE,
};

const CAT_AVG: Record<string, string> = {
  WRITTEN_WORK: styles.catAvgWW,
  PERFORMANCE_TASK: styles.catAvgPT,
  EXAM: styles.catAvgE,
};

const CAT_AVG_LABEL: Record<string, string> = {
  WRITTEN_WORK: "WW avg",
  PERFORMANCE_TASK: "PT avg",
  EXAM: "E avg",
};

type CellJob = {
  key: string;
  assessmentId: string;
  studentId: string;
  /** `null` clears a previously encoded score. */
  raw: number | null;
  text: string;
};

/** Key for one editable cell: `${assessmentId}:${studentId}`. */
function cellKeyOf(assessmentId: string, studentId: string) {
  return `${assessmentId}:${studentId}`;
}

/** Collect valid, changed cell drafts grouped against the saved scores. */
function collectJobs(
  drafts: Record<string, string>,
  components: ClassComponent[],
): CellJob[] {
  const byId = new Map<string, ClassAssessment>();
  for (const c of components) {
    for (const a of c.assessments) byId.set(a.id, a);
  }
  const jobs: CellJob[] = [];
  for (const [key, text] of Object.entries(drafts)) {
    const sep = key.indexOf(":");
    if (sep <= 0) continue;
    const assessmentId = key.slice(0, sep);
    const studentId = key.slice(sep + 1);
    const assessment = byId.get(assessmentId);
    if (!assessment) continue;
    const trimmed = text.trim();
    const saved = assessment.scores[studentId];
    if (trimmed === "") {
      // Clearing a cell clears the saved score — only when something was encoded.
      if (saved !== undefined && saved !== null) {
        jobs.push({ key, assessmentId, studentId, raw: null, text: "" });
      }
      continue;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0 || value > assessment.maxScore) continue;
    if (saved !== undefined && saved !== null && value === saved) continue;
    jobs.push({ key, assessmentId, studentId, raw: value, text });
  }
  return jobs;
}

function jobSignature(jobs: CellJob[]) {
  return jobs
    .map((j) => `${j.key}=${j.text}`)
    .sort()
    .join("|");
}

export default function ClassRecordPage() {
  // The record page lives outside the teacher shell, so mount the same save
  // providers the workspace tools (weights, add/delete assessment) depend on.
  return (
    <WeightsSaveProvider>
      <AddAssessmentSaveProvider>
        <DeleteAssessmentSaveProvider>
          <ClassRecordPageInner />
        </DeleteAssessmentSaveProvider>
      </AddAssessmentSaveProvider>
    </WeightsSaveProvider>
  );
}

function ClassRecordPageInner() {
  const params = useParams<{ assignmentId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();
  const { activeTerm } = useTerm();
  const param = decodeParam(params.assignmentId);
  // Record URLs carry the same human-readable `subject-section` slug as the
  // gradebook workspace; the internal `${subjectId}|${sectionId}` composite is
  // still accepted as a legacy fallback (e.g. old links/bookmarks).
  const gradebook = useTeacherOverviewGradebook();
  const classes = gradebook.data?.classes ?? [];
  const match = classes.find((c) => c.id === param || gradebookSlug(c) === param);
  const assignmentId = match?.id ?? (param.includes("|") ? param : "");
  const detailQuery = useClassDetail(assignmentId);

  const data = detailQuery.data;
  const students = React.useMemo(() => data?.students ?? [], [data?.students]);
  const components = React.useMemo(() => data?.components ?? [], [data?.components]);
  const gradeByStudent = React.useMemo(
    () =>
      new Map(
        students.map((s) => [s.id, computeSubjectGrade(subjectEvidence(components, s.id))]),
      ),
    [students, components],
  );
  const mascotById = React.useMemo(() => assignUniqueMascots(students), [students]);
  const lockCount = students.filter(
    (s) =>
      s.final != null &&
      s.final.lockStatus === "unlocked" &&
      s.final.computedAverage != null,
  ).length;
  const exportRef = React.useRef<HTMLDivElement | null>(null);
  const tableWrapRef = React.useRef<HTMLDivElement | null>(null);
  const tableRef = React.useRef<HTMLTableElement | null>(null);
  const assessmentColumns = React.useMemo(
    () =>
      COMPONENT_ORDER.flatMap(
        (t) => components.find((x) => x.type === t)?.assessments ?? [],
      ),
    [components],
  );
  const colIndexById = React.useMemo(
    () => new Map(assessmentColumns.map((a, i) => [a.id, i])),
    [assessmentColumns],
  );
  const [exporting, setExporting] = React.useState<"png" | "jpg" | null>(null);
  const [exportError, setExportError] = React.useState<string | null>(null);

  // Inline cell editing: drafts are keyed by `${assessmentId}:${studentId}` and
  // auto-saved shortly after the teacher pauses typing.
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [saveNote, setSaveNote] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [autoSaveBlocked, setAutoSaveBlocked] = React.useState<string | null>(null);
  const [toolPanel, setToolPanel] = React.useState<RecordToolPanel>(null);
  const [columnQuery, setColumnQuery] = React.useState("");
  const weightsConfigured = React.useMemo(
    () => components.some((c) => (c.weight ?? 0) > 0),
    [components],
  );
  const columnQueryNorm = columnQuery.trim().toLowerCase();
  const matchingColumnIds = React.useMemo(() => {
    const ids = new Set<string>();
    if (!columnQueryNorm) return ids;
    for (const a of assessmentColumns) {
      if (a.title.toLowerCase().includes(columnQueryNorm)) ids.add(a.id);
    }
    return ids;
  }, [assessmentColumns, columnQueryNorm]);

  // As the teacher types a column name, bring the first matching assessment
  // column into view inside the horizontally scrolling sheet.
  React.useEffect(() => {
    if (!columnQueryNorm || matchingColumnIds.size === 0) return;
    const firstId = matchingColumnIds.values().next().value as string | undefined;
    if (!firstId) return;
    const col = colIndexById.get(firstId);
    if (col == null) return;
    tableRef.current
      ?.querySelector<HTMLElement>(`th[data-record-col="${col}"]`)
      ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [columnQueryNorm, matchingColumnIds, colIndexById]);

  const focusAssessmentColumn = React.useCallback(
    (assessmentId: string) => {
      const col = colIndexById.get(assessmentId);
      if (col == null) return;
      // Let the drawer finish closing and restoring focus before moving focus
      // down into the score grid.
      window.setTimeout(() => {
        const input = tableRef.current?.querySelector<HTMLInputElement>(
          `input[data-score-col="${col}"][data-score-row="0"]`,
        );
        if (!input) return;
        input.scrollIntoView({ block: "nearest", inline: "nearest" });
        input.focus();
        input.select();
      }, 220);
    },
    [colIndexById],
  );

  /* eslint-disable react-hooks/set-state-in-effect -- reset drafts when switching classes */
  React.useEffect(() => {
    setDrafts({});
    setSaveNote(null);
    setSaveError(null);
    setAutoSaveBlocked(null);
    setToolPanel(null);
    setColumnQuery("");
  }, [assignmentId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const saveJobs = async (jobs: CellJob[]) => {
    if (!data || saving) return;
    const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;
    const detailKey = classDetailKey(session?.sub ?? null, assignmentId, termKey);
    const byAssessment = new Map<string, CellJob[]>();
    for (const job of jobs) {
      const group = byAssessment.get(job.assessmentId) ?? [];
      group.push(job);
      byAssessment.set(job.assessmentId, group);
    }
    const signature = jobSignature(jobs);
    setSaveError(null);
    setSaveNote(null);
    setSaving(true);
    // Optimistic paint: computed/transmuted/remarks update immediately.
    queryClient.setQueryData<ClassDetail>(detailKey, (old) => {
      if (!old) return old;
      return {
        ...old,
        components: old.components.map((c) => ({
          ...c,
          assessments: c.assessments.map((a) => {
            const group = byAssessment.get(a.id);
            if (!group) return a;
            const scores = { ...a.scores };
            for (const j of group) {
              if (j.raw === null) delete scores[j.studentId];
              else scores[j.studentId] = j.raw;
            }
            return { ...a, scores };
          }),
        })),
      };
    });
    const failedKeys = new Set<string>();
    const failureMessages: string[] = [];
    try {
      for (const [assessmentId, group] of byAssessment) {
        try {
          const bulk = await submitScores(
            assessmentId,
            group.map((j) => ({ studentId: j.studentId, rawScore: j.raw })),
          );
          const bad = (bulk.results ?? []).filter((r) => !r.ok);
          for (const r of bad) {
            failedKeys.add(cellKeyOf(assessmentId, r.studentId));
            const name = students.find((s) => s.id === r.studentId)?.name ?? r.studentId;
            failureMessages.push(`${name}: ${r.error ?? "save failed"}`);
          }
        } catch {
          const results = await Promise.allSettled(
            group.map((j) =>
              submitScore(assessmentId, { studentId: j.studentId, rawScore: j.raw }),
            ),
          );
          results.forEach((res, i) => {
            if (res.status === "rejected") {
              const job = group[i];
              failedKeys.add(job.key);
              const name = students.find((s) => s.id === job.studentId)?.name ?? job.studentId;
              failureMessages.push(`${name}: ${apiErrorMessage(res.reason, "save failed")}`);
            }
          });
        }
      }
      const savedJobs = jobs.filter((j) => !failedKeys.has(j.key));
      if (savedJobs.length > 0) {
        setDrafts((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const j of savedJobs) {
            if (next[j.key] === j.text) {
              delete next[j.key];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
      if (failedKeys.size > 0) {
        // Reconcile with the server so failed rows revert to their saved value.
        queryClient.invalidateQueries({ queryKey: detailKey });
        const shown = failureMessages.slice(0, 5).join("; ");
        const more = failureMessages.length > 5 ? ` (+${failureMessages.length - 5} more)` : "";
        setSaveError(
          `${failedKeys.size} score${failedKeys.size === 1 ? "" : "s"} failed to save (${shown}${more})`,
        );
        setAutoSaveBlocked(signature);
        return;
      }
      setAutoSaveBlocked(null);
      setSaveNote(`${jobs.length} score${jobs.length === 1 ? "" : "s"} saved`);
      queryClient.invalidateQueries({ queryKey: ["teacher-overview-gradebook"] });
    } finally {
      setSaving(false);
    }
  };
  const saveJobsRef = React.useRef(saveJobs);
  React.useEffect(() => {
    saveJobsRef.current = saveJobs;
  });

  React.useEffect(() => {
    if (saving || !data) return;
    const jobs = collectJobs(drafts, components);
    if (jobs.length === 0) return;
    const signature = jobSignature(jobs);
    if (signature === autoSaveBlocked) return;
    const timer = window.setTimeout(() => {
      void saveJobsRef.current(jobs);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [drafts, components, data, saving, autoSaveBlocked]);

  const handleCellChange = (assessment: ClassAssessment, studentId: string, value: string) => {
    let next = value.replace(/[^0-9.]/g, "");
    const parts = next.split(".");
    if (parts.length > 2) next = `${parts[0]}.${parts.slice(1).join("")}`;
    const parsed = Number(next);
    if (next !== "" && Number.isFinite(parsed) && parsed > assessment.maxScore) {
      next = String(assessment.maxScore);
    }
    setSaveNote(null);
    setSaveError(null);
    setDrafts((prev) => ({ ...prev, [cellKeyOf(assessment.id, studentId)]: next }));
  };

  // Tab / Shift+Tab (and Enter / Shift+Enter, which mirror Tab) walk down the
  // same assessment column (row by row), wrapping to the next/previous
  // assessment column at the ends — the spreadsheet flow teachers expect while
  // encoding a class list.
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
    totalRows: number,
    totalCols: number,
  ) => {
    if ((e.key !== "Tab" && e.key !== "Enter") || e.altKey || e.ctrlKey || e.metaKey) return;
    // Enter follows the same shift semantics as Tab (Shift+Enter = Shift+Tab).
    e.preventDefault();
    let nextRow = rowIndex;
    let nextCol = colIndex;
    if (e.shiftKey) {
      if (rowIndex > 0) nextRow = rowIndex - 1;
      else if (colIndex > 0) {
        nextCol = colIndex - 1;
        nextRow = totalRows - 1;
      }
    } else if (rowIndex < totalRows - 1) {
      nextRow = rowIndex + 1;
    } else if (colIndex < totalCols - 1) {
      nextCol = colIndex + 1;
      nextRow = 0;
    }
    if (nextRow === rowIndex && nextCol === colIndex) return;
    const target = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-score-col="${nextCol}"][data-score-row="${nextRow}"]`,
    );
    target?.focus();
    target?.select();
  };

  const saveImage = React.useCallback(
    async (format: "png" | "jpg") => {
      const node = exportRef.current;
      if (!node || exporting) return;
      setExporting(format);
      setExportError(null);
      const wrap = tableWrapRef.current;
      const prevOverflow = wrap?.style.overflow ?? "";
      try {
        // Expand the scroll container so the full table width is captured.
        if (wrap) wrap.style.overflow = "visible";
        const { toPng, toJpeg } = await import("html-to-image");
        // Exclude mascots from the exported image.
        const filter = (n: Node) => {
          if (n instanceof HTMLElement) {
            const label = n.getAttribute("aria-label") ?? "";
            if (label.includes("profile mascot")) return false;
          }
          return true;
        };
        const slug = (v: string) => v.replace(/[^a-zA-Z0-9-_]+/g, "-").replace(/-+/g, "-");
        const ext = format === "png" ? "png" : "jpg";
        const dataUrl =
          format === "png"
            ? await toPng(node, { cacheBust: true, pixelRatio: 2, filter, backgroundColor: "#ffffff" })
            : await toJpeg(node, { cacheBust: true, pixelRatio: 2, quality: 0.95, filter, backgroundColor: "#ffffff" });
        const a = document.createElement("a");
        a.href = dataUrl;
        const subj = data ? slug(data.assignment.subjectCode) : "record";
        const sect = data ? slug(data.assignment.sectionName) : "section";
        a.download = `${subj}-${sect}-record.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {
        setExportError("Could not save the image. Try again.");
      } finally {
        if (wrap) wrap.style.overflow = prevOverflow;
        setExporting(null);
      }
    },
    [data, exporting],
  );

  if (!assignmentId && gradebook.isFetched) {
    return (
      <section className={styles.page}>
        <div className={styles.toolbar}>
          <Link href="/teacher/grading" className={styles.back}>
            <ArrowLeft className={styles.backIcon} />
            Back to workspace
          </Link>
        </div>
        <p className={styles.error}>Class record not found or you have no access to it.</p>
      </section>
    );
  }

  if (detailQuery.isPending) {
    return (
      <section className={styles.page} aria-busy="true" aria-label="Loading class record">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-96 w-full" />
      </section>
    );
  }

  if (detailQuery.isError || !data) {
    return (
      <section className={styles.page}>
        <div className={styles.toolbar}>
          <Link href="/teacher/grading" className={styles.back}>
            <ArrowLeft className={styles.backIcon} />
            Back to workspace
          </Link>
        </div>
        <p className={styles.error}>Class record not found or you have no access to it.</p>
      </section>
    );
  }

  const { assignment } = data;
  const currentClassId = match?.id ?? assignmentId;

  return (
    <section className={styles.page}>
      <div className={styles.toolbar}>
        <Link href="/teacher/grading" className={styles.back}>
          <ArrowLeft className={styles.backIcon} />
          Back to workspace
        </Link>
        <span className={styles.toolbarSpacer} />
        <span className={`print:hidden ${styles.saveStatus}`} role="status" aria-live="polite">
          {saving ? (
            <>
              <Loader2 aria-hidden className="animate-spin" size={13} />
              Saving…
            </>
          ) : saveNote ? (
            saveNote
          ) : null}
        </span>
        <span className="print:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="h-6 max-w-72 gap-1.5 px-3 text-xs"
                aria-label="Switch class, section, or subject"
              >
                <Layers size={13} aria-hidden />
                <span className="truncate">
                  {assignment.subjectName} · {assignment.sectionName}
                </span>
                <ChevronDown size={13} aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-96 w-72">
              <DropdownMenuLabel>Switch class</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {classes.length === 0 ? (
                <DropdownMenuItem disabled>No classes assigned</DropdownMenuItem>
              ) : (
                classes.map((c) => {
                  const active = c.id === currentClassId;
                  return (
                    <DropdownMenuItem
                      key={c.id}
                      onSelect={() => {
                        if (!active) router.push(`/record/${gradebookSlug(c)}`);
                      }}
                      className="flex items-start gap-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium">{c.subject}</span>
                        <span className="block truncate text-[12px] text-muted-foreground">
                          Section {c.section} · {gradeLabel(c.gradeLevel)} · {c.studentCount} student
                          {c.studentCount === 1 ? "" : "s"}
                        </span>
                      </span>
                      {active ? <Check size={14} aria-hidden className="mt-0.5 shrink-0 text-amber-500" /> : null}
                    </DropdownMenuItem>
                  );
                })
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
        <RecordTools
          detail={data}
          panel={toolPanel}
          onPanelChange={setToolPanel}
          onEncodeAssessment={focusAssessmentColumn}
        />
        <span className="print:hidden">
          <LockGradesButton
            assignmentId={assignmentId}
            subjectLabel={`${assignment.subjectName} (${assignment.subjectCode}) — ${assignment.sectionName}`}
            termLabel={`Term ${assignment.termNumber}, ${assignment.schoolYear}`}
            unlockCount={lockCount}
            variant="default"
            className="h-6 px-3 text-xs"
          />
        </span>
        <Button
          variant="outline"
          onClick={() => void saveImage("png")}
          disabled={exporting !== null || students.length === 0}
          className="h-6 px-3 text-xs"
          aria-busy={exporting === "png" || undefined}
        >
          {exporting === "png" ? <Loader2 aria-hidden className="animate-spin" /> : <ImageDown aria-hidden />}
          Save PNG
        </Button>
        <Button
          variant="outline"
          onClick={() => void saveImage("jpg")}
          disabled={exporting !== null || students.length === 0}
          className="h-6 px-3 text-xs"
          aria-busy={exporting === "jpg" || undefined}
        >
          {exporting === "jpg" ? <Loader2 aria-hidden className="animate-spin" /> : <ImageDown aria-hidden />}
          Save JPG
        </Button>
      </div>
      {exportError ? (
        <p role="alert" className={styles.error}>
          {exportError}
        </p>
      ) : null}
      {saveError ? (
        <p role="alert" className={styles.error}>
          {saveError}
        </p>
      ) : null}
      {!weightsConfigured ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.06] px-3 py-2 print:hidden">
          <p className="m-0 text-[12px] leading-snug text-amber-700 dark:text-amber-300">
            Subject weights are not set yet — final grades cannot compute until
            Written Work, Performance Task, and Exam total 100%.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 gap-1.5 px-3 text-xs"
            onClick={() => setToolPanel("weights")}
          >
            <Scale size={13} aria-hidden />
            Set up weights
          </Button>
        </div>
      ) : null}

      <div ref={exportRef}>
      <p className={styles.school}>Class Record — Grading Sheet</p>

      <KanbanBoard
        className={styles.board}
        title={`${assignment.subjectName} (${assignment.subjectCode})`}
        titleMeta={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Section: <span className="font-medium text-foreground">{assignment.sectionName}</span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              Grade level:{" "}
              <span className="font-medium text-foreground">
                Grade {gradeLabel(assignment.gradeLevel)}
              </span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              Term: <span className="font-medium text-foreground">Term {assignment.termNumber}</span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              School year:{" "}
              <span className="font-medium text-foreground">{assignment.schoolYear}</span>
            </span>
          </span>
        }
        icon={
          <span className="text-amber-500" aria-hidden>
            <BookOpenText size={14} />
          </span>
        }
        headerToolbar={
          <div className="flex items-center gap-2 print:hidden">
            {columnQueryNorm ? (
              <span
                className="text-[12px] whitespace-nowrap text-muted-foreground"
                role="status"
                aria-live="polite"
              >
                {matchingColumnIds.size === 0
                  ? "No column match"
                  : `${matchingColumnIds.size} column${matchingColumnIds.size === 1 ? "" : "s"}`}
              </span>
            ) : null}
            <SearchField
              id="record-column-search"
              className="w-56"
              placeholder="Search column…"
              value={columnQuery}
              onChange={setColumnQuery}
              aria-label="Search assessment columns"
            />
          </div>
        }
        ariaLabel="Class record grading sheet"
        boardLabel={`${assignment.subjectName}, ${assignment.sectionName}, ${students.length} students`}
        footer={
          <p className={styles.footnote}>
            Category averages use total-earned ÷ total-possible over encoded scores only.
            Categories with no assessments are excluded (N/A) and the remaining
            weights normalize to 100. Unencoded scores are not zeroes. Computed,
            Transmuted, and Remarks are calculated live from recorded assessments.
          </p>
        }
      >
        {students.length === 0 ? (
          <KanbanBoardEmpty>No students in this section yet.</KanbanBoardEmpty>
        ) : (
          <div ref={tableWrapRef} className={styles.tableWrap}>
            <table ref={tableRef} className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.stickyCol} rowSpan={2}>
                    Student
                  </th>
                  {COMPONENT_ORDER.map((t) => {
                    const c = components.find((x) => x.type === t);
                    const n = c?.assessments.length ?? 0;
                    return (
                      <th key={t} colSpan={Math.max(n, 1)} className={CAT_HEAD[t] ?? ""}>
                        {SHORT[t]} · {c ? `${c.weight}%` : "—"}
                        {n === 0 ? " — No assessments (excluded)" : ""}
                      </th>
                    );
                  })}
                  {COMPONENT_ORDER.map((t) => (
                    <th key={`avg-${t}`} rowSpan={2} className={CAT_AVG[t] ?? ""}>
                      {CAT_AVG_LABEL[t] ?? ""}
                    </th>
                  ))}
                  <th rowSpan={2}>Computed</th>
                  <th rowSpan={2}>Transmuted</th>
                  <th rowSpan={2}>Remarks</th>
                </tr>
                <tr>
                  {COMPONENT_ORDER.map((t) => {
                    const list =
                      components.find((x) => x.type === t)?.assessments ?? [];
                    if (list.length === 0) return <th key={t} className={CAT_SUB[t] ?? ""}>—</th>;
                    return list.map((a) => {
                      const colIndex = colIndexById.get(a.id) ?? 0;
                      const matched = matchingColumnIds.has(a.id);
                      return (
                        <th
                          key={a.id}
                          data-record-col={colIndex}
                          className={`${CAT_SUB[t] ?? ""}${matched ? ` ${styles.colMatch}` : ""}`}
                        >
                          {a.title}
                        </th>
                      );
                    });
                  })}
                </tr>
              </thead>
              <tbody>
                {students.map((s, rowIndex) => {
                  const grade = gradeByStudent.get(s.id);
                  const avgOf = (t: string) => {
                    const pct = grade?.categories.find((c) => c.componentType === t)?.percentage;
                    return pct == null ? null : pct;
                  };

                  return (
                    <tr key={s.id}>
                      <th className={styles.stickyCol} scope="row">
                        <span className={styles.studentCell}>
                          <StudentMascot
                            name={s.name}
                            seed={s.lrn}
                            character={mascotById.get(s.id)}
                            size={28}
                          />
                          <span className={styles.studentText}>
                            <span className={styles.studentName} title={s.name}>
                              {s.name}
                            </span>
                            <span className={styles.lrn} title={s.lrn}>
                              {s.lrn}
                            </span>
                          </span>
                        </span>
                      </th>
                      {COMPONENT_ORDER.map((t) => {
                        const list =
                          components.find((x) => x.type === t)?.assessments ?? [];
                        if (list.length === 0) return <td key={t}>—</td>;
                        return list.map((a) => {
                          const raw = a.scores[s.id];
                          const savedText = raw != null ? String(raw) : "";
                          const key = cellKeyOf(a.id, s.id);
                          const text = drafts[key] ?? savedText;
                          const parsed = text.trim() === "" ? NaN : Number(text);
                          const pct =
                            Number.isFinite(parsed) && a.maxScore > 0
                              ? `${((parsed / a.maxScore) * 100).toFixed(1)}%`
                              : "—";
                          const colIndex = colIndexById.get(a.id) ?? 0;
                          const matched = matchingColumnIds.has(a.id);
                          return (
                            <td
                              key={a.id}
                              className={matched ? styles.colMatch : undefined}
                            >
                              <input
                                className={styles.scoreInput}
                                inputMode="decimal"
                                value={text}
                                placeholder="—"
                                data-score-row={rowIndex}
                                data-score-col={colIndex}
                                aria-label={`${a.title} score for ${s.name}`}
                                onChange={(e) => handleCellChange(a, s.id, e.target.value)}
                                onKeyDown={(e) =>
                                  handleCellKeyDown(
                                    e,
                                    rowIndex,
                                    colIndex,
                                    students.length,
                                    assessmentColumns.length,
                                  )
                                }
                              />
                              <span className={styles.cellSub}>{pct}</span>
                            </td>
                          );
                        });
                      })}
                      {COMPONENT_ORDER.map((t) => (
                        <td key={`avg-${t}`} className={CAT_AVG[t] ?? ""}>
                          {avgOf(t)?.toFixed(1) ?? "N/A"}
                        </td>
                      ))}
                      <td className={styles.finalCol}>
                        {grade?.computedAverage != null ? grade.computedAverage.toFixed(2) : "—"}
                      </td>
                      <td className={styles.finalCol}>
                        {grade?.transmutedGrade != null ? grade.transmutedGrade.toFixed(0) : "—"}
                      </td>
                      <td className={styles.finalCol}>{grade?.remarks ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </KanbanBoard>
      </div>
    </section>
  );
}
