"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import { apiClient } from "@/lib/api/client";
import { formatGrade, formatSection } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { SearchField, searchEmptyMessage } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { SidePanel } from "@/components/ui/side-panel";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pill } from "@/components/ui/pill";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { InsightCallout } from "@/components/ui/insight-callout";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import cascade from "@/components/shared/desk-cascade.module.css";
import {
  type GradeSetStudent,
} from "@/components/registry/final-grades/FinalGradeSetDialog";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { liveQueryOptions } from "@/lib/api/live";
import type { RegistryDesk } from "@/services/registry/overview.service";
import {
  fetchRegistrySections,
  type RegistrySectionOption,
} from "@/services/registry/academics.service";
import { PAGE_SIZE, Pagination } from "@/components/shared/pagination";
import { useUrlPager } from "@/components/shared/pagination/useUrlPager";
import { useSearchParams } from "next/navigation";
import styles from "./final-grades-workspace.module.css";

interface GradesResponse {
  students: GradeSetStudent[];
  total: number;
  ready: number;
  complete: number;
  locked: number;
  page: number;
  pageSize: number;
}

/** Banded desk endpoint — the registrar reads G11–12, the record keeper G7–10. */
const ENDPOINT: Record<RegistryDesk, string> = {
  registrar: "/api/registrar/final-grades",
  "record-keeper": "/api/record-keeper/final-grades",
};

/** Realtime channels invalidate these keys, so each desk keeps its own cache. */
const QUERY_KEY: Record<RegistryDesk, string> = {
  registrar: "registrar-final-grades",
  "record-keeper": "record-keeper-final-grades",
};

/** Grade tabs follow the desk's band, same split as the API guard. */
const BAND: Record<RegistryDesk, { value: string; label: string }[]> = {
  registrar: [
    { value: "G11", label: "Grade 11" },
    { value: "G12", label: "Grade 12" },
  ],
  "record-keeper": [
    { value: "G7", label: "Grade 7" },
    { value: "G8", label: "Grade 8" },
    { value: "G9", label: "Grade 9" },
    { value: "G10", label: "Grade 10" },
  ],
};

type ScoreTone = "green" | "amber" | "red";

/** Pass mark is 75; a failed subject pulls the set to amber, two to red. */
function scoreTone(value: number, failed: number): ScoreTone {
  if (value < 75 || failed > 1) return "red";
  if (failed > 0) return "amber";
  return "green";
}

function failedCount(student: GradeSetStudent): number {
  return student.subjects.filter((sub) => sub.remarks === "Failed").length;
}

/**
 * Circular score read-out — a 3px track with the grade filled to scale.
 * `data-tone` drives the stroke so one component serves the table row (30px)
 * and the drawer header (56px).
 */
function ScoreRing({
  value,
  size = 34,
  tone,
}: {
  value: number;
  size?: number;
  tone: ScoreTone;
}) {
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.min(Math.max(value, 0), 100) / 100;

  return (
    <span
      className={styles.ring}
      data-tone={tone}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle
          className={styles.ringTrack}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
        />
        <circle
          className={styles.ringFill}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
      <span className={styles.ringValue} style={{ fontSize: size * 0.34 }}>
        {Math.round(value)}
      </span>
    </span>
  );
}

/**
 * Final grade approvals workspace — the shared record-keeper / registrar
 * review surface. Only the banded endpoint and cache key change between the
 * G7–10 and G11–12 desks; the markup is identical.
 */
export function FinalGradesWorkspace({ desk }: { desk: RegistryDesk }) {
  return (
    <React.Suspense>
      <FinalGradesWorkspaceInner desk={desk} />
    </React.Suspense>
  );
}

