"use client";
import * as React from "react";
import { useSession } from "@/lib/auth/useSession";
import { ClipboardList, FileText, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KanbanBoard, KanbanBoardEmpty } from "@/components/ui/kanban-board";
import { TeacherSearchField } from "@/app/teacher/components/TeacherSearchField";
import { formatSurnameFirst } from "@/lib/names";
import { MessageOverlay } from "@/components/ui/message-overlay";
import { COMPONENT_NAMES } from "@/services/teacher/grading.compute";
import { useQueryClient } from "@tanstack/react-query";
import { submitScore, submitScores, updateAssessment, classDetailKey } from "@/services/teacher/grading.service";
import { useTerm } from "@/lib/term/TermContext";
import { apiErrorMessage } from "@/lib/api/errors";
import type { ClassDetail, ClassStudent, ClassComponent, ComponentType } from "@/services/teacher/grading.types";
import { markSelfNotified } from "@/lib/realtime/teacherChannel";
import { useScoreSave } from "./score-save-context";
import type { ScoreSaveRow } from "./ScoreSaveDock";
import styles from "./ScoreGrid.module.css";
import { useScoreDrafts } from "./use-score-drafts";
import { clearStoredDrafts, typedCache, writeStoredDrafts } from "./score-storage";
import { PlainEncodeTable } from "./encode-table";
import { ScoreDataTable } from "./score-data-table";
import { MAX_SCORE_LIMIT } from "./AddAssessmentForm";

const CATEGORY_COLOR: Record<ComponentType, string> = {
  WRITTEN_WORK: "#3b82f6",
  PERFORMANCE_TASK: "#f59e0b",
  EXAM: "#ef4444",
};

