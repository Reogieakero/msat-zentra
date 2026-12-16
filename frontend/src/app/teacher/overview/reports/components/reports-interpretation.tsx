"use client";

import type {
  TeacherOverviewCritical,
  TeacherOverviewInsights,
} from "@/services/teacher/overview.types";
import type { TeacherReportsPayload } from "@/services/teacher/reports.types";
import { ReportInterpretation } from "@/components/report-interpretation/report-interpretation";
import { buildTeacherReportArticle } from "./reports-article";

interface ReportsInterpretationProps {
  report: TeacherReportsPayload;
  overview: TeacherOverviewCritical | null | undefined;
  insights: TeacherOverviewInsights | null | undefined;
  /** A term switch must never show the previous term's article. */
  termKey: string;
  overviewPending: boolean;
}

/** Teacher desk wrapper around the shared interpretation block. */
export function ReportsInterpretation({
  report,
  overview,
  insights,
  termKey,
  overviewPending,
}: ReportsInterpretationProps) {
  return (
    <ReportInterpretation
      termKey={termKey}
      pending={overviewPending}
      pendingMessage="Reading your overview data so the interpretation can include both desks…"
      title="Report interpretation"
      hint="Turn this term's report and your overview board into a short, easy-to-read article."
      sourceNote="Generated from the Teacher reports desk and your overview board for this term. Figures reflect the moment the interpretation was generated."
      buildArticle={() => buildTeacherReportArticle({ report, overview, insights })}
    />
  );
}
