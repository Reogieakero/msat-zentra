"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import folders from "./coordinator-certifications-folders.module.css";
import styles from "./coordinator-certifications.module.css";

const TAB_WIDTHS = ["w-12", "w-16", "w-20", "w-24", "w-20"];

/**
 * Loading state for the certifications desk. Structurally identical to the
 * loaded page — header row, data table and pager — so the content does not
 * jump when data arrives.
 */
export function CoordinatorCertificationsSkeleton() {
  return (
    <ShimmerGroup>
      <section
        className={styles.page}
        aria-busy="true"
        aria-label="Certifications"
      >
        <div className={styles.layout}>
          <div className={styles.main}>
            <section className={folders.boardShell} aria-label="Loading files">
              <div className={folders.boardHeader}>
                <Skeleton className="h-4 w-36" />
                <div className={folders.filterRow}>
                  {TAB_WIDTHS.map((width, i) => (
                    <Skeleton
                      key={i}
                      className={`h-[30px] rounded-full ${width}`}
                    />
                  ))}
                </div>
                <div className={folders.headerActions}>
                  <Skeleton className="h-8 w-60 max-w-full rounded-lg" />
                  <Skeleton className="size-6 rounded-full" />
                </div>
              </div>

              <div className={folders.tableWrap}>
                <Table aria-hidden="true">
                  <TableHeader>
                    <TableRow>
                      {Array.from({ length: 6 }).map((_, i) => (
                        <TableHead key={i}>
                          <Skeleton className="h-3 w-16" />
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {Array.from({ length: 8 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <div className={folders.learnerCell}>
                            <Skeleton className="size-7 shrink-0 rounded-full" />
                            <div className={folders.learnerMeta}>
                              <Skeleton className="h-3 w-36" />
                              <Skeleton className="h-3 w-20" />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-3 w-10" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-3 w-16" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-3 w-28" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-3 w-14" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="ml-auto h-7 w-24" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          </div>

          <div className={styles.skelPager} aria-hidden="true">
            <Skeleton className={styles.skelRange} />
            <div className={styles.skelPagerButtons}>
              <Skeleton className={styles.skelPageBtn} />
              <Skeleton className={styles.skelPageLabel} />
              <Skeleton className={styles.skelPageBtn} />
            </div>
          </div>
        </div>
      </section>
    </ShimmerGroup>
  );
}
