import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { PageHeaderSkeleton } from "../../components/skeletons/PageHeaderSkeleton";

/**
 * Route-level placeholder for the at-risk learners desk. Mirrors the live
 * order of surfaces (header → stat deck → insight panels → heatmap → learner
 * table) so the swap to data causes no layout shift; `ShimmerGroup` gives every
 * placeholder the same left-to-right sweep as the in-page fetch skeletons.
 */
export default function PrincipalRiskStudentsLoading() {
  return (
    <ShimmerGroup>
      <section
        aria-label="Loading at-risk students"
        aria-busy="true"
        className="flex flex-col gap-5"
      >
        <PageHeaderSkeleton withActions actionCount={2} />

        {/* Risk at a glance */}
        <div className="rounded-xl border" aria-hidden="true">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <Skeleton className="h-4 w-32" />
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
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
        </div>

        {/* Insight panels */}
        <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr_0.9fr]" aria-hidden="true">
          {[0, 1, 2].map((panel) => (
            <div key={panel} className="flex flex-col gap-3 rounded-xl border p-2.5">
              <div className="flex items-center justify-between border-b pb-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-16" />
              </div>
              <Skeleton className="h-3 w-full rounded-full" />
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-full" />
              </div>
              {Array.from({ length: 3 }).map((_, row) => (
                <Skeleton key={row} className="h-6 w-full" />
              ))}
            </div>
          ))}
        </div>

        {/* Section factor heatmap */}
        <div className="flex flex-col gap-3 rounded-xl border p-2.5" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-4 w-36" />
          </div>
          <div className="overflow-hidden rounded-md border">
            <div className="grid grid-cols-5 gap-4 border-b bg-muted/40 px-4 py-3">
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="h-2.5 w-12" />
            </div>
            {Array.from({ length: 6 }).map((_, row) => (
              <div key={row} className="grid grid-cols-5 items-center gap-4 border-b px-4 py-2.5 last:border-b-0">
                <Skeleton className="h-3.5 w-32" />
                {Array.from({ length: 4 }).map((__, cell) => (
                  <Skeleton key={cell} className="h-6 w-full rounded-md" />
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Flagged learners */}
        <div className="flex flex-col gap-3 rounded-xl border p-2.5" aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <Skeleton className="h-4 w-36" />
            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: 4 }).map((_, chip) => (
                <Skeleton key={chip} className="h-7 w-24 rounded-full" />
              ))}
              <Skeleton className="h-8 w-52 max-w-full rounded-2xl" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {Array.from({ length: 4 }).map((_, chip) => (
              <Skeleton key={chip} className="h-7 w-24 rounded-full" />
            ))}
            <Skeleton className="ml-auto h-3 w-20" />
          </div>
          <div className="overflow-hidden rounded-lg border">
            <div className="grid grid-cols-4 gap-4 border-b bg-muted/40 px-4 py-3">
              <Skeleton className="h-2.5 w-20" />
              <Skeleton className="h-2.5 w-16" />
              <Skeleton className="h-2.5 w-12" />
              <Skeleton className="h-2.5 w-16" />
            </div>
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className="grid grid-cols-4 items-center gap-4 border-b px-4 py-2.5 last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  <Skeleton className="h-7 w-7 rounded-full" />
                  <div className="flex flex-col gap-1">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-2.5 w-20" />
                  </div>
                </div>
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-3 w-28" />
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
