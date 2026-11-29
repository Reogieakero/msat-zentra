import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import styles from "./components/attendance.module.css";

/**
 * Route-level placeholder for the attendance heatmap desk. Mirrors the live
 * order (header → stat deck → section trend list) and `ShimmerGroup` gives every
 * placeholder the same sweep as the in-page fetch skeletons.
 */
export default function PrincipalAttendanceHeatmapLoading() {
  return (
    <ShimmerGroup>
      <section
        className={styles.page}
        aria-label="Loading attendance heatmap"
        aria-busy="true"
      >
        {/* Page header */}
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-3 w-full max-w-3xl" />
        </div>

        {/* Attendance at a glance */}
        <div className="rounded-xl border" aria-hidden="true">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-2 rounded-lg border p-3">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-2.5 w-28" />
              </div>
            ))}
          </div>
          <div className="border-t px-3 py-2">
            <Skeleton className="h-3 w-80 max-w-full" />
          </div>
        </div>

        {/* Section trends */}
        <div className="flex flex-col gap-3" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="flex flex-col">
            <div className="grid grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(7.5rem,9.5rem)] items-center gap-4 border-b px-3 pb-1.5">
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="ml-auto h-2.5 w-16" />
            </div>
            {Array.from({ length: 4 }).map((_, row) => (
              <div
                key={row}
                className="grid grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(7.5rem,9.5rem)] items-center gap-4 border-b px-3 py-2.5 last:border-b-0"
              >
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-2.5 w-48 max-w-full" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-[3.25rem] w-full rounded-md" />
                  <Skeleton className="h-2.5 w-full" />
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-2.5 w-24 max-w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </ShimmerGroup>
  );
}
