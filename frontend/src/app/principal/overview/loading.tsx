"use client";

import { GraduationCap, School, ShieldCheck, ShieldHalf } from "lucide-react";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { Pill } from "@/components/ui/pill";
import { ShimmerGroup, ShimmerSkeleton } from "@/components/ui/shimmer-skeleton";
import { StatDeck, type StatDeckItem } from "@/components/ui/stat-deck";
import { RiskBarsSkeleton, RiskDonutSkeleton } from "./components/overview-skeletons";
import overviewStyles from "./components/overview.module.css";
import riskStyles from "./components/OverviewRisk.module.css";

/**
 * Eight throwaway figures so the deck keeps the overview's 4×2 tile geometry
 * while it loads — `StatDeck` only reads their count when `loading` is set.
 */
const DECK_PLACEHOLDERS: StatDeckItem[] = [
  "enrollment",
  "sections",
  "teachers",
  "anecdotals",
  "risk",
  "adm",
  "attendance",
  "honor",
].map((key) => ({ key, icon: School, label: "", unit: "", value: 0, hint: "" }));

function BoardFooterSkeleton() {
  return (
    <div className={riskStyles.skelFooter} aria-hidden>
      <ShimmerSkeleton className={riskStyles.skelFooterLink} />
    </div>
  );
}

/**
 * Route-level skeleton for the overview: the same stack the live page renders —
 * the school-health deck strip and the three risk boards — so nothing shifts
 * when the data lands.
 */
export default function PrincipalOverviewLoading() {
  return (
    <section
      className={overviewStyles.page}
      aria-label="Loading overview"
      aria-busy="true"
    >
      <div className={overviewStyles.layout}>
        <div className={overviewStyles.stack}>
          <ShimmerGroup>
            <StatDeck
              title="School at a glance"
              icon={School}
              ariaLabel="School health"
              items={DECK_PLACEHOLDERS}
              loading
            />
          </ShimmerGroup>

          <div className={riskStyles.riskGrid}>
            <KanbanBoard
              title="Risk at a glance"
              icon={
                <span className={riskStyles.accent} aria-hidden>
                  <ShieldCheck size={14} />
                </span>
              }
              description="Learners flagged by the live risk engine across adviser-shared sections this term."
              footer={<BoardFooterSkeleton />}
              actions={
                <Pill tone="green" label="Data source">
                  Adviser-shared
                </Pill>
              }
            >
              <RiskBarsSkeleton />
            </KanbanBoard>

            <KanbanBoard
              title="Students by risk level"
              icon={
                <span className={riskStyles.accent} aria-hidden>
                  <ShieldHalf size={14} />
                </span>
              }
              description="Live split of adviser-shared learners by risk level."
              footer={<BoardFooterSkeleton />}
              actions={
                <Pill tone="green" label="Data source">
                  Adviser-shared
                </Pill>
              }
            >
              <RiskDonutSkeleton />
            </KanbanBoard>

            <KanbanBoard
              title="At-risk students by grade"
              icon={
                <span className={riskStyles.accent} aria-hidden>
                  <GraduationCap size={14} />
                </span>
              }
              description="Where adviser-shared flagged learners sit across grade levels this term."
              footer={<BoardFooterSkeleton />}
              actions={
                <Pill tone="green" label="Data source">
                  Adviser-shared
                </Pill>
              }
            >
              <RiskBarsSkeleton bars={6} />
            </KanbanBoard>
          </div>
        </div>
      </div>
    </section>
  );
}
