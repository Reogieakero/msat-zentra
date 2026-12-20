"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { CaseHistoryDialog } from "../components/CaseHistoryDialog";
import { useCoordinatorReferrals } from "./components/use-coordinator-referrals";
import { CoordinatorReferralsSkeleton } from "./components/coordinator-referrals-skeleton";
import { CoordinatorReferralsBoard } from "./components/coordinator-referrals-board";
import { CoordinatorReferralsDeskHead } from "./components/coordinator-referrals-desk";
import { CoordinatorReferralsPager } from "./components/coordinator-referrals-pager";
import {
  CoordinatorReferralsAdvanceDialog,
  CoordinatorReferralsForwardDialog,
} from "./components/coordinator-referrals-confirm-dialogs";
import { CoordinatorReferralsCreateDialog } from "./components/coordinator-referrals-create-dialog";
import { CoordinatorReferralsBookDialog } from "./components/coordinator-referrals-book-dialog";
import { CoordinatorReferralsOutcomeDialog } from "./components/coordinator-referrals-outcome-dialog";
import { fetchCoordinatorCaseDetail } from "@/services/coordinator/cases.service";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import type {
  AdmCaseRow,
  CoordinatorCaseDetail,
} from "@/services/coordinator/coordinator.types";
import styles from "./components/coordinator-referrals.module.css";

/**
 * Deep-linked cases (the Files desk's "View file", notifications) can sit on a
 * page the desk has not loaded — build the drawer's row from the case detail.
 */
function rowFromDetail(d: CoordinatorCaseDetail): AdmCaseRow {
  const attended =
    [...(d.meetings ?? [])].find((m) => m.attended) ??
    (d.meetings ?? [])[0] ??
    null;
  return {
    id: d.id,
    lrn: d.lrn,
    student: d.student,
    grade: d.grade,
    stage: d.stage,
    eligibilityStatus: d.eligibilityStatus,
    preparedBy: d.preparedBy,
    datePrepared: d.datePrepared,
    approvedBy: d.approvedBy,
    approvalDate: d.approvalDate,
    approvedAt: d.approvedAt ?? null,
    forms: d.forms,
    meeting: attended
      ? {
          id: attended.id,
          datetime: attended.meetingDatetime,
          venue: attended.venue,
          attended: attended.attended,
          parentConfirmedAt: attended.parentConfirmedAt,
        }
      : null,
  };
}

