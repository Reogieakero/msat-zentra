import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { DataStage } from "./DataStage";
import styles from "./Hero.module.css";

const GLANCE = [
  { label: "Workspaces", value: "10" },
  { label: "Terms / year", value: "3" },
  { label: "Grade levels", value: "7–12" },
];

export function Hero() {
  return (
    <section id="overview" className={styles.hero}>
      <div className={styles.aurora} aria-hidden="true">
        <span className={styles.glowA} />
        <span className={styles.glowB} />
      </div>

      <div className={styles.frame}>
        <div className={styles.copy}>
          <p className={styles.kicker}>
            <span className={styles.kickerDot} aria-hidden="true" />
            Zentra · Mati School of Arts and Trades
          </p>

          <h1 className={styles.title}>
            <span className={styles.lineMask}>
              <span className={styles.line} style={{ ["--line-delay" as string]: "110ms" }}>
                Every learner,
              </span>
            </span>
            <span className={styles.lineMask}>
              <span
                className={`${styles.line} ${styles.titleAccent}`}
                style={{ ["--line-delay" as string]: "240ms" }}
              >
                in focus.
              </span>
            </span>
          </h1>

          <p className={styles.sub}>
            Grades, attendance, learner records and support work in one place — read in
            motion, answered early, before a term slips away.
          </p>

          <div className={styles.actions}>
            <Link href="/login" className={styles.primary}>
              Open workspace
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
            <Link href="#modules" className={styles.secondary}>
              See what&apos;s inside
              <ArrowDown size={15} aria-hidden="true" />
            </Link>
          </div>

          <dl className={styles.glance}>
            {GLANCE.map((stat) => (
              <div key={stat.label} className={styles.glanceItem}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <DataStage />
      </div>
    </section>
  );
}
