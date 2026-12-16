/**
 * Builds the Word edition of the Zentra user manual from
 * docs/manual/content.mjs — the same reviewed content and screenshots as the
 * PDF manual (docs/manual/zentra-user-manual.pdf).
 *
 * Two modes:
 *   node scripts/build-user-manual-docx.mjs
 *     -> docs/manual/Zentra-User-Manual-Screenshot-Ready.docx
 *        Staff desks only (learner chapter dropped), every screenshot replaced
 *        by a bordered "INSERT SCREENSHOT HERE" placeholder page.
 *   node scripts/build-user-manual-docx.mjs --screens
 *     -> docs/manual/Zentra-User-Manual.docx
 *        Every chapter and the real screenshots from docs/assets/manual/.
 *
 * Neither edition carries a running header or footer.
 */
import JSZip from "jszip";
import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chapters, meta } from "../../docs/manual/content.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
const shots = path.join(repo, "docs", "assets", "manual");

const withScreens = process.argv.includes("--screens");
const outArg = process.argv.find((arg) => arg.startsWith("--out="));
const output = outArg
  ? path.resolve(repo, outArg.slice("--out=".length))
  : path.join(
      repo,
      "docs",
      "manual",
      withScreens ? "Zentra-User-Manual.docx" : "Zentra-User-Manual-Screenshot-Ready.docx",
    );

const xml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* --------------------------------------------------------------- content */

const STAFF_AUDIENCE =
  "teachers, class advisers, guidance counsellors, the school nurse, the ADM coordinator, the records staff, the principal and the system administrator";

// Chapter 3 of the source content is the Learner desk (student role). The
// screenshot-ready edition covers every role except student and parent, so
// that chapter is dropped and the remaining chapters are renumbered 1..N.
const selected = withScreens
  ? chapters
  : chapters
      .filter((chapter) => chapter.number !== 3)
      .map((chapter, index) => ({ ...chapter, number: index + 1 }));

const DROP_BULLETS = new Set([
  "Learners and parents: the system chooses the current term for you.",
  "Hand in schoolwork — learner desk, My modules.",
]);

function cleanBlocks(blocks = []) {
  if (withScreens) return blocks;
  return blocks
    .map((block) => {
      if (block.type !== "ul") return block;
      return { ...block, items: block.items.filter((item) => !DROP_BULLETS.has(item)) };
    })
    .filter((block) => block.type !== "ul" || block.items.length > 0);
}

function cleanText(text) {
  if (withScreens) return text;
  return text
    .replace(
      "It is written for the people who use the system every day — learners, teachers, class advisers, guidance counsellors, the school nurse, the ADM coordinator, the records staff, the principal and the system administrator.",
      `It is written for the people who run the school desks every day — ${STAFF_AUDIENCE}.`,
    )
    .replace(
      "The picture shows the screen exactly as it appears when you sign in. The layout, colours and wording match the live system.",
      "The picture area is a bordered placeholder. Take a screenshot of that screen in the live system and paste it over the placeholder, keeping the caption underneath.",
    );
}

const SCREENSHOT_INSTRUCTIONS = {
  type: "h3",
  text: "Inserting your screenshots",
};

const SCREENSHOT_INSTRUCTIONS_BULLETS = {
  type: "ul",
  items: [
    "Every screen in this manual sits on its own page, with a bordered placeholder marked with its figure number.",
    "Sign in to Zentra, open the screen named in the heading, and capture the whole window.",
    "Delete the placeholder box and paste the screenshot in its place. Leave the caption below it unchanged.",
  ],
};

/* --------------------------------------------------------------- helpers */

const rfont = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';

