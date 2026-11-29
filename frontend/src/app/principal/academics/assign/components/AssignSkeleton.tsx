"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { StatDeck } from "@/components/ui/stat-deck";
import cardStyles from "./sections-kanban.module.css";
import styles from "@/components/schedule/section-overview.module.css";

const SKELETON_CARDS = 8;
const SKELETON_TABS = 7;

/** Loading state for the principal advisory overview — same stat strip, grade
 *  tags and elevated card grid the loaded board renders, so nothing shifts. */
export function AssignSkeleton() {
  return (
    <ShimmerGroup>
      <section
        className={cardStyles.board}
        role="status"
        aria-label="Loading sections"
        aria-busy="true"
      >
        <StatDeck ariaLabel="Advisory assignments at a glance" items={[]} loading />

        <div className={cardStyles.toolbar} aria-hidden>
          <div className={styles.skelTrack}>
            {Array.from({ length: SKELETON_TABS }).map((_, i) => (
              <Skeleton key={i} className={styles.skelTab} />
            ))}
          </div>
          <Skeleton className="h-8 w-60 max-w-full shrink-0 rounded-lg" />
        </div>

        <div className={cardStyles.grid} aria-hidden>
          {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
            <div key={i} className={styles.card}>
              <header className={cardStyles.cardHead}>
                <Skeleton className={cardStyles.skelAvatar} />
                <div className={cardStyles.cardId}>
                  <Skeleton className={cardStyles.skelName} />
                  <Skeleton className={cardStyles.skelTeacher} />
                </div>
                <Skeleton className="h-3 w-14 shrink-0" />
              </header>

              <div className={cardStyles.metaRow}>
                <Skeleton className="h-3 w-20" />
              </div>

              <div className={cardStyles.linksRow}>
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-3 w-20" />
              </div>

              <div className={cardStyles.cardActions}>
                <Skeleton className="h-3 w-28" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </ShimmerGroup>
  );
}
