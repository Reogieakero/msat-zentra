import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, FileText, ShieldCheck } from "lucide-react";
import styles from "./legal-page.module.css";

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

export interface LegalPageProps {
  kind: "privacy" | "terms";
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
}

/* Shared reading surface for the public /privacy and /terms pages. Both
   documents use the same light + amber material as the sign-in screens so the
   legal pages belong to Zentra rather than looking like a bolted-on site. */
export function LegalPage({ kind, title, intro, updated, sections }: LegalPageProps) {
  const other =
    kind === "privacy"
      ? { href: "/terms", label: "Terms of Use" }
      : { href: "/privacy", label: "Privacy Policy" };

  return (
    <main className={styles.page}>
      <div className={styles.stage}>
        <header className={styles.topbar}>
          <Link href="/login" className={styles.back}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to sign in
          </Link>
          <span className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              Zentra
            </span>
            Mati School of Arts and Trades
          </span>
        </header>

        <div className={styles.layout}>
          <aside className={styles.toc} aria-label="On this page">
            <p className={styles.tocTitle}>On this page</p>
            <ol className={styles.tocList}>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className={styles.tocLink}>
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </aside>

          <article className={styles.doc}>
            <div className={styles.docHead}>
              <span className={styles.docIcon} aria-hidden="true">
                {kind === "privacy" ? <ShieldCheck size={18} /> : <FileText size={18} />}
              </span>
              <div>
                <p className={styles.eyebrow}>
                  {kind === "privacy" ? "Privacy" : "Terms"}
                </p>
                <h1 className={styles.title}>{title}</h1>
              </div>
            </div>

            <p className={styles.intro}>{intro}</p>
            <p className={styles.updated}>Last updated {updated}</p>

            <div className={styles.sections}>
              {sections.map((section) => (
                <section key={section.id} id={section.id} className={styles.section}>
                  <h2 className={styles.sectionTitle}>{section.title}</h2>
                  <div className={styles.sectionBody}>{section.body}</div>
                </section>
              ))}
            </div>

            <footer className={styles.docFoot}>
              <p>
                Questions about this document can be raised with the school ICT office or the
                Office of the Principal. You can also read the{" "}
                <Link href={other.href} className={styles.inlineLink}>
                  {other.label} <ArrowUpRight size={12} aria-hidden="true" />
                </Link>
                .
              </p>
            </footer>
          </article>
        </div>
      </div>
    </main>
  );
}
