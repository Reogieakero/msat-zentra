"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InsightCallout } from "@/components/ui/insight-callout";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { stageLabel } from "@/services/coordinator/labels";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";
import type { HistoryTarget } from "../../components/CaseHistoryDialog";
import {
  CoordinatorReferralsSkeleton,
  CoordinatorReferralsTableSkeleton,
} from "./coordinator-referrals-skeleton";
import { CoordinatorReferralsTable } from "./coordinator-referrals-table";
import { CoordinatorReferralDetailOverlay } from "./coordinator-referral-detail-overlay";
import styles from "./coordinator-referrals-board.module.css";

interface CoordinatorReferralsBoardProps {
  rows: AdmCaseRow[];

  isInitialLoading: boolean;

  isPageLoading: boolean;
  isSyncing: boolean;
  isError: boolean;
  isRefetching: boolean;
  total: number;
  query: string;
  hasActiveFilters: boolean;

  bookPendingId: string | null;

  now: number;
  onRetry: () => void;
  onHistory: (target: HistoryTarget) => void;
  onBook: (row: AdmCaseRow) => void;
  /** A case to pop open (deep link); the drawer takes it over from there. */
  openDetailId?: string | null;
  openDetailRow?: AdmCaseRow | null;
  /** Called when the deep-linked drawer closes, so the URL can drop the id. */
  onOpenDetailClose?: () => void;
}

/**
 * Referrals queue — a status-filtered data table. Clicking a row (or its
 * Open action) opens the case in the shared side drawer instead of leaving
 * the desk.
 */
export function CoordinatorReferralsBoard({
  rows,
  isInitialLoading,
  isPageLoading,
  isError,
  isRefetching,
  query,
  hasActiveFilters,
  bookPendingId,
  now,
  onRetry,
  onHistory,
  onBook,
  openDetailId = null,
  openDetailRow = null,
  onOpenDetailClose,
}: CoordinatorReferralsBoardProps) {
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detailSnapshot, setDetailSnapshot] = React.useState<AdmCaseRow | null>(
    null,
  );
  // Track the open case by id so a refetched page updates the drawer (a
  // booking or attendance change lands without closing it); the snapshot keeps
  // the drawer readable while filters no longer include the row. A deep link
  // (the Files desk's "View file", a notification) opens the same drawer, and
  // closing it clears the id from the URL through `onOpenDetailClose`.
  const activeDetailId = detailId ?? openDetailId;
  const detailTarget = activeDetailId
    ? (rows.find((r) => r.id === activeDetailId) ??
      (detailId ? detailSnapshot : openDetailRow))
    : null;

  const closeDetail = () => {
    setDetailId(null);
    setDetailSnapshot(null);
    if (openDetailId) onOpenDetailClose?.();
  };

  const searchTerm = query.trim().toLowerCase();

  const filteredRows = React.useMemo(() => {
    if (searchTerm === "") return rows;
    // Filter the loaded page instantly as the clerk types (same feel as the
    // nurse desks); the debounced server query then swaps in matches from the
    // rest of the desk.
    return rows.filter((r) =>
      `${r.student} ${r.lrn} ${r.id} ${stageLabel(r.stage)}`
        .toLowerCase()
        .includes(searchTerm),
    );
  }, [rows, searchTerm]);

  // The drawer lives outside the list's loading / empty branches: a deep link
  // (the Files desk's "View file", a notification) must open straight away
  // instead of waiting for the page of rows behind it to arrive.
  let content: React.ReactNode;
  if (isInitialLoading) {
    content = (
      <ShimmerGroup>
        <CoordinatorReferralsSkeleton rows={15} layout="board" />
      </ShimmerGroup>
    );
  } else if (isError) {
    content = (
      <div className={styles.errorBlock} role="alert">
        <p className={styles.errorText}>
          We couldn&apos;t load the referrals. Please check your internet
          connection and try again.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={isRefetching}
          onClick={onRetry}
        >
          {isRefetching ? (
            <Loader2 className={styles.spin} aria-hidden="true" />
          ) : null}
          {isRefetching ? "Retrying…" : "Try again"}
        </Button>
      </div>
    );
  } else if (rows.length === 0 && !hasActiveFilters) {
    content = (
      <PageEmptyCallout>
        No ADM cases yet for this school year. Cases endorsed by guidance or
        the clinic will appear here for you to prepare.
      </PageEmptyCallout>
    );
  } else if (isPageLoading) {
    content = (
      <ShimmerGroup>
        <CoordinatorReferralsTableSkeleton rows={10} />
      </ShimmerGroup>
    );
  } else if (rows.length === 0 || filteredRows.length === 0) {
    content = (
      <div className={styles.feedEmpty}>
        <InsightCallout role="status">
          No referrals match your search or filter. Try a different name, LRN,
          case ID, or endorsement tab.
        </InsightCallout>
      </div>
    );
  } else {
    content = (
      <CoordinatorReferralsTable
        rows={filteredRows}
        now={now}
        bookPendingId={bookPendingId}
        onHistory={onHistory}
        onBook={onBook}
        onOpenDetail={(row) => {
          setDetailId(row.id);
          setDetailSnapshot(row);
        }}
      />
    );
  }

  return (
    <div className={styles.feed}>
      {content}

      <CoordinatorReferralDetailOverlay
        row={detailTarget}
        now={now}
        bookPendingId={bookPendingId}
        onClose={closeDetail}
        onHistory={(target) => {
          closeDetail();
          onHistory(target);
        }}
        onBook={(row) => onBook(row)}
      />
    </div>
  );
}
