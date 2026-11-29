"use client";

import { Reveal } from "./Reveal";
import { useCountUp } from "./useCountUp";
import shell from "./LandingPage.module.css";
import styles from "./Stats.module.css";

const stats = [
  {
    prefix: "7–",
    to: 12,
    label: "Grade levels",
    hint: "Junior and senior high",
    bars: [0.4, 0.55, 0.5, 0.66, 0.74, 0.92],
  },
  {
    prefix: "",
    to: 3,
    label: "Terms per school year",
    hint: "Trimester by DepEd order",
    bars: [0.5, 0.72, 0.62, 0.8, 0.7, 0.86],
  },
  {
    prefix: "",
    to: 10,
    label: "Role-based workspaces",
    hint: "One per school role",
    bars: [0.35, 0.5, 0.62, 0.58, 0.78, 0.9],
  },
  {
    prefix: "",
    to: 1,
    label: "Shared system of record",
    hint: "Every desk, same truth",
    bars: [0.3, 0.45, 0.6, 0.72, 0.84, 0.96],
  },
];

function StatValue({ prefix, to }: { prefix: string; to: number }) {
  const value = useCountUp(to, { duration: 1400 });
  return (
    <span className={styles.value}>
      {prefix}
      {Math.round(value)}
    </span>
  );
}

export function Stats() {
  return (
    <section className={shell.section}>
      <div className={shell.sectionInner}>
        <Reveal as="ul" className={styles.list}>
          {stats.map((stat, index) => (
            <li
              key={stat.label}
              className={styles.item}
              style={{ ["--reveal-delay" as string]: `${index * 70}ms` }}
            >
              <StatValue prefix={stat.prefix} to={stat.to} />
              <span className={styles.label}>{stat.label}</span>
              <span className={styles.hint}>{stat.hint}</span>
              <span className={styles.spark} aria-hidden="true">
                {stat.bars.map((height, barIndex) => (
                  <span
                    key={barIndex}
                    className={styles.sparkBar}
                    style={{
                      ["--h" as string]: height,
                      ["--bar-delay" as string]: `${280 + index * 70 + barIndex * 55}ms`,
                    }}
                  />
                ))}
              </span>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
