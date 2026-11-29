import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import styles from "./risk.module.css";

/**
 * Route-level placeholder. Mirrors the live board order and surfaces
 * (hero strip → level bars → trend → learner table) so the swap from loading to
 * data causes no layout shift; `ShimmerGroup` gives every placeholder the same
 * left-to-right sweep as the in-page fetch skeletons.
 */
export default function PrincipalRiskLoading() {
  return (
    <ShimmerGroup>
      <section className={styles.page} aria-label="Loading risk board" aria-busy="true">
        <div className="flex flex-wrap items-start justify-between gap-4" aria-hidden="true">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-3.5 w-96 max-w-full" />
          </div>
          <Skeleton className="h-6 w-28" />
        </div>

        {/* Risk overview strip */}
        <div className="overflow-hidden rounded-xl border" aria-hidden="true">
          <div className="flex items-center justify-between border-b px-3.5 py-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-7 w-7" />
          </div>
          <div className="grid gap-4 p-4 md:grid-cols-[minmax(220px,0.85fr)_minmax(0,2.1fr)]">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-14 w-full" />
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-2.5 w-28" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-[4.25rem] rounded-lg" />
                <Skeleton className="h-[4.25rem] rounded-lg" />
                <Skeleton className="h-[4.25rem] rounded-lg" />
              </div>
              <div className="flex items-center justify-between">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-2.5 w-24" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-10 rounded-md" />
                <Skeleton className="h-10 rounded-md" />
                <Skeleton className="h-10 rounded-md" />
              </div>
            </div>
          </div>
          <div className="flex items-center border-t px-3.5 py-2">
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
        </div>

        {/* Risk by section */}
        <div className="flex flex-col gap-3 rounded-xl border p-2.5" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-36" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-6 w-40" />
            </div>
          </div>
          <Skeleton className="h-3 w-80 max-w-full" />
          <Skeleton className="h-[260px] w-full" />
          <Skeleton className="h-11 w-full rounded-r-md" />
        </div>

        {/* Risk history */}
        <div className="flex flex-col gap-3 rounded-xl border p-2.5" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-32" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-6 w-32" />
            </div>
          </div>
          <Skeleton className="h-3 w-72 max-w-full" />
          <div className="grid grid-cols-3 overflow-hidden rounded-md border">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-1 px-2.5 py-2">
                <Skeleton className="h-2.5 w-24" />
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-2.5 w-20" />
              </div>
            ))}
          </div>
          <Skeleton className="h-[280px] w-full" />
          <Skeleton className="h-11 w-full rounded-r-md" />
        </div>

        {/* Learner board */}
        <div className="flex flex-col gap-3 rounded-xl border p-2.5" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-40" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-8 w-60 max-w-full rounded-2xl" />
            </div>
          </div>
          <Skeleton className="h-3 w-96 max-w-full" />
          <div className="overflow-hidden rounded-md border">
            <div className="flex items-center gap-4 border-b bg-muted/40 px-4 py-3">
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="h-2.5 w-12" />
              <Skeleton className="h-2.5 w-16" />
            </div>
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4 border-b px-4 py-3 last:border-b-0">
                <Skeleton className="h-6 w-6 rounded-full" />
                <div className="flex flex-col gap-1">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-2.5 w-20" />
                </div>
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-6 w-40" />
          </div>
        </div>
      </section>
    </ShimmerGroup>
  );
}
