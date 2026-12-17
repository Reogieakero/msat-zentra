"use client";

import * as React from "react";
import { TeacherSearchField, searchEmptyMessage } from "@/app/teacher/components/TeacherSearchField";
import { TeacherGateCard } from "@/app/teacher/components/TeacherGateCard";
import { InsightCallout } from "@/components/ui/insight-callout";
import { FilterTabs, type FilterTabOption } from "@/components/ui/filter-tabs";
import { useTerm } from "@/lib/term/TermContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { Pagination } from "@/components/shared/pagination";
import { useLockGrades, type LockGradesView, type LockGradesAdviseeRow } from "@/services/teacher/lockGrades.service";
import { LockGradesAdviseeTable } from "./components/advisee-card";
import styles from "./components/lock-grades.module.css";

const ADVISEES_PAGE_SIZE = 15;

/** Centered empty/insight note — same callout shape used across teacher desks. */
function EmptyCallout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-full justify-center py-10">
      <InsightCallout role="status" className="w-full max-w-md text-left">
        {children}
      </InsightCallout>
    </div>
  );
}

/** Gate card — same shape as the My Classes action card, deep-linking there. */
function GateCard({
  title,
  description,
  status,
  facts,
  actionLabel,
}: {
  title: string;
  description: string;
  status: string;
  facts?: string[];
  actionLabel?: string;
}) {
  const { activeTerm } = useTerm();
  const termLabel = activeTerm
    ? `${activeTerm.schoolYearName} · Term ${activeTerm.termNumber}`
    : "this term";

  return (
    <TeacherGateCard
      title={title}
      subtitle="Lock grades follows your linked teacher row"
      status={status}
      description={description}
      termLabel={termLabel}
      facts={facts}
      actionLabel={actionLabel}
    />
  );
}

/** Loading state shaped like the loaded data list — search at the right, then
 *  the same column anatomy — so the swap causes no shift. */
function TableSkeleton() {
  return (
    <ShimmerGroup>
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading lock grades">
        <div className="flex items-center justify-end">
          <Skeleton className="h-8 w-60 max-w-full" />
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-card dark:bg-transparent">
          <div className="flex items-center gap-4 border-b border-border px-4 py-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="ml-auto h-3 w-12" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-12" />
          </div>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex items-center gap-4 border-b border-border/60 px-4 py-3 last:border-b-0"
            >
              <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-40 max-w-full" />
                <Skeleton className="h-3 w-24 max-w-full" />
              </div>
              <Skeleton className="ml-auto h-3 w-16" />
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
      </div>
    </ShimmerGroup>
  );
}

const MODE_OPTIONS: ReadonlyArray<FilterTabOption<LockGradesView>> = [
  { value: "classes", label: "Subjects", tone: "blue" },
  { value: "advisees", label: "Advisees", tone: "amber" },
];

/**
 * Learner lock-status table shared by both modes: search over learner, LRN,
 * section and subject, then page the same 15-row data list as the advisory
 * list desk. Clicking a row's Grades action opens the per-subject drawer.
 */
