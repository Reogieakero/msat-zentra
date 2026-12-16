/**
 * Builds docs/manual/zentra-user-manual.pdf from docs/manual/content.mjs and the
 * screenshots in docs/assets/manual/.
 *
 * Usage (from frontend/):
 *   node scripts/build-user-manual.mjs
 */
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chapters, meta } from "../../docs/manual/content.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
const manualDir = path.join(repo, "docs", "manual");
const shots = path.join(repo, "docs", "assets", "manual");
const output = path.join(manualDir, "zentra-user-manual.pdf");

const escape = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function renderBlocks(blocks = []) {
  return blocks
    .map((block) => {
      if (block.type === "p") return `<p>${escape(block.text)}</p>`;
      if (block.type === "h3") return `<h3>${escape(block.text)}</h3>`;
      if (block.type === "ul") {
        return `<ul>${block.items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`;
      }
      return "";
    })
    .join("\n");
}

function renderScreen(chapterNumber, screen) {
  // Capture stores screenshots as <desk>/<slug with dashes>.jpg, while content
  // paths may include nested slashes (e.g. "guidance/referrals/adm").
  const [desk, ...rest] = screen.image.split("/");
  const imagePath = path.join(shots, desk, `${rest.join("-")}.jpg`);
  const relative = pathToFileURL(imagePath).href;
  const figureNumber = screen.fig;

  return `
    <section class="screen">
      <h2><span class="num">${escape(figureNumber)}</span>${escape(screen.title)}</h2>
      <p class="objective">${escape(screen.objective)}</p>
      ${
        screen.bullets?.length
          ? `<p class="label">What you can do</p><ul>${screen.bullets
              .map((item) => `<li>${escape(item)}</li>`)
              .join("")}</ul>`
          : ""
      }
      <figure>
        <img src="${relative}" alt="${escape(screen.title)}" />
        <figcaption>${escape(screen.title)} screen of the Zentra web application.</figcaption>
      </figure>
    </section>`;
}

const contents = chapters
  .map(
    (chapter) =>
      `<li><span class="toc-num">${chapter.number}.</span> ${escape(chapter.title)}</li>`,
  )
  .join("");

const body = chapters
  .map(
    (chapter) => `
    <section class="chapter">
      <h1>${chapter.number}. ${escape(chapter.title)}</h1>
      ${chapter.intro ? `<p class="intro">${escape(chapter.intro)}</p>` : ""}
      ${renderBlocks(chapter.blocks)}
      ${(chapter.screens ?? []).map((screen) => renderScreen(chapter.number, screen)).join("\n")}
      ${renderBlocks(chapter.blocksAfter)}
    </section>`,
  )
  .join("\n");

const html = `<!doctype html><html lang="en">
<head>
<meta charset="utf-8" />
<title>${escape(meta.title)}</title>
<style>
  @page {
    size: A4;
    margin: 20mm 18mm 18mm 18mm;
  }

  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  body {
    font-family: "Times New Roman", Times, Georgia, serif;
    font-size: 11pt;
    line-height: 1.55;
    color: #111;
    margin: 0;
  }

  .cover {
    height: 247mm;
    display: flex;
    flex-direction: column;
    justify-content: center;
    text-align: center;
    break-after: page;
  }
  .cover .school { font-size: 12pt; letter-spacing: 0.12em; text-transform: uppercase; }
  .cover h1 { font-size: 30pt; margin: 14mm 0 4mm; line-height: 1.2; }
  .cover .subtitle { font-size: 13pt; font-style: italic; margin: 0 12mm 18mm; }
  .cover .system { font-size: 11.5pt; margin-bottom: 26mm; }
  .cover .meta { font-size: 11pt; line-height: 2; }

  .toc { break-after: page; }
  .toc h1 { font-size: 18pt; margin: 0 0 8mm; }
  .toc ol { list-style: none; padding: 0; margin: 0; }
  .toc li { font-size: 11.5pt; margin-bottom: 3.2mm; }
  .toc-num { display: inline-block; width: 9mm; }

  .chapter { break-before: page; }
  .chapter h1 {
    font-size: 17pt;
    margin: 0 0 5mm;
    padding-bottom: 2.5mm;
    border-bottom: 1px solid #333;
  }
  .chapter h3 { font-size: 11.5pt; margin: 7mm 0 2mm; }

  p { margin: 0 0 3.2mm; text-align: justify; }
  .intro { font-style: italic; margin-bottom: 6mm; }
  ul { margin: 0 0 3.5mm; padding-left: 6mm; }
  li { margin-bottom: 1.6mm; text-align: left; }

  .screen { break-inside: avoid-page; margin-bottom: 9mm; }
  .screen h2 {
    font-size: 13pt;
    margin: 7mm 0 2.5mm;
    break-after: avoid-page;
  }
  .screen h2 .num {
    display: inline-block;
    min-width: 14mm;
    color: #444;
  }
  .lead { font-weight: bold; }
  .label {
    font-size: 10pt;
    font-weight: bold;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    margin: 3mm 0 1.5mm;
    color: #333;
  }

  figure { margin: 5mm 0 0; break-inside: avoid-page; text-align: center; }
  figure img {
    width: 100%;
    max-width: 174mm;
    border: 1px solid #b9b9b9;
    display: block;
    margin: 0 auto;
  }
  figcaption {
    font-size: 9.5pt;
    font-style: italic;
    margin-top: 2.2mm;
    color: #222;
  }

  .note {
    margin-top: 3.5mm;
    padding-left: 4mm;
    border-left: 2px solid #999;
    font-size: 10.5pt;
    text-align: left;
  }
</style>
</head>
<body>
  <div class="cover">
    <p class="school">${escape(meta.school)}</p>
    <h1>${escape(meta.title)}</h1>
    <p class="subtitle">${escape(meta.subtitle)}</p>
    <p class="system">${escape(meta.system)}</p>
    <p class="meta">${escape(meta.version)}<br />${escape(meta.date)}</p>
  </div>

  <section class="toc">
    <h1>Contents</h1>
    <ol>${contents}</ol>
  </section>

  ${body}
</body>
</html>`;

const htmlPath = path.join(manualDir, "_manual.html");
await writeFile(htmlPath, html, "utf8");

const browser = await chromium.launch();
const page = await browser.newPage();
// Load through file:// so the local screenshots resolve; setContent runs on
// about:blank, where Chromium refuses file:// images.
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
await page.waitForTimeout(1500);

await page.pdf({
  path: output,
  format: "A4",
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: `<div style="font-family:'Times New Roman',serif;font-size:8pt;color:#666;width:100%;padding:0 18mm;">
      <div style="text-align:right;border-bottom:0.5px solid #ccc;padding-bottom:2mm;">Zentra Web User Manual</div>
    </div>`,
  footerTemplate: `<div style="font-family:'Times New Roman',serif;font-size:8.5pt;color:#555;width:100%;padding:0 18mm;">
      <div style="text-align:center;"><span class="pageNumber"></span></div>
    </div>`,
  margin: { top: "24mm", bottom: "20mm", left: "18mm", right: "18mm" },
});

await browser.close();
console.log(`Wrote ${output}`);
