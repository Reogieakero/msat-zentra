"use client";

import * as React from "react";
import {
  ChevronDown,
  Copy,
  FileSearch,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterTabs, type FilterTabOption } from "@/components/ui/filter-tabs";
import { InsightCallout } from "@/components/ui/insight-callout";
import { SearchField } from "@/components/ui/search-field";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/sonner";
import { useAdviserAccessCheck } from "@/components/shared/adviser-access/adviser-access-check-context";
import { PAGE_SIZE, Pagination } from "@/components/shared/pagination";
import cascade from "@/components/shared/desk-cascade.module.css";
import { AdviserAccessTableSkeleton } from "./AccessWorkbenchSkeleton";
import {
  formatRelativeTime,
  toBoardStudents,
  type AdviserAccessRequest,
  type BoardStudent,
  type BoardStudentState,
} from "@/components/shared/adviser-access/adviser-access-types";
import type { AdviserAccessDesk } from "@/components/shared/adviser-access/adviser-access-check-context";
import styles from "./adviser-access.module.css";

export type StatusFilter = "all" | BoardStudentState;

/** Plain-text status tones — the board carries no pills. */
const STATE: Record<
  BoardStudent["state"],
  { label: string; tone: "neutral" | "blue" | "green" | "red" }
> = {
  pendingChecking: { label: "Unchecked", tone: "neutral" },
  awaiting: { label: "Awaiting decision", tone: "blue" },
  approved: { label: "Approved", tone: "green" },
  reported: { label: "Reported", tone: "red" },
};

const BTN = "h-6 shrink-0 px-2 text-[12px] font-medium";
const PRIMARY_BTN = `${BTN} border border-transparent bg-primary text-primary-foreground hover:bg-primary/80`;
const GREEN_BTN = `${BTN} border border-transparent bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600/30 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700`;
const RED_BTN = `${BTN} bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700`;

const STATUS_TABS: {
  key: StatusFilter;
  label: string;
  tone: FilterTabOption<StatusFilter>["tone"];
}[] = [
  { key: "all", label: "All learners", tone: "neutral" },
  { key: "pendingChecking", label: "Unchecked", tone: "amber" },
  { key: "awaiting", label: "Awaiting decision", tone: "blue" },
  { key: "approved", label: "Approved", tone: "green" },
  { key: "reported", label: "Reported", tone: "red" },
];

/**
 * Registry adviser-access workbench: one flat, filterable learner table
 * across every pending request, with request scoping, status tabs, search,
 * sorting, bulk actions and expandable rows. Per-student actions come from the
 * shared adviser-access check context (same API surface as the shared table).
 * Only the desk differs between the G7–10 and G11–12 desks.
 */
