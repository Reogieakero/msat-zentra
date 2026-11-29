"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History, Loader2, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { AdmTrackingTimeline } from "@/components/adm-tracker/AdmTrackingTimeline";
import type {
  StageTimelineEntry,
  TrackerCaseInput,
} from "@/components/adm-tracker/adm-stage-activity";
import {
  admCaseStatusVariant,
  deriveAdmCaseStatus,
  friendlyReason,
  stageLabel,
} from "@/services/coordinator/labels";
import { fetchCaseHistory } from "@/services/coordinator/cases.service";
import type {
  AdmCaseRow,
  AdmHistoryEvent,
} from "@/services/coordinator/coordinator.types";
import { stageOrder } from "@/lib/labels/adm-pipeline";

export interface HistoryTarget {
  title: string;
  profileId?: string;
  referralId?: string;
  row: AdmCaseRow;
}

// Badge variants from `admCaseStatusVariant` mapped onto the shared pill tones.
const STATUS_TONE: Record<
  ReturnType<typeof admCaseStatusVariant>,
  PillTone
> = {
  amber: "amber",
  success: "green",
  default: "blue",
  destructive: "red",
  secondary: "violet",
  outline: "neutral",
  red: "red",
};

/** Header accent rail per case status — same palette as the case drawer. */
const STATUS_ACCENT: Record<ReturnType<typeof admCaseStatusVariant>, string> = {
  amber: "#f59e0b",
  success: "#22c55e",
  default: "#3b82f6",
  destructive: "#ef4444",
  secondary: "#8b5cf6",
  outline: "#64748b",
  red: "#ef4444",
};

export function historyTargetFor(row: AdmCaseRow): HistoryTarget {
  if (row.id.startsWith("referral:")) {
    return { title: row.student, referralId: row.id.replace(/^referral:/, ""), row };
  }
  return { title: row.student, profileId: row.id, row };
}

function toTrackEntries(events: AdmHistoryEvent[]): StageTimelineEntry[] {
  return events
    .filter((e) => e && e.at)
    .map((e) => ({
      label: friendlyReason(e.reason, e.actionType),
      detail: null,
      date: e.at.slice(0, 10),
      at: e.at,
      action: e.actionType,
      byRole: e.actorRole ?? null,
      source: (
        e.sourceTable === "referrals"
          ? "referrals"
          : e.sourceTable === "adm_parent_meetings"
            ? "adm_parent_meetings"
            : "case"
      ) as StageTimelineEntry["source"],
    }));
}

function trackInputFor(row: AdmCaseRow, events: AdmHistoryEvent[]): TrackerCaseInput {
  const timeline = toTrackEntries(events);

  if (row.datePrepared) {
    timeline.push({
      label: `Moved to the ${stageLabel(row.stage)} stage.`,
      detail: null,
      date: row.datePrepared,
      at: `${row.datePrepared}T00:00:00`,
      action: "adm_stage",
      byRole: "adm_coordinator",
      source: "case",
      stage: row.stage,
    });
  }
  if (row.approvedBy && row.approvalDate) {
    timeline.push({
      label: "The principal signed the approval.",
      detail: null,
      date: row.approvalDate,
      at: `${row.approvalDate}T00:00:00`,
      action: "adm_approved",
      byRole: "principal",
      source: "case",
    });
  }
  const order = stageOrder(row.stage);
  return {
    stage: row.stage,
    referralStatus: row.referralStatus ?? null,
    consultReviewer: row.consultReviewer ?? null,
    referredBy: null,
    anecdotalDate: null,
    referredDate: row.endorsedAt ?? row.datePrepared,
    meetingAttended: row.meeting ? row.meeting.attended : null,
    lastMeetingAt: row.meeting?.datetime ?? null,
    hasHomeVisit: order > stageOrder("home_visitation") || row.stage === "home_visitation",
    approved: !!row.approvedBy,
    approvedAt: row.approvalDate ? `${row.approvalDate}T00:00:00` : null,
    certificationIssued: row.forms.some(
      (f) => f.formType === "CERTIFICATION" && f.status === "verified",
    ),
  };
}

/**
 * Track-case overlay — the same `variant="cards"` pipeline the other desks
 * render, wrapped in the drawer's status-tinted header, learner identity and
 * segmented stage rail.
 */
