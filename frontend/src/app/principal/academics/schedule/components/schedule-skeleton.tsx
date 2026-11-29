"use client";

import { Fragment } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { WEEK_LABELS_SHORT } from "@/services/teacher/schedule";

const DAYS = [1, 2, 3, 4, 5];
const PERIODS = 8;
const LUNCH_AFTER = 4;

function GridTableSkeleton() {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[52rem] table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className="w-40 p-2 text-left">
              <span className="sr-only">Time</span>
            </th>
            {DAYS.map((day) => (
              <th key={day} scope="col" className="p-2 text-center">
                <Skeleton className="mx-auto h-3 w-10" aria-hidden />
                <span className="sr-only">{WEEK_LABELS_SHORT[day - 1]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: PERIODS }).map((_, i) => (
            <Fragment key={`period-${i}`}>
              <tr>
                <th scope="row" className="border-t p-2 text-left">
                  <Skeleton className="h-3 w-20" />
                </th>
                {DAYS.map((day) => (
                  <td key={day} className="border-t p-1 align-top">
                    <div className="flex flex-col gap-1 rounded-md border border-input bg-card p-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <Skeleton className="h-3 w-12" />
                        <Skeleton className="h-3 w-14 rounded-full" />
                      </div>
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </td>
                ))}
              </tr>
              {i + 1 === LUNCH_AFTER ? (
                <tr key={`break-${i}`}>
                  <td
                    colSpan={DAYS.length + 1}
                    className="border-t bg-muted/40 px-2 py-1 text-center"
                  >
                    <Skeleton className="mx-auto h-2.5 w-44" />
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SectionTableSkeleton() {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Skeleton className="h-7 w-7 shrink-0 rounded-lg" />
          <Skeleton className="h-3.5 w-36" />
        </div>
        <Skeleton className="h-[1.125rem] w-64 max-w-full rounded-full" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card dark:bg-transparent">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-border">
              {["Section", "Grade", "Learners", "Slots", "Timetable"].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="px-4 py-2.5 text-left text-[12px] font-medium tracking-[0.02em] whitespace-nowrap text-muted-foreground"
                >
                  {label}
                </th>
              ))}
              <th scope="col" className="px-4 py-2.5 text-right">
                <span className="sr-only">Open grid</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }).map((_, row) => (
              <tr key={row} className="border-b border-border/60 last:border-b-0">
                <td className="px-4 py-2.5 align-middle">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="mt-1 h-3 w-40" />
                </td>
                <td className="px-4 py-2.5 align-middle">
                  <Skeleton className="h-3 w-14" />
                </td>
                <td className="px-4 py-2.5 align-middle">
                  <Skeleton className="h-3 w-8" />
                </td>
                <td className="px-4 py-2.5 align-middle">
                  <Skeleton className="h-3 w-8" />
                </td>
                <td className="px-4 py-2.5 align-middle">
                  <Skeleton className="h-5 w-20 rounded-full" />
                </td>
                <td className="px-4 py-2.5 text-right align-middle">
                  <Skeleton className="ml-auto h-6 w-24 rounded-md" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Loading shell for the principal timetable desk. Mirrors the live workspace —
 * the section list table, or one section's toolbar + weekly grid — so swapping
 * in real data does not move anything on screen. Wrapped in `ShimmerGroup` so
 * the whole board sweeps instead of pulsing one shape at a time, matching the
 * administrator's timetable skeleton.
 */
export function ScheduleSkeleton({ hasSection = false }: { hasSection?: boolean }) {
  return (
    <ShimmerGroup>
      <div
        role="status"
        aria-label="Loading schedule"
        aria-busy="true"
        className="flex flex-col gap-4"
      >
        {hasSection ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 px-1" aria-hidden>
              <Skeleton className="h-6 w-28 rounded-md" />
              <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-5 w-52 rounded-full" />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-2.5">
              <div className="-mx-2.5 flex items-center gap-2 border-b border-border px-3.5 pb-2">
                <Skeleton className="h-[1.125rem] w-[1.125rem] rounded-md" />
                <Skeleton className="h-3.5 w-52 max-w-full" />
                <span className="ml-auto flex items-center gap-2">
                  <Skeleton className="h-3 w-12" />
                </span>
              </div>
              <div className="pt-2">
                <GridTableSkeleton />
              </div>
            </div>
          </>
        ) : (
          <SectionTableSkeleton />
        )}
      </div>
    </ShimmerGroup>
  );
}
