"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  Laptop,
  Loader2,
  Monitor,
  Plus,
  Smartphone,
  Tablet,
  TabletSmartphone,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { SearchField } from "@/components/ui/search-field";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { stageLabel } from "@/services/coordinator/labels";
import { toSlug } from "@/lib/slug";
import type { AdmDeviceRow } from "@/services/coordinator/coordinator.types";
import { cn } from "@/lib/utils";
import styles from "./coordinator-devices-table.module.css";
import cardStyles from "../../overview/components/coordinator-overview-forwards.module.css";

export type DeviceFilter = "all" | "issued" | "returned";

const STATUS_TABS: { value: DeviceFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "issued", label: "Issued" },
  { value: "returned", label: "Returned" },
];

const STATUS_TAB_TONE: Record<
  DeviceFilter,
  "neutral" | "amber" | "blue" | "red" | "green"
> = {
  all: "neutral",
  issued: "amber",
  returned: "green",
};

// Plain (non-pill) status colours, matching the "Needs you next" cards.
const STATUS_COLOR = {
  issued: "oklch(0.769 0.188 70.08)",
  returned: "oklch(0.62 0.15 150)",
  overdue: "oklch(0.577 0.245 27.325)",
} as const;

/** Device silhouette — the card reads as hardware at a glance. */
function DeviceGlyph({ type }: { type: string }) {
  const t = type.toLowerCase();
  const props = { size: 12, "aria-hidden": true } as const;
  if (t.includes("phone") || t.includes("mobile")) return <Smartphone {...props} />;
  if (t.includes("laptop") || t.includes("chromebook")) return <Laptop {...props} />;
  if (t.includes("desktop") || t.includes("monitor") || t.includes("pc"))
    return <Monitor {...props} />;
  if (t.includes("tablet") || t.includes("ipad")) return <Tablet {...props} />;
  return <TabletSmartphone {...props} />;
}

interface CoordinatorDevicesBoardProps {
  rows: AdmDeviceRow[];
  isPending: boolean;
  isError: boolean;
  isRefetching: boolean;
  query: string;
  onQueryChange: (v: string) => void;
  filter: DeviceFilter;
  onFilterChange: (v: DeviceFilter) => void;
  returningId?: string | null;
  /** Desk-wide counters (all pages) — shown as tab counts. */
  issuedCount?: number;
  returnedCount?: number;
  onRetry: () => void;
  onRecordReturn: (row: AdmDeviceRow) => void;
  onIssueDevice: () => void;
  /** Opens the full-record overlay for a row. */
  onOpenDetail: (row: AdmDeviceRow) => void;
}

/**
 * Device register — one card per issued learning device in a responsive grid:
 * learner identity and status up top, grade + ADM stage pills, the device
 * block, then issued/returned dates and the card action. Search, status tags
 * and the issue action share the board header; pagination sits under the grid.
 */
