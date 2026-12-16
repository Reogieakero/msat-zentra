"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { useTeacherReports } from "@/services/teacher/reports.service";
import {
  useTeacherOverview,
  useTeacherOverviewInsights,
} from "@/services/teacher/overview.service";
import { useTerm } from "@/lib/term/TermContext";
import { ReportsLoadStrip } from "./components/reports-load-strip";
import { ReportsKpiStrip } from "./components/reports-kpi-strip";
import { ReportsClassTable } from "./components/reports-class-table";
import { ReportsDistribution } from "./components/reports-distribution";
import { ReportsActivity } from "./components/reports-activity";
import { ReportsInterpretation } from "./components/reports-interpretation";
import { ReportsSkeleton } from "./components/reports-skeleton";
import styles from "./components/reports.module.css";

export default function TeacherReportsPage() {
  const report = useTeacherReports();
  // The interpretation article reads both desks, so pull the overview figures
  // (shared query keys keep this free when the teacher already opened it).
  const overview = useTeacherOverview();
  const insights = useTeacherOverviewInsights(14);
  const { activeTerm } = useTerm();
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;

  // Shimmer skeleton for the first paint and for a scope switch (a term change
  // starts a brand-new query with no data yet). Background live refetches keep
  // the current report on screen instead of flashing the placeholder.
  if (!report.data && (report.isPending || report.isFetching)) {
    return <ReportsSkeleton />;
  }

  if (report.isError && !report.data) {
    return (
      <section className={styles.page} aria-label="Reports">
        <div className={styles.card}>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <p role="alert" className="font-medium">
              Could not load your term report.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => report.refetch()}
              disabled={report.isFetching}
            >
              {report.isFetching ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                  <span aria-live="polite">Retrying</span>
                </>
              ) : (
                "Try again"
              )}
            </Button>
          </div>
        </div>
      </section>
    );
  }

  const data = report.data;
  if (!data) {
    return <ReportsSkeleton />;
  }

  return (
    <section className={styles.page} aria-label="Teacher term report">
      {data.classes.length === 0 ? (
        <PageEmptyCallout>
          <strong>No classes in this term.</strong> Your report appears once
          sections and subjects are assigned to you for the selected term.
        </PageEmptyCallout>
      ) : (
        <>
          <ReportsLoadStrip teacher={data.teacher} classes={data.classes} />
          <ReportsKpiStrip summary={data.summary} />

          <ReportsInterpretation
            report={data}
            overview={overview.data ?? null}
            insights={insights.data ?? null}
            termKey={termKey}
            overviewPending={overview.isPending && !overview.data}
          />

          <div className={styles.panels}>
            <ReportsDistribution distribution={data.distribution} />
            <ReportsActivity activity={data.activity} summary={data.summary} />
          </div>

          <ReportsClassTable rows={data.classes} />
        </>
      )}
    </section>
  );
}
