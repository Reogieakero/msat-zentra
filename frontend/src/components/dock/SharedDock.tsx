"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDock } from "./dock-store";
import { DockRow, dockTaskElapsed, dockText, formatDockDuration } from "./DockRow";

// Public pages never show the task dock: it is desk feedback, and these screens
// (landing, sign-in, sign-up, forgot password, legal pages) have no desk. The
// forgot-password flow lives under /login, so the /login prefix covers it.
const HIDDEN_DOCK_PREFIXES = ["/login", "/register", "/privacy", "/terms", "/auth"];

function isDockHidden(pathname: string): boolean {
  if (pathname === "/") return true;
  return HIDDEN_DOCK_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function sortTasks<T extends { status: string; createdAt: number }>(list: T[]): T[] {
  const rank = (s: string) => (s === "running" ? 0 : s === "waiting" ? 1 : s === "failed" ? 2 : s === "cancelled" ? 3 : 4);
  return [...list].sort((a, b) => rank(a.status) - rank(b.status) || b.createdAt - a.createdAt);
}

/**
 * One shared task dock for every desk — a compact glass status pill pinned to
 * the bottom-right, modelled on the AI Canvas agent-status card.
 *
 * - Resting: status glyph + the current task + `detail · elapsed · count`.
 * - Hovering the pill (or pinning it with the chevron on touch) opens the
 *   "Run details" panel above it: one pill row per task plus a summary footer.
 * - Never closes by itself: only the X clears finished tasks, and X is locked
 *   while anything is running.
 * - `z-[120]` keeps it above drawers/dialogs — task feedback must never hide
 *   behind an overlay the action was started from.
 */
export function SharedDock() {
  const pathname = usePathname();
  const { tasks, dismissAllCompleted } = useDock();
  const [mounted, setMounted] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const [pinned, setPinned] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const working = tasks.some((t) => t.status === "running");
  const open = hovered || pinned;

  // Tick the elapsed clock only while something is actually running.
  React.useEffect(() => {
    if (!working) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [working]);

  React.useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  if (isDockHidden(pathname)) return null;
  if (tasks.length === 0) return null;

  const ordered = sortTasks(tasks);
  const runningCount = tasks.filter((t) => t.status === "running").length;
  const waitingCount = tasks.filter((t) => t.status === "waiting").length;
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const failedCount = tasks.filter((t) => t.status === "failed").length;

  const current =
    ordered.find((t) => t.status === "running") ??
    ordered.find((t) => t.status === "waiting");
  const allDone = doneCount === tasks.length;
  const label = working
    ? current?.title ?? "Working…"
    : allDone
      ? "All tasks done"
      : "Tasks finished";

  const elapsed = current
    ? formatDockDuration(dockTaskElapsed(current, now))
    : formatDockDuration(
        Math.max(...tasks.map((t) => t.updatedAt)) -
          Math.min(...tasks.map((t) => t.createdAt)),
      );
  const meta = [
    current?.description ? dockText(current.description) : null,
    elapsed,
    `${tasks.length} task${tasks.length === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join("  |  ");

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setHovered(false), 140);
  };

  if (!mounted) return null;

  return createPortal(
    <div
      className="pointer-events-auto fixed right-4 bottom-4 z-[120] flex flex-col items-end gap-2 [font-family:var(--font-inter)]"
      onPointerEnter={() => {
        cancelClose();
        setHovered(true);
      }}
      onPointerLeave={scheduleClose}
      data-keep-sheet-open=""
    >
      {open ? (
        <div
          className="w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border/70 bg-card/90 text-card-foreground shadow-[0_18px_44px_-24px_rgba(15,23,42,0.55)] backdrop-blur-xl"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between bg-gradient-to-b from-sky-100/70 to-transparent px-3.5 py-2.5 dark:from-sky-950/40">
            <span className="text-[13px] font-semibold">Run details</span>
            <span className="text-[12px] tabular-nums text-muted-foreground">
              {tasks.length} step{tasks.length === 1 ? "" : "s"}
            </span>
          </div>
          <ul
            className="flex max-h-64 flex-col gap-1.5 overflow-y-auto px-2.5 pb-1"
            aria-label="Tasks"
          >
            {ordered.map((t) => (
              <DockRow key={t.id} task={t} now={now} />
            ))}
          </ul>
          <div className="mt-1 flex items-center justify-between border-t border-border/50 px-3.5 py-2 text-[12px]">
            <span className="text-muted-foreground">Tasks</span>
            <span className="flex items-center gap-2 tabular-nums">
              {doneCount > 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  {doneCount} done
                </span>
              ) : null}
              {failedCount > 0 ? (
                <span className="text-destructive">{failedCount} failed</span>
              ) : null}
              {runningCount > 0 ? (
                <span className="text-foreground/80">{runningCount} running</span>
              ) : null}
              {waitingCount > 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  {waitingCount} waiting
                </span>
              ) : null}
              <span className="text-muted-foreground">{elapsed}</span>
            </span>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-1.5 rounded-full border border-border/70 bg-card/85 py-1 pl-3 pr-1 text-card-foreground shadow-[0_14px_34px_-22px_rgba(15,23,42,0.55)] backdrop-blur-xl">
        <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
          {working ? (
            <Loader2 size={14} className="animate-spin text-sky-600 dark:text-sky-400" />
          ) : (
            <CheckCircle2 size={14} className="text-amber-600 dark:text-amber-400" />
          )}
        </span>
        <span className="shrink-0 text-[12.5px] font-semibold">{label}</span>
        <span className="hidden min-w-0 truncate text-[12px] text-muted-foreground sm:block">
          {meta}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-6 shrink-0 rounded-full px-0"
          onClick={() => setPinned((p) => !p)}
          aria-label={open ? "Hide run details" : "Show run details"}
          aria-expanded={open}
        >
          {open ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-6 shrink-0 rounded-full px-0"
          onClick={() => {
            dismissAllCompleted();
            setPinned(false);
            setHovered(false);
          }}
          disabled={working}
          aria-label="Dismiss finished tasks"
          title={working ? "Wait until tasks finish" : "Dismiss finished tasks"}
        >
          <X size={14} aria-hidden />
        </Button>
      </div>
    </div>,
    document.body,
  );
}