export function AccessWorkbench({
  desk,
  requests,
  statusFilter,
  onStatusFilterChange,
  isFetching = false,
}: {
  desk: AdviserAccessDesk;
  requests: AdviserAccessRequest[];
  statusFilter: StatusFilter;
  onStatusFilterChange: (next: StatusFilter) => void;
  /** True while the desk's requests query is refetching in the background. */
  isFetching?: boolean;
}) {
  const {
    acting,
    checkingId,
    approvingLrns,
    reportingLrns,
    bulkApproving,
    bulkReporting,
    checkAll,
    approveAllAwaiting,
    reportAllAwaiting,
    approveLrn,
    reportMissing,
    isRowBusy,
  } = useAdviserAccessCheck();

  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  const requestById = React.useMemo(
    () => new Map(requests.map((r) => [r.id, r])),
    [requests],
  );

  const allStudents = React.useMemo(() => toBoardStudents(requests), [requests]);

  // The workbench always lists every pending request's learners.
  const scoped = allStudents;

  const counts = React.useMemo(() => {
    const base: Record<StatusFilter, number> = {
      all: scoped.length,
      pendingChecking: 0,
      awaiting: 0,
      approved: 0,
      reported: 0,
    };
    for (const s of scoped) base[s.state] += 1;
    return base;
  }, [scoped]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = scoped.filter((s) => {
      if (statusFilter !== "all" && s.state !== statusFilter) return false;
      if (!q) return true;
      return `${s.name} ${s.lrn} ${s.gradeLevel} ${s.section} ${s.adviserName}`
        .toLowerCase()
        .includes(q);
    });
    return rows.sort(
      (a, b) => a.name.localeCompare(b.name) || a.lrn.localeCompare(b.lrn),
    );
  }, [scoped, statusFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = React.useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  // Page switches slice rows already in hand, so they paint instantly. Only a
  // switch that lands while the desk query is genuinely refetching waits on
  // data — then the rows are replaced by the table's loading mirror until the
  // fetch settles.
  const [awaitingPage, setAwaitingPage] = React.useState<number | null>(null);
  const goToPage = (next: number) => {
    if (isFetching) setAwaitingPage(next);
    setPage(next);
  };
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear once the refetch settles
    if (!isFetching && awaitingPage !== null) setAwaitingPage(null);
  }, [isFetching, awaitingPage]);
  const pageSkeleton = awaitingPage !== null && isFetching;

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clamp after filtering changes the page count
    setPage(1);
  }, [statusFilter, query]);

  const checking = checkingId !== null;
  const searching = query.trim().length > 0;

  const pendingRequestIds = React.useMemo(
    () => [...new Set(scoped.filter((s) => s.state === "pendingChecking").map((s) => s.requestId))],
    [scoped],
  );
  const awaitingMatchedIds = React.useMemo(
    () => [...new Set(scoped.filter((s) => s.state === "awaiting" && s.hasRecord).map((s) => s.requestId))],
    [scoped],
  );
  const awaitingMissing = React.useMemo(
    () =>
      scoped
        .filter((s) => s.state === "awaiting" && !s.hasRecord)
        .map((s) => ({ requestId: s.requestId, lrn: s.lrn })),
    [scoped],
  );

  const toggleExpanded = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const copyLrn = (lrn: string) => {
    void navigator.clipboard
      ?.writeText(lrn)
      .then(() => toast.success({ title: "LRN copied", description: lrn }))
      .catch(() => toast.error({ title: "Could not copy LRN" }));
  };

  return (
    <section className={styles.board} aria-label="Adviser access requests">
      <div className={styles.boardHead}>
        <div className={styles.boardTitleRow}>
          <span className={styles.boardTitle}>
            <FileSearch size={14} className={styles.boardTitleIcon} aria-hidden />
            Requests workbench
          </span>
          <div className={styles.bulkActions}>
            {pendingRequestIds.length > 0 ? (
              <Button
                type="button"
                size="sm"
                className={PRIMARY_BTN}
                disabled={checking || acting}
                onClick={() => checkAll(desk, pendingRequestIds)}
                title="Run the SF10 check for every unchecked request"
              >
                {checking ? (
                  <Loader2 size={12} className="animate-spin" aria-hidden />
                ) : (
                  <FileSearch size={12} aria-hidden />
                )}
                {checking ? "Checking…" : `Check ${pendingRequestIds.length} request${pendingRequestIds.length === 1 ? "" : "s"}`}
              </Button>
            ) : null}
            {awaitingMatchedIds.length > 0 ? (
              <Button
                type="button"
                size="sm"
                className={GREEN_BTN}
                disabled={acting || checking}
                onClick={() => approveAllAwaiting(desk, awaitingMatchedIds)}
                title="Grant every student with a filed SF10 record"
              >
                {bulkApproving ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
                Approve all matched
              </Button>
            ) : null}
            {awaitingMissing.length > 0 ? (
              <Button
                type="button"
                size="sm"
                className={RED_BTN}
                disabled={acting || checking}
                onClick={() => reportAllAwaiting(desk, awaitingMissing)}
                title="Report every student with no filed SF10 record"
              >
                {bulkReporting ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
                Report all missing
              </Button>
            ) : null}
          </div>
        </div>

        <div className={styles.toolbar}>
          <FilterTabs
            label="Filter learners by decision status"
            variant="tags"
            options={STATUS_TABS.map((tab) => ({
              value: tab.key,
              label: tab.label,
              count: counts[tab.key],
              tone: tab.tone,
            }))}
            value={statusFilter}
            onChange={onStatusFilterChange}
          />

          <SearchField
            className="ml-auto w-56 shrink-0 sm:w-64"
            value={query}
            onChange={setQuery}
            placeholder="Search name, LRN, section, or adviser…"
            aria-label="Search adviser access requests"
            loading={isFetching}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex w-full justify-center py-6">
          <InsightCallout role="status">
            {searching
              ? `No learners match “${query.trim()}”.`
              : statusFilter !== "all"
                ? "No learners in this status."
                : "No adviser access requests awaiting your decision."}
          </InsightCallout>
        </div>
      ) : pageSkeleton ? (
        <AdviserAccessTableSkeleton rows={PAGE_SIZE} />
      ) : (
        <div className={`${styles.tableWrap} ${cascade.boardIn}`}>
          <Table aria-label="Adviser access requests" className={`${cascade.table} w-full table-fixed`}>
            <TableHeader>
              <TableRow className="bg-muted/50 [&>th]:border-t-0">
                <TableHead className="h-10 w-[28%]">Learner</TableHead>
                <TableHead className="h-10 w-[8%]">Grade</TableHead>
                <TableHead className="h-10 w-[14%]">Section</TableHead>
                <TableHead className="h-10 w-[16%]">Adviser</TableHead>
                <TableHead className="h-10 w-[12%]">SF10 record</TableHead>
                <TableHead className="h-10 w-[12%]">Status</TableHead>
                <TableHead className="h-10 w-[10%] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((s, index) => {
                const key = `${s.requestId}:${s.lrn}`;
                const state = STATE[s.state];
                const rowBusy = isRowBusy(s.lrn);
                const approving = approvingLrns.includes(s.lrn);
                const reporting = reportingLrns.includes(s.lrn);
                const req = requestById.get(s.requestId);
                const isOpen = expanded.has(key);
                return (
                  <React.Fragment key={key}>
                    <TableRow
                      style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
                      className={`${styles.row} ${isOpen ? styles.rowOpen : ""}`}
                      data-state={s.state}
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onClick={() => toggleExpanded(key)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleExpanded(key);
                        }
                      }}
                    >
                      <TableCell className="truncate">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <button
                            type="button"
                            className={styles.expandBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpanded(key);
                            }}
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? "Hide" : "Show"} request details for ${s.name}`}
                          >
                            <ChevronDown
                              size={13}
                              className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`}
                              aria-hidden
                            />
                          </button>
                          <StudentMascot
                            name={s.name}
                            seed={s.lrn}
                            character={s.mascot ?? undefined}
                            size={32}
                          />
                          <div className="min-w-0 flex-1">
                            <span
                              className="block truncate text-[13px] font-semibold text-primary"
                              title={s.name}
                            >
                              {s.name}
                            </span>
                            <span className={styles.lrnCell}>
                              <span
                                className="truncate font-mono text-[12px] tracking-tight text-muted-foreground tabular-nums"
                                title={`LRN ${s.lrn}`}
                              >
                                {s.lrn}
                              </span>
                              <button
                                type="button"
                                className={styles.copyBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyLrn(s.lrn);
                                }}
                                aria-label={`Copy LRN ${s.lrn}`}
                                title="Copy LRN"
                              >
                                <Copy size={11} aria-hidden />
                              </button>
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="truncate">
                        <span className="text-[12px] font-medium">{s.gradeLevel}</span>
                      </TableCell>
                      <TableCell className="truncate">
                        {s.section ? (
                          <span className="text-[12px] text-foreground" title={s.section}>
                            {s.section}
                          </span>
                        ) : (
                          <span className="text-[12px] text-muted-foreground">Not assigned</span>
                        )}
                      </TableCell>
                      <TableCell className="truncate">
                        <span className={styles.adviserName} title={s.adviserName}>
                          {s.adviserName}
                        </span>
                      </TableCell>
                      <TableCell className="truncate">
                        {s.checkedAt ? (
                          <span className={styles.recordText} data-tone={s.hasRecord ? "green" : "red"}>
                            {s.hasRecord ? "Attached" : "Missing"}
                          </span>
                        ) : (
                          <span className={styles.recordText} data-tone="neutral">
                            Not checked
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="truncate">
                        <span className={styles.stateText} data-tone={state.tone}>
                          {state.label}
                        </span>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        {s.state === "pendingChecking" ? (
                          <Button
                            type="button"
                            size="sm"
                            className={PRIMARY_BTN}
                            disabled={checking || acting}
                            onClick={() => checkAll(desk, [s.requestId])}
                            title="Run the SF10 check for this request"
                          >
                            {checkingId === s.requestId ? (
                              <Loader2 size={12} className="animate-spin" aria-hidden />
                            ) : (
                              <FileSearch size={12} aria-hidden />
                            )}
                            {checkingId === s.requestId ? "Checking…" : "Check"}
                          </Button>
                        ) : s.state === "awaiting" ? (
                          s.hasRecord ? (
                            <Button
                              type="button"
                              size="sm"
                              className={GREEN_BTN}
                              disabled={rowBusy}
                              onClick={() => approveLrn(s.requestId, desk, s.lrn)}
                              aria-label={`Approve access for ${s.name}`}
                            >
                              {approving ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
                              {approving ? "Approving…" : "Approve"}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              className={RED_BTN}
                              disabled={rowBusy}
                              onClick={() => reportMissing(s.requestId, desk, s.lrn)}
                              aria-label={`Report ${s.name} as missing`}
                            >
                              {reporting ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
                              {reporting ? "Reporting…" : "Report"}
                            </Button>
                          )
                        ) : (
                          <span className={styles.doneNote}>
                            {s.state === "approved" ? "Granted" : "Reported"}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                    {isOpen ? (
                      <TableRow className={styles.detailRow}>
                        <TableCell colSpan={7}>
                          <div className={styles.detailPanel}>
                            <div className={styles.detailGrid}>
                              <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>Request</span>
                                <span className={styles.detailValue}>
                                  {req?.reason || "—"}
                                </span>
                              </div>
                              <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>Requested</span>
                                <span className={styles.detailValue}>
                                  {formatRelativeTime(s.requestedAt)}
                                  {req?.requestedAt
                                    ? ` (${new Date(req.requestedAt).toLocaleDateString("en-US", {
                                        month: "short",
                                        day: "numeric",
                                      })})`
                                    : ""}
                                </span>
                              </div>
                              <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>SF10 check</span>
                                <span className={styles.detailValue}>
                                  {s.checkedAt
                                    ? `Checked ${formatRelativeTime(s.checkedAt)}`
                                    : "Not run yet"}
                                </span>
                              </div>
                              <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>Learner scope</span>
                                <span className={styles.detailValue}>
                                  {(req?.requestedLrns?.length ?? 0) > 0
                                    ? `${req?.requestedLrns?.length} LRNs selected by the adviser`
                                    : `Whole section, ${req?.affectedAdvisees.length ?? 0} advisees`}
                                </span>
                              </div>
                            </div>
                            {req ? (
                              <div className={styles.detailMeta}>
                                <span className={styles.detailFact}>{req.gradeLevel}</span>
                                <span className={styles.detailFact}>{req.section}</span>
                                <span className={styles.detailHint}>
                                  Employee ID {req.employeeId} ·{" "}
                                  {req.summary
                                    ? `${req.summary.has} attached, ${req.summary.missing} missing of ${req.summary.total}`
                                    : "Run the check to unlock approve per student."}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {filtered.length > 0 ? (
        <div className={styles.boardFoot}>
          <span className={styles.resultLine}>
            Showing {Math.min((safePage - 1) * PAGE_SIZE + 1, filtered.length)}–
            {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
            {searching || statusFilter !== "all" ? " filtered" : ""} learners
          </span>
          <Pagination
            currentPage={safePage}
            totalItems={filtered.length}
            onPageChange={goToPage}
          />
        </div>
      ) : null}
    </section>
  );
}
