"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { StatDeck } from "@/components/ui/stat-deck";
import { usePersistentState } from "@/lib/hooks/usePersistentState";
import { OVERVIEW_QUEUE_VIEW_KEY } from "./coordinator-overview-forwards";
import styles from "./coordinator-overview-states.module.css";

/** Pipeline chart shimmers — the 30-day endorsement area-chart board. */
function ChartShimmer() {
  return (
    <section className={styles.board} aria-hidden="true">
      <div className={styles.boardHead}>
        <span className={styles.boardTitleBlock}>
          <Skeleton className={styles.skelIcon} />
          <Skeleton className={styles.skelBoardTitle} />
        </span>
        <Skeleton className={styles.skelBoardCount} />
      </div>
      <Skeleton className={styles.skelBoardDesc} />
      <Skeleton className={styles.skelArea} />
      <div className={styles.footerSlot}>
        <Skeleton className={styles.skelCallout} />
      </div>
    </section>
  );
}

/** Card shimmers — the "Needs you next" grid layout every card shares. */
function QueueCardsShimmer({ cards = 6 }: { cards?: number }) {
  return (
    <div className={styles.queueCards}>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className={styles.queueCard}>
          <div className={styles.queueCardHead}>
            <span className={styles.queueCardHeading}>
              <Skeleton className={styles.queueCardName} />
              <Skeleton className={styles.queueCardStatus} />
            </span>
            <Skeleton className={styles.queueCardAvatar} />
          </div>
          <div className={styles.queueCardMetrics}>
            <span className={styles.queueCardMetric}>
              <Skeleton className={styles.queueCardMetricLabel} />
              <Skeleton className={styles.queueCardMetricValue} />
              <Skeleton className={styles.queueCardMetricHint} />
            </span>
            <span className={styles.queueCardMetric}>
              <Skeleton className={styles.queueCardMetricLabel} />
              <Skeleton className={styles.queueCardMetricValue} />
              <Skeleton className={styles.queueCardMetricHint} />
            </span>
          </div>
          <div className={styles.queueCardFacts}>
            <Skeleton className={styles.queueCardFact} />
            <Skeleton className={styles.queueCardFact} />
          </div>
          <div className={styles.queueCardActions}>
            <Skeleton className={styles.queueCardLrn} />
            <Skeleton className={styles.queueCardAction} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Table shimmers — the alternate queue layout (one row per waiting case). */
function QueueTableShimmer({ rows = 6 }: { rows?: number }) {
  return (
    <div className={styles.queueTable}>
      <div className={styles.queueTableHead}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className={styles.queueTableHeadCell} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.queueTableRow}>
          <span className={styles.queueTableLearner}>
            <Skeleton className={styles.queueTableAvatar} />
            <Skeleton className={styles.queueTableCellName} />
          </span>
          <Skeleton className={styles.queueTableCellSm} />
          <Skeleton className={styles.queueTableCellMd} />
          <Skeleton className={styles.queueTableCellSm} />
          <Skeleton className={styles.queueTableCellSm} />
          <Skeleton className={styles.queueTableCellMd} />
          <Skeleton className={styles.queueTableAction} />
        </div>
      ))}
    </div>
  );
}

/** "Needs you next" board shimmers — follows the desk's saved grid/table view. */
function QueueShimmer({ rows = 6 }: { rows?: number }) {
  const [view] = usePersistentState<"grid" | "table">(
    OVERVIEW_QUEUE_VIEW_KEY,
    "table",
  );

  return (
    <section className={styles.queue} aria-hidden="true">
      <div className={styles.queueHead}>
        <div className={styles.queueHeading}>
          <Skeleton className={styles.skelQueueIcon} />
          <div className={styles.queueTitleBlock}>
            <Skeleton className={styles.skelQueueTitle} />
            <Skeleton className={styles.skelQueueSub} />
          </div>
        </div>
        <div className={styles.queueActions}>
          <Skeleton className={styles.skelAction} />
          <Skeleton className={styles.skelAction} />
        </div>
      </div>

      {view === "grid" ? (
        <QueueCardsShimmer cards={rows} />
      ) : (
        <QueueTableShimmer rows={rows} />
      )}

      <div className={styles.footerSlot}>
        <Skeleton className={styles.skelCallout} />
      </div>
    </section>
  );
}

/**
 * Loading skeleton for /coordinator/overview — mirrors the desk layout: the
 * headerless StatDeck strip, then the endorsement chart over the priority
 * queue (full width; the devices rail was removed).
 */
export function CoordinatorOverviewSkeleton() {
  return (
    <section className={styles.page} aria-busy="true">
      <ShimmerGroup>
        <StatDeck
          loading
          columns={5}
          items={[]}
          ariaLabel="ADM coordinator desk figures"
        />

        <div className={`${styles.workGrid} ${styles.workGridSolo}`} aria-hidden="true">
          <div className={styles.mainCol}>
            <ChartShimmer />
            <QueueShimmer />
          </div>
        </div>
      </ShimmerGroup>
    </section>
  );
}

export function CoordinatorOverviewError({
  onRetry,
  isRefetching,
}: {
  onRetry: () => void;
  isRefetching: boolean;
}) {
  return (
    <section className={styles.page}>
      <div className={styles.errorBlock} role="alert">
        <p className={styles.errorText}>
          We couldn&apos;t load the coordinator overview. Please check your
          internet connection and try again.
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
          {isRefetching ? "Loading…" : "Try again"}
        </Button>
      </div>
    </section>
  );
}
