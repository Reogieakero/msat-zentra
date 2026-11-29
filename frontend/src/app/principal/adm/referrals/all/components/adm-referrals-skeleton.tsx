"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";

const COLUMNS = ["Student", "Stage", "Eligibility", "Status", "Forms", "Dates", "Actions"];

/**
 * Loading shell for the endorsed ADM cases list. Mirrors the live table —
 * header toolbar, column labels, the same row rhythm — and sweeps as one board
 * through `ShimmerGroup`, matching the principal timetable skeleton.
 */
export function AdmReferralsSkeleton() {
  return (
    <ShimmerGroup>
      <div
        role="status"
        aria-label="Loading ADM cases"
        aria-busy="true"
        className="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Skeleton className="h-7 w-7 shrink-0 rounded-lg" />
            <div className="flex flex-col gap-1">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-[1.875rem] w-64 max-w-full rounded-lg" />
            <Skeleton className="h-8 w-60 max-w-full rounded-lg" />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-card dark:bg-transparent">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-border">
                {COLUMNS.map((label, index) => (
                  <th
                    key={label}
                    scope="col"
                    className={
                      index === COLUMNS.length - 1
                        ? "px-4 py-2.5 text-right text-[12px] font-medium tracking-[0.02em] whitespace-nowrap text-muted-foreground"
                        : "px-4 py-2.5 text-left text-[12px] font-medium tracking-[0.02em] whitespace-nowrap text-muted-foreground"
                    }
                  >
                    {index === COLUMNS.length - 1 ? (
                      <span className="sr-only">{label}</span>
                    ) : (
                      label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }).map((_, row) => (
                <tr key={row} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="mt-1 h-3 w-44" />
                  </td>
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-3 w-24" />
                  </td>
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-3 w-20" />
                  </td>
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-3 w-24" />
                  </td>
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-6 w-12 rounded-md" />
                  </td>
                  <td className="px-4 py-2.5 align-middle">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="mt-1 h-3 w-20" />
                  </td>
                  <td className="px-4 py-2.5 text-right align-middle">
                    <Skeleton className="ml-auto h-6 w-24 rounded-md" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-6 w-40 rounded-md" />
        </div>
      </div>
    </ShimmerGroup>
  );
}
