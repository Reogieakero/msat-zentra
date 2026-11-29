"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { useTerm } from "@/lib/term/TermContext";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import type { DayConfig } from "@/components/schedule/schedule-time";
import { ScheduleSkeleton } from "./components/schedule-skeleton";
import { ScheduleWorkspace, type PrincipalScheduleSection } from "./components/schedule-workspace";
import { findSectionByRef, sectionRef } from "./components/section-path";
import page from "./components/schedule.module.css";

interface SectionsPayload {
  sections: PrincipalScheduleSection[];
  config: DayConfig;
}

/**
 * Principal timetable desk — the administrator's timetable workspace, opened
 * read-only: the section list and the weekly grid live on this one route
 * (`?section=<name-grade>` carries the open grid).
 */
export default function PrincipalSchedulePage() {
  const { termReady } = useTerm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sectionParam = searchParams.get("section") ?? "";

  const sectionsQuery = useQuery<SectionsPayload>({
    queryKey: ["principal-schedule-sections"],
    queryFn: async () => {
      const { data } = await apiClient.get<SectionsPayload>("/api/academics/schedule/sections");
      return data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    enabled: termReady,
  });

  const sections = React.useMemo(
    () => sectionsQuery.data?.sections ?? [],
    [sectionsQuery.data],
  );
  const config = sectionsQuery.data?.config ?? null;

  const section = React.useMemo(
    () => (sectionParam ? findSectionByRef(sections, sectionParam) : null),
    [sections, sectionParam],
  );

  const openSection = React.useCallback(
    (id: string) => {
      const picked = sections.find((s) => s.id === id);
      if (!picked) return;
      router.replace(
        `/principal/academics/schedule?section=${encodeURIComponent(sectionRef(picked))}`,
        { scroll: false },
      );
    },
    [sections, router],
  );

  const backToList = React.useCallback(() => {
    router.replace("/principal/academics/schedule", { scroll: false });
  }, [router]);

  const loading = sectionsQuery.isPending || !termReady;
  const isEmpty = !sectionsQuery.isPending && !sectionsQuery.isError && sections.length === 0;

  return (
    <section className={page.page} aria-busy={loading || undefined}>
      {sectionsQuery.isPending || !termReady ? (
        <ScheduleSkeleton hasSection={Boolean(sectionParam)} />
      ) : sectionsQuery.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load sections.
        </p>
      ) : isEmpty ? (
        <PageEmptyCallout>
          No sections yet for this school year. Sections for grades 7–12 will appear here once
          created.
        </PageEmptyCallout>
      ) : (
        <ScheduleWorkspace
          sections={sections}
          config={config}
          section={section}
          onOpen={openSection}
          onBackToList={backToList}
        />
      )}
    </section>
  );
}
