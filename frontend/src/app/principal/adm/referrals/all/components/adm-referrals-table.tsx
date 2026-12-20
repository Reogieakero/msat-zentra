"use client";

import * as React from "react";
import { ArrowLeftRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InsightCallout } from "@/components/ui/insight-callout";
import { Spinner } from "@/components/ui/spinner";
import { eligibilityLabel } from "@/lib/labels/status-tone";
import { formatManilaDateLong, formatManilaTime } from "@/lib/labels/datetime";
import type { AdmReferralRow } from "@/services/principal/adm.types";
import {
  canReturn,
  isAwaitingSignature,
  stageLabel,
  type AdmCase,
} from "../../../adm";
import styles from "../all.module.css";

export type AdmReferralLaneFilter = "all" | "awaiting" | "returned" | "signed";

function asCase(r: AdmReferralRow): AdmCase {
  return {
    id: r.id,
    student: r.student,
    lrn: r.lrn,
    grade: r.grade,
    section: r.section ?? "",
    stage: r.stage,
    eligibilityStatus: r.eligibilityStatus,
    meetingAttended: false,
    modulesSubmitted: 0,
    modulesTotal: 0,
    deviceIssued: false,
    preparedBy: r.preparedBy,
    datePrepared: r.datePrepared,
    approvedBy: r.approvedBy,
    approvalDate: r.approvalDate,
    forms: r.forms,
  };
}

export function matchesLane(row: AdmReferralRow, lane: AdmReferralLaneFilter) {
  if (lane === "returned") return row.returnedAt !== null;
  if (lane === "signed") return row.approvedBy !== null;
  if (lane === "awaiting")
    return row.approvedBy === null && row.returnedAt === null;
  return true;
}

const TH =
  "px-4 py-2.5 text-left text-[12px] font-medium tracking-[0.02em] whitespace-nowrap text-muted-foreground";
const TH_RIGHT = `${TH} text-right`;
const TD = "px-4 py-2.5 align-middle";

/**
 * Endorsed ADM cases as a data list — the same anatomy as the principal
 * timetable desk table (hairline header row, muted 12px column labels, row
 * separators, hover tint). Metadata is plain text; no status pills.
 */
