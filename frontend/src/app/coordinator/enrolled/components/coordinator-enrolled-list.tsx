"use client";

import { FolderKanban, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Pagination } from "@/components/shared/pagination";
import { SearchField, searchEmptyMessage } from "@/components/ui/search-field";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";
import { CoordinatorEnrolledRow } from "./coordinator-enrolled-row";
import cascade from "@/components/shared/desk-cascade.module.css";
import listStyles from "@/app/teacher/advisory/list/components/advisory-list.module.css";
import styles from "@/app/teacher/advisory/adm-cases/components/adm-cases.module.css";

/**
 * Left pane of the enrolled desk — the monitoring roster. Mirrors the adviser
 * ADM desk's case list exactly: same pane chrome, header, search field, data
 * table and footer pager.
 */
export function CoordinatorEnrolledListPanel({
  rows,
  total,
  query,
  onQueryChange,
  selectedId,
  onSelect,
  currentPage,
  onPageChange,
  isError,
  isFetching,
  onRetry,
}: {
  rows: AdmCaseRow[];
  total: number;
  query: string;
  onQueryChange: (value: string) => void;
  selectedId: string | null;
  onSelect: (row: AdmCaseRow) => void;
  currentPage: number;
  onPageChange: (page: number) => void;
  isError: boolean;
  isFetching: boolean;
  onRetry: () => void;
}) {
  return (
    <section
      className={`${styles.panel} ${styles.listPane}`}
      aria-label="Enrolled learners list"
    >
      <header className={styles.panelHead}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon} aria-hidden>
            <FolderKanban size={15} />
          </span>
          <div className={styles.titleText}>
            <h2 className={styles.title}>ADM cases</h2>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Pill
            tone="amber"
            className={styles.countPill}
            label="Learners shown"
          >
            {rows.length}
          </Pill>
        </div>
      </header>

      <div className={styles.panelToolbar}>
        <SearchField
          className="w-full"
          placeholder="Search learner, LRN, grade, or section…"
          value={query}
          onChange={onQueryChange}
          aria-label="Search enrolled learners"
        />
      </div>

      <div className={`${styles.panelScroll} ${styles.listPanel}`}>
        {isError ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <p role="alert" className="m-0 font-medium">
              Could not load the enrolled learners.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={onRetry}
              disabled={isFetching}
            >
              {isFetching ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                  <span aria-live="polite">Retrying</span>
                </>
              ) : (
                "Try again"
              )}
            </Button>
          </div>
        ) : rows.length > 0 ? (
          <div className={`${listStyles.tableWrap} ${cascade.table}`}>
            <Table className="w-full table-fixed">
              <TableHeader>
                <TableRow className="bg-muted/50 [&>th]:border-t-0">
                  <TableHead className="h-10">Advisee</TableHead>
                  <TableHead className="h-10" style={{ width: 148 }}>
                    Monitoring
                  </TableHead>
                  <TableHead className="h-10" style={{ width: 124 }}>
                    Modules
                  </TableHead>
                  <TableHead className="h-10" style={{ width: 44 }} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <CoordinatorEnrolledRow
                    key={row.id}
                    row={row}
                    selected={row.id === selectedId}
                    onSelect={() => onSelect(row)}
                    index={index}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="flex w-full justify-center px-3 py-8">
            <PageEmptyCallout>
              {query.trim() ? (
                <>
                  {searchEmptyMessage(
                    query,
                    "enrolled learners",
                    "Try a different name, LRN, grade, or section.",
                  )}
                </>
              ) : (
                <>No enrolled learners match this view.</>
              )}
            </PageEmptyCallout>
          </div>
        )}
      </div>

      {rows.length > 0 && !isError && total > 0 ? (
        <footer className={styles.panelFoot}>
          <Pagination
            currentPage={currentPage}
            totalItems={total}
            onPageChange={onPageChange}
          />
        </footer>
      ) : null}
    </section>
  );
}
