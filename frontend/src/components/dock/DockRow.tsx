"use client";

import { Ban, CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { dockStatusLabel, type DockTask } from "./dock-types";

function RowIcon({ status }: { status: DockTask["status"] }) {
  const size = 14;
  if (status === "done") return <CheckCircle2 size={size} aria-hidden className="text-amber-600 dark:text-amber-400" />;
  if (status === "failed") return <XCircle size={size} aria-hidden className="text-destructive" />;
  if (status === "cancelled") return <Ban size={size} aria-hidden className="text-muted-foreground" />;
  if (status === "waiting") return <Clock size={size} aria-hidden className="text-muted-foreground" />;
  return <Loader2 size={size} aria-hidden className="animate-spin text-muted-foreground" />;
}

/** Status text colour follows the same tone as the row icon. */
function statusToneClass(status: DockTask["status"]): string {
  if (status === "done") return "text-amber-600 dark:text-amber-400";
  if (status === "failed") return "text-destructive";
  if (status === "cancelled") return "text-muted-foreground/70";
  if (status === "waiting") return "text-amber-600 dark:text-amber-400";
  return "text-foreground/80";
}

/** Dock copy uses a pipe, never a mid dot, between the meta parts. */
export function dockText(value: string): string {
  return value.replace(/\s*·\s*/g, " | ");
}

export function formatDockDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** How long a task has been (or was) in flight. */
export function dockTaskElapsed(task: DockTask, now: number): number {
  const end =
    task.status === "running" || task.status === "waiting" ? now : task.updatedAt;
  return end - task.createdAt;
}

/**
 * One run-details row: a pill with an icon tile, the task title + detail, and
 * the status label over its elapsed time on the right.
 * No buttons here — the single X in the dock pill clears everything.
 */
export function DockRow({ task, now }: { task: DockTask; now: number }) {
  const rightText = dockStatusLabel(task);
  const duration = formatDockDuration(dockTaskElapsed(task, now));

  return (
    <li className="flex min-w-0 items-center gap-2.5 rounded-full border border-border/60 bg-muted/40 py-1 pl-1 pr-3">
      <span
        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background"
        aria-hidden
      >
        <RowIcon status={task.status} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[12.5px] font-medium" title={task.title}>
          {task.title}
        </span>
        <span
          className="truncate text-[12px] leading-snug text-muted-foreground"
          title={task.error ?? task.description}
        >
          {task.status === "failed" && task.error
            ? dockText(task.error)
            : dockText(task.description)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end leading-tight">
        <span
          className={`truncate text-[12px] font-medium tabular-nums ${statusToneClass(task.status)}`}
          title={rightText}
        >
          {rightText}
        </span>
        <span className="text-[12px] tabular-nums text-muted-foreground">
          {duration}
        </span>
      </span>
    </li>
  );
}
