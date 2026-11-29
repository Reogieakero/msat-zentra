import { Reveal } from "./Reveal";
import shell from "./LandingPage.module.css";
import styles from "./HowItWorks.module.css";

type Row = {
  key: string;
  value: string;
  tone?: "high" | "moderate" | "low";
  pct: number;
};

const steps: { title: string; body: string; meta: string; rows: Row[] }[] = [
  {
    title: "Capture",
    body: "Teachers log grades and attendance; advisers file anecdotal records. Every entry lands timestamped and attributed the moment it is made — no batch export, no waiting for the term to end.",
    meta: "Classroom signal",
    rows: [
      { key: "Period 1 · Math", value: "87 / 100", pct: 0.87 },
      { key: "Period 3 · Science", value: "72 / 100", pct: 0.72 },
      { key: "AM attendance", value: "32 / 33", pct: 0.97 },
      { key: "Anecdotal", value: "1 filed", pct: 0.34 },
    ],
  },
  {
    title: "Detect",
    body: "The risk engine scores academic, attendance, and anecdotal signals across each term and raises Low / Moderate / High flags before drift becomes failure.",
    meta: "Early warning",
    rows: [
      { key: "Academic", value: "High", tone: "high", pct: 0.86 },
      { key: "Attendance", value: "Moderate", tone: "moderate", pct: 0.58 },
      { key: "Behavior", value: "Low", tone: "low", pct: 0.24 },
      { key: "Signal latency", value: "< 1 s", pct: 0.94 },
    ],
  },
  {
    title: "Act",
    body: "Referrals route to guidance, the nurse, or ADM. Interventions are approved and followed to a recorded outcome — nothing stays open without an owner.",
    meta: "Right role, right case",
    rows: [
      { key: "→ Guidance", value: "2 open", pct: 0.5 },
      { key: "→ Nurse", value: "1 open", pct: 0.32 },
      { key: "→ ADM", value: "1 open", pct: 0.32 },
      { key: "Closed", value: "4", tone: "low", pct: 0.78 },
    ],
  },
];

export function HowItWorks() {
  return (
    <section id="how" className={shell.section}>
      <div className={shell.sectionInner}>
        <Reveal as="header" className={styles.head}>
          <p className={shell.eyebrow}>
            <span className={shell.eyebrowDot} aria-hidden="true" />
            The process
          </p>
          <h2 className={shell.heading}>
            From classroom signal to <span className={shell.headingAccent}>early action</span>
          </h2>
          <p className={shell.lead}>
            Three steps turn daily records into intervention — captured where learning
            happens, detected before it drifts, acted on by the right role.
          </p>
        </Reveal>

        <ol className={styles.steps}>
          {steps.map((step, index) => (
            <Reveal
              as="li"
              key={step.title}
              className={styles.step}
              style={{ ["--reveal-delay" as string]: `${100 + index * 90}ms` }}
            >
              <div className={styles.text}>
                <div className={styles.stepTop}>
                  <span className={styles.number}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className={styles.meta}>{step.meta}</span>
                </div>
                <h3 className={styles.title}>{step.title}</h3>
                <p className={styles.body}>{step.body}</p>
              </div>

              <div className={styles.panel} aria-hidden="true">
                <div className={styles.panelHead}>
                  <span className={styles.panelDot} />
                  <span className={styles.panelLabel}>
                    zentra / {step.title.toLowerCase()}
                  </span>
                </div>
                <dl className={styles.rows}>
                  {step.rows.map((row, rowIndex) => (
                    <div
                      key={row.key}
                      className={styles.row}
                      style={{ ["--row-delay" as string]: `${rowIndex * 90}ms` }}
                    >
                      <div className={styles.rowTop}>
                        <dt className={styles.key}>{row.key}</dt>
                        <dd
                          className={`${styles.value} ${
                            row.tone ? styles[row.tone] : ""
                          }`}
                        >
                          {row.value}
                        </dd>
                      </div>
                      <span className={styles.meter}>
                        <span
                          className={`${styles.meterFill} ${
                            row.tone ? styles[`${row.tone}Fill`] : ""
                          }`}
                          style={{ ["--pct" as string]: row.pct }}
                        />
                      </span>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
