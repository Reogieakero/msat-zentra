"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";
import { useTerm } from "@/lib/term/TermContext";
import { ReportInterpretation } from "@/components/report-interpretation/report-interpretation";
import {
  buildPrincipalAttendanceArticle,
  type AttendanceSectionStat,
  type AttendanceTrendPoint,
} from "@/app/principal/components/principal-articles";

const SHARED_PARAMS = { sharedOnly: true } as const;

interface SectionStatsResponse {
  sections: AttendanceSectionStat[];
  trend: AttendanceTrendPoint[];
  schoolDays: number;
  totalEnrolled: number;
}

/** Generate-interpretation block for the principal attendance heatmap. Reads
 *  the same cached section-stats / attention queries the deck and trends use. */
export function AttendanceInterpretation() {
  const { activeTerm } = useTerm();
  const termKey = `${activeTerm?.schoolYearId ?? ""}:${activeTerm?.termId ?? ""}`;

  const statsQuery = useQuery({
    queryKey: ["attendance-section-averages", "shared"],
    queryFn: async () => {
      const res = await apiClient.get<SectionStatsResponse>(
        "/api/attendance/section-stats",
        { params: SHARED_PARAMS },
      );
      return res.data;
    },
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const attentionQuery = useQuery({
    queryKey: ["attendance-needs-attention", "shared"],
    queryFn: async () => {
      const res = await apiClient.get<{ students: unknown[] }>(
        "/api/attendance/at-risk-students",
        { params: SHARED_PARAMS },
      );
      return res.data;
    },
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const stats = statsQuery.data;
  const atRiskStudents = attentionQuery.data?.students.length ?? 0;

  return (
    <ReportInterpretation
      termKey={termKey}
      pending={statsQuery.isPending && !stats}
      pendingMessage="Reading the attendance figures so the interpretation can cover every section…"
      title="Attendance interpretation"
      hint="Turn this term's section rates and daily trend into a short, easy-to-read article."
      sourceNote="Generated from the principal attendance heatmap for this term. Figures reflect the moment the interpretation was generated."
      buildArticle={() =>
        buildPrincipalAttendanceArticle({
          sections: stats?.sections ?? [],
          trend: stats?.trend ?? [],
          schoolDays: stats?.schoolDays ?? 0,
          totalEnrolled: stats?.totalEnrolled ?? 0,
          atRiskStudents,
        })
      }
    />
  );
}