export function AdmReferralsTable({
  rows,
  isFetching = false,
  error,
  search,
  laneFilter,
  actionId,
  onRequestSign,
  onRequestReturn,
  activeRowId = null,
  onOpenRow,
  onRetry,
}: {
  rows: AdmReferralRow[];
  isFetching?: boolean;
  error: string | null;
  search: string;
  laneFilter: AdmReferralLaneFilter;
  actionId: string | null;
  onRequestSign: (id: string) => void;
  onRequestReturn: (id: string) => void;
  /** The case whose detail drawer is open (its row stays highlighted). */
  activeRowId?: string | null;
  onOpenRow: (row: AdmReferralRow) => void;
  onRetry: () => void;
}) {
  const visibleRows = React.useMemo(
    () => rows.filter((row) => matchesLane(row, laneFilter)),
    [rows, laneFilter],
  );

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-10" role="alert">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  if (visibleRows.length === 0) {
    return (
      <div className={styles.noMatch}>
        <InsightCallout role="status" className={styles.noMatchCallout}>
          {search ? (
            <>
              <strong>No ADM cases match “{search}”.</strong> Try a different
              name, LRN, or ID — or clear the search to see every endorsed case.
            </>
          ) : (
            <>
              <strong>No cases match the selected filter.</strong> Try a
              different approval lane.
            </>
          )}
        </InsightCallout>
      </div>
    );
  }

  return (
    <div
      className="overflow-x-auto rounded-lg border border-border bg-card dark:bg-transparent"
      aria-busy={isFetching || undefined}
    >
      <table className="w-full border-collapse text-[13px]" aria-label="ADM referral cases">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={TH}>
              Student
            </th>
            <th scope="col" className={TH}>
              Stage
            </th>
            <th scope="col" className={TH}>
              Eligibility
            </th>
            <th scope="col" className={TH}>
              Status
            </th>
            <th scope="col" className={TH}>
              Dates
            </th>
            <th scope="col" className={TH_RIGHT}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row) => {
            const awaiting = isAwaitingSignature(asCase(row));
            const returned = row.returnedAt !== null;
            const signed = row.approvedBy !== null;
            const busy = actionId === row.id;
            const locked = actionId !== null;
            const isActive = activeRowId === row.id;
            const openRow = () => onOpenRow(row);
            return (
              <tr
                key={row.id}
                onClick={openRow}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openRow();
                  }
                }}
                tabIndex={0}
                aria-label={`${row.student} — open case details`}
                className={`cursor-pointer border-b border-border/60 transition-colors duration-150 outline-none last:border-b-0 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/40 ${
                  isActive ? "bg-muted/70" : ""
                }`}
              >
                <td className={`${TD} min-w-56`}>
                  <p className="m-0 text-[13px] leading-tight font-semibold text-foreground">
                    {row.student}
                  </p>
                  <p className="m-0 truncate text-[12px] leading-tight text-muted-foreground tabular-nums">
                    LRN {row.lrn}
                    {row.section ? ` · ${row.section}` : ""} · Grade {row.grade}
                  </p>
                </td>
                <td className={`${TD} whitespace-nowrap text-[12px] text-muted-foreground`}>
                  {stageLabel(row.stage)}
                </td>
                <td className={`${TD} whitespace-nowrap text-[12px] text-muted-foreground`}>
                  {eligibilityLabel(row.eligibilityStatus)}
                </td>
                <td className={`${TD} max-w-64 min-w-52`}>
                  {returned ? (
                    <div className="min-w-0">
                      <p className="m-0 text-[12px] font-medium text-destructive">
                        Returned for revision
                      </p>
                      <p
                        className="m-0 line-clamp-2 text-[12px] leading-tight text-muted-foreground"
                        title={row.returnReason ?? undefined}
                      >
                        {row.returnReason ?? "No reason recorded."}
                      </p>
                    </div>
                  ) : signed ? (
                    <p className="m-0 text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                      Signed
                    </p>
                  ) : (
                    <p className="m-0 text-[12px] text-muted-foreground">
                      Awaiting signature
                    </p>
                  )}
                </td>
                <td className={`${TD} whitespace-nowrap text-[12px] text-muted-foreground tabular-nums`}>
                  <span className="block">Prepared {row.datePrepared}</span>
                  {row.approvedAt ? (
                    <span className="block">
                      Signed {formatManilaDateLong(row.approvedAt)} ·{" "}
                      {formatManilaTime(row.approvedAt)}
                    </span>
                  ) : row.approvalDate ? (
                    <span className="block">Signed {row.approvalDate}</span>
                  ) : null}
                  {returned ? (
                    <span className="block text-destructive">
                      Returned {row.returnedAt}
                    </span>
                  ) : null}
                </td>
                <td className={`${TD} text-right whitespace-nowrap`}>
                  <span
                    className="inline-flex items-center justify-end gap-1"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {awaiting ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[12px] [&_svg]:size-3"
                        aria-label={`Sign and approve case for ${row.student}`}
                        title="Sign & approve"
                        disabled={locked}
                        aria-busy={busy || undefined}
                        onClick={() => onRequestSign(row.id)}
                      >
                        {busy ? <Spinner aria-hidden /> : <Check aria-hidden />}
                        Sign
                      </Button>
                    ) : null}
                    {canReturn(asCase(row)) && !returned ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[12px] [&_svg]:size-3"
                        aria-label={`Return case for ${row.student} for revision`}
                        title="Return for revision"
                        disabled={locked}
                        onClick={() => onRequestReturn(row.id)}
                      >
                        <ArrowLeftRight aria-hidden />
                        Return
                      </Button>
                    ) : null}
                    {!awaiting && (!canReturn(asCase(row)) || returned) ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : null}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
