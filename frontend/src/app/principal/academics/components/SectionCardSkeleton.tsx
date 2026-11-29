import { ShimmerSkeleton } from "@/components/ui/shimmer-skeleton";
import styles from "./SectionCardGrid.module.css";

/**
 * Loading placeholder that mirrors a real section card: a hairline head with
 * the section name and sharing state, the three-figure row, the passing-meter
 * row and the foot affordance. Kept structurally identical so the board
 * doesn't jump — and shimmering so it reads as loading, not as empty content.
 */
export function SectionCardSkeleton() {
  return (
    <div className={styles.cardSkeleton} aria-hidden>
      <div className={styles.skeletonHead}>
        <span className={styles.skeletonTitle}>
          <ShimmerSkeleton className={styles.skeletonName} />
        </span>
        <ShimmerSkeleton className={styles.skeletonSource} />
      </div>
      <div className={styles.skeletonMetrics}>
        {Array.from({ length: 3 }).map((_, i) => (
          <span key={i} className={styles.skeletonMetric}>
            <ShimmerSkeleton className={styles.skeletonValue} />
            <ShimmerSkeleton className={styles.skeletonLabel} />
          </span>
        ))}
      </div>
      <span className={styles.skeletonMeterRow}>
        <ShimmerSkeleton className={styles.skeletonMeter} />
        <ShimmerSkeleton className={styles.skeletonMeterCaption} />
      </span>
      <span className={styles.skeletonFootRow}>
        <ShimmerSkeleton className={styles.skeletonFoot} />
        <ShimmerSkeleton className={styles.skeletonFootArrow} />
      </span>
    </div>
  );
}
