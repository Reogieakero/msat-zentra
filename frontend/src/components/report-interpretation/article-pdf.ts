import type { jsPDF } from "jspdf";
import type { NarrativeArticle, NarrativePiece, NarrativeTone } from "./narrative";

type RGB = [number, number, number];

interface Token {
  text: string;
  space: boolean;
  tone?: NarrativeTone;
  figure: boolean;
}

const BODY: RGB = [31, 41, 55];
const MUTED: RGB = [100, 116, 139];
const AMBER: RGB = [180, 83, 9];
const TONE_COLORS: Record<NarrativeTone, RGB> = {
  plain: AMBER,
  good: [21, 128, 61],
  warn: [180, 83, 9],
  bad: [185, 28, 28],
};

function tokenize(pieces: NarrativePiece[]): Token[] {
  const tokens: Token[] = [];
  for (const piece of pieces) {
    const text = typeof piece === "string" ? piece : piece.value;
    const figure = typeof piece !== "string";
    const tone = typeof piece === "string" ? undefined : piece.tone;
    for (const part of text.match(/\s+|\S+/g) ?? []) {
      tokens.push({ text: part, space: /^\s+$/.test(part), tone, figure });
    }
  }
  return tokens;
}

function safeFileName(article: NarrativeArticle): string {
  const slug = article.title
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  const stamp = new Date().toISOString().slice(0, 10);
  return `${slug || "report-interpretation"}-${stamp}.pdf`;
}

/**
 * Renders a generated interpretation as a real text PDF (A4, paginated).
 * Text stays selectable and figures keep their amber / green / red emphasis —
 * this is not a screenshot of the on-screen article.
 */
export async function downloadArticlePdf(
  article: NarrativeArticle,
  sourceNote: string,
): Promise<void> {
  const { jsPDF: JsPdf } = await import("jspdf");
  const doc: jsPDF = new JsPdf({
    unit: "mm",
    format: "a4",
    orientation: "portrait",
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 16;
  const contentW = pageW - M * 2;
  const bottom = pageH - 18;
  const bodySize = 10.5;
  const bodyLine = 5;

  // `y` is the baseline of the next line to draw.
  let y = M + 5;

  const ensureLine = () => {
    if (y > bottom) {
      doc.addPage();
      y = M + 5;
    }
  };

  const splitLines = (text: string, size: number, width = contentW): string[] => {
    doc.setFontSize(size);
    return doc.splitTextToSize(text, width) as string[];
  };

  const drawRich = (
    pieces: NarrativePiece[],
    opts: { size?: number; lineHeight?: number; gap?: number; indent?: number } = {},
  ) => {
    const size = opts.size ?? bodySize;
    const lineHeight = opts.lineHeight ?? bodyLine;
    const indent = opts.indent ?? 0;
    const right = M + contentW;
    ensureLine();
    let x = M + indent;
    let used = false;
    let pendingSpace = false;

    for (const token of tokenize(pieces)) {
      if (token.space) {
        if (used) pendingSpace = true;
        continue;
      }
      doc.setFont("helvetica", token.figure ? "bold" : "normal");
      doc.setFontSize(size);
      const wordW = doc.getTextWidth(token.text);
      const spaceW = pendingSpace ? doc.getTextWidth(" ") : 0;

      if (used && x + spaceW + wordW > right) {
        y += lineHeight;
        ensureLine();
        x = M + indent;
        used = false;
        pendingSpace = false;
      }

      if (pendingSpace && used) x += spaceW;
      const color = token.figure ? TONE_COLORS[token.tone ?? "plain"] : BODY;
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(token.text, x, y);
      x += wordW;
      used = true;
      pendingSpace = false;
    }

    y += lineHeight + (opts.gap ?? 0);
  };

  const drawHeading = (heading: string) => {
    y += 7;
    ensureLine();
    doc.setFillColor(TONE_COLORS.plain[0], TONE_COLORS.plain[1], TONE_COLORS.plain[2]);
    doc.rect(M, y - 3.6, 1.2, 4.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    doc.text(heading, M + 4, y);
    y += 6.5;
  };

  const drawMeta = (text: string, size: number, color: RGB, gap: number) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    for (const line of splitLines(text, size)) {
      ensureLine();
      doc.text(line, M, y);
      y += 4.6;
    }
    y += gap;
  };

  /* ------------------------------------------------------------ masthead */
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(TONE_COLORS.plain[0], TONE_COLORS.plain[1], TONE_COLORS.plain[2]);
  doc.text("REPORT INTERPRETATION", M, y);
  y += 7;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(BODY[0], BODY[1], BODY[2]);
  for (const line of splitLines(article.title, 17)) {
    ensureLine();
    doc.text(line, M, y);
    y += 7;
  }
  y += 1;

  drawMeta(article.deck, 10, MUTED, 2.5);
  drawMeta(
    [article.byline, ...article.meta].filter(Boolean).join("  ·  "),
    8.5,
    MUTED,
    1,
  );
  drawMeta(`Snapshot generated ${article.generatedAt}`, 8, MUTED, 3);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(M, y, pageW - M, y);
  y += 6;

  /* ---------------------------------------------------------------- lede */
  drawRich(article.lede.pieces, { size: 11, lineHeight: 5.2, gap: 2 });

  /* ------------------------------------------------------------ sections */
  for (const section of article.sections) {
    drawHeading(section.heading);
    section.paragraphs.forEach((paragraph, index) => {
      drawRich(paragraph.pieces, {
        gap: index === section.paragraphs.length - 1 ? 1 : 2,
      });
    });
  }

  /* ------------------------------------------------------------ takeaways */
  drawHeading("What to watch next");
  article.takeaways.forEach((takeaway, index) => {
    ensureLine();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(bodySize);
    doc.setTextColor(TONE_COLORS.plain[0], TONE_COLORS.plain[1], TONE_COLORS.plain[2]);
    doc.text(`${index + 1}.`, M, y);
    drawRich(takeaway.pieces, { indent: 6, gap: 1.5 });
  });

  /* --------------------------------------------------------------- footer */
  y += 4;
  ensureLine();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  for (const line of splitLines(sourceNote, 8)) {
    ensureLine();
    doc.text(line, M, y);
    y += 4;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text("Report interpretation", M, pageH - 8);
    doc.text(`Page ${page} of ${pages}`, pageW - M, pageH - 8, {
      align: "right",
    });
  }

  doc.save(safeFileName(article));
}