function FinalGradesWorkspaceInner({ desk }: { desk: RegistryDesk }) {
  const searchParams = useSearchParams();
  const [queryInput, setQueryInput] = React.useState(searchParams.get("q") ?? "");
  // Learner highlighted in the drawer. Null = nothing opened yet.
  const [pickedId, setPickedId] = React.useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const rawPage = React.useMemo(() => {
    const raw = Number(searchParams.get("page") ?? "1");
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  }, [searchParams]);

  // Banded tabs above the index: grade first, then that grade's sections.
  const rawGrade = searchParams.get("grade");
  const rawSection = searchParams.get("section");
  const gradeValue =
    rawGrade && BAND[desk].some((entry) => entry.value === rawGrade) ? rawGrade : "all";

  const { data: sectionCatalog = [] } = useQuery<RegistrySectionOption[]>({
    queryKey: ["registry-sections", desk],
    queryFn: ({ signal }) => fetchRegistrySections(desk, signal),
    staleTime: 300_000,
  });
  const gradeSections = React.useMemo(
    () =>
      gradeValue === "all"
        ? []
        : sectionCatalog.filter((section) => section.gradeLevel === gradeValue),
    [sectionCatalog, gradeValue],
  );
  const sectionValue =
    rawSection && gradeSections.some((section) => section.id === rawSection)
      ? rawSection
      : "all";

  // Debounced server search; the loaded page is filtered instantly as well so
  // typing never waits on a round-trip.
  const query = useDebouncedValue(queryInput.trim(), 300);
  const debouncedQuery = query;

  const { data, isPending, isError } = useQuery<GradesResponse>({
    queryKey: [QUERY_KEY[desk], rawPage, debouncedQuery, gradeValue, sectionValue],
    queryFn: ({ signal }) =>
      apiClient
        .get<GradesResponse>(ENDPOINT[desk], {
          params: {
            page: rawPage,
            pageSize: PAGE_SIZE,
            ...(debouncedQuery ? { q: debouncedQuery } : {}),
            ...(gradeValue !== "all" ? { gradeLevel: gradeValue } : {}),
            ...(sectionValue !== "all" ? { sectionId: sectionValue } : {}),
          },
          signal,
        })
        .then((res) => res.data),
    placeholderData: keepPreviousData,
    // Live desk: an adviser approval lands here without a manual reload.
    // Realtime invalidation covers the notification path; the poll is the
    // safety net for approvals that emit no notification.
    ...liveQueryOptions,
    staleTime: 10_000,
  });

  // Tabs filter the rows already on screen instantly, then the banded server
  // query replaces them with the properly paged set. Without this the board
  // showed the previous grade's rows ("stale stack") until the fetch landed.
  const pageRows = React.useMemo(() => {
    const selectedSectionName =
      sectionValue === "all"
        ? null
        : gradeSections.find((section) => section.id === sectionValue)?.name ?? null;
    return (data?.students ?? []).filter((row) => {
      if (gradeValue !== "all" && row.gradeLevel !== gradeValue) return false;
      if (selectedSectionName && row.section !== selectedSectionName) return false;
      return true;
    });
  }, [data, gradeValue, sectionValue, gradeSections]);

  const filteredTotal = data?.total ?? pageRows.length;

  const visibleRows = React.useMemo(() => {
    const q = queryInput.trim().toLowerCase();
    if (!q) return pageRows;
    return pageRows.filter((s) =>
      `${s.name} ${s.lrn} ${s.section} ${s.subjects.map((sub) => sub.code).join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [pageRows, queryInput]);

  const activeIndex = React.useMemo(() => {
    if (pickedId) {
      const found = visibleRows.findIndex((s) => s.id === pickedId);
      if (found >= 0) return found;
    }
    return -1;
  }, [pickedId, visibleRows]);

  const active = activeIndex >= 0 ? visibleRows[activeIndex] : null;

  const move = React.useCallback(
    (delta: number) => {
      if (visibleRows.length === 0) return;
      const from = activeIndex < 0 ? 0 : activeIndex;
      const next = Math.min(Math.max(from + delta, 0), visibleRows.length - 1);
      setPickedId(visibleRows[next].id);
    },
    [activeIndex, visibleRows],
  );

  /** Row click / eye action: open that learner's grade-set drawer. */
  const openStudent = React.useCallback((student: GradeSetStudent) => {
    setPickedId(student.id);
    setDrawerOpen(true);
  }, []);

  // The drawer only renders while the picked learner is on the loaded page —
  // a search, filter or page change that drops them closes it (never a stale
  // sheet), without an effect writing state back.
  const drawerVisible = drawerOpen && active !== null;

  const pager = useUrlPager(filteredTotal, {}, { searchParam: "q", extraParams: ["q", "grade", "section"] });
  const setPage = pager.setPage;
  const safePage = pager.page;

  // Grade tab: resetting the section keeps the second row honest — it only
  // ever lists sections of the grade on screen.
  const onGradeChange = React.useCallback(
    (next: string) => {
      pager.setFilters({
        grade: next === "all" ? undefined : next,
        section: undefined,
      });
    },
    [pager],
  );

  const onSectionChange = React.useCallback(
    (next: string) => {
      pager.setFilters({ section: next === "all" ? undefined : next });
    },
    [pager],
  );

  // Sync debounced search to the URL and reset to page 1 when it changes.
  const firstSearchSync = React.useRef(true);
  React.useEffect(() => {
    if (firstSearchSync.current) {
      firstSearchSync.current = false;
      return;
    }
    pager.setFilters({ q: debouncedQuery || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery]);

  const hasRecords = (data?.complete ?? 0) > 0;
  const searching = queryInput.trim().length > 0;
  // A grade/section tab is active — keep the board and its tabs on screen even
  // when the narrowed set is empty, so the filter can be changed back.
  const narrowFilter = gradeValue !== "all" || sectionValue !== "all";
  const isTrueEmpty =
    !isPending && !isError && !hasRecords && !searching && !narrowFilter;

  if (isTrueEmpty) {
    return (
      <section className={`${styles.page} ${styles.pageEmpty}`}>
        <PageEmptyCallout fit>
          No complete grade sets yet. Students appear once every subject is locked.
        </PageEmptyCallout>
      </section>
    );
  }

  const failed = active ? failedCount(active) : 0;

  return (
    <section aria-label="Final grade sets" className="flex min-w-0 flex-col gap-3">
      <div className={styles.board} aria-label="Final grade sets">
        <div className={styles.body}>
          <div className={styles.toolbar}>
            <FilterTabs
              label="Filter by grade level"
              variant="tags"
              value={gradeValue}
              onChange={onGradeChange}
              options={[
                { value: "all", label: "All grades", tone: "neutral" },
                ...BAND[desk].map((grade, index) => ({
                  value: grade.value,
                  label: grade.label,
                  tone: (index % 2 === 0 ? "blue" : "green") as "blue" | "green",
                })),
              ]}
            />

            {gradeValue !== "all" && gradeSections.length > 0 ? (
              <FilterTabs
                label={`Filter by section in ${formatGrade(gradeValue)}`}
                variant="tags"
                value={sectionValue}
                onChange={onSectionChange}
                options={[
                  { value: "all", label: "All sections", tone: "neutral" },
                  ...gradeSections.map((section) => ({
                    value: section.id,
                    label: section.name,
                    tone: "amber" as const,
                  })),
                ]}
              />
            ) : null}

            <SearchField
              className="ml-auto w-56 shrink-0 sm:w-64"
              placeholder="Search name, LRN, or section…"
              value={queryInput}
              onChange={setQueryInput}
              loading={isPending}
              aria-label="Search final grades"
            />
          </div>

          <div className={`${styles.tableWrap} ${cascade.boardIn}`}>
            <Table className={`${cascade.table} w-full table-fixed`}>
              <TableHeader>
                <TableRow className="bg-muted/50 [&>th]:border-t-0">
                  <TableHead className="h-10 w-[38%]">Student</TableHead>
                  <TableHead className="h-10 w-[12%]">Grade</TableHead>
                  <TableHead className="h-10 w-[18%]">Section</TableHead>
                  <TableHead className="h-10 w-[9%] text-right">Subjects</TableHead>
                  <TableHead className="h-10 w-[10%] text-right">Average</TableHead>
                  <TableHead className="h-10 w-[9%]">Remarks</TableHead>
                  <TableHead className="h-10 w-[4%]" aria-hidden />
                </TableRow>
              </TableHeader>
              <TableBody>
                {isPending ? (
                  Array.from({ length: PAGE_SIZE }).map((_, i) => (
                    <TableRow key={i} aria-hidden>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Skeleton className={styles.skelAvatar} />
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <Skeleton className="h-3 w-40 max-w-full" />
                            <Skeleton className="h-2.5 w-24" />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-3 w-12" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-3 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto h-3 w-8" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto size-8 rounded-full" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-16 rounded-full" />
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  ))
                ) : isError ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={7} className="h-40 whitespace-normal">
                      <div className="flex w-full justify-center">
                        <InsightCallout role="status" className="w-full max-w-xl text-left">
                          Could not load final grades. Try again in a moment.
                        </InsightCallout>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : visibleRows.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={7} className="h-40 whitespace-normal">
                      <div className="flex w-full justify-center">
                        <InsightCallout role="status" className="w-full max-w-xl text-left">
                          {searching
                            ? searchEmptyMessage(queryInput, "grade sets")
                            : "No grade sets in this grade or section yet."}
                        </InsightCallout>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleRows.map((s, index) => {
                    const fails = failedCount(s);
                    const tone = scoreTone(s.overall, fails);
                    const isSelected = active?.id === s.id;
                    return (
                      <TableRow
                        key={s.id}
                        style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
                        onClick={() => openStudent(s)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openStudent(s);
                          }
                        }}
                        tabIndex={0}
                        aria-selected={isSelected}
                        aria-label={`${s.name} — open grade breakdown`}
                        className={`${styles.row} ${isSelected ? styles.selected : ""}`}
                      >
                        <TableCell className="truncate">
                          <div className="flex min-w-0 items-center gap-2">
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
                              <span
                                className="mt-0.5 block max-w-full truncate font-mono text-[12px] tabular-nums text-muted-foreground"
                                title={`LRN ${s.lrn}`}
                              >
                                {s.lrn}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="truncate">
                          <span className="text-[12px] font-medium">
                            {formatGrade(s.gradeLevel)}
                          </span>
                        </TableCell>
                        <TableCell className="truncate">
                          {s.section && s.section !== "—" ? (
                            <span className="text-[12px] text-foreground" title={s.section}>
                              {formatSection(s.section)}
                            </span>
                          ) : (
                            <span className="text-[12px] text-muted-foreground">Not assigned</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="text-[12px] tabular-nums text-muted-foreground">
                            {s.subjects.length}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="flex justify-end">
                            <ScoreRing value={s.overall} size={30} tone={tone} />
                          </span>
                        </TableCell>
                        <TableCell className="truncate">
                          {fails > 0 ? (
                            <Pill tone="red" label="Remarks">
                              {fails} failed
                            </Pill>
                          ) : (
                            <Pill tone="green" label="Remarks">
                              Passed
                            </Pill>
                          )}
                        </TableCell>
                        <TableCell>
                          <div
                            className="flex items-center justify-end"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Open ${s.name}'s grade breakdown`}
                              title="Open grade breakdown"
                              onClick={() => openStudent(s)}
                            >
                              <Eye size={13} aria-hidden />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <footer className={styles.tableFoot}>
            <Pagination
              currentPage={safePage}
              totalItems={filteredTotal}
              onPageChange={setPage}
            />
          </footer>
        </div>
      </div>

      <SidePanel
        open={drawerVisible}
        onClose={() => setDrawerOpen(false)}
        label={active ? `${active.name} — grade breakdown` : "Grade breakdown"}
        width="3xl"
        showCloseButton
      >
        <div className="flex h-full min-h-0 flex-col">
          {active ? (
            <>
              <header className={styles.detailHead}>
                <StudentMascot
                  name={active.name}
                  seed={active.lrn}
                  character={active.mascot ?? undefined}
                  size={44}
                />
                <div className={styles.detailIdentity}>
                  <h2 className={styles.detailName}>{active.name}</h2>
                  <p className="truncate font-mono text-[12px] tabular-nums text-muted-foreground">
                    LRN {active.lrn}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
                    <span>
                      Section:{" "}
                      <span className="font-medium text-foreground">
                        {active.section && active.section !== "—"
                          ? formatSection(active.section)
                          : "Not assigned"}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      Grade level:{" "}
                      <span className="font-medium text-foreground">
                        {formatGrade(active.gradeLevel)}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      Term:{" "}
                      <span className="font-medium text-foreground">
                        {active.termNumber ? `Term ${active.termNumber}` : active.term}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      School year:{" "}
                      <span className="font-medium text-foreground">
                        {active.schoolYearName ?? "—"}
                      </span>
                    </span>
                  </p>
                </div>

                <div className={styles.detailScore}>
                  <ScoreRing
                    value={active.overall}
                    size={56}
                    tone={scoreTone(active.overall, failed)}
                  />
                  <span className={styles.detailScoreLabel}>Term average</span>
                </div>

                <div className={styles.detailNav}>
                  <Button
                    variant="ghost"
                    className="h-6 w-6 shrink-0 px-0"
                    onClick={() => move(-1)}
                    disabled={activeIndex <= 0}
                    aria-label="Previous learner"
                    title="Previous learner"
                  >
                    <ChevronLeft size={15} strokeWidth={1.9} aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-6 w-6 shrink-0 px-0"
                    onClick={() => move(1)}
                    disabled={activeIndex >= visibleRows.length - 1}
                    aria-label="Next learner"
                    title="Next learner"
                  >
                    <ChevronRight size={15} strokeWidth={1.9} aria-hidden />
                  </Button>
                </div>
              </header>

              <div className={styles.drawerSummary}>
                <div className={styles.summaryStat}>
                  <span className={styles.summaryLabel}>
                    <BookOpen size={12} strokeWidth={2} aria-hidden />
                    Subjects
                  </span>
                  <span className={styles.summaryValue}>{active.subjects.length}</span>
                </div>
                <div className={styles.summaryStat}>
                  <span className={styles.summaryLabel}>Passed</span>
                  <span className={`${styles.summaryValue} ${styles.summaryPass}`}>
                    {active.subjects.length - failed}
                  </span>
                </div>
                <div className={styles.summaryStat}>
                  <span className={styles.summaryLabel}>Failed</span>
                  <span
                    className={`${styles.summaryValue} ${failed > 0 ? styles.summaryFail : ""}`}
                  >
                    {failed}
                  </span>
                </div>
                <span className={styles.completeChip}>
                  <Check size={12} strokeWidth={2.4} aria-hidden />
                  Complete set
                </span>
              </div>

              <div className={styles.subjectGridWrap} key={active.id}>
                <div className={styles.subjectGrid} role="list" aria-label="Subjects">
                  {active.subjects.map((sub, index) => {
                    const failedSubject = sub.remarks === "Failed";
                    const tone = failedSubject ? "red" : "green";
                    const hasTeacher = !!sub.teacher && sub.teacher !== "—";
                    const hasSection = !!active.section && active.section !== "—";
                    return (
                      <article
                        key={sub.id}
                        role="listitem"
                        className={styles.subjectCard}
                        aria-label={`${sub.subject}, ${sub.code}`}
                        style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
                      >
                        <header className={styles.subjectCardHead}>
                          <div className={styles.subjectCardHeading}>
                            <h3 className={styles.subjectCardTitle} title={sub.subject}>
                              {sub.subject}
                            </h3>
                            <p className={styles.subjectCardMeta}>
                              <Pill
                                tone="blue"
                                label="Subject code"
                                className="border-transparent px-0"
                              >
                                {sub.code}
                              </Pill>
                              {hasSection ? (
                                <Pill
                                  field="section"
                                  label="Section"
                                  className="border-transparent px-0"
                                >
                                  {formatSection(active.section)}
                                </Pill>
                              ) : null}
                              <Pill
                                field="grade"
                                label="Grade level"
                                className="border-transparent px-0"
                              >
                                {formatGrade(active.gradeLevel)}
                              </Pill>
                            </p>
                          </div>
                          <Pill tone="green" label="Finals status">
                            Locked
                          </Pill>
                        </header>

                        <div className={styles.subjectCardMetrics}>
                          <div className={styles.subjectCardMetric} data-tone={tone}>
                            <span className={styles.subjectCardMetricLabel}>Average</span>
                            <span className={styles.subjectCardMetricValue}>
                              {sub.transmutedGrade}
                            </span>
                            <span className={styles.subjectCardMetricHint}>DepEd transmuted</span>
                          </div>
                          <div className={styles.subjectCardMetric} data-tone={tone}>
                            <span className={styles.subjectCardMetricLabel}>Computed</span>
                            <span className={styles.subjectCardMetricValue}>
                              {(Math.round(sub.computedAverage * 10) / 10).toFixed(1)}
                            </span>
                            <span className={styles.subjectCardMetricHint}>Raw average</span>
                          </div>
                          <div className={styles.subjectCardMetric} data-tone={tone}>
                            <span className={styles.subjectCardMetricLabel}>Remarks</span>
                            <span className={styles.subjectCardMetricValue}>{sub.remarks}</span>
                            <span className={styles.subjectCardMetricHint}>Pass mark 75</span>
                          </div>
                        </div>

                        <dl className={styles.subjectCardFacts}>
                          <div className={styles.subjectCardFact}>
                            <dt>Teacher</dt>
                            <dd
                              className={styles.subjectCardFactValue}
                              title={hasTeacher ? sub.teacher : "Not assigned"}
                            >
                              {hasTeacher ? sub.teacher : "Not assigned"}
                            </dd>
                          </div>
                          <div className={styles.subjectCardFact}>
                            <dt>Term</dt>
                            <dd>{active.term}</dd>
                          </div>
                        </dl>
                      </article>
                    );
                  })}
                </div>
              </div>

              <footer className={styles.detailFoot}>
                <span className={styles.detailFootNote}>
                  Computed average and DepEd transmutation applied per subject.
                </span>
              </footer>
            </>
          ) : (
            <div className={styles.detailEmpty}>
              <InsightCallout role="status">
                Pick a learner from the list to inspect their term.
              </InsightCallout>
            </div>
          )}
        </div>
      </SidePanel>
    </section>
  );
}