export function CaseHistoryDialog({
  target,
  onClose,
}: {
  target: HistoryTarget | null;
  onClose: () => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  const historyQuery = useQuery({
    queryKey: [
      "coordinator-history",
      target?.profileId ?? null,
      target?.referralId ?? null,
    ],
    queryFn: ({ signal }) =>
      fetchCaseHistory(
        { profileId: target?.profileId, referralId: target?.referralId },
        signal,
      ),
    enabled: target !== null,
    staleTime: 30_000,
  });

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  React.useEffect(() => {
    if (!target) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
    };
  }, [target]);

  const events = historyQuery.data ?? [];
  const row = target?.row ?? null;
  const trackInput = React.useMemo(
    () => (row ? trackInputFor(row, events) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [row, historyQuery.dataUpdatedAt],
  );
  const currentOrder = row ? stageOrder(row.stage) : 2;

  if (!target || !mounted || !row) return null;

  const caseStatus = deriveAdmCaseStatus(
    row.stage,
    row.eligibilityStatus,
    row.approvedBy,
    row.referralStatus,
  );
  const variant = admCaseStatusVariant(caseStatus.key);
  const accent = STATUS_ACCENT[variant];
  const closed = row.referralStatus === "dismissed" || row.referralStatus === "resolved";
  const filledSegments = Math.min(Math.max(currentOrder, 0), 8);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px] animate-in fade-in-0 duration-150 dark:bg-black/70"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-track-title"
        tabIndex={-1}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl [font-family:var(--font-inter)] animate-in fade-in-0 zoom-in-95 duration-150"
      >
        {/* Status-tinted header band — same anatomy as the case drawer. */}
        <div
          className="flex flex-shrink-0 items-center gap-2.5 border-b border-border px-4 py-3"
          style={{
            backgroundImage: `linear-gradient(120deg, color-mix(in oklch, ${accent} 14%, transparent), transparent 62%)`,
            backgroundColor: "color-mix(in oklch, var(--card) 88%, var(--muted))",
          }}
        >
          <span
            className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border"
            style={{
              borderColor: `color-mix(in oklch, ${accent} 32%, transparent)`,
              backgroundColor: `color-mix(in oklch, ${accent} 12%, transparent)`,
            }}
            aria-hidden
          >
            <StudentMascot name={row.student} seed={row.lrn} size={34} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              ADM referral tracking
            </p>
            <h2
              id="case-track-title"
              className="m-0 truncate text-[15px] font-semibold leading-snug text-foreground"
              title={row.student}
            >
              {row.student}
            </h2>
            <p className="m-0 truncate text-[12px] text-muted-foreground">
              LRN {row.lrn} · {row.grade || "—"}
            </p>
          </div>
          <Pill
            tone={STATUS_TONE[variant]}
            label="Case status"
            className="shrink-0"
          >
            {caseStatus.label}
          </Pill>
          <Button
            type="button"
            variant="ghost"
            className="h-7 w-7 shrink-0 px-0"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={15} strokeWidth={1.8} aria-hidden />
          </Button>
        </div>

        <div className="flex min-w-0 flex-col gap-3 overflow-y-auto px-4 py-3.5">
          {/* Segmented stage rail — filled segments follow the case stage. */}
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-muted-foreground">
                {closed ? "Closed at" : "Stage"} {currentOrder} of 8
              </span>
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground">
                <Share2 size={13} aria-hidden />
                {closed ? "Case finished" : "Case in progress"}
              </span>
            </div>
            <div
              className="flex min-w-0 items-center gap-1"
              role="progressbar"
              aria-valuenow={filledSegments}
              aria-valuemin={0}
              aria-valuemax={8}
              aria-label="Overall pipeline progress"
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <span
                  key={i}
                  className="h-1.5 min-w-0 flex-1 rounded-full transition-colors duration-200"
                  style={{
                    backgroundColor:
                      i < filledSegments ? accent : "var(--muted)",
                  }}
                />
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <p className="m-0 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              <History size={14} aria-hidden />
              Pipeline tracking
            </p>
            {historyQuery.isPending ? (
              <ShimmerGroup>
                <div
                  className="grid min-w-0 grid-cols-1 gap-1.5 md:grid-cols-2"
                  aria-busy="true"
                  aria-label="Loading case tracking"
                >
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/80 bg-muted/30 px-3 py-2.5 dark:bg-muted/10"
                    >
                      <Skeleton className="mt-0.5 size-5 shrink-0 rounded-full" />
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <Skeleton className="h-3 w-32 max-w-[60%]" />
                          <Skeleton className="h-5 w-16 rounded-md" />
                        </div>
                        <Skeleton className="h-2.5 w-full max-w-[85%]" />
                        <Skeleton className="h-2.5 w-24" />
                      </div>
                    </div>
                  ))}
                </div>
              </ShimmerGroup>
            ) : historyQuery.isError ? (
              <div className="flex flex-col items-start gap-2" role="alert">
                <p className="text-sm">
                  We couldn&apos;t load the tracking timeline. Please try again.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={historyQuery.isRefetching}
                  onClick={() => historyQuery.refetch()}
                >
                  {historyQuery.isRefetching ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : null}
                  {historyQuery.isRefetching ? "Loading…" : "Try again"}
                </Button>
              </div>
            ) : trackInput ? (
              <AdmTrackingTimeline
                input={trackInput}
                reader="coordinator"
                variant="cards"
              />
            ) : null}
          </div>
        </div>

        <div className="flex flex-shrink-0 justify-end gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
          <Button
            type="button"
            variant="outline"
            className="h-8 px-3 text-xs"
            onClick={onClose}
          >
            Close
          </Button>
          <Button type="button" className="h-8 px-3 text-xs" asChild>
            <Link
              href={`/coordinator/referrals?highlight=${encodeURIComponent(row.id)}`}
              onClick={onClose}
            >
              Open case file
            </Link>
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
