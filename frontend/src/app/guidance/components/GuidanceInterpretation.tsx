"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { ReportInterpretation } from "@/components/report-interpretation/report-interpretation";
import { guidanceLiveQueryOptions, liveQueryOptions } from "@/lib/api/live";
import { useTerm } from "@/lib/term/TermContext";
import { fetchAllGuidanceInterventions } from "@/services/guidance/interventions.service";
import { fetchGuidanceOverview } from "@/services/guidance/overview.service";
import { fetchAllGuidanceReferrals } from "@/services/guidance/referrals.service";
import { fetchGuidanceRiskLevels } from "@/services/guidance/risk.service";
import type { GuidanceInterventionsData } from "@/services/guidance/interventions.types";
import type { GuidanceOverviewData } from "@/services/guidance/overview.types";
import type {
  GuidanceReferralItem,
  GuidanceRiskLevel,
} from "@/services/guidance/guidance.types";
import {
  buildGuidanceAdmInsights,
  buildGuidanceAdmReferrals,
} from "@/services/guidance/adm.reports";
import { buildGuidanceArticle } from "./guidance-article";

const INTERVENTIONS_BOARD_KEY = ["guidance-interventions", "queue"] as const;

/**
 * Generate-interpretation block for the guidance shells. It reads the same
 * cached queries the reports and overview pages use (referrals, overview,
 * detection board, risk levels), so the button combines both desks without
 * firing duplicate requests.
 */
export function GuidanceInterpretation() {
  const { activeTerm, termReady } = useTerm();
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;

  const referralsQuery = useQuery<GuidanceReferralItem[]>({
    ...liveQueryOptions,
    queryKey: ["guidance-adm", "report", termKey],
    queryFn: () => fetchAllGuidanceReferrals(),
    placeholderData: keepPreviousData,
    enabled: termReady,
  });

  const overviewQuery = useQuery<GuidanceOverviewData>({
    ...liveQueryOptions,
    queryKey: ["guidance-overview", "preview", termKey],
    queryFn: ({ signal }) => fetchGuidanceOverview(signal),
    placeholderData: keepPreviousData,
    enabled: termReady,
  });

  const boardQuery = useQuery<GuidanceInterventionsData>({
    ...guidanceLiveQueryOptions,
    queryKey: [...INTERVENTIONS_BOARD_KEY, termKey],
    queryFn: ({ signal }) => fetchAllGuidanceInterventions({ signal }),
    enabled: termReady,
  });

  const report = React.useMemo(
    () =>
      Array.isArray(referralsQuery.data)
        ? buildGuidanceAdmReferrals(referralsQuery.data)
        : null,
    [referralsQuery.data],
  );

  const studentIds = React.useMemo(
    () =>
      [
        ...new Set(
          (report?.desk ?? [])
            .map((row) => row.studentId)
            .filter((id): id is string => id !== null),
        ),
      ].sort(),
    [report],
  );

  const riskQuery = useQuery<Record<string, GuidanceRiskLevel>>({
    ...liveQueryOptions,
    queryKey: ["guidance-risk-levels", studentIds, termKey],
    queryFn: () => fetchGuidanceRiskLevels(studentIds),
    placeholderData: keepPreviousData,
    enabled: termReady && studentIds.length > 0,
  });

  const insights = React.useMemo(
    () =>
      report
        ? buildGuidanceAdmInsights(report.desk, riskQuery.data ?? {})
        : null,
    [report, riskQuery.data],
  );

  const overview = overviewQuery.data ?? null;
  const board = boardQuery.data ?? null;

  const pending =
    termReady &&
    ((overviewQuery.isPending && !overview) ||
      (referralsQuery.isPending && !report));

  return (
    <ReportInterpretation
      termKey={termKey}
      pending={pending}
      pendingMessage="Reading the referral desk and overview board so the interpretation covers both…"
      title="Caseload interpretation"
      hint="Turn this term's referrals and risk board into a short, easy-to-read article."
      sourceNote="Generated from the guidance referrals report and overview board for this term. Figures reflect the moment the interpretation was generated."
      buildArticle={() =>
        buildGuidanceArticle({ report, insights, overview, board })
      }
    />
  );
}
