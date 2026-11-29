"use client";

import * as React from "react";
import { ClipboardList, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KanbanOverlay } from "@/components/ui/kanban-overlay";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { rowStatusLabel } from "../../referrals/components/guidance-referrals-format";
import type { GuidanceReferralItem } from "@/services/guidance/guidance.types";

/**
 * Board-level "Create referral" control for the alerts desk.
 *
 * ADM cases that reach guidance still need the counselor's GCForm-03 before the
 * ADM coordinator can act on them. The case drawer already offers that button
 * once a row is opened; this puts the same endorsement one click from the board
 * — pick the waiting ADM case here, and the shared referral sheet creates the
 * referral and sends it to the coordinator.
 */
export function GuidanceCreateReferralButton({
  cases,
  onPick,
}: {
  /** ADM referrals still waiting for guidance endorsement (status: pending). */
  cases: GuidanceReferralItem[];
  onPick: (referral: GuidanceReferralItem) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const empty = cases.length === 0;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={empty}
        title={
          empty
            ? "No ADM case is waiting for guidance endorsement."
            : "Create the GCForm-03 referral for an ADM case and endorse it to the ADM coordinator."
        }
        onClick={() => setOpen(true)}
        className="gap-1.5 px-2.5 text-[12px]"
      >
        <FilePlus2 size={13} aria-hidden />
        Create referral
      </Button>

      <KanbanOverlay
        open={open}
        onClose={() => setOpen(false)}
        title="Create referral"
        icon={<ClipboardList size={16} aria-hidden />}
        description={
          <>
            Pick an ADM case waiting for guidance endorsement. The GCForm-03
            referral is created and sent straight to the ADM coordinator.
          </>
        }
        width="lg"
      >
        <ul className="space-y-2">
          {cases.map((referral) => (
            <li
              key={referral.id}
              className="flex items-center gap-3 rounded-md border border-border bg-card p-2.5"
            >
              <span className="shrink-0 overflow-hidden rounded-full border border-border bg-muted/40">
                <StudentMascot
                  name={referral.student}
                  seed={referral.lrn || referral.student}
                  character={referral.mascot ?? undefined}
                  size={32}
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
                  {referral.student}
                </p>
                <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                  <span className="tabular-nums">{referral.lrn || "—"}</span>
                  <span aria-hidden className="px-1.5 text-border">
                    |
                  </span>
                  {referral.grade || "—"} · {referral.section || "—"}
                  <span aria-hidden className="px-1.5 text-border">
                    |
                  </span>
                  {rowStatusLabel(referral.type, referral.status, referral)}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setOpen(false);
                  onPick(referral);
                }}
                className="shrink-0 px-2.5 text-[12px]"
              >
                Create referral
              </Button>
            </li>
          ))}
        </ul>
      </KanbanOverlay>
    </>
  );
}