function CoordinatorReferralsPageInner() {
  const r = useCoordinatorReferrals();
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlight = searchParams.get("highlight");
  const { rows } = r;
  const highlightRow = React.useMemo(
    () => (highlight ? (rows.find((row) => row.id === highlight) ?? null) : null),
    [highlight, rows],
  );
  // A deep link can name a case on a page the desk has not loaded, so look the
  // case up right away — in parallel with the list, and with the same query key
  // the drawer uses, so opening it costs nothing extra.
  const highlightQuery = useQuery({
    queryKey: ["coordinator-case", highlight],
    queryFn: ({ signal }) =>
      fetchCoordinatorCaseDetail(highlight as string, signal),
    enabled: !!highlight,
    staleTime: 30_000,
  });

  const deepLinkRow =
    highlightRow ??
    (highlightQuery.data ? rowFromDetail(highlightQuery.data) : null);
  // Closing the drawer marks the id handled and drops it from the URL, so the
  // clerk can keep browsing without it popping back open.
  const [dismissed, setDismissed] = React.useState<string | null>(null);
  const openDetailId =
    highlight && deepLinkRow && dismissed !== highlight ? highlight : null;

  const clearHighlight = () => {
    setDismissed(highlight);
    if (!highlight) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("highlight");
    const query = params.toString();
    router.replace(`/coordinator/referrals${query ? `?${query}` : ""}`, {
      scroll: false,
    });
  };

  // No cases at all for this desk/school year (not a filtered "no match"):
  // hide the search + endorsement tabs — there is nothing to filter — and show
  // the shared page empty callout instead of a board-level empty card.
  const isDeskEmpty =
    !r.isInitialLoading &&
    !r.referralsError &&
    !highlight &&
    !r.hasActiveFilters &&
    r.total === 0;

  return (
    <section
      className={styles.page}
      aria-label="Referrals"
      aria-busy={r.isInitialLoading || undefined}
    >
      {isDeskEmpty ? null : (
        <CoordinatorReferralsDeskHead
          query={r.query}
          onQueryChange={r.setQuery}
          loading={r.isSyncing}
        />
      )}
      {isDeskEmpty ? null : (
        <div className={styles.filterBar}>
          <FilterTabs
            label="Filter ADM cases by endorsement status"
            variant="tags"
            options={[
              {
                value: "all",
                label: "All cases",
                count: r.totalReferred,
                tone: "neutral",
              },
              {
                value: "certification",
                label: "To endorse",
                count: r.stageCounts.certification ?? 0,
                tone: "amber",
              },
              {
                value: "principal_approval",
                label: "With Principal",
                count: r.stageCounts.principal_approval ?? 0,
                tone: "blue",
              },
            ]}
            value={r.stageTab}
            onChange={r.setStageTab}
          />
        </div>
      )}
      {isDeskEmpty ? (
        <PageEmptyCallout>
          No ADM cases yet for this school year. Cases endorsed by guidance or
          the clinic will appear here for you to prepare.
        </PageEmptyCallout>
      ) : (
        <div className={styles.body}>
          <div className={styles.mainCol}>
            <CoordinatorReferralsBoard
              rows={r.rows}
              isInitialLoading={r.isInitialLoading}
              isPageLoading={r.isPageLoading}
              isSyncing={r.isSyncing}
              isError={r.referralsError}
              isRefetching={r.referralsRefetching}
              total={r.total}
              query={r.query}
              hasActiveFilters={r.hasActiveFilters}
              bookPendingId={r.bookPendingId}
              now={r.now}
              onRetry={r.refetchReferrals}
              onHistory={r.setHistoryTarget}
              onBook={r.bookForRow}
              openDetailId={openDetailId}
              openDetailRow={deepLinkRow}
              onOpenDetailClose={clearHighlight}
            />

            {!r.isInitialLoading && !r.referralsError && r.total > 0 ? (
              <CoordinatorReferralsPager
                total={r.total}
                start={r.start}
                end={r.end}
                page={r.safePage}
                totalPages={r.totalPages}
                onPageChange={(next) => r.setPage(next)}
              />
            ) : null}
          </div>
        </div>
      )}

      <CaseHistoryDialog
        target={r.historyTarget}
        onClose={() => r.setHistoryTarget(null)}
      />
      <CoordinatorReferralsAdvanceDialog
        target={r.advanceTarget}
        pending={r.advancePending}
        onClose={() => r.setAdvanceTarget(null)}
        onConfirm={r.confirmAdvance}
      />

      <CoordinatorReferralsForwardDialog
        target={r.forwardTarget}
        onClose={() => r.setForwardTarget(null)}
        onConfirm={r.confirmForward}
      />

      <CoordinatorReferralsCreateDialog
        target={r.createTarget}
        scopeLabel={r.scopeLabel}
        onClose={() => r.setCreateTarget(null)}
        onConfirm={r.confirmCreate}
      />

      <CoordinatorReferralsBookDialog
        open={r.bookOpen}
        selected={r.bookTarget ?? r.selected}
        rescheduleMeeting={r.rescheduleMeeting}
        venuePreset={r.bookVenuePreset}
        pending={r.bookPending}
        serverError={r.bookError}
        onClose={r.closeBook}
        onSubmit={(fields) => r.confirmBook(fields)}
      />

      <CoordinatorReferralsOutcomeDialog
        target={r.outcomeTarget}
        attended={r.outcomeAttended}
        onAttendedChange={r.setOutcomeAttended}
        minutes={r.outcomeMinutes}
        onMinutesChange={r.setOutcomeMinutes}
        logbook={r.outcomeLogbook}
        onLogbookChange={r.setOutcomeLogbook}
        inviteeIds={r.outcomeInviteeIds}
        onInviteeIdsChange={r.setOutcomeInviteeIds}
        onClose={r.closeOutcome}
        onConfirm={r.confirmOutcome}
        pending={r.outcomePending}
      />
    </section>
  );
}

export default function CoordinatorReferralsPage() {
  return (
    <React.Suspense
      fallback={
        <section className={styles.page} aria-label="Referrals">
          <CoordinatorReferralsSkeleton rows={15} />
        </section>
      }
    >
      <CoordinatorReferralsPageInner />
    </React.Suspense>
  );
}
