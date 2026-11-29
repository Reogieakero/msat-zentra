"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import styles from "./coordinator-referrals-skeleton.module.css";

/**
 * Table-view skeleton — same header, column rhythm and action cluster as the
 * ADM case data table (learner avatar + name/LRN, grade, status, latest
 * update, actions) so the swap to real rows does not shift the layout.
 */
function TableSkeletonBlock({ rows }: { rows: number }) {
  return (
    <div className={styles.tableShell} aria-hidden="true">
      <div className={styles.tableHeadRow}>
        <Skeleton className={styles.thName} />
        <Skeleton className={styles.thSm} />
        <Skeleton className={styles.thStatus} />
        <Skeleton className={styles.thUpdate} />
        <Skeleton className={styles.thActions} />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={styles.tableRowSkel}>
          <div className={styles.rowLearner}>
            <Skeleton className={styles.rowAvatar} />
            <div className={styles.rowId}>
              <Skeleton className={styles.rowName} />
              <Skeleton className={styles.rowLrn} />
            </div>
          </div>
          <Skeleton className={styles.rowGrade} />
          <Skeleton className={styles.rowStatus} />
          <div className={styles.rowUpdate}>
            <Skeleton className={styles.rowUpdateLabel} />
            <Skeleton className={styles.rowUpdateAt} />
          </div>
          <div className={styles.rowActions}>
            <Skeleton className={styles.rowActionBook} />
            <Skeleton className={styles.rowActionOpen} />
            <Skeleton className={styles.rowActionIcon} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Card-grid-only skeleton used while a page/filter fetch swaps the rows. */
export function CoordinatorReferralsCardsSkeleton({ rows = 9 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading referrals">
      <ShimmerGroup>
        <TableSkeletonBlock rows={rows} />
      </ShimmerGroup>
    </div>
  );
}

export function CoordinatorReferralsTableSkeleton({ rows = 15 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading referrals">
      <TableSkeletonBlock rows={rows} />
    </div>
  );
}

/** Desk-head mirror — badge, title, search. */
function DeskHeadSkeleton() {
  return (
    <div className={styles.deskHead} aria-hidden="true">
      <Skeleton className={styles.deskBadge} />
      <Skeleton className={styles.deskTitle} />
      <div className={styles.deskTools}>
        <Skeleton className={styles.search} />
      </div>
    </div>
  );
}

export function CoordinatorReferralsSkeleton({
  rows = 15,
  layout = "full",
}: {
  rows?: number;
  layout?: "full" | "board";
}) {
  // The page renders the desk head + endorsement tabs above the board, so the
  // in-place board skeleton must not repeat them — only the table and pager.
  if (layout === "board") {
    return (
      <div aria-busy="true" aria-label="Loading referrals">
        <TableSkeletonBlock rows={rows} />
      </div>
    );
  }
  return (
    <div aria-busy="true" aria-label="Loading referrals">
      <ShimmerGroup>
        <DeskHeadSkeleton />
        <div className={styles.filterBar} aria-hidden="true">
          <Skeleton className={styles.tab} />
          <Skeleton className={`${styles.tab} ${styles.tabWide}`} />
          <Skeleton className={`${styles.tab} ${styles.tabWider}`} />
        </div>
        <div className={styles.body}>
          <div className={styles.mainCol}>
            <TableSkeletonBlock rows={rows} />
            <div className={styles.pager}>
              <Skeleton className={styles.range} />
              <div className={styles.pagerButtons}>
                <Skeleton className={styles.pageBtn} />
                <Skeleton className={styles.pageLabel} />
                <Skeleton className={styles.pageBtn} />
              </div>
            </div>
          </div>
        </div>
      </ShimmerGroup>
    </div>
  );
}