function run(text, { bold = false, italic = false, size, color } = {}) {
  const props = [
    rfont,
    bold ? "<w:b/>" : "",
    italic ? "<w:i/>" : "",
    color ? `<w:color w:val="${color}"/>` : "",
    size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : "",
  ]
    .filter(Boolean)
    .join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

function para(runs, {
  style,
  align,
  before,
  after,
  line,
  keepNext = false,
  indent,
  hanging,
  borderLeft = false,
  pageBreakBefore = false,
} = {}) {
  const props = [
    style ? `<w:pStyle w:val="${style}"/>` : "",
    keepNext ? "<w:keepNext/>" : "",
    pageBreakBefore ? "<w:pageBreakBefore/>" : "",
    borderLeft
      ? '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="999999"/></w:pBdr>'
      : "",
    indent !== undefined || hanging !== undefined
      ? `<w:ind${indent !== undefined ? ` w:left="${indent}"` : ""}${
          hanging !== undefined ? ` w:hanging="${hanging}"` : ""
        }/>`
      : "",
    align || before !== undefined || after !== undefined || line !== undefined
      ? `<w:spacing${
          before !== undefined ? ` w:before="${before}"` : ""
        }${after !== undefined ? ` w:after="${after}"` : ""}${
          line !== undefined ? ` w:line="${line}" w:lineRule="auto"` : ""
        }/>`
      : "",
    align ? `<w:jc w:val="${align}"/>` : "",
  ]
    .filter(Boolean)
    .join("");
  const body = typeof runs === "string" ? runs : runs.join("");
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${body}</w:p>`;
}

const bullet = (text) =>
  para([run("•\t"), run(text)], { indent: 420, hanging: 240, after: 80, line: 300 });

const blockXml = (block) => {
  if (block.type === "p") return para([run(cleanText(block.text))], { align: "both" });
  if (block.type === "h3") return para([run(block.text, { bold: true, size: 24 })], { before: 240, after: 120, keepNext: true });
  if (block.type === "ul") return block.items.map((item) => bullet(cleanText(item))).join("");
  return "";
};

/* ------------------------------------------------------- screenshots */

const IMAGE_WIDTH_TWIPS = 9638; // A4 width minus 2 cm margins each side
const EMU_PER_TWIP = 635;

const media = [];
const mediaByImage = new Map();

async function collectScreenshots() {
  if (!withScreens) return;
  for (const chapter of selected) {
    for (const screen of chapter.screens ?? []) {
      if (!screen.image || mediaByImage.has(screen.image)) continue;
      let buffer;
      try {
        buffer = await readFile(path.join(shots, `${screen.image}.jpg`));
      } catch {
        continue; // missing capture: falls back to the placeholder box
      }
      const { width, height } = await sharp(buffer).metadata();
      if (!width || !height) continue;
      const cx = IMAGE_WIDTH_TWIPS * EMU_PER_TWIP;
      const cy = Math.round(cx * (height / width));
      const index = media.length + 1;
      const entry = { name: `image${index}.jpg`, rid: `rId${index + 10}`, buffer, cx, cy, id: index };
      media.push(entry);
      mediaByImage.set(screen.image, entry);
    }
  }
}

function inlineImage(entry) {
  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="0"/></w:pPr>
<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">
<wp:extent cx="${entry.cx}" cy="${entry.cy}"/>
<wp:effectExtent l="0" t="0" r="0" b="0"/>
<wp:docPr id="${entry.id}" name="Picture ${entry.id}" descr="Manual screenshot"/>
<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:nvPicPr><pic:cNvPr id="${entry.id}" name="${entry.name}"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="${entry.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${entry.cx}" cy="${entry.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
</pic:pic>
</a:graphicData>
</a:graphic>
</wp:inline></w:drawing></w:r></w:p>`;
}

const FIGURE_BOX_WIDTH = IMAGE_WIDTH_TWIPS;
const FIGURE_BOX_HEIGHT = 5100; // twips: 9 cm, a 16:9 snapshot at 16 cm wide

function placeholderBox() {
  return `<w:tbl>
<w:tblPr>
<w:tblW w:w="${FIGURE_BOX_WIDTH}" w:type="dxa"/>
<w:jc w:val="center"/>
<w:tblBorders>
<w:top w:val="dashed" w:sz="8" w:space="0" w:color="AAAAAA"/>
<w:left w:val="dashed" w:sz="8" w:space="0" w:color="AAAAAA"/>
<w:bottom w:val="dashed" w:sz="8" w:space="0" w:color="AAAAAA"/>
<w:right w:val="dashed" w:sz="8" w:space="0" w:color="AAAAAA"/>
<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
</w:tblBorders>
<w:tblCellMar>
<w:top w:w="100" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>
<w:bottom w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/>
</w:tblCellMar>
</w:tblPr>
<w:tblGrid><w:gridCol w:w="${FIGURE_BOX_WIDTH}"/></w:tblGrid>
<w:tr>
<w:trPr><w:cantSplit/><w:trHeight w:val="${FIGURE_BOX_HEIGHT}" w:hRule="exact"/></w:trPr>
<w:tc>
<w:tcPr><w:tcW w:w="${FIGURE_BOX_WIDTH}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FAFAFA"/></w:tcPr>
<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>
</w:tc>
</w:tr>
</w:tbl>`;
}

function screenXml(chapterNumber, screen, index) {
  const figure = screen.fig ?? `${chapterNumber}.${index + 1}`;
  const entry = screen.image ? mediaByImage.get(screen.image) : undefined;
  const heading = withScreens ? screen.title : `${figure}  ${screen.title}`;
  const parts = [];
  parts.push(
    para([run(heading, { bold: true, size: 26 })], {
      style: "Heading2",
      pageBreakBefore: true,
      before: 0,
      after: 160,
      keepNext: true,
    }),
  );
  parts.push(
    para([run(cleanText(screen.objective))], { align: "both", after: 160 }),
  );
  if (screen.bullets?.length) {
    parts.push(para([run("WHAT YOU CAN DO", { bold: true, size: 20, color: "333333" })], { after: 80, keepNext: true }));
    parts.push(...screen.bullets.map((item) => bullet(cleanText(item))));
    parts.push(para("", { after: 60 }));
  }
  parts.push(entry ? inlineImage(entry) : placeholderBox());
  parts.push(
    para(
      [run(`${cleanText(screen.title)} screen of the Zentra web application.`, { italic: true, size: 19, color: "333333" })],
      { align: "center", before: 120, after: 0 },
    ),
  );
  return parts.join("\n");
}

/* -------------------------------------------------------------- document */

await collectScreenshots();

const contents = selected
  .map(
    (chapter) =>
      para(
        [run(`${chapter.number}.  `), run(chapter.title)],
        { indent: 420, hanging: 420, after: 80, line: 300 },
      ),
  )
  .join("");

const cover = [
  para([run(meta.school.toUpperCase(), { size: 24 })], { align: "center", before: 3400, after: 320 }),
  para([run(meta.title, { bold: true, size: 60 })], { align: "center", after: 160 }),
  para(
    [run(withScreens ? meta.subtitle : "Screenshot-ready edition", { italic: true, size: 28 })],
    { align: "center", after: 480 },
  ),
  ...(withScreens
    ? []
    : [
        para(
          [
            run(
              "A plain-language guide for teachers, advisers, guidance counsellors, the school nurse, the ADM coordinator, records staff, the principal and the system administrator",
              { italic: true, size: 26 },
            ),
          ],
          { align: "center", after: 240 },
        ),
      ]),
  para([run(meta.system, { size: 23 })], { align: "center", after: 900 }),
  para([run(`${meta.version}  ·  ${meta.date}`, { size: 22 })], { align: "center", after: 0 }),
].join("\n");

const chapterXml = (chapter) => {
  const blocks = cleanBlocks(chapter.blocks);
  const after = cleanBlocks(chapter.blocksAfter);
  const body = [
    para([run(`${chapter.number}. ${chapter.title}`, { bold: true, size: 36 })], {
      style: "Heading1",
      pageBreakBefore: true,
      before: 0,
      after: 240,
    }),
  ];
  if (chapter.intro) {
    body.push(para([run(cleanText(chapter.intro), { italic: true })], { align: "both", after: 240 }));
  }
  body.push(blocks.map(blockXml).join("\n"));
  if (chapter.number === 1 && !withScreens) {
    body.push(blockXml(SCREENSHOT_INSTRUCTIONS));
    body.push(blockXml(SCREENSHOT_INSTRUCTIONS_BULLETS));
  }
  (chapter.screens ?? []).forEach((screen, index) => {
    body.push(screenXml(chapter.number, screen, index));
  });
  body.push(after.map(blockXml).join("\n"));
  return body.join("\n");
};

const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
<w:body>
${cover}
${para([run("Contents", { bold: true, size: 34 })], { style: "Heading1", pageBreakBefore: true, before: 0, after: 240 })}
${
  withScreens
    ? `${para([run("Each screen starts on its own page, and the picture shows the screen exactly as it appears when you sign in.")], { after: 160 })}
${para([run("Roles covered in this edition", { bold: true, size: 22 })], { after: 80, keepNext: true })}
${bullet("Learner")}
${bullet("Subject teacher and class adviser")}
${bullet("Guidance counsellor")}
${bullet("School nurse")}
${bullet("ADM coordinator")}
${bullet("Record keeper (Grades 7–10) and registrar (Grades 11–12)")}
${bullet("Principal")}
${bullet("System administrator")}
${para([run("The parent role is not covered in this edition.")], { italic: true, before: 80, after: 240 })}`
    : `${para([run("Each screen starts on its own page so that a screenshot can be pasted straight over its placeholder.")], { after: 160 })}
${para([run("Roles covered in this edition", { bold: true, size: 22 })], { after: 80, keepNext: true })}
${bullet("Subject teacher and class adviser")}
${bullet("Guidance counsellor")}
${bullet("School nurse")}
${bullet("ADM coordinator")}
${bullet("Record keeper (Grades 7–10) and registrar (Grades 11–12)")}
${bullet("Principal")}
${bullet("System administrator")}
${para([run("The student and parent roles are not covered in this edition.")], { italic: true, before: 80, after: 240 })}`
}
${contents}
${selected.map(chapterXml).join("\n")}
<w:sectPr>
<w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="680" w:footer="680" w:gutter="0"/>
<w:cols w:space="708"/>
<w:docGrid w:linePitch="360"/>
</w:sectPr>
</w:body>
</w:document>`;

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr>${rfont}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="240" w:line="276" w:lineRule="auto"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="160" w:line="276" w:lineRule="auto"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;

const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:zoom w:percent="100"/>
<w:defaultTabStop w:val="708"/>
<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
</w:settings>`;

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="jpg" ContentType="image/jpeg"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
${media
  .map(
    (entry) =>
      `<Relationship Id="${entry.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${entry.name}"/>`,
  )
  .join("\n")}
</Relationships>`;

const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xml(meta.title)}${withScreens ? "" : " — Screenshot-ready edition"}</dc:title>
<dc:subject>${xml(meta.system)}</dc:subject>
<dc:creator>Zentra</dc:creator>
<cp:lastModifiedBy>Zentra</cp:lastModifiedBy>
<dcterms:created xsi:type="dcterms:W3CDTF">2026-12-16T00:00:00Z</dcterms:created>
<dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-16T00:00:00Z</dcterms:modified>
</cp:coreProperties>`;

const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
<Application>Zentra manual builder</Application>
<Company>Mati School of Arts and Trades</Company>
</Properties>`;

/* ----------------------------------------------------------------- write */

const zip = new JSZip();
zip.file("[Content_Types].xml", contentTypes);
zip.file("_rels/.rels", rootRels);
zip.file("word/document.xml", documentXml);
zip.file("word/styles.xml", stylesXml);
zip.file("word/settings.xml", settingsXml);
zip.file("word/_rels/document.xml.rels", documentRels);
zip.file("docProps/core.xml", coreXml);
zip.file("docProps/app.xml", appXml);
media.forEach((entry) => zip.file(`word/media/${entry.name}`, entry.buffer));

const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
await writeFile(output, buffer);

// Second-pass check: re-read the archive and make sure every XML part parses.
const check = await JSZip.loadAsync(await readFile(output));
for (const name of Object.keys(check.files)) {
  if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
  const text = await check.file(name).async("string");
  if (!text.startsWith("<?xml")) throw new Error(`Part ${name} is not XML`);
  const opens = (text.match(/<w:p[ >]/g) ?? []).length;
  const closes = (text.match(/<\/w:p>/g) ?? []).length;
  if (name.startsWith("word/") && name.endsWith(".xml") && opens !== closes) {
    throw new Error(`Part ${name}: unbalanced <w:p> (${opens} open / ${closes} close)`);
  }
}

const screenCount = selected.reduce((total, chapter) => total + (chapter.screens?.length ?? 0), 0);
console.log(`Wrote ${output}`);
console.log(
  `Chapters: ${selected.length}, screens: ${screenCount}, embedded images: ${media.length}`,
);
