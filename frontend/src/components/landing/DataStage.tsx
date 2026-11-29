"use client";

import * as React from "react";
import { Activity, GraduationCap, Sparkles } from "lucide-react";
import { useCountUp } from "./useCountUp";
import styles from "./DataStage.module.css";

const TREND = [
  { x: 10, y: 74 },
  { x: 52, y: 66 },
  { x: 94, y: 70 },
  { x: 136, y: 54 },
  { x: 178, y: 60 },
  { x: 220, y: 42 },
  { x: 262, y: 30 },
];

const LINE = TREND.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ");
const AREA = `${LINE} L262 92 L10 92 Z`;

const FLAGS = [
  { label: "Academic", tone: "high", value: "High", pct: 0.82, delay: "0.15s" },
  { label: "Attendance", tone: "moderate", value: "Moderate", pct: 0.64, delay: "0.28s" },
  { label: "Anecdotal", tone: "low", value: "Low", pct: 0.28, delay: "0.41s" },
];

type Tone = (typeof FLAGS)[number]["tone"];

function Metric({
  icon: Icon,
  label,
  to,
  decimals = 0,
  suffix,
  delta,
  delay,
}: {
  icon: typeof Activity;
  label: string;
  to: number;
  decimals?: number;
  suffix?: string;
  delta: string;
  delay: number;
}) {
  const value = useCountUp(to, { delay });
  return (
    <div className={styles.metric}>
      <span className={styles.metricLabel}>
        <Icon size={12} aria-hidden="true" />
        {label}
      </span>
      <span className={styles.metricValue}>
        {value.toFixed(decimals)}
        {suffix}
      </span>
      <span className={styles.metricDelta}>{delta}</span>
    </div>
  );
}

export function DataStage() {
  return (
    <div className={styles.stage}>
      <div className={styles.card}>
        <header className={styles.head}>
          <span className={styles.live}>
            <span className={styles.liveDot} aria-hidden="true" />
            Live
          </span>
          <span className={styles.headTitle}>Grade 9 · Section Rizal</span>
          <span className={styles.chip}>Term 2</span>
        </header>

        <div className={styles.metrics}>
          <Metric
            icon={Activity}
            label="Attendance"
            to={94.2}
            decimals={1}
            suffix="%"
            delta="+2.4 pts this term"
            delay={260}
          />
          <Metric
            icon={GraduationCap}
            label="Class average"
            to={87.4}
            decimals={1}
            delta="+1.8 since Term 1"
            delay={380}
          />
          <Metric
            icon={Sparkles}
            label="Flagged"
            to={3}
            delta="of 33 learners"
            delay={500}
          />
        </div>

        <figure className={styles.chart}>
          <figcaption className={styles.chartHead}>
            <span className={styles.chartTitle}>Average trend</span>
            <span className={styles.chartLegend}>
              <span className={styles.legendLine} aria-hidden="true" />
              last 7 weeks
            </span>
          </figcaption>
          <svg
            className={styles.chartSvg}
            viewBox="0 0 272 96"
            role="img"
            aria-label="Class average climbing over the last seven weeks"
          >
            <defs>
              <linearGradient id="zentra-trend" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g className={styles.chartGrid} aria-hidden="true">
              <line x1="8" y1="24" x2="264" y2="24" />
              <line x1="8" y1="52" x2="264" y2="52" />
              <line x1="8" y1="80" x2="264" y2="80" />
            </g>
            <path className={styles.chartArea} d={AREA} />
            <path className={styles.chartLine} d={LINE} pathLength={1} />
            {TREND.map((point, index) => (
              <circle
                key={`${point.x}-${point.y}`}
                className={styles.chartDot}
                cx={point.x}
                cy={point.y}
                r={index === TREND.length - 1 ? 3.4 : 2.2}
                style={{ ["--dot-delay" as string]: `${0.55 + index * 0.13}s` }}
              />
            ))}
          </svg>
        </figure>

        <div className={styles.flags}>
          <p className={styles.flagsTitle}>Risk signals</p>
          {FLAGS.map((flag) => (
            <div key={flag.label} className={styles.flagRow}>
              <span className={styles.flagName}>
                <span
                  className={`${styles.toneDot} ${styles[flag.tone as Tone]}`}
                  aria-hidden="true"
                />
                {flag.label}
              </span>
              <span className={styles.meter} aria-hidden="true">
                <span
                  className={`${styles.meterFill} ${styles[flag.tone as Tone]}`}
                  style={{
                    ["--pct" as string]: flag.pct,
                    ["--meter-delay" as string]: flag.delay,
                  }}
                />
              </span>
              <span className={`${styles.flagValue} ${styles[flag.tone as Tone]}`}>
                {flag.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
