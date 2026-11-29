"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  CalendarCheck,
  ClipboardList,
  FileText,
  Info,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { KanbanOverlay, KanbanPill } from "@/components/ui/kanban-overlay";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { useDock } from "@/components/dock/dock-store";
import { apiClient } from "@/lib/api/client";
import { toast } from "@/components/ui/sonner";
import { markSelfNotified } from "@/lib/realtime/coordinatorChannel";
import { apiErrorMessage } from "@/lib/api/errors";

export interface CertSheetContext {
  profileId: string;
  student: string;
  lrn?: string;
  grade?: string;
  hasReferral: boolean;
  hasAnecdotal: boolean;
  meetingAttended: boolean;
}

interface CertificationSheetProps {
  open: boolean;
  context: CertSheetContext | null;
  onClose: () => void;
  onCertified: () => void;
}

const MIN_RECOMMENDATION = 10;

/**
 * Kanban-style ADM certification overlay. Confirming closes it at once —
 * the shared Dock in the bottom-right reports the request until it settles.
 */
export function CertificationSheet({
  open,
  context,
  onClose,
  onCertified,
}: CertificationSheetProps) {
  const queryClient = useQueryClient();
  const dock = useDock();
  const [recommendation, setRecommendation] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const openKey = open && context ? context.profileId : null;
  const [prevOpenKey, setPrevOpenKey] = React.useState<string | null>(null);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    setRecommendation("");
    setError(null);
  }

  const certifyMutation = useMutation({
    mutationFn: async ({
      profileId,
      text,
    }: {
      profileId: string;
      text: string;
      taskId: string | null;
    }) => {
      const { data } = await apiClient.post(
        `/api/adm/${profileId}/certification`,
        { recommendation: text },
      );
      return data;
    },
    onSuccess: (data, vars) => {
      void data;
      markSelfNotified(vars.profileId);
      void queryClient.invalidateQueries({
        queryKey: ["coordinator-certifications"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["coordinator-dashboard"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["coordinator-referrals"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["coordinator-notifications"],
      });
      if (vars.taskId) {
        dock.completeTask(vars.taskId, "Certification → Principal");
      }
      onCertified();
    },
    onError: (err, vars) => {
      if (vars.taskId) dock.failTask(vars.taskId, apiErrorMessage(err));
      toast.error({
        title: "Could not record certification",
        description: apiErrorMessage(err),
      });
    },
  });

  function save() {
    if (certifyMutation.isPending || !context) return;
    if (recommendation.trim().length < MIN_RECOMMENDATION) {
      setError(
        `Write the recommendation (at least ${MIN_RECOMMENDATION} characters).`,
      );
      return;
    }
    setError(null);
    const profileId = context.profileId;
    // Close at once — the shared Dock reports the request until it settles.
    onClose();
    let taskId: string | null = null;
    try {
      taskId = dock.startTask({
        kind: "generic",
        title: "Recording certification",
        description: `${context.student} → Principal`,
      });
    } catch {
      taskId = null;
    }
    certifyMutation.mutate({
      profileId,
      text: recommendation.trim(),
      taskId,
    });
  }

  const evidence = context
    ? [
        {
          label: "Referral on file",
          hint: "GC Form 03 referral form",
          icon: FileText,
          ok: context.hasReferral,
        },
        {
          label: "Anecdotal report on file",
          hint: "GC Form 01 anecdotal write-up",
          icon: ClipboardList,
          ok: context.hasAnecdotal,
        },
        {
          label: "Parent meeting attended",
          hint: "Attendance log and minutes recorded",
          icon: CalendarCheck,
          ok: context.meetingAttended,
        },
      ]
    : [];
  const readyCount = evidence.filter((e) => e.ok).length;
  const missing = evidence.filter((e) => !e.ok);
  const trimmedLength = recommendation.trim().length;

  return (
    <KanbanOverlay
      open={open}
      onClose={onClose}
      dismissable={!certifyMutation.isPending}
      title="ADM certification"
      icon={
        <span className="text-primary" aria-hidden>
          <BadgeCheck size={14} />
        </span>
      }
      width="lg"
      headerActions={
        context ? (
          <KanbanPill tone={missing.length === 0 ? "success" : "warning"}>
            {readyCount}/{evidence.length} evidence ready
          </KanbanPill>
        ) : undefined
      }
      description={
        context
          ? `Recommendation for ${context.student} — creating it passes the case to the Principal for signature.`
          : undefined
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 px-1 pb-1">
          <p className="m-0 mr-auto flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <ShieldCheck size={13} aria-hidden />
            Sends the case to the Principal&apos;s signature queue.
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onClose}
              disabled={certifyMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={save}
              disabled={certifyMutation.isPending}
            >
              Create certification
            </Button>
          </div>
        </div>
      }
    >
      {context ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5 rounded-md border border-border bg-muted/20 px-2.5 py-2">
            <StudentMascot
              name={context.student}
              seed={context.lrn ?? context.student}
              size={30}
            />
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[13px] font-semibold text-foreground">
                {context.student}
              </p>
              <p className="m-0 truncate text-[12px] text-muted-foreground">
                {[context.lrn ? `LRN ${context.lrn}` : null, context.grade]
                  .filter(Boolean)
                  .join(" · ") || "ADM learner"}
              </p>
            </div>
            <KanbanPill tone="accent">Certification</KanbanPill>
          </div>

          <KanbanBoard
            title="Evidence chain"
            description="Eligibility is derived from the collected forms — it cannot be typed manually."
            className="border-border/70"
          >
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {evidence.map((e) => {
                const Icon = e.icon;
                return (
                  <li
                    key={e.label}
                    className="flex items-center gap-2 rounded-md border border-border/70 bg-card px-2 py-1.5"
                  >
                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-md border ${
                        e.ok
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-border bg-muted/40 text-muted-foreground"
                      }`}
                      aria-hidden
                    >
                      <Icon size={14} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[12px] font-medium text-foreground">
                        {e.label}
                      </span>
                      <span className="truncate text-[12px] text-muted-foreground">
                        {e.hint}
                      </span>
                    </span>
                    <KanbanPill tone={e.ok ? "success" : "danger"}>
                      {e.ok ? "On file" : "Missing"}
                    </KanbanPill>
                  </li>
                );
              })}
            </ul>
          </KanbanBoard>

          <div className="flex flex-col gap-1.5 px-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                className="text-[12px] font-medium text-muted-foreground"
                htmlFor="cert-recommendation"
              >
                Recommendation
              </label>
              <span
                className={`text-[12px] tabular-nums ${
                  trimmedLength >= MIN_RECOMMENDATION
                    ? "text-muted-foreground"
                    : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {trimmedLength} characters
              </span>
            </div>
            <Textarea
              id="cert-recommendation"
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              placeholder="State the findings, the support plan, and the ADM recommendation…"
              rows={5}
              autoFocus
            />
            <p className="m-0 text-[12px] text-muted-foreground">
              A complete recommendation explains what the learner needs and why
              the ADM program is the right fit.
            </p>
          </div>

          {missing.length > 0 ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2">
              <Info
                size={13}
                className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <p className="m-0 text-[12px] leading-relaxed text-foreground">
                Missing evidence flags the case for revision — you can still
                certify now and complete it after.
              </p>
            </div>
          ) : null}

          {error ? (
            <p
              className="m-0 px-1 text-[12px] text-red-600 dark:text-red-400"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </KanbanOverlay>
  );
}
