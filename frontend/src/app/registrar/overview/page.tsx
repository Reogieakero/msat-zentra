"use client";

import { useQuery } from "@tanstack/react-query";
import { Sf10AttachFeed } from "@/components/registry/overview/Sf10AttachFeed";
import { FinalGradeApprovals } from "@/components/registry/overview/FinalGradeApprovals";
import { RegistryAttentionDeck } from "@/components/registry/overview/RegistryAttentionDeck";
import { RegistryGradePanel } from "@/components/registry/overview/RegistryGradePanel";
import { RegistryRequestsPanel } from "@/components/registry/overview/RegistryRequestsPanel";
import { RegistryRecordsLedger } from "@/components/registry/overview/RegistryRecordsLedger";
import { RegistryOverviewSkeleton } from "@/components/registry/overview/RegistryOverviewSkeleton";
import { registryOverviewQuery } from "@/components/registry/overview/registryOverviewQuery";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import styles from "./components/overview.module.css";

// Same widgets as /record-keeper/overview — every one is desk-scoped, so this
// page reads the G11–12 band while the record keeper page reads G7–10. Layout:
// attention deck, then the two band-wide analytics cards side by side, the
// latest-SF10 feed full width, and records health beside the finals queue.
export default function RegistrarOverviewPage() {
  // Same key every widget reads, so this only observes the shared cache.
  const { data, isPending } = useQuery(registryOverviewQuery("registrar"));

  // First load: one shimmer skeleton of the whole board, never a stack of
  // per-widget pulses.
  if (isPending && !data) {
    return (
      <section className={styles.page}>
        <RegistryOverviewSkeleton desk="registrar" layout="rows" />
      </section>
    );
  }

  // The daily request series is pre-seeded with a zero row per day for the
  // chart axis, so emptiness must look at activity, not row count.
  const hasRequestActivity =
    data?.sf10RequestsDaily.some(
      (row) => row.pending + row.approved + row.reported + row.denied > 0,
    ) ?? false;

  const isEmpty =
    !!data &&
    data.pendingAdviserAccess === 0 &&
    data.lockedFinalsAwaiting === 0 &&
    data.latestAttachments.length === 0 &&
    data.missingSf10.length === 0 &&
    data.finals.total === 0 &&
    data.sf10.total === 0 &&
    data.sections === 0 &&
    data.subjects === 0 &&
    data.rosterByGrade.reduce((sum, row) => sum + row.count, 0) === 0 &&
    !hasRequestActivity;

  if (isEmpty) {
    return (
      <section className={styles.page}>
        <PageEmptyCallout>
          No records for this grade band yet. Approvals, SF10 activity, and
          grade distribution will appear here once data is filed.
        </PageEmptyCallout>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <div className={styles.stack}>
        <RegistryAttentionDeck desk="registrar" />

        {/* Analytics first — the two band-wide cards side by side. */}
        <div className={styles.analyticsRow}>
          <RegistryGradePanel desk="registrar" />
          <RegistryRequestsPanel desk="registrar" />
        </div>

        {/* Then the latest filings, full width. */}
        <Sf10AttachFeed desk="registrar" variant="kanban" />

        {/* Bottom: lifecycle coverage beside the finals queue. */}
        <div className={styles.bottomRow}>
          <RegistryRecordsLedger desk="registrar" columns={2} />
          <FinalGradeApprovals desk="registrar" variant="kanban" />
        </div>
      </div>
    </section>
  );
}
