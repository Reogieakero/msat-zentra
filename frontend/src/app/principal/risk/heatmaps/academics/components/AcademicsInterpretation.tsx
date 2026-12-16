"use client";

import { useTerm } from "@/lib/term/TermContext";
import { ReportInterpretation } from "@/components/report-interpretation/report-interpretation";
import { buildPrincipalAcademicsArticle } from "@/app/principal/components/principal-articles";
import type { AttentionItem, BackendAcademicSummary } from "./types";

interface AcademicsInterpretationProps {
  summary: BackendAcademicSummary;
  below: number;
  gradedTotal: number;
  ungraded: number;
  riskySections: number;
  sharedTotal: number;
  attention: AttentionItem[];
}

/** Generate-interpretation block for the principal academic heatmap. The page
 *  already computes every figure, so this only snapshots the article. */
export function AcademicsInterpretation(props: AcademicsInterpretationProps) {
  const { activeTerm } = useTerm();
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;

  return (
    <ReportInterpretation
      termKey={termKey}
      title="Academic interpretation"
      hint="Turn this term's section averages and subjects that need attention into a short, easy-to-read article."
      sourceNote="Generated from the principal academic heatmap for this term. Figures reflect the moment the interpretation was generated."
      buildArticle={() => buildPrincipalAcademicsArticle(props)}
    />
  );
}
