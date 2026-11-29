"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { StatDeck } from "@/components/ui/stat-deck";
import { KanbanBoardSkeleton } from "@/components/shared/zentra-skeletons/ZentraSkeletons";
import type { RegistryDesk } from "@/services/registry/overview.service";
import styles from "./registry-overview-skeleton.module.css";

/** Folder cards the SF10 rail shows once loaded. */
const FEED_CARDS = 3;

/**
 * Loading state for a registry overview — one shimmer sweep over an exact copy
 * of the live page. `layout` matches the page it fronts: "split" is the record
 * keeper's 70/30 rail (SF10 left, grade / requests / finals right); "rows" is
 * the registrar's stack (grade + requests side by side, the SF10 feed full
 * width, then records health beside the finals queue). Every placeholder uses
 * the shared deck + board skeleton shells, so nothing shifts when data lands.
 */
export function RegistryOverviewSkeleton({
  desk,
  layout = "split",
}: {
  desk: RegistryDesk;
  layout?: "split" | "rows";
}) {
  const feed = (
    <section className={styles.feed} aria-hidden="true">
      <div className={styles.feedHead}>
        <Skeleton className="h-4 w-52" />
        <Skeleton className="h-3 w-72 max-w-full" />
      </div>
      <div className={styles.folderGrid}>
        {Array.from({ length: FEED_CARDS }).map((_, index) => (
          <Skeleton key={index} className={styles.folder} />
        ))}
      </div>
    </section>
  );

  const ledger = (
    <KanbanBoardSkeleton titleWidth="7rem" rows={0} showDescription>
      <div className={styles.ledgerGrid} aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className={styles.ledgerCell}>
            <Skeleton className="h-2.5 w-24" />
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-[3px] w-full" />
            <Skeleton className="h-2.5 w-28" />
          </div>
        ))}
      </div>
    </KanbanBoardSkeleton>
  );

  return (
    <ShimmerGroup>
      <div
        className={styles.stack}
        aria-busy="true"
        aria-label={`Loading ${
          desk === "registrar" ? "registrar" : "record keeper"
        } overview`}
      >
        <StatDeck columns={4} loading items={[]} />

        {layout === "rows" ? (
          <>
            {/* Grade spread + request activity, side by side. */}
            <div className={styles.analyticsRow} aria-hidden="true">
              <KanbanBoardSkeleton titleWidth="9rem" rows={2} showDescription />
              <KanbanBoardSkeleton titleWidth="8rem" rows={1} showDescription />
            </div>

            {/* Latest SF10 files attached, full width. */}
            {feed}

            {/* Records health beside the finals queue. */}
            <div className={styles.bottomRow} aria-hidden="true">
              {ledger}
              <KanbanBoardSkeleton titleWidth="10rem" rows={2} showDescription />
            </div>
          </>
        ) : (
          <>
            <div className={styles.split}>
              {/* Left — latest SF10 files attached. */}
              {feed}

              {/* Right — grade spread, request activity, finals queue. */}
              <div className={styles.splitStack} aria-hidden="true">
                <KanbanBoardSkeleton titleWidth="9rem" rows={2} showDescription />
                <KanbanBoardSkeleton titleWidth="8rem" rows={1} showDescription />
                <KanbanBoardSkeleton titleWidth="10rem" rows={2} showDescription />
              </div>
            </div>

            {ledger}
          </>
        )}
      </div>
    </ShimmerGroup>
  );
}
