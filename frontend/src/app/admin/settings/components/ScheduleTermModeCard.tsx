"use client";

import * as React from "react";
import { CalendarRange, Loader2, TriangleAlert } from "lucide-react";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MessageOverlay } from "@/components/ui/message-overlay";
import { toast } from "@/components/ui/sonner";
import { useDock } from "@/components/dock/dock-store";
import {
  useScheduleTermMode,
  useSetScheduleTermMode,
  type ScheduleTermMode,
} from "@/services/admin/scheduleTermMode.service";
import sectionStyles from "./settings-section.module.css";

function getErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { error?: { message?: unknown }; message?: unknown } } })
    ?.response?.data;
  const message = data?.error?.message ?? data?.message;
  if (typeof message === "string" && message) return message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function termLabel(n: number) {
  return `Term ${n}`;
}

/**
 * One timetable for the whole school year. On: Term 1 is the template and
 * Terms 2 and 3 mirror every slot, so a teacher's class list is identical in
 * every term. Off: each term keeps its own section schedule and must be
 * configured again, which is what the admin timetable workspace does today.
 */
export function ScheduleTermModeCard() {
  const dock = useDock();
  const mode = useScheduleTermMode();
  const update = useSetScheduleTermMode();
  const [confirming, setConfirming] = React.useState(false);

  const data: ScheduleTermMode | undefined = mode.data;

  const mutationError = update.error;
  React.useEffect(() => {
    if (!mutationError) return;
    toast.error({
      title: "Could not change the schedule mode",
      description: getErrorMessage(mutationError, "Try again in a moment."),
    });
  }, [mutationError]);

  const nonSourceTerms = React.useMemo(() => {
    if (!data) return [];
    return data.terms.filter((t) => t.id !== data.sourceTermId);
  }, [data]);

  const replacing = React.useMemo(
    () => nonSourceTerms.reduce((sum, t) => sum + t.entryCount, 0),
    [nonSourceTerms],
  );

  const sourceEntries =
    data?.terms.find((t) => t.id === data.sourceTermId)?.entryCount ?? 0;

  const commit = async (shared: boolean) => {
    let taskId: string | null = null;
    try {
      taskId = dock.startTask({
        kind: "generic",
        title: shared ? "Sharing one schedule" : "Separating term schedules",
        description: data?.schoolYearName ?? "Timetable",
      });
    } catch {
      taskId = null;
    }
    try {
      const result = await update.mutateAsync(shared);
      setConfirming(false);
      if (taskId) {
        dock.completeTask(
          taskId,
          shared
            ? `${result.copied} slot${result.copied === 1 ? "" : "s"} mirrored across ${result.terms.length} terms.`
            : "Each term now has its own schedule.",
        );
      }
      toast.success({
        title: shared ? "One schedule for all terms" : "Term schedules separated",
        description: shared
          ? `${data?.schoolYearName ?? "This school year"} now uses ${termLabel(result.sourceTermNumber ?? 1)}'s grid in every term.`
          : "Turn the switch back on to copy one grid across the remaining terms.",
      });
    } catch (err) {
      if (taskId) dock.failTask(taskId, getErrorMessage(err, "Could not update the schedule mode."));
    }
  };

  const handleToggle = (next: boolean) => {
    if (next && replacing > 0) {
      setConfirming(true);
      return;
    }
    void commit(next);
  };

  const pending = update.isPending;

  return (
    <div id="section-schedule" className={sectionStyles.boardWrap}>
      <KanbanBoard
        title="Class schedule"
        icon={<CalendarRange size={14} aria-hidden="true" />}
        count={data ? (data.shared ? "Shared" : "Per term") : undefined}
        description="Choose whether every section keeps the same timetable in all three terms or is configured again each term."
        ariaLabel="Class schedule sharing settings"
        footer={
          data ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
              <p className="text-xs text-muted-foreground">
                {data.shared
                  ? `${termLabel(data.sourceTermNumber ?? 1)} is the template — every slot change is copied to the other terms.`
                  : "Each term has its own schedule. Turn this on to reuse one grid for the whole school year."}
              </p>
              {data.shared ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className={sectionStyles.btn}
                  disabled={pending}
                  onClick={() => void commit(false)}
                >
                  {pending ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
                  Separate terms
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {mode.isPending ? (
          <div className="flex flex-col gap-2 px-1" aria-busy="true" aria-label="Loading schedule mode">
            <Skeleton className="h-9 w-full" />
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          </div>
        ) : mode.isError || !data ? (
          <p role="alert" className="px-1 py-4 text-sm text-muted-foreground">
            Could not read this school year&apos;s timetable mode.
          </p>
        ) : (
          <div className="flex flex-col gap-4 px-1">
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-muted/30 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Use the same schedule in every term</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.shared
                    ? `This school year (${data.schoolYearName}) reuses ${termLabel(data.sourceTermNumber ?? 1)}'s
                       grid for ${data.terms.map((t) => termLabel(t.termNumber)).join(", ")}. Teachers see the
                       same classes in every term.`
                    : `Sections are scheduled per term. Teachers only see a term's classes once that term's
                       timetable is published.`}
                </p>
              </div>
              <label className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {data.shared ? "On" : "Off"}
                </span>
                <Switch
                  checked={data.shared}
                  disabled={pending}
                  aria-label="Use the same schedule in every term"
                  onCheckedChange={handleToggle}
                />
              </label>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                {data.schoolYearName} · slots per term
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {data.terms.map((t) => {
                  const isSource = data.shared && t.id === data.sourceTermId;
                  return (
                    <div
                      key={t.id}
                      className={`rounded-lg border p-3 ${
                        isSource
                          ? "border-amber-500/50 bg-amber-500/5"
                          : "border-border bg-card"
                      }`}
                    >
                      <p className="flex items-center gap-1.5 text-sm font-semibold">
                        {termLabel(t.termNumber)}
                        {isSource ? (
                          <span className={sectionStyles.pill}>Template</span>
                        ) : null}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.entryCount} slot{t.entryCount === 1 ? "" : "s"} · {t.approvedCount} published
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {data.shared && replacing > 0 && !pending ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <TriangleAlert size={12} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
                Other terms currently hold {replacing} slot{replacing === 1 ? "" : "s"}; turning the
                switch off leaves them as they are.
              </p>
            ) : null}
          </div>
        )}
      </KanbanBoard>

      {confirming ? (
      <MessageOverlay
        onDismiss={pending ? undefined : () => setConfirming(false)}
        dismissable={!pending}
        role="alertdialog"
        tone="warning"
        title="Replace the other terms' schedules?"
        description={`${data?.schoolYearName ?? "This school year"} will use one timetable in every term.`}
        detail={
          <>
            {termLabel(data?.sourceTermNumber ?? 1)}&apos;s {sourceEntries} slot
            {sourceEntries === 1 ? "" : "s"} will be copied over the other terms, replacing{" "}
            {replacing} existing slot{replacing === 1 ? "" : "s"}.
          </>
        }
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className={sectionStyles.btn}
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className={sectionStyles.btn}
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={() => void commit(true)}
            >
              {pending ? (
                <>
                  <Loader2 size={12} className="animate-spin" aria-hidden />
                  Copying…
                </>
              ) : (
                "Use one schedule"
              )}
            </Button>
          </>
        }
      />
      ) : null}
    </div>
  );
}