function LearnerLockTable({
  rows,
  search,
}: {
  rows: LockGradesAdviseeRow[];
  search: string;
}) {
  const [pageState, setPageState] = React.useState({ search: "", page: 1 });
  const page = pageState.search === search ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ search, page: next });

  const needle = search.trim().toLowerCase();
  const filtered = React.useMemo(
    () =>
      needle
        ? rows.filter((row) =>
            `${row.name} ${row.lrn} ${row.section} ${row.subjects
              .map((s) => s.subject)
              .join(" ")}`
              .toLowerCase()
              .includes(needle),
          )
        : rows,
    [rows, needle],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / ADVISEES_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice(
    (safePage - 1) * ADVISEES_PAGE_SIZE,
    safePage * ADVISEES_PAGE_SIZE,
  );

  return (
    <div className="flex flex-col gap-3">
      {filtered.length === 0 ? (
        <EmptyCallout>
          {needle ? (
            searchEmptyMessage(
              search,
              "learners",
              "Clear the search to see every learner in your classes.",
            )
          ) : (
            <>
              <strong>No learners yet.</strong> Learners appear here once they are
              enlisted in your sections.
            </>
          )}
        </EmptyCallout>
      ) : (
        <>
          <LockGradesAdviseeTable rows={pageRows} />
          <Pagination
            currentPage={safePage}
            totalItems={filtered.length}
            pageSize={ADVISEES_PAGE_SIZE}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

function ClassesMode({ search }: { search: string }) {
  const query = useLockGrades("classes");

  if (query.isPending && !query.data) {
    return <TableSkeleton />;
  }

  if (query.isError || !query.data) {
    return <p className={styles.error}>Could not load your classes. Check your connection and try again.</p>;
  }

  const data = query.data;
  if (!data.isSubjectTeacher) {
    return (
      <GateCard
        title="Link your teacher code"
        status="Not linked yet"
        description="Lock statuses appear only for a linked teacher. Link the code printed beside your name on My Classes and this board fills with your classes."
        facts={[
          "The code sits beside your name in the administrator's teacher list.",
          "Linking attaches your subject × section load to this login.",
          "Locking still happens in the gradebook — this desk only reads status.",
        ]}
      />
    );
  }

  if (!data.gates.linked) {
    return (
      <GateCard
        title="Link your teacher code"
        status="Not linked yet"
        description="Your classes appear here only after you link the teacher code printed beside your name. The link button opens the form on My Classes."
        facts={[
          "One code per teacher row, valid for the whole school year.",
          "Lock statuses are read-only on this desk.",
        ]}
      />
    );
  }

  if (!data.gates.termGrant) {
    return (
      <GateCard
        title="Open this term"
        status="Term not entered"
        description="Your classes appear here only after you enter this term's code on My Classes. Nothing needs relinking — just open the term."
        facts={[
          "The entry carries to every term of this school year.",
          "The term picker in the top bar decides which grid you see.",
        ]}
        actionLabel="Enter term"
      />
    );
  }

  if (data.classes.length === 0) {
    return (
      <GateCard
        title="No classes assigned yet"
        status="No classes"
        description="Your linked load is empty for this term — classes appear once the administrator publishes the section grid with your teacher row on it."
        facts={[
          "Your load follows the linked teacher row, not a manual pick.",
          "Ask the administrator if your subjects are missing from the grid.",
        ]}
        actionLabel="Open classes"
      />
    );
  }

  return <LearnerLockTable rows={data.learners ?? []} search={search} />;
}

function AdviseesMode({ search }: { search: string }) {
  const query = useLockGrades("advisees");
  const [sectionId, setSectionId] = React.useState<string>("all");

  if (query.isPending && !query.data) return <TableSkeleton />;

  if (query.isError || !query.data) {
    return (
      <EmptyCallout>
        <strong>No advisory section assigned.</strong> Advisee lock statuses are
        scoped to your advisory section. Claim your advisory in Settings, then
        come back.
      </EmptyCallout>
    );
  }

  const data = query.data;
  if (!data.isAdviser || data.advisorySections.length === 0) {
    return (
      <EmptyCallout>
        <strong>No advisory section assigned.</strong> Claim your advisory in
        Settings to see your advisees&apos; subject lock statuses here.
      </EmptyCallout>
    );
  }

  const sectionRows =
    sectionId === "all"
      ? data.advisees
      : data.advisees.filter((row) => row.sectionId === sectionId);

  return (
    <div className="flex flex-col gap-3">
      {data.advisorySections.length > 1 ? (
        <div className={styles.toolbar}>
          <Select
            value={sectionId}
            onValueChange={(value) => setSectionId(value)}
          >
            <SelectTrigger className="h-8 w-48 text-xs" aria-label="Advisory section">
              <SelectValue placeholder="All sections" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sections</SelectItem>
              {data.advisorySections.map((section) => (
                <SelectItem key={section.id} value={section.id}>
                  {section.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <LearnerLockTable rows={sectionRows} search={search} />
    </div>
  );
}

export default function TeacherLockGradesPage() {
  const classesQuery = useLockGrades("classes");
  const [mode, setMode] = React.useState<LockGradesView>("classes");
  const [search, setSearch] = React.useState("");

  // An adviser-only teacher opens straight on the read-only advisee board.
  const data = classesQuery.data;
  const canTeach = data?.isSubjectTeacher ?? false;
  const canAdvise = data?.isAdviser ?? false;
  const effectiveMode: LockGradesView =
    canTeach || !canAdvise ? mode : "advisees";
  const adviseesQuery = useLockGrades(
    "advisees",
    effectiveMode === "advisees",
  );

  const classesTableReady = Boolean(
    data &&
      data.isSubjectTeacher &&
      data.gates.linked &&
      data.gates.termGrant &&
      data.classes.length > 0,
  );
  const adviseesData = adviseesQuery.data;
  const adviseesTableReady = Boolean(
    adviseesData &&
      adviseesData.isAdviser &&
      adviseesData.advisorySections.length > 0,
  );
  const showSearch =
    effectiveMode === "classes" ? classesTableReady : adviseesTableReady;
  const showTabs = canTeach && canAdvise;

  return (
    <section className={styles.page} aria-label="Lock grades">
      {showTabs || showSearch ? (
        <div className={styles.topbar}>
          {showTabs ? (
            <FilterTabs
              label="Lock grades view"
              variant="tags"
              options={MODE_OPTIONS}
              value={effectiveMode}
              onChange={setMode}
            />
          ) : null}
          {showSearch ? (
            <TeacherSearchField
              className="ml-auto w-60 max-w-full"
              value={search}
              onChange={setSearch}
              placeholder="Search learner, LRN or subject…"
              aria-label="Search learner, LRN or subject"
            />
          ) : null}
        </div>
      ) : null}

      {effectiveMode === "classes" ? (
        <ClassesMode search={search} />
      ) : (
        <AdviseesMode search={search} />
      )}
    </section>
  );
}
