"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BookOpen, Eye, Layers } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { SearchField } from "@/components/ui/search-field";
import { Pill } from "@/components/ui/pill";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { InsightCallout } from "@/components/ui/insight-callout";
import { formatGrade } from "@/lib/utils";
import {
  fetchRegistrySubjects,
  type RegistrySubject,
} from "@/services/registry/academics.service";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { SubjectLearnersOverlay } from "@/components/registry/academics/subject-learners-overlay";
import cascade from "@/components/shared/desk-cascade.module.css";
import styles from "./subject-catalog.module.css";

/** Stacked pass/fail meter used on every subject row. */
function OutcomeMeter({ passed, failed }: { passed: number; failed: number }) {
  const graded = passed + failed;
  const pct = graded === 0 ? 0 : Math.round((passed / graded) * 100);
  return (
    <span
      className="flex w-full min-w-0 items-center gap-2"
      title={
        graded === 0
          ? "No final grades filed yet"
          : `${passed} passed · ${failed} failed`
      }
    >
      <span className="flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
        {graded === 0 ? null : (
          <span
            className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        )}
      </span>
      <span className="w-8 shrink-0 text-right text-[12px] font-medium tabular-nums text-muted-foreground">
        {graded === 0 ? "—" : `${pct}%`}
      </span>
    </span>
  );
}

function SubjectRow({
  subject,
  index,
  onOpen,
  showOutcome,
}: {
  subject: RegistrySubject;
  index: number;
  onOpen: (subject: RegistrySubject) => void;
  showOutcome: boolean;
}) {
  return (
    <TableRow
      style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
      onClick={() => onOpen(subject)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(subject);
        }
      }}
      tabIndex={0}
      aria-label={`${subject.name} — view learners`}
      className={styles.row}
    >
      <TableCell className="truncate">
        <div className="flex min-w-0 items-center gap-2">
          <span className={styles.subjectIcon} aria-hidden>
            <BookOpen size={14} />
          </span>
          <div className="min-w-0 flex-1">
            <span
              className="block truncate text-[13px] font-semibold text-primary"
              title={subject.name}
            >
              {subject.name}
            </span>
            <span
              className="mt-0.5 block max-w-full truncate font-mono text-[12px] tabular-nums text-muted-foreground"
              title={subject.code}
            >
              {subject.code}
            </span>
          </div>
        </div>
      </TableCell>

      <TableCell className="truncate">
        <Pill tone="blue" label="Grade level">
          {formatGrade(String(subject.gradeLevel))}
        </Pill>
      </TableCell>

      <TableCell className="truncate">
        <span className="text-[12px] text-foreground" title={subject.category}>
          {subject.category}
        </span>
        <span className="mt-0.5 block text-[12px] text-muted-foreground">
          {subject.active ? "Offered" : "Inactive"}
        </span>
      </TableCell>

      <TableCell className="text-right">
        <span className="text-[12px] tabular-nums text-muted-foreground">
          {subject.enrolled}
        </span>
      </TableCell>

      {showOutcome ? (
        <>
          <TableCell className="text-right">
            <span className="text-[12px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {subject.passed}
            </span>
          </TableCell>

          <TableCell className="text-right">
            <span className="text-[12px] font-semibold tabular-nums text-red-600 dark:text-red-400">
              {subject.failed}
            </span>
          </TableCell>
        </>
      ) : null}

      <TableCell>
        <OutcomeMeter passed={subject.passed} failed={subject.failed} />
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
            aria-label={`View ${subject.name} learners`}
            title="View learners"
            onClick={() => onOpen(subject)}
          >
            <Eye size={13} aria-hidden />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

/** Filter chips the live toolbar shows: All + one per banded grade. */
const SKEL_TAGS = [5, 7, 7, 7];

/**
 * Loading state for the subject catalog — one shimmer sweep over a copy of the
 * live layout (header + count pill, grade tags + search, the data table head
 * and six rows), so nothing shifts when the catalog lands.
 */
