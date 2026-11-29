"use client";

import Link from "next/link";
import { ArrowUpRight, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { InsightCallout } from "@/components/ui/insight-callout";
import { KanbanBoard } from "@/components/ui/kanban-board";
import {
  ChartContainer,
  type ChartConfig,
} from "@/components/ui/chart";
import { CoordinatorEmptyState } from "../../components/CoordinatorEmptyCard";
import { AMBER_RAMP } from "./coordinator-overview-helpers";
import styles from "./coordinator-overview-stage-chart.module.css";

interface EndorsementPoint {
  date: string;
  label: string;
  count: number;
}

function buildInterpretation(data: EndorsementPoint[], total: number): string {
  if (total === 0) {
    return "No ADM cases were endorsed to you in the last 30 days.";
  }
  const busiest = [...data].sort((a, b) => b.count - a.count)[0];
  return `${total} case${total === 1 ? "" : "s"} endorsed to you in the last 30 days${
    busiest && busiest.count > 0 ? `, the busiest day being ${busiest.label} (${busiest.count})` : ""
  }.`;
}

/**
 * Tooltip shared with the teacher/adviser and guidance overview charts — same
 * popover surface, muted date label, coloured dot and amber figure.
 */
function ChartTooltipCard({
  active,
  payload,
  label,
}: {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<{
    name?: string | number;
    value?: number | string;
    color?: string;
    dataKey?: string | number;
    payload?: { fill?: string };
  }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const items = payload.filter(
    (item) => item.value !== undefined && item.value !== null,
  );
  if (items.length === 0) return null;

  return (
    <div className={styles.chartTooltip} role="tooltip">
      {label !== undefined && label !== null && label !== "" ? (
        <p className={styles.chartTooltipLabel}>{label}</p>
      ) : null}
      <ul className={styles.chartTooltipList}>
        {items.map((item, index) => {
          const fill =
            (item.payload as { fill?: string } | undefined)?.fill ??
            item.color ??
            "var(--muted-foreground)";
          return (
            <li
              key={`${String(item.dataKey ?? item.name)}-${index}`}
              className={styles.chartTooltipRow}
            >
              <span
                className={styles.chartTooltipDot}
                style={{ background: fill }}
                aria-hidden="true"
              />
              <span className={styles.chartTooltipName}>{item.name}</span>
              <span className={styles.chartTooltipValue}>{item.value}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Pipeline area chart — ADM endorsements per day over the last 30 days,
 * closed by the shared "what it means" callout. Same board shell and amber
 * accent as the guidance / nurse charts.
 */
export function CoordinatorOverviewStageChart({
  endorsementTrend,
}: {
  endorsementTrend: EndorsementPoint[];
}) {
  const data = endorsementTrend;
  const total = data.reduce((n, d) => n + d.count, 0);
  const accent = AMBER_RAMP[0];
  const chartConfig: ChartConfig = {
    count: { label: "Endorsements", color: accent },
  };

  return (
    <KanbanBoard
      title="Endorsements · last 30 days"
      icon={
        <span className={styles.titleIcon} aria-hidden>
          <TrendingUp size={14} />
        </span>
      }
      description="ADM cases the clinic or guidance endorsed to you, day by day."
      count={total === 0 ? undefined : `${total} endorsed`}
      actions={
        <Button
          asChild
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 px-2 text-xs"
        >
          <Link href="/coordinator/referrals">
            Open queue
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </Button>
      }
      ariaLabel="ADM endorsements over the last 30 days"
    >
      {total === 0 ? (
        <CoordinatorEmptyState
          icon={TrendingUp}
          title="No endorsements in the last 30 days"
          hint="Cases endorsed to you will appear here, day by day."
        />
      ) : (
        <>
          <div className={styles.chartRow}>
            <ChartContainer
              config={chartConfig}
              className={styles.areaChart}
              style={{ aspectRatio: "auto", height: "13rem" }}
            >
              <AreaChart
                data={data}
                margin={{ top: 8, right: 12, bottom: 0, left: -16 }}
                accessibilityLayer
              >
                <defs>
                  <linearGradient id="coordinator-pipeline-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accent} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={accent} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeOpacity={0.4} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval={4}
                  minTickGap={16}
                  tick={{ fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  content={<ChartTooltipCard />}
                  cursor={{ stroke: "var(--border)" }}
                  wrapperStyle={{ zIndex: 50 }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="Endorsements"
                  stroke={accent}
                  strokeWidth={2}
                  fill="url(#coordinator-pipeline-fill)"
                  activeDot={{ r: 4 }}
                />
              </AreaChart>
            </ChartContainer>
          </div>

          <div className={styles.footerSlot}>
            <InsightCallout className={styles.interpretation} role="status">
              <span className={styles.interpretationLabel}>What it means · </span>
              {buildInterpretation(data, total)}
            </InsightCallout>
          </div>
        </>
      )}
    </KanbanBoard>
  );
}
