import { ShimmerSkeleton } from "@/components/ui/shimmer-skeleton";
import styles from "./OverviewRisk.module.css";

/** Bar heights (percent of plot height) so a loading chart still reads as a chart. */
const BAR_HEIGHTS = [58, 82, 44, 70, 52, 64, 76];

/**
 * Loading placeholder for a bar-chart board: one bar per plotted series, the
 * axis label row under the plot and a note line where the insight callout
 * lands. Mirrors the live chart's geometry so the board never jumps when the
 * data arrives.
 */
export function RiskBarsSkeleton({ bars = 3 }: { bars?: number }) {
  return (
    <div className={styles.skelBody} aria-hidden>
      <div className={styles.skelPlot}>
        <div className={styles.skelBars}>
          {Array.from({ length: bars }).map((_, i) => (
            <ShimmerSkeleton
              key={i}
              className={styles.skelBar}
              style={{ height: `${BAR_HEIGHTS[i % BAR_HEIGHTS.length]}%` }}
            />
          ))}
        </div>
        <div className={styles.skelAxis}>
          {Array.from({ length: bars }).map((_, i) => (
            <ShimmerSkeleton key={i} className={styles.skelAxisLabel} />
          ))}
        </div>
      </div>
      <ShimmerSkeleton className={styles.skelNote} />
    </div>
  );
}

/**
 * Loading placeholder for the risk-level donut board: the donut ring plus the
 * three legend rows and the insight note, matching the live board's stack.
 */
export function RiskDonutSkeleton() {
  return (
    <div className={styles.skelBody} aria-hidden>
      <div className={styles.skelDonutWrap}>
        <ShimmerSkeleton className={styles.skelDonut} />
      </div>
      <div className={styles.skelLevels}>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={styles.skelLevelRow}>
            <ShimmerSkeleton className={styles.skelLevelKey} />
            <ShimmerSkeleton className={styles.skelLevelVal} />
          </div>
        ))}
      </div>
      <ShimmerSkeleton className={styles.skelNote} />
    </div>
  );
}
