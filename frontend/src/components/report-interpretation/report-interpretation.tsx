"use client";

import * as React from "react";
import { Download, Eye, EyeOff, Loader2, RefreshCw, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { downloadArticlePdf } from "./article-pdf";
import type { NarrativeArticle, NarrativePiece } from "./narrative";
import styles from "./report-interpretation.module.css";

function Pieces({ pieces }: { pieces: NarrativePiece[] }) {
  return (
    <>
      {pieces.map((piece, index) =>
        typeof piece === "string" ? (
          <React.Fragment key={index}>{piece}</React.Fragment>
        ) : (
          <strong
            key={index}
            className={styles.figure}
            data-tone={piece.tone ?? "plain"}
          >
            {piece.value}
          </strong>
        ),
      )}
    </>
  );
}

export interface ReportInterpretationProps {
  /** Builds the article snapshot when the user presses Generate. */
  buildArticle: () => NarrativeArticle;
  /** A term switch must never show the previous term's article. */
  termKey: string;
  /** Show "reading data…" and keep Generate disabled until the page is ready. */
  pending?: boolean;
  pendingMessage?: string;
  title?: string;
  hint?: string;
  /** Printed in the article footer and the PDF footer. */
  sourceNote: string;
  generateLabel?: string;
  regenerateLabel?: string;
}

/**
 * Shared "generate a readable interpretation" desk block: generate / regenerate,
 * hide, and export a paginated text PDF. The page owns the data; this only owns
 * the snapshot state, so live refetches cannot rewrite an article mid-read.
 */
export function ReportInterpretation({
  buildArticle,
  termKey,
  pending = false,
  pendingMessage = "Reading the page data…",
  title = "Report interpretation",
  hint = "Turn this page's figures into a short, easy-to-read article.",
  sourceNote,
  generateLabel = "Generate interpretation",
  regenerateLabel = "Regenerate interpretation",
}: ReportInterpretationProps) {
  const [state, setState] = React.useState<{ termKey: string; article: NarrativeArticle } | null>(
    null,
  );
  const [hidden, setHidden] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [focusTick, setFocusTick] = React.useState(0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const titleId = React.useId();

  const article = state && state.termKey === termKey ? state.article : null;
  const visible = article !== null && !hidden;

  React.useEffect(() => {
    if (focusTick === 0 || !visible) return;
    headingRef.current?.focus();
  }, [focusTick, visible]);

  const generate = React.useCallback(() => {
    setState({ termKey, article: buildArticle() });
    setHidden(false);
    setFocusTick((tick) => tick + 1);
  }, [buildArticle, termKey]);

  const exportPdf = React.useCallback(async () => {
    if (!article || exporting) return;
    setExporting(true);
    try {
      await downloadArticlePdf(article, sourceNote);
      toast.success({
        title: "PDF saved",
        description: "The interpretation was downloaded as a PDF.",
      });
    } catch {
      toast.error({
        title: "Could not export the PDF",
        description: "Try generating the interpretation again, then export.",
      });
    } finally {
      setExporting(false);
    }
  }, [article, exporting, sourceNote]);

  return (
    <div className={styles.desk}>
      <div className={styles.bar}>
        <div className={styles.barText}>
          <h2 className={styles.barTitle}>{title}</h2>
          <p className={styles.barHint}>{hint}</p>
        </div>
        <div className={styles.actions}>
          <Button
            size="sm"
            onClick={generate}
            disabled={pending}
            aria-describedby={pending ? `${titleId}-pending` : undefined}
          >
            {article ? (
              <RefreshCw size={14} aria-hidden />
            ) : (
              <Sparkles size={14} aria-hidden />
            )}
            {article ? regenerateLabel : generateLabel}
          </Button>
          {article ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void exportPdf()}
                disabled={exporting}
                aria-busy={exporting || undefined}
              >
                {exporting ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden />
                ) : (
                  <Download size={14} aria-hidden />
                )}
                {exporting ? "Preparing PDF…" : "Export PDF"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setHidden((value) => !value)}
                aria-expanded={visible}
              >
                {hidden ? (
                  <Eye size={14} aria-hidden />
                ) : (
                  <EyeOff size={14} aria-hidden />
                )}
                {hidden ? "Show article" : "Hide article"}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {pending ? (
        <p id={`${titleId}-pending`} className={styles.pending} role="status">
          {pendingMessage}
        </p>
      ) : null}

      {visible && article ? (
        <article className={styles.article} aria-labelledby={titleId}>
          <header className={styles.articleHeader}>
            <p className={styles.kicker}>Report interpretation</p>
            <h2
              id={titleId}
              ref={headingRef}
              tabIndex={-1}
              className={styles.articleTitle}
            >
              {article.title}
            </h2>
            <p className={styles.deck}>{article.deck}</p>
            <div className={styles.meta}>
              <span>{article.byline}</span>
              {article.meta.map((item) => (
                <React.Fragment key={item}>
                  <span className={styles.metaDot} aria-hidden>
                    ·
                  </span>
                  <span>{item}</span>
                </React.Fragment>
              ))}
            </div>
            <p className={styles.snapshot}>
              Snapshot generated {article.generatedAt}
            </p>
          </header>

          <p className={styles.lede}>
            <Pieces pieces={article.lede.pieces} />
          </p>

          {article.sections.map((section) => (
            <section
              key={section.id}
              className={styles.section}
              aria-labelledby={`${titleId}-${section.id}`}
            >
              <h3
                id={`${titleId}-${section.id}`}
                className={styles.sectionHeading}
              >
                {section.heading}
              </h3>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph.id} className={styles.paragraph}>
                  <Pieces pieces={paragraph.pieces} />
                </p>
              ))}
            </section>
          ))}

          <section
            className={styles.section}
            aria-labelledby={`${titleId}-takeaways`}
          >
            <h3 id={`${titleId}-takeaways`} className={styles.sectionHeading}>
              What to watch next
            </h3>
            <ol className={styles.takeaways}>
              {article.takeaways.map((takeaway, index) => (
                <li key={takeaway.id} className={styles.takeaway}>
                  <span className={styles.takeawayIndex} aria-hidden>
                    {index + 1}
                  </span>
                  <p className={styles.takeawayText}>
                    <Pieces pieces={takeaway.pieces} />
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <footer className={styles.footer}>{sourceNote}</footer>
        </article>
      ) : null}
    </div>
  );
}
