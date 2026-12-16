"use client";

import { useQuery } from "@tanstack/react-query";
import { useTerm } from "@/lib/term/TermContext";
import { fetchAdmDashboard } from "@/services/principal/adm.service";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { ReportInterpretation } from "@/components/report-interpretation/report-interpretation";
import { buildPrincipalAdmArticle } from "../components/principal-articles";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { AdmPageSkeleton } from "./components/AdmPageSkeleton";
import { AdmStats } from "./components/AdmStats";
import { AdmReports } from "./components/AdmReports";
import { AdmInsights } from "./components/AdmInsights";
import { AdmRisk } from "./components/AdmRisk";
import layoutStyles from "./components/admAttentionRail.module.css";
import styles from "../../guidance/adm/components/guidance-adm.module.css";

export default function PrincipalAdmPage() {
  const { activeTerm, termReady } = useTerm();
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;
  const { data, isPending } = useQuery({
    queryKey: ["adm-dashboard"],
    queryFn: ({ signal }) => fetchAdmDashboard(signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    enabled: termReady,
  });

  if (!termReady || isPending) {
    return <AdmPageSkeleton />;
  }

  const total = (data?.stageBreakdown ?? []).reduce((sum, s) => sum + s.count, 0);

  return (
    <section className={styles.page} aria-label="ADM report">
      {!data || total === 0 ? (
        <PageEmptyCallout>
          No ADM cases school-wide yet. ADM trends, stage mix, and risk signals
          will appear here once cases are filed.
        </PageEmptyCallout>
      ) : (
        <ShimmerGroup>
          <div className={layoutStyles.stack}>
            <AdmStats />
            {data ? (
              <ReportInterpretation
                termKey={termKey}
                pending={!data}
                pendingMessage="Reading the ADM dashboard so the interpretation can cover the pipeline…"
                title="ADM interpretation"
                hint="Turn this term's ADM pipeline and case figures into a short, easy-to-read article."
                sourceNote="Generated from the principal ADM dashboard for this term. Figures reflect the moment the interpretation was generated."
                buildArticle={() => buildPrincipalAdmArticle(data)}
              />
            ) : null}
            <AdmReports />
            <AdmInsights dashboard={data} />
            <AdmRisk />
          </div>
        </ShimmerGroup>
      )}
    </section>
  );
}