export function CoordinatorDevicesBoard({
  rows,
  isPending,
  isError,
  isRefetching,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  returningId = null,
  issuedCount,
  returnedCount,
  onRetry,
  onRecordReturn,
  onIssueDevice,
  onOpenDetail,
}: CoordinatorDevicesBoardProps) {
  const searchTerm = query.trim().toLowerCase();

  // Filter the loaded page instantly as the clerk types; the debounced server
  // query then swaps in matches from the rest of the ledger.
  const filteredRows = React.useMemo(() => {
    if (searchTerm === "") return rows;
    return rows.filter((row) =>
      `${row.student} ${row.lrn} ${row.deviceType} ${row.deviceSerial} ${row.grade}`
        .toLowerCase()
        .includes(searchTerm),
    );
  }, [rows, searchTerm]);

  const counts = React.useMemo<Record<DeviceFilter, number>>(() => {
    const issued =
      typeof issuedCount === "number"
        ? issuedCount
        : rows.filter((r) => r.status === "issued").length;
    const returned =
      typeof returnedCount === "number"
        ? returnedCount
        : rows.filter((r) => r.status === "returned").length;
    return { all: issued + returned, issued, returned };
  }, [issuedCount, returnedCount, rows]);

  if (isPending) {
    return <CoordinatorDevicesBoardSkeleton />;
  }

  if (isError) {
    return (
      <div className={styles.errorBlock} role="alert">
        <p className={styles.errorText}>
          We couldn&apos;t load the device ledger. Please check your internet
          connection and try again.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={isRefetching}
          onClick={onRetry}
        >
          {isRefetching ? (
            <Loader2 className={styles.spin} aria-hidden="true" />
          ) : null}
          {isRefetching ? "Loading…" : "Try again"}
        </Button>
      </div>
    );
  }

  return (
    <section
      className={cn(styles.boardShell, styles.boardIn)}
      aria-label="Learning devices"
    >
      <div className={styles.boardHeader}>
        <span className={styles.boardTitle}>
          <span className="text-amber-500" aria-hidden>
            <TabletSmartphone size={14} />
          </span>
          Devices
        </span>

        <div className={styles.filterRow}>
          <FilterTabs
            label="Filter devices by status"
            variant="tags"
            options={STATUS_TABS.map((tab) => ({
              value: tab.value,
              label: tab.label,
              count: counts[tab.value],
              tone: STATUS_TAB_TONE[tab.value],
            }))}
            value={filter}
            onChange={onFilterChange}
          />
        </div>

        <div className={styles.headerActions}>
          <SearchField
            className="w-60 max-w-full"
            placeholder="Search serial, student, or LRN…"
            value={query}
            onChange={onQueryChange}
            aria-label="Search serial, student, or LRN"
          />
          <Button size="sm" onClick={onIssueDevice}>
            <Plus aria-hidden />
            Issue device
          </Button>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <PageEmptyCallout>
          {searchTerm !== ""
            ? "No devices match your search. Try a different serial, learner, or LRN."
            : "No devices match the current filters. Try a different status."}
        </PageEmptyCallout>
      ) : (
        <ul className={cardStyles.cardGrid} aria-label="Device ledger">
          {filteredRows.map((row) => {
            const issued = row.status === "issued";
            const overdue = issued && row.stage === "completion";
            const returning = returningId === row.id;
            const gradeValue = row.grade?.replace(/^Grade\s+/i, "") || "—";
            const statusColor = overdue
              ? STATUS_COLOR.overdue
              : STATUS_COLOR[row.status];

            return (
              <li key={row.id} className={cardStyles.cardItem}>
                <GlassCard className={cardStyles.glassWrap} disabled>
                  <div
                    className={cardStyles.card}
                    role="link"
                    tabIndex={0}
                    aria-label={`Open device record for ${row.student}`}
                    onClick={() => onOpenDetail(row)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpenDetail(row);
                      }
                    }}
                  >
                    <div className={cardStyles.cardHead}>
                      <span className={cardStyles.cardHeading}>
                        <span
                          className={cardStyles.cardName}
                          title={row.student}
                        >
                          {row.student}
                        </span>
                        <span className={cardStyles.cardMetaRow}>
                          <span
                            className={cardStyles.statusText}
                            style={{ color: statusColor }}
                          >
                            {issued ? "Issued" : "Returned"}
                            {overdue ? (
                              <>
                                {" · overdue "}
                                <TriangleAlert
                                  size={12}
                                  aria-hidden
                                  className="inline align-[-2px]"
                                />
                              </>
                            ) : null}
                          </span>
                        </span>
                      </span>
                      <StudentMascot
                        name={row.student}
                        seed={row.lrn}
                        character={row.mascot ?? undefined}
                        size={44}
                      />
                    </div>

                    <div className={cardStyles.cardMetrics}>
                      <span className={cardStyles.cardMetric}>
                        <span className={cardStyles.cardMetricLabel}>Grade</span>
                        <span
                          className={`${cardStyles.cardMetricValue} tabular-nums`}
                        >
                          {gradeValue}
                        </span>
                        <span className={cardStyles.cardMetricHint}>
                          learner level
                        </span>
                      </span>
                      <span className={cardStyles.cardMetric}>
                        <span className={cardStyles.cardMetricLabel}>
                          <span className="inline-flex items-center gap-1">
                            <DeviceGlyph type={row.deviceType} />
                            Device
                          </span>
                        </span>
                        <span
                          className={cardStyles.cardMetricValue}
                          title={row.deviceType}
                        >
                          {row.deviceType || "—"}
                        </span>
                        <span
                          className={cardStyles.cardMetricHint}
                          title={row.deviceSerial}
                        >
                          {row.deviceSerial || "no serial"}
                        </span>
                      </span>
                    </div>

                    <div className={cardStyles.cardFacts}>
                      <span className={cardStyles.cardFact}>
                        <span className={cardStyles.cardFactLabel}>Stage</span>
                        <span
                          className={cardStyles.cardFactValue}
                          title={stageLabel(row.stage)}
                        >
                          {stageLabel(row.stage)}
                        </span>
                      </span>
                      <span className={cardStyles.cardFact}>
                        <span className={cardStyles.cardFactLabel}>Issued</span>
                        <span
                          className={cardStyles.cardFactValue}
                          title={`by ${row.issuedBy}`}
                        >
                          {row.issuedDate}
                        </span>
                      </span>
                      {row.returnedDate ? (
                        <span className={cardStyles.cardFact}>
                          <span className={cardStyles.cardFactLabel}>
                            Returned
                          </span>
                          <span className={cardStyles.cardFactValue}>
                            {row.returnedDate}
                          </span>
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={cardStyles.cardActions}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <span className={cardStyles.cardLrn}>{row.lrn || "—"}</span>
                      <span className={cardStyles.endActions}>
                        {issued ? (
                          <Button
                            size="xs"
                            variant="outline"
                            className="gap-1 bg-card px-2 text-xs text-foreground"
                            disabled={returning}
                            aria-busy={returning || undefined}
                            aria-label={`Record return of ${row.deviceSerial}`}
                            onClick={() => onRecordReturn(row)}
                          >
                            {returning ? (
                              <Loader2 className="animate-spin" aria-hidden />
                            ) : (
                              <ArrowRightLeft aria-hidden />
                            )}
                            {returning ? "Recording…" : "Record return"}
                          </Button>
                        ) : (
                          <Button
                            asChild
                            variant="outline"
                            className="gap-1 bg-card px-2 text-xs text-foreground"
                          >
                            <Link
                              href={`/coordinator/enrolled/${encodeURIComponent(
                                toSlug(row.student),
                              )}`}
                            >
                              View case
                            </Link>
                          </Button>
                        )}
                      </span>
                    </div>
                  </div>
                </GlassCard>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Ledger-shaped loading mirror for the page Suspense. */
export function CoordinatorDevicesBoardSkeleton() {
  return (
    <ShimmerGroup>
      <section className={styles.boardShell} aria-label="Loading devices">
      <div className={styles.boardHeader}>
        <Skeleton className="h-4 w-24" />
        <div className={styles.filterRow}>
          <Skeleton className="h-[30px] w-16 rounded-full" />
          <Skeleton className="h-[30px] w-20 rounded-full" />
          <Skeleton className="h-[30px] w-24 rounded-full" />
        </div>
        <div className={styles.headerActions}>
          <Skeleton className="h-8 w-60 max-w-full rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      </div>

      <div className={cardStyles.cardGrid} aria-hidden="true">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={styles.skelCard}>
            <div className={styles.skelCardHead}>
              <div className={styles.skelCardHeading}>
                <Skeleton className={styles.skelName} />
                <Skeleton className={styles.skelStatus} />
              </div>
              <Skeleton className={styles.skelMascot} />
            </div>
            <div className={styles.skelMetrics}>
              <div className={styles.skelMetric}>
                <Skeleton className={styles.skelMetricLabel} />
                <Skeleton className={styles.skelMetricValue} />
                <Skeleton className={styles.skelMetricHint} />
              </div>
              <div className={styles.skelMetric}>
                <Skeleton className={styles.skelMetricLabel} />
                <Skeleton className={styles.skelMetricValue} />
                <Skeleton className={styles.skelMetricHint} />
              </div>
            </div>
            <div className={styles.skelFacts}>
              <Skeleton className={styles.skelFact} />
              <Skeleton className={styles.skelFact} />
            </div>
            <div className={styles.skelActions}>
              <Skeleton className={styles.skelLrn} />
              <Skeleton className={styles.skelAction} />
            </div>
          </div>
        ))}
      </div>
      </section>
    </ShimmerGroup>
  );
}
