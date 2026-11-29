import { ShimmerSkeleton } from "@/components/ui/shimmer-skeleton";
import { SectionCardSkeleton } from "./components/SectionCardSkeleton";
import pageStyles from "./page.module.css";
import gridStyles from "./components/StudentsAcademicsGrid.module.css";
import cardStyles from "./components/SectionCardGrid.module.css";

/**
 * Route-level skeleton for the academics board: the same toolbar (result count
 * + section search) and card grid the page renders once `/api/academics`
 * resolves, so the board doesn't jump on first paint.
 */
export default function PrincipalAcademicsLoading() {
  return (
    <section
      className={pageStyles.page}
      aria-label="Loading academics"
      aria-busy="true"
    >
      <div className={gridStyles.section}>
        <div className={gridStyles.gridAnchor}>
          <div className={gridStyles.toolbar}>
            <ShimmerSkeleton className="h-3 w-40" />
            <ShimmerSkeleton className={gridStyles.skeletonSearch} />
          </div>
          <div className={cardStyles.grid} aria-hidden>
            {Array.from({ length: 8 }).map((_, i) => (
              <SectionCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