function SubjectCatalogSkeleton({ showOutcome }: { showOutcome: boolean }) {
  return (
    <ShimmerGroup>
      <section className={styles.page} aria-busy="true" aria-label="Loading subjects">
        <div className={styles.boardShell}>
          <header className={styles.header}>
            <div className={styles.headerText}>
              <div className={styles.titleRow}>
                <Skeleton className={styles.skelTitleIcon} />
                <Skeleton className={styles.skelTitle} />
              </div>
              <Skeleton className={styles.skelDescription} />
            </div>
            <Skeleton className={styles.skelCountPill} />
          </header>

          <div className={styles.toolbar}>
            <div className={styles.toolbarFilters}>
              {SKEL_TAGS.map((width, index) => (
                <Skeleton
                  key={index}
                  className={styles.skelTag}
                  style={{ width: `${width}rem` }}
                />
              ))}
            </div>
            <Skeleton className={styles.skelSearch} />
          </div>

          <div className={styles.tableWrap} role="status" aria-label="Loading subjects">
            <Table className="w-full table-fixed">
              <TableHeader>
                <TableRow className="bg-muted/50 [&>th]:border-t-0">
                  <TableHead className={`h-10 ${showOutcome ? "w-[32%]" : "w-[38%]"}`}>Subject</TableHead>
                  <TableHead className={`h-10 ${showOutcome ? "w-[10%]" : "w-[12%]"}`}>Grade</TableHead>
                  <TableHead className={`h-10 ${showOutcome ? "w-[18%]" : "w-[20%]"}`}>Category</TableHead>
                  <TableHead className={`h-10 ${showOutcome ? "w-[9%]" : "w-[12%]"} text-right`}>Enrolled</TableHead>
                  {showOutcome ? (
                    <>
                      <TableHead className="h-10 w-[9%] text-right">Passed</TableHead>
                      <TableHead className="h-10 w-[9%] text-right">Failed</TableHead>
                    </>
                  ) : null}
                  <TableHead className={`h-10 ${showOutcome ? "w-[9%]" : "w-[14%]"}`}>Outcome</TableHead>
                  <TableHead className="h-10 w-[4%]" aria-hidden />
                </TableRow>
              </TableHeader>
              <TableBody>
                {Array.from({ length: 6 }).map((_, i) => (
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
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-24" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="ml-auto h-3 w-8" />
                    </TableCell>
                    {showOutcome ? (
                      <>
                        <TableCell>
                          <Skeleton className="ml-auto h-3 w-8" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="ml-auto h-3 w-8" />
                        </TableCell>
                      </>
                    ) : null}
                    <TableCell>
                      <Skeleton className={styles.skelMeter} />
                    </TableCell>
                    <TableCell />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </section>
    </ShimmerGroup>
  );
}

/**
 * Registry academics — the banded subject catalog (record keeper G7–10,
 * registrar G11-12). Grade tabs + search over one data table styled like the
 * final-grades desk, with a per-subject learner drill-down holding the filed
 * final grades.
 */
export function SubjectCatalogPage({
  desk,
  grades,
  queryKey,
}: {
  desk: "record-keeper" | "registrar";
  grades: readonly number[];
  queryKey: readonly unknown[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialGrade = Number(searchParams.get("grade"));
  const [grade, setGrade] = React.useState<number | null>(
    grades.includes(initialGrade) ? initialGrade : null,
  );
  const [q, setQ] = React.useState("");
  const [openSubject, setOpenSubject] = React.useState<RegistrySubject | null>(null);

  // Keep the grade filter in the URL so refresh and back/forward land on the
  // same view (same convention as the other list pages).
  React.useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (grade === null) params.delete("grade");
    else params.set("grade", String(grade));
    const next = params.toString();
    if (next !== searchParams.toString()) {
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    }
  }, [grade, pathname, router, searchParams]);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchRegistrySubjects(desk, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

  const subjects = React.useMemo(() => data ?? [], [data]);

  const gradeCounts = React.useMemo(() => {
    const map = new Map<number, number>();
    for (const s of subjects) map.set(s.gradeLevel, (map.get(s.gradeLevel) ?? 0) + 1);
    return map;
  }, [subjects]);

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return subjects.filter((s) => {
      if (grade !== null && s.gradeLevel !== grade) return false;
      if (!needle) return true;
      return (
        s.code.toLowerCase().includes(needle) ||
        s.name.toLowerCase().includes(needle) ||
        s.category.toLowerCase().includes(needle)
      );
    });
  }, [subjects, grade, q]);

  const openRow = (s: RegistrySubject) => setOpenSubject(s);

  // The record keeper's subject catalog keeps only the outcome meter — the
  // separate Passed / Failed count columns belong to the registrar desk.
  const showOutcome = desk !== "record-keeper";

  const gradeOptions = React.useMemo(
    () => [
      { value: "all", label: "All", count: subjects.length },
      ...grades.map((g) => ({
        value: String(g),
        label: formatGrade(String(g)),
        count: gradeCounts.get(g) ?? 0,
      })),
    ],
    [grades, subjects.length, gradeCounts],
  );

  const hasFilterChips = grade !== null || q.trim() !== "";

  const clearFilters = () => {
    setQ("");
    setGrade(null);
  };

  // First load → shimmer copy of the live board, so nothing shifts on arrival.
  if (isPending && !data) return <SubjectCatalogSkeleton showOutcome={showOutcome} />;

  // No catalog at all → one centered callout instead of an empty table.
  const isTrueEmpty = !isError && subjects.length === 0;
  if (isTrueEmpty) {
    return (
      <section className="flex min-w-0 flex-col gap-4 font-sans">
        <PageEmptyCallout>
          No subjects yet. Subjects appear here once they are added for grades{" "}
          {grades[0]}–{grades[grades.length - 1]}.
        </PageEmptyCallout>
      </section>
    );
  }

  return (
    <section className={styles.page} aria-label="Subject catalog">
      <div className={styles.boardShell}>
        <header className={styles.header}>
          <div className={styles.headerText}>
            <div className={styles.titleRow}>
              <span className={styles.titleIcon} aria-hidden>
                <Layers size={16} />
              </span>
              <h2 className={styles.title}>Subject catalog</h2>
            </div>
            <p className={styles.subtitle}>
              Grades {grades[0]}–{grades[grades.length - 1]} subject catalog for
              this desk — open a subject to see every learner&rsquo;s filed final
              grade.
            </p>
          </div>
          {subjects.length > 0 ? (
            <div className={styles.headerActions}>
              <Pill tone="amber" className={styles.countPill}>
                {filtered.length} subject{filtered.length === 1 ? "" : "s"}
              </Pill>
            </div>
          ) : null}
        </header>

        {subjects.length > 0 ? (
          <div className={styles.toolbar}>
            <div className={styles.toolbarFilters}>
              <FilterTabs
                label="Filter by grade"
                options={gradeOptions}
                value={grade === null ? "all" : String(grade)}
                onChange={(next) => setGrade(next === "all" ? null : Number(next))}
                variant="tags"
              />
            </div>
            <SearchField
              className="ml-auto w-56 shrink-0 sm:w-64"
              placeholder="Search code, learning area, or category…"
              value={q}
              onChange={setQ}
              aria-label="Search subjects"
            />
          </div>
        ) : null}

        <div className={`${styles.tableWrap} ${cascade.boardIn}`}>
          <Table className={`${cascade.table} w-full table-fixed`}>
            <TableHeader>
              <TableRow className="bg-muted/50 [&>th]:border-t-0">
                <TableHead className={`h-10 ${showOutcome ? "w-[32%]" : "w-[38%]"}`}>Subject</TableHead>
                <TableHead className={`h-10 ${showOutcome ? "w-[10%]" : "w-[12%]"}`}>Grade</TableHead>
                <TableHead className={`h-10 ${showOutcome ? "w-[18%]" : "w-[20%]"}`}>Category</TableHead>
                <TableHead className={`h-10 ${showOutcome ? "w-[9%]" : "w-[12%]"} text-right`}>Enrolled</TableHead>
                {showOutcome ? (
                  <>
                    <TableHead className="h-10 w-[9%] text-right">Passed</TableHead>
                    <TableHead className="h-10 w-[9%] text-right">Failed</TableHead>
                  </>
                ) : null}
                <TableHead className={`h-10 ${showOutcome ? "w-[9%]" : "w-[14%]"}`}>Outcome</TableHead>
                <TableHead className="h-10 w-[4%]" aria-hidden />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isError ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={showOutcome ? 8 : 6} className="h-40 whitespace-normal">
                    <div className="flex w-full justify-center">
                      <InsightCallout role="status" className="w-full max-w-xl text-left">
                        Could not load subjects. Try again in a moment.
                      </InsightCallout>
                    </div>
                    <div className="mt-2 flex justify-center">
                      <Button variant="ghost" size="sm" onClick={() => refetch()}>
                        Try again
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={showOutcome ? 8 : 6} className="h-40 whitespace-normal">
                    <div className="flex w-full flex-col items-center justify-center gap-2">
                      <InsightCallout role="status" className="w-full max-w-xl text-left">
                        {q.trim() ? (
                          <>
                            No subjects match &ldquo;{q.trim()}&rdquo;. Try another
                            code or learning area.
                          </>
                        ) : (
                          <>
                            No subjects are offered for the selected grade yet.
                            Pick another grade or clear the filter.
                          </>
                        )}
                      </InsightCallout>
                      {hasFilterChips ? (
                        <Button variant="outline" size="sm" onClick={clearFilters}>
                          Clear filters
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s, index) => (
                  <SubjectRow
                    key={s.id}
                    subject={s}
                    index={index}
                    onOpen={openRow}
                    showOutcome={showOutcome}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <SubjectLearnersOverlay
        key={openSubject?.id ?? "none"}
        desk={desk}
        subject={openSubject}
        onClose={() => setOpenSubject(null)}
      />
    </section>
  );
}
