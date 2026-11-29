"use client";

import * as React from "react";
import { Inbox, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionsKanban } from "./components/sections-kanban";
import { AssignSkeleton } from "./components/AssignSkeleton";
import { useTerm } from "@/lib/term/TermContext";
import { useAssignSectionsData } from "./hooks/useAssignSections";
import { usePrincipalAssignRealtime } from "@/lib/realtime/principalAssignChannel";
import { PrincipalEmptyCard } from "../../components/PrincipalEmptyCard";
import page from "./assign.module.css";

/** Read-only advisory overview: the principal sees every section's adviser
 *  state, but sections and timetables are owned by the administrator. */
export default function PrincipalAssignPage() {
  const { activeSchoolYear, isLoading: yearsLoading, termReady } = useTerm();
  const schoolYearId = activeSchoolYear?.id ?? "";
  const schoolYearName = activeSchoolYear?.name ?? "";

  const { sectionsQuery } = useAssignSectionsData(schoolYearId);

  usePrincipalAssignRealtime(!!schoolYearId && sectionsQuery.isSuccess, schoolYearId, schoolYearName);

  const sections = React.useMemo(() => sectionsQuery.data ?? [], [sectionsQuery.data]);

  const hasNoScope = termReady && !yearsLoading && !schoolYearId;
  const isLoading = !termReady || yearsLoading || (!!schoolYearId && sectionsQuery.isPending);
  const isError = !!schoolYearId && sectionsQuery.isError;

  const retry = () => {
    void sectionsQuery.refetch();
  };

  return (
    <section className={page.page} aria-busy={isLoading}>
      {isLoading ? (
        <AssignSkeleton />
      ) : hasNoScope ? (
        <PrincipalEmptyCard
          icon={Inbox}
          title="No active school year"
          hint="No active school year. Ask the registrar to mark a school year as active."
          centered
        />
      ) : isError ? (
        <div className={page.emptyState} role="alert">
          <TriangleAlert className={page.emptyIcon} aria-hidden />
          <p className={page.emptyTitle}>Unable to load assignments</p>
          <p className={page.emptyText}>
            Sections for {schoolYearName || "the active school year"} could not be loaded.
          </p>
          <Button onClick={retry}>Retry</Button>
        </div>
      ) : (
        <SectionsKanban sections={sections} />
      )}
    </section>
  );
}