const CATEGORY_ICON = {
  WRITTEN_WORK: PenLine,
  PERFORMANCE_TASK: ClipboardList,
  EXAM: FileText,
} as const;
type Props = {
  queryKeyId: string;
  sectionName: string;
  students: ClassStudent[];
  components: ClassComponent[];
  category: ComponentType;
  selectedId: string;
  onChanged: () => void;
}
export function ScoreGrid({ queryKeyId, sectionName, students, components, category, selectedId, onChanged }: Props) {
  const queryClient = useQueryClient();
  const { activeTerm } = useTerm();
  const session = useSession();
  const { reportScorePhase } = useScoreSave();
  const teacherId = session?.sub ?? "anon";
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Signature of the dirty drafts whose auto-save just failed, so a persistent
  // failure doesn't retry every debounce tick until the teacher edits again.
  const [autoSaveBlocked, setAutoSaveBlocked] = React.useState<string | null>(null);
  const [nameFilter, setNameFilter] = React.useState("");
  const [emptyOpen, setEmptyOpen] = React.useState(false);
  const [rangeError, setRangeError] = React.useState<string | null>(null);
  const assessments = React.useMemo(() => components.find((c) => c.type === category)?.assessments ?? [], [components, category]);
  const selected = assessments.find((a) => a.id === selectedId) ?? assessments[0] ?? null;
  // Audience pool: an ADM assessment only lists signed ADM learners and a
  // regular one only non-ADM learners. Weights stay class-wide.
  const pool = React.useMemo(
    () =>
      selected
        ? students.filter((s) => (selected.audience === "adm" ? s.isAdm : !s.isAdm))
        : students,
    [students, selected],
  );
  const selectedKey = selected?.id ?? "";
  const scoredCount = selected
    ? pool.filter((s) => selected.scores[s.id] != null).length
    : 0;
  const scoredPct =
    pool.length > 0 ? Math.round((scoredCount / pool.length) * 100) : 0;
  const { scores, setScores, recovered, restoredMax, onDraft, clear, writeMax, maxRef } = useScoreDrafts(teacherId, selectedKey);
  /* eslint-disable react-hooks/set-state-in-effect */
  React.useEffect(() => {
    setEditing(false);
    setError(null);
    setAutoSaveBlocked(null);
  }, [selectedKey]);
  /* eslint-enable react-hooks/set-state-in-effect */
  // Escape leaves encode mode without saving — same affordance as the
  // delete overlay, so the desk never traps the teacher in edit state.
  React.useEffect(() => {
    if (!editing || saving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setError(null);
        setEditing(false);
        clear();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, saving, clear]);
  const startEdit = () => {
    if (!selected) return;
    setError(null);
    setAutoSaveBlocked(null);
    setEditing(true);
  };
  const cancelEdit = () => {
    setError(null);
    setAutoSaveBlocked(null);
    setEditing(false);
    clear();
  };
  // Drop only the drafts that were just persisted (and only when the input
  // still holds the saved text, so a value typed mid-flight survives).
  const pruneSavedDrafts = (
    assessmentId: string,
    savedJobs: { studentId: string; text: string }[],
  ) => {
    const savedById = new Map(savedJobs.map((j) => [j.studentId, j.text]));
    setScores((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [studentId, text] of savedById) {
        if (next[studentId] === text) {
          delete next[studentId];
          changed = true;
        }
      }
      if (!changed) return prev;
      const max = maxRef.current?.value ?? null;
      queueMicrotask(() => {
        writeStoredDrafts(teacherId, assessmentId, next, max === "" ? null : max);
      });
      return next;
    });
  };
  // Auto-save: every valid score the teacher types is persisted shortly after
  // they pause, without leaving edit mode or touching the max-score field.
  const autoSaveScores = async (
    target: NonNullable<typeof selected>,
    jobs: { studentId: string; raw: number | null; text: string }[],
  ) => {
    if (saving) return;
    const effectiveMax = target.maxScore;
    const dockPills = [COMPONENT_NAMES[category], `Max ${effectiveMax}`, sectionName];
    const dockRows: ScoreSaveRow[] = jobs.map((j) => ({
      id: j.studentId,
      name: formatSurnameFirst(
        students.find((s) => s.id === j.studentId)?.name ?? j.studentId,
      ),
      meta: j.raw === null ? "Clear" : `${j.raw} / ${effectiveMax}`,
      state: "saving" as const,
    }));
    const failedSignature = jobs.map((j) => `${j.studentId}:${j.text}`).join("|");
    reportScorePhase(
      "saving",
      { title: target.title, pills: dockPills, rows: dockRows },
      `Saving scores for "${target.title}"…`,
    );
    setError(null);
    setSaving(true);
    const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;
    const detailKey = classDetailKey(teacherId, queryKeyId, termKey);
    const scoreByStudent = new Map(jobs.map((j) => [j.studentId, j.raw]));
    const patchScores = (scores: Record<string, number>) => {
      const next = { ...scores };
      for (const [studentId, raw] of scoreByStudent) {
        if (raw === null) delete next[studentId];
        else next[studentId] = raw;
      }
      return next;
    };
    const previous = queryClient.getQueryData<ClassDetail>(detailKey);
    queryClient.setQueryData<ClassDetail>(detailKey, (old) => {
      if (!old) return old;
      return {
        ...old,
        components: old.components.map((c) => ({
          ...c,
          assessments: c.assessments.map((a) =>
            a.id === target.id
              ? { ...a, scores: patchScores(a.scores) }
              : a,
          ),
        })),
      };
    });
    try {
      let failures: string[] = [];
      const failedIds = new Set<string>();
      try {
        const bulk = await submitScores(
          target.id,
          jobs.map((j) => ({ studentId: j.studentId, rawScore: j.raw })),
        );
        const bad = (bulk.results ?? []).filter((r) => !r.ok);
        for (const r of bad) failedIds.add(r.studentId);
        failures = bad.map((r) => {
          const name = students.find((s) => s.id === r.studentId)?.name ?? r.studentId;
          return `${name}: ${r.error ?? "save failed"}`;
        });
      } catch {
        const results = await Promise.allSettled(
          jobs.map((j) => submitScore(target.id, { studentId: j.studentId, rawScore: j.raw })),
        );
        const rejected = results
          .map((r, i) => ({ result: r, job: jobs[i] as { studentId: string; raw: number | null; text: string } }))
          .filter(
            (x): x is { result: PromiseRejectedResult; job: { studentId: string; raw: number | null; text: string } } =>
              x.result.status === "rejected",
          );
        for (const { job } of rejected) failedIds.add(job.studentId);
        failures = rejected.map(({ result, job }) => {
          const name = students.find((s) => s.id === job.studentId)?.name ?? job.studentId;
          return `${name}: ${apiErrorMessage(result.reason, "save failed")}`;
        });
      }
      const savedJobs = jobs.filter((j) => !failedIds.has(j.studentId));
      if (savedJobs.length > 0) {
        pruneSavedDrafts(
          target.id,
          savedJobs.map((j) => ({ studentId: j.studentId, text: j.text })),
        );
      }
      if (failures.length > 0) {
        queryClient.invalidateQueries({ queryKey: detailKey });
        onChanged();
        const shown = failures.slice(0, 5).join("; ");
        const more = failures.length > 5 ? ` (+${failures.length - 5} more)` : "";
        const message = `${failures.length} score${failures.length === 1 ? "" : "s"} failed to save (${shown}${more})`;
        setError(message);
        setAutoSaveBlocked(failedSignature);
        reportScorePhase(
          "error",
          {
            title: target.title,
            pills: dockPills,
            rows: dockRows.map((r): ScoreSaveRow => ({
              ...r,
              state: failedIds.size === 0 || failedIds.has(r.id) ? "failed" : "saved",
            })),
          },
          message,
        );
        return;
      }
      markSelfNotified(target.id);
      onChanged();
      reportScorePhase(
        "saved",
        {
          title: target.title,
          pills: dockPills,
          rows: dockRows.map((r) => ({ ...r, state: "saved" as const })),
        },
        `${jobs.length} score${jobs.length === 1 ? "" : "s"} saved for ${target.title} (${COMPONENT_NAMES[category]}) in ${sectionName}.`,
      );
    } catch (e) {
      if (previous) queryClient.setQueryData(detailKey, previous);
      else queryClient.invalidateQueries({ queryKey: detailKey });
      const message =
        e instanceof Error ? e.message : "The scores were not saved — check your connection.";
      setError(message);
      setAutoSaveBlocked(failedSignature);
      reportScorePhase(
        "error",
        {
          title: target.title,
          pills: dockPills,
          rows: dockRows.map((r) => ({ ...r, state: "failed" as const })),
        },
        message,
      );
    } finally {
      setSaving(false);
    }
  };
  const autoSaveScoresRef = React.useRef(autoSaveScores);
  React.useEffect(() => {
    autoSaveScoresRef.current = autoSaveScores;
  });
  React.useEffect(() => {
    if (!editing || !selected || saving) return;
    const jobs: { studentId: string; raw: number | null; text: string }[] = [];
    for (const s of pool) {
      const text = scores[s.id];
      if (text === undefined) continue;
      const trimmed = text.trim();
      const saved = selected.scores[s.id];
      if (trimmed === "") {
        // A cleared cell clears the encoded score (only if one is stored).
        if (saved !== undefined && saved !== null) {
          jobs.push({ studentId: s.id, raw: null, text: "" });
        }
        continue;
      }
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 0 || value > selected.maxScore) continue;
      if (saved !== undefined && saved !== null && value === saved) continue;
      jobs.push({ studentId: s.id, raw: value, text });
    }
    if (jobs.length === 0) return;
    const signature = jobs.map((j) => `${j.studentId}:${j.text}`).join("|");
    if (signature === autoSaveBlocked) return;
    const target = selected;
    const timer = window.setTimeout(() => {
      void autoSaveScoresRef.current?.(target, jobs);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [editing, selected, pool, scores, saving, autoSaveBlocked]);
  const handleSaveAll = async () => {
    if (!selected || saving) return;
    let effectiveMax = selected.maxScore;
    const maxRaw = (maxRef.current?.value ?? "").trim();
    if (maxRaw !== String(selected.maxScore)) {
      if (maxRaw === "") {
        setError("Max score must be a number greater than 0.");
        return;
      }
      const parsed = Number(maxRaw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError("Max score must be a number greater than 0.");
        return;
      }
      if (parsed > MAX_SCORE_LIMIT) {
        setError(`Max score must be ${MAX_SCORE_LIMIT} or less.`);
        return;
      }
      effectiveMax = parsed;
    }
    const jobs: { studentId: string; raw: number | null }[] = [];
    for (const s of pool) {
      const raw = (scores[s.id] ?? "").trim();
      const saved = selected.scores[s.id];
      if (raw === "") {
        // A cleared cell clears the encoded score (only if one is stored).
        if (saved !== undefined && saved !== null) {
          jobs.push({ studentId: s.id, raw: null });
        }
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > effectiveMax) {
        setRangeError(`${s.name}: scores must be numbers from 0 to ${effectiveMax}.`);
        return;
      }
      jobs.push({ studentId: s.id, raw: value });
    }
    if (jobs.length === 0 && effectiveMax === selected.maxScore) {
      setEmptyOpen(true);
      return;
    }
    // Dirty-only: skip rows whose value already matches the saved score, so
    // re-saving or touching a cell without changing it sends nothing.
    // Cleared cells send `raw: null` to delete the stored score.
    const maxChanged = effectiveMax !== selected.maxScore;
    const dirty = maxChanged
      ? jobs
      : jobs.filter((j) => {
          const saved = selected.scores[j.studentId];
          return saved === undefined || saved === null ? true : j.raw !== saved;
        });
    if (dirty.length === 0 && !maxChanged) {
      setEmptyOpen(true);
      return;
    }
    // Root-level dock opens this tick and keeps settling even if the user
    // navigates away mid-flight.
    const dockPills = [COMPONENT_NAMES[category], `Max ${effectiveMax}`, sectionName];
    const dockRows: ScoreSaveRow[] = dirty.map((j) => ({
      id: j.studentId,
      name: formatSurnameFirst(
        students.find((s) => s.id === j.studentId)?.name ?? j.studentId,
      ),
      meta: j.raw === null ? "Clear" : `${j.raw} / ${effectiveMax}`,
      state: "saving" as const,
    }));
    const dockDetail = { title: selected.title, pills: dockPills, rows: dockRows };
    reportScorePhase("saving", dockDetail, `Saving scores for "${selected.title}"…`);
    setError(null);
    setSaving(true);
    // Optimistic paint: patch the cached class detail so the read view shows
    // the new scores instantly, then reconcile against the server response.
    // No full-page refetch flash; the grid stays interactive.
    // NOTE: the query key uses the route-level composite id (subject|section),
    // NOT assignment.id — the backend may return the raw assignment UUID in
    // `detail.assignment.id`, which would patch a cache entry nobody renders.
    const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;
    const detailKey = classDetailKey(teacherId, queryKeyId, termKey);
    const scoreByStudent = new Map(dirty.map((j) => [j.studentId, j.raw]));
    const patchScores = (scores: Record<string, number>) => {
      const next = { ...scores };
      for (const [studentId, raw] of scoreByStudent) {
        if (raw === null) delete next[studentId];
        else next[studentId] = raw;
      }
      return next;
    };
    const previous = queryClient.getQueryData<ClassDetail>(detailKey);
    const applyOptimistic = () => {
      queryClient.setQueryData<ClassDetail>(detailKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          components: old.components.map((c) => ({
            ...c,
            assessments: c.assessments.map((a) =>
              a.id === selected.id
                ? { ...a, maxScore: effectiveMax, scores: patchScores(a.scores) }
                : a,
            ),
          })),
        };
      });
    };
    const rollbackOptimistic = () => {
      if (previous) queryClient.setQueryData(detailKey, previous);
      else queryClient.invalidateQueries({ queryKey: detailKey });
    };
    // Show the saved values immediately and leave edit mode at once.
    // Paint even for max-score-only edits so the header updates instantly.
    if (dirty.length > 0 || maxChanged) applyOptimistic();
    setEditing(false);
    let failures: string[] = [];
    const failedIds = new Set<string>();
    let dockSettled = false;
    const settleError = (message: string) => {
      dockSettled = true;
      reportScorePhase(
        "error",
        {
          title: selected.title,
          pills: dockPills,
          rows: dockRows.map((r): ScoreSaveRow => ({
            ...r,
            state: failedIds.size === 0 || failedIds.has(r.id) ? "failed" : "saved",
          })),
        },
        message,
      );
    };
    try {
      if (effectiveMax !== selected.maxScore) {
        try {
          await updateAssessment(selected.id, { maxScore: effectiveMax });
        } catch {
          rollbackOptimistic();
          setEditing(true);
          throw new Error("max");
        }
      }
      try {
        if (dirty.length > 0) {
          const bulk = await submitScores(
            selected.id,
            dirty.map((j) => ({ studentId: j.studentId, rawScore: j.raw }))
          );
          const bad = (bulk.results ?? []).filter((r) => !r.ok);
          for (const r of bad) failedIds.add(r.studentId);
          failures = bad
            .map((r) => {
              const name = students.find((s) => s.id === r.studentId)?.name ?? r.studentId;
              return `${name}: ${r.error ?? "save failed"}`;
            });
        }
      } catch {
        // Fallback for transport-level errors: retry per-item so a single
        // bad row can't sink the whole batch without a per-student reason.
        const results = await Promise.allSettled(dirty.map((j) => submitScore(selected.id, { studentId: j.studentId, rawScore: j.raw })));
        const rejected = results
          .map((r, i) => ({ result: r, job: dirty[i] as { studentId: string; raw: number | null } }))
          .filter((x): x is { result: PromiseRejectedResult; job: { studentId: string; raw: number | null } } => x.result.status === "rejected");
        for (const { job } of rejected) failedIds.add(job.studentId);
        failures = rejected
          .map(({ result, job }) => {
            const name = students.find((s) => s.id === job.studentId)?.name ?? job.studentId;
            return `${name}: ${apiErrorMessage(result.reason, "save failed")}`;
          });
      }
      if (failures.length > 0) {
        // Partial failure: revalidate from the server so bad rows revert.
        queryClient.invalidateQueries({ queryKey: detailKey });
        onChanged();
        setEditing(true);
        const shown = failures.slice(0, 5).join("; ");
        const more = failures.length > 5 ? ` (+${failures.length - 5} more)` : "";
        const message = `${failures.length} score${failures.length === 1 ? "" : "s"} failed to save (${shown}${more})`;
        settleError(message);
        throw new Error(message);
      }
      markSelfNotified(selected.id);
      typedCache.clear();
      clearStoredDrafts(teacherId, selected.id);
      setAutoSaveBlocked(null);
      clear();
      // Background reconcile only — the UI already shows the saved values.
      // Single targeted invalidation, not the whole academic overview.
      onChanged();
      reportScorePhase(
        "saved",
        {
          title: selected.title,
          pills: dockPills,
          rows: dockRows.map((r) => ({ ...r, state: "saved" as const })),
        },
        dirty.length > 0 ? `${dirty.length} score${dirty.length === 1 ? "" : "s"} saved for ${selected.title} (${COMPONENT_NAMES[category]}) in ${sectionName}.` : `Max score updated for ${selected.title} (${COMPONENT_NAMES[category]}) in ${sectionName}.`,
      );
    } catch (e) {
      const message = e instanceof Error && e.message === "max" ? "The max score was not updated — the encoded scores are unchanged." : e instanceof Error ? `${e.message} — the rest were saved.` : "The scores were not saved — check your connection.";
      setError(message);
      // Partial failures already settled the dock above — settle anything
      // else here so the dock never sticks on "saving".
      if (!dockSettled) settleError(message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div key={selected?.id ?? "empty"} className={styles.enter}>
    <KanbanBoard
      className={styles.board}
      title={selected ? selected.title : COMPONENT_NAMES[category]}
      titleMeta={
        selected ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Category: <span className="font-medium text-foreground">{COMPONENT_NAMES[category]}</span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              Type: <span className="font-medium text-foreground">{selected.audience === "adm" ? "ADM" : "Regular"}</span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              Max score: <span className="font-medium text-foreground">{selected.maxScore}</span>
            </span>
            <span aria-hidden className="text-border">|</span>
            <span>
              Section: <span className="font-medium text-foreground">{sectionName}</span>
            </span>
          </span>
        ) : undefined
      }
      icon={(() => {
        const Icon = CATEGORY_ICON[category] ?? ClipboardList;
        return (
          <span aria-hidden style={{ color: CATEGORY_COLOR[category] ?? "#f59e0b" }}>
            <Icon size={14} />
          </span>
        );
      })()}
      count={undefined}
      toolbar={
        selected ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-0.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div
                className="h-1.5 min-w-20 flex-1 overflow-hidden rounded-full bg-muted"
                aria-hidden
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300 ease-out"
                  style={{
                    width: `${scoredPct}%`,
                    backgroundColor: CATEGORY_COLOR[category] ?? "#f59e0b",
                  }}
                />
              </div>
              <span className="shrink-0 text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                <span className="font-semibold text-foreground">{scoredCount}</span>
                {" / "}
                {pool.length} scored
                <span className="ml-1 text-muted-foreground/70">({scoredPct}%)</span>
              </span>
            </div>
            <TeacherSearchField
              className="w-full max-w-56"
              placeholder="Search name or LRN…"
              value={nameFilter}
              onChange={setNameFilter}
              aria-label="Filter students"
            />
          </div>
        ) : null
      }
      actions={
        selected ? (
          <span className="flex flex-wrap items-center gap-2">
            {editing ? (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Max
                <input ref={maxRef} key={selected.id} className={styles.maxInput} inputMode="numeric" aria-label="Max score" defaultValue={restoredMax ?? selected.maxScore} onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, ""); const capped = v !== "" && Number(v) > MAX_SCORE_LIMIT ? String(MAX_SCORE_LIMIT) : v; e.target.value = capped; writeMax(capped === "" ? null : capped); }} />
              </label>
            ) : null}
            {editing ? (
              <>
                <Button
                  size="sm"
                  className="h-6 gap-1 rounded-lg bg-black px-3 text-xs text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                  onClick={() => void handleSaveAll()}
                  disabled={saving}
                  aria-busy={saving || undefined}
                >
                  {saving ? (<><Loader2 className="animate-spin" aria-hidden size={14} />Saving scores…</>) : ("Save scores")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-3 text-xs"
                  onClick={cancelEdit}
                  disabled={saving}
                >
                  Cancel
                </Button>
              </>
            ) : saving ? (
              <Button size="sm" className="h-6 px-3 text-xs" disabled aria-busy="true">
                <Loader2 className="animate-spin" aria-hidden size={14} />Saving…
              </Button>
            ) : (
              <Button
                size="sm"
                className="h-6 gap-1 rounded-lg bg-black px-3 text-xs text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                onClick={startEdit}
              >
                <PenLine size={14} aria-hidden />
                Edit scores
              </Button>
            )}
          </span>
        ) : null
      }
      ariaLabel={selected ? `Encode scores for ${selected.title}` : undefined}
      boardLabel={
        selected
          ? `${selected.title}, ${pool.filter((s) => selected.scores[s.id] != null).length} of ${pool.length} scored`
          : undefined
      }
    >
      {emptyOpen ? (
        <MessageOverlay
          tone="warning"
          title="No scores to save"
          description="Enter at least one score before saving."
          onDismiss={() => setEmptyOpen(false)}
          footerHint="Esc to close"
          actions={
            <Button
              size="sm"
              className="h-8 px-3 text-[12px]"
              onClick={() => setEmptyOpen(false)}
              autoFocus
            >
              Got it
            </Button>
          }
        />
      ) : null}
      {rangeError ? (
        <MessageOverlay
          tone="warning"
          title="Check scores"
          description={rangeError}
          onDismiss={() => setRangeError(null)}
          footerHint="Esc to close"
          actions={
            <Button
              size="sm"
              className="h-8 px-3 text-[12px]"
              onClick={() => setRangeError(null)}
              autoFocus
            >
              Got it
            </Button>
          }
        />
      ) : null}
      {error ? <p className={styles.errorText}>{error}</p> : null}
      {recovered && editing ? (<p className={styles.recovered} role="status">Recovered unsaved entries from your last visit — review and save.</p>) : null}
      {assessments.length === 0 || !selected ? (
        <KanbanBoardEmpty>No {COMPONENT_NAMES[category].toLowerCase()} assessments yet — use the Add assessment card.</KanbanBoardEmpty>
      ) : editing ? (
        <PlainEncodeTable assessment={selected} students={pool} drafts={scores} nameFilter={nameFilter} onDraftChange={onDraft} />
      ) : (
        <ScoreDataTable assessment={selected} students={pool} drafts={scores} nameFilter={nameFilter} />
      )}
    </KanbanBoard>
    </div>
  );
}
