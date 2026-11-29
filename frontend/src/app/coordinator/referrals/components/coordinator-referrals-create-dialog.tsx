"use client";

import {
  CalendarCheck,
  Check,
  ClipboardList,
  Flag,
  Link2,
  Minus,
  UserRoundPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { KanbanOverlay, KanbanPill } from "@/components/ui/kanban-overlay";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";
import styles from "./coordinator-referrals-create-dialog.module.css";

interface CoordinatorReferralsCreateDialogProps {
  target: AdmCaseRow | null;

  scopeLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Kanban-style "Create learner profile" overlay. Confirming closes the
 * overlay at once — the shared Dock in the bottom-right reports the request
 * until it settles.
 */
export function CoordinatorReferralsCreateDialog({
  target,
  scopeLabel,
  onClose,
  onConfirm,
}: CoordinatorReferralsCreateDialogProps) {
  const meetingAttended = Boolean(target?.meeting?.attended);
  const hasAnecdotal = Boolean(target?.anecdotalRecordId);
  const startingStage = meetingAttended
    ? "Recommendation & certification"
    : "Meeting with parents";

  const handoff = target
    ? [
        {
          label: "Referral form",
          hint: "Linked from the ADM referral",
          icon: Link2,
          ok: true,
        },
        {
          label: "Anecdotal report",
          hint: hasAnecdotal
            ? "Carried over from GC Form 01"
            : "Not on file yet",
          icon: ClipboardList,
          ok: hasAnecdotal,
        },
        {
          label: "Parent meeting",
          hint: meetingAttended
            ? "Attendance is on file — minutes recorded"
            : target.meeting
              ? "Booked, outcome not yet recorded"
              : "No meeting booked yet",
          icon: CalendarCheck,
          ok: meetingAttended,
        },
      ]
    : [];

  return (
    <KanbanOverlay
      open={target !== null}
      onClose={onClose}
      title="Create learner profile"
      icon={
        <span className="text-primary" aria-hidden>
          <UserRoundPlus size={14} />
        </span>
      }
      headerActions={
        target ? (
          <KanbanPill tone={meetingAttended ? "success" : "warning"}>
            Starts at {startingStage}
          </KanbanPill>
        ) : undefined
      }
      description={
        target
          ? meetingAttended
            ? `The parent meeting for ${target.student} is already on file, so the case starts at recommendation & certification.`
            : `The case for ${target.student} starts at the parent-meeting stage.`
          : undefined
      }
      footer={
        <div className="flex items-center justify-end gap-1.5 px-1 pb-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onConfirm}
            autoFocus
          >
            Create profile
          </Button>
        </div>
      }
    >
      {target ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5 rounded-md border border-border bg-muted/20 px-2.5 py-2">
            <StudentMascot
              name={target.student}
              seed={target.lrn || target.student}
              character={target.mascot ?? undefined}
              size={32}
            />
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[13px] font-semibold text-foreground">
                {target.student}
              </p>
              <p className="m-0 truncate text-[12px] text-muted-foreground">
                {[target.lrn ? `LRN ${target.lrn}` : null, target.grade]
                  .filter(Boolean)
                  .join(" · ") || "ADM learner"}
              </p>
            </div>
            {target.stage ? (
              <KanbanPill tone="secondary">ADM case</KanbanPill>
            ) : null}
          </div>

          <KanbanBoard
            title="Case handoff"
            description="These records move onto the new learner profile — nothing is retyped."
            className="border-border/70"
          >
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {handoff.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.label}
                    className="flex items-center gap-2 rounded-md border border-border/70 bg-card px-2 py-1.5"
                  >
                    <span
                      className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground"
                      aria-hidden
                    >
                      <Icon size={14} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[12px] font-medium text-foreground">
                        {item.label}
                      </span>
                      <span className="truncate text-[12px] text-muted-foreground">
                        {item.hint}
                      </span>
                    </span>
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                        item.ok
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-border bg-muted/40 text-muted-foreground"
                      }`}
                      aria-hidden
                    >
                      {item.ok ? <Check size={12} /> : <Minus size={12} />}
                    </span>
                  </li>
                );
              })}
              <li className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-2 py-1.5">
                <span
                  className="flex size-7 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary"
                  aria-hidden
                >
                  <Flag size={14} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[12px] font-medium text-foreground">
                    Starting stage
                  </span>
                  <span className="truncate text-[12px] text-muted-foreground">
                    {startingStage}
                  </span>
                </span>
                <KanbanPill tone="accent">Auto</KanbanPill>
              </li>
            </ul>
          </KanbanBoard>

          <div className={styles.formGrid}>
            <p className={styles.scopeNote}>
              Filed under <strong>{scopeLabel}</strong> — applied automatically.
            </p>
          </div>
        </div>
      ) : null}
    </KanbanOverlay>
  );
}
