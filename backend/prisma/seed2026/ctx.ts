/**
 * Shared context + helpers for the realistic SY 2026-2027 seed.
 * Run from backend/: npx tsx prisma/seed2026/index.ts
 */
import "dotenv/config";
import argon2 from "argon2";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../../src/lib/prismaAdapter.js";
import { Rng } from "../seed/utils/rng.js";
import { MALE_FIRST, FEMALE_FIRST, LAST } from "../data/filipino-names.js";

export const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
export const rng = new Rng(20261217);
export const SEED = rng;

export const SY_NAME = "SY 2026-2027";
export const TERMS = [
  { n: 1, start: new Date("2026-06-08T00:00:00Z"), end: new Date("2026-09-15T00:00:00Z") },
  { n: 2, start: new Date("2026-09-16T00:00:00Z"), end: new Date("2026-12-16T00:00:00Z") },
  { n: 3, start: new Date("2027-01-04T00:00:00Z"), end: new Date("2027-04-08T00:00:00Z") },
] as const;

/** Public holidays / no-class days inside Terms 1-2. */
export const NO_CLASS_DAYS: { date: string; reason: string; scope?: "whole_day" | "am" | "pm" }[] = [
  { date: "2026-06-12", reason: "Independence Day" },
  { date: "2026-08-21", reason: "Ninoy Aquino Day" },
  { date: "2026-08-25", reason: "National Heroes Day" },
  { date: "2026-11-02", reason: "All Saints' Day (observed)" },
  { date: "2026-11-30", reason: "Bonifacio Day" },
  { date: "2026-12-08", reason: "Feast of the Immaculate Conception" },
];
const HOLIDAY_KEYS = new Set(NO_CLASS_DAYS.map((d) => d.date));

export const GRADES = ["G7", "G8", "G9", "G10", "G11", "G12"] as const;
export type GradeKey = (typeof GRADES)[number];
export const GRADE_LABEL: Record<GradeKey, string> = {
  G7: "Grade 7", G8: "Grade 8", G9: "Grade 9",
  G10: "Grade 10", G11: "Grade 11", G12: "Grade 12",
};
export const GRADE_NUM: Record<GradeKey, number> = { G7: 7, G8: 8, G9: 9, G10: 10, G11: 11, G12: 12 };

export const SECTION_HEROES: Record<GradeKey, string[]> = {
  G7: ["Rizal", "Bonifacio", "Mabini"],
  G8: ["Aguinaldo", "Quezon", "Laurel"],
  G9: ["Osmena", "Roxas", "Quirino"],
  G10: ["Magsaysay", "Garcia", "Macapagal"],
  G11: ["Recto", "Lopez Jaena", "Del Pilar"],
  G12: ["Luna", "Hidalgo", "Arellano"],
};

export const SUBJECTS: Record<GradeKey, { name: string; code: string; category: "CORE" | "APPLIED" | "SPECIALIZED" }[]> = {
  G7: [
    { name: "Mathematics 7", code: "MATH7", category: "CORE" },
    { name: "English 7", code: "ENG7", category: "CORE" },
    { name: "Science 7", code: "SCI7", category: "CORE" },
    { name: "Filipino 7", code: "FIL7", category: "CORE" },
    { name: "Araling Panlipunan 7", code: "AP7", category: "CORE" },
    { name: "Edukasyon sa Pagpapakatao 7", code: "ESP7", category: "CORE" },
    { name: "MAPEH 7", code: "MAPEH7", category: "CORE" },
    { name: "TLE 7", code: "TLE7", category: "CORE" },
  ],
  G8: [
    { name: "Mathematics 8", code: "MATH8", category: "CORE" },
    { name: "English 8", code: "ENG8", category: "CORE" },
    { name: "Science 8", code: "SCI8", category: "CORE" },
    { name: "Filipino 8", code: "FIL8", category: "CORE" },
    { name: "Araling Panlipunan 8", code: "AP8", category: "CORE" },
    { name: "Edukasyon sa Pagpapakatao 8", code: "ESP8", category: "CORE" },
    { name: "MAPEH 8", code: "MAPEH8", category: "CORE" },
    { name: "TLE 8", code: "TLE8", category: "CORE" },
  ],
  G9: [
    { name: "Mathematics 9", code: "MATH9", category: "CORE" },
    { name: "English 9", code: "ENG9", category: "CORE" },
    { name: "Science 9", code: "SCI9", category: "CORE" },
    { name: "Filipino 9", code: "FIL9", category: "CORE" },
    { name: "Araling Panlipunan 9", code: "AP9", category: "CORE" },
    { name: "Edukasyon sa Pagpapakatao 9", code: "ESP9", category: "CORE" },
    { name: "MAPEH 9", code: "MAPEH9", category: "CORE" },
    { name: "TLE 9", code: "TLE9", category: "CORE" },
  ],
  G10: [
    { name: "Mathematics 10", code: "MATH10", category: "CORE" },
    { name: "English 10", code: "ENG10", category: "CORE" },
    { name: "Science 10", code: "SCI10", category: "CORE" },
    { name: "Filipino 10", code: "FIL10", category: "CORE" },
    { name: "Araling Panlipunan 10", code: "AP10", category: "CORE" },
    { name: "Edukasyon sa Pagpapakatao 10", code: "ESP10", category: "CORE" },
    { name: "MAPEH 10", code: "MAPEH10", category: "CORE" },
    { name: "TLE 10", code: "TLE10", category: "CORE" },
  ],
  G11: [
    { name: "General Mathematics 11", code: "GMM11", category: "CORE" },
    { name: "Purposive Communication 11", code: "PC11", category: "CORE" },
    { name: "Earth Science 11", code: "ES11", category: "CORE" },
    { name: "Komunikasyon 11", code: "FIL11", category: "APPLIED" },
    { name: "PE and Health 11", code: "PEH11", category: "APPLIED" },
    { name: "Practical Research 1", code: "PR111", category: "SPECIALIZED" },
  ],
  G12: [
    { name: "Basic Calculus 12", code: "CALC12", category: "CORE" },
    { name: "Practical Research 2", code: "RES12", category: "CORE" },
    { name: "Physics 12", code: "PHY12", category: "CORE" },
    { name: "Filipino 12", code: "FIL12", category: "APPLIED" },
    { name: "Contemporary Arts 12", code: "ARTS12", category: "APPLIED" },
    { name: "Entrepreneurship 12", code: "ENTREP12", category: "SPECIALIZED" },
  ],
};

export function weightsFor(grade: GradeKey, code: string) {
  if (grade === "G11" || grade === "G12") return { WRITTEN_WORK: 25, PERFORMANCE_TASK: 45, EXAM: 30 };
  if (/^(MATH|SCI)/.test(code)) return { WRITTEN_WORK: 40, PERFORMANCE_TASK: 40, EXAM: 20 };
  if (/^(MAPEH|TLE)/.test(code)) return { WRITTEN_WORK: 20, PERFORMANCE_TASK: 60, EXAM: 20 };
  return { WRITTEN_WORK: 30, PERFORMANCE_TASK: 50, EXAM: 20 };
}

export const TEACHER_PASSWORD_RULE = (first: string, last: string) => `${first}${last.replace(/[^A-Za-z]/g, "")}@2026`;
export const STUDENT_PASSWORD_RULE = (first: string, last: string) => `${first}${last.replace(/[^A-Za-z]/g, "")}@2026`;

export const DESK_EMAILS = [
  "admin@zentra.test", "principal@zentra.test", "adm_coordinator@zentra.test",
  "record_keeper@zentra.test", "registrar@zentra.test", "nurse@zentra.test", "guidance_counselor@zentra.test",
];

export const BARANGAYS = [
  "Brgy. Central, Mati City, Davao Oriental",
  "Brgy. Dahican, Mati City, Davao Oriental",
  "Brgy. Mayo, Mati City, Davao Oriental",
  "Brgy. Badas, Mati City, Davao Oriental",
  "Brgy. Don Martin Marundan, Mati City, Davao Oriental",
  "Brgy. Libudon, Mati City, Davao Oriental",
  "Brgy. Tagabakid, Mati City, Davao Oriental",
  "Brgy. Bobon, Mati City, Davao Oriental",
  "Brgy. Macambol, Mati City, Davao Oriental",
  "Brgy. Tarragona, Mati City, Davao Oriental",
];

const CLEAN_LAST = LAST.filter((n) => /^[A-Za-z.'\s-]+$/.test(n));
const CLEAN_MALE = MALE_FIRST.filter((n) => /^[A-Za-z]+$/.test(n));
const CLEAN_FEMALE = FEMALE_FIRST.filter((n) => /^[A-Za-z]+$/.test(n));

export function cleanNamePools() {
  return { male: CLEAN_MALE, female: CLEAN_FEMALE, last: CLEAN_LAST };
}

/** Unique, realistic Filipino person names (First M. Last). */
export function makeNameGenerator() {
  const used = new Set<string>();
  const usedEmails = new Set<string>();
  const mi = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return {
    person(gender: "Male" | "Female", opts?: { skipEmail?: boolean }) {
      for (let tries = 0; tries < 5000; tries++) {
        const first = gender === "Male" ? rng.pick(CLEAN_MALE) : rng.pick(CLEAN_FEMALE);
        const last = rng.pick(CLEAN_LAST);
        const initial = mi[rng.int(0, 25)];
        const fullName = `${first} ${initial}. ${last}`;
        if (used.has(fullName)) continue;
        used.add(fullName);
        const slugBase = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "");
        let email = `${slugBase}@gmail.com`;
        let n = 1;
        while (usedEmails.has(email)) email = `${slugBase}${++n}@gmail.com`;
        usedEmails.add(email);
        const plainLast = last.replace(/[^A-Za-z]/g, "");
        const password = TEACHER_PASSWORD_RULE(first, plainLast);
        return { first, last, initial, fullName, email: opts?.skipEmail ? "" : email, password, gender };
      }
      throw new Error("name generation exhausted");
    },
  };
}

export function makeLrnGenerator() {
  const used = new Set<string>();
  return (gradeNum: number, seq: number) => {
    let base = `1${String(gradeNum).padStart(2, "0")}${String(seq).padStart(9, "0")}`;
    while (used.has(base)) base = String(Number(base) + 1).padStart(12, "0");
    used.add(base);
    return base.slice(0, 12);
  };
}

export function schoolDaysForTerm(n: number): Date[] {
  const t = TERMS.find((x) => x.n === n)!;
  const out: Date[] = [];
  const end = new Date(Date.UTC(t.end.getUTCFullYear(), t.end.getUTCMonth(), t.end.getUTCDate()));
  for (let d = new Date(t.start.getTime()); d <= end; d = new Date(d.getTime() + 86_400_000)) {
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (HOLIDAY_KEYS.has(d.toISOString().slice(0, 10))) continue;
    out.push(new Date(d));
  }
  return out;
}

export function startOfDayUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
export function atUTC(date: Date, hour: number, min = 0) {
  const d = new Date(date);
  d.setUTCHours(hour, min, 0, 0);
  return d;
}
export function addDays(d: Date, days: number) {
  return new Date(d.getTime() + days * 86_400_000);
}
export function isoDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Supabase Storage
// ---------------------------------------------------------------------------
const storageClient = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!,
);
export const STORAGE_BUCKET = process.env.STORAGE_BUCKET || "zentra-docs";

export async function uploadBuffer(buffer: Buffer, path: string, contentType: string): Promise<string> {
  const { error } = await storageClient.storage
    .from(STORAGE_BUCKET)
    .upload(path, buffer, { contentType, upsert: true });
  if (error) throw new Error(`Storage upload failed for ${path}: ${error.message}`);
  const { data } = storageClient.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export function safeSlug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "file";
}

// ---------------------------------------------------------------------------
// File builders (real, valid, viewable files)
// ---------------------------------------------------------------------------
export async function buildPdf(title: string, lines: string[], subtitle?: string): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  let y = height - 60;
  const drawHeader = () => {
    page.drawText("MATI SCHOOL OF ARTS AND TRADES", { x: 50, y, size: 9, font, color: rgb(0.35, 0.35, 0.35) });
    page.drawText("Mati City, Davao Oriental", { x: 50, y: y - 13, size: 9, font, color: rgb(0.35, 0.35, 0.35) });
    y -= 44;
    page.drawText(title.slice(0, 70), { x: 50, y, size: 16, font: bold, color: rgb(0.08, 0.1, 0.15) });
    y -= 10;
    page.drawLine({ start: { x: 50, y }, end: { x: width - 50, y }, thickness: 1, color: rgb(0.75, 0.6, 0.1) });
    y -= 20;
    if (subtitle) {
      page.drawText(subtitle.slice(0, 95), { x: 50, y, size: 10, font, color: rgb(0.3, 0.35, 0.42) });
      y -= 24;
    }
  };
  drawHeader();
  for (const raw of lines) {
    for (const chunk of wrapText(raw, 88)) {
      if (y < 55) {
        page = doc.addPage([595.28, 841.89]);
        y = height - 60;
        drawHeader();
      }
      page.drawText(chunk, { x: 50, y, size: 10.5, font, color: rgb(0.12, 0.14, 0.18) });
      y -= 16;
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`SY 2026-2027  |  Page ${i + 1} of ${pages.length}`, {
      x: 50, y: 32, size: 8.5, font, color: rgb(0.45, 0.45, 0.45),
    });
  });
  return Buffer.from(await doc.save());
}

function wrapText(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) out.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

export async function buildDocx(title: string, paragraphs: string[]): Promise<Buffer> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const para = (text: string, bold = false) =>
    `<w:p><w:pPr><w:spacing w:after="160"/></w:pPr><w:r><w:rPr>${bold ? "<w:b/><w:sz w:val=\"32\"/>" : "<w:sz w:val=\"24\"/>"}<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  const body = [
    para("MATI SCHOOL OF ARTS AND TRADES", true),
    para("Mati City, Davao Oriental | SY 2026-2027", false),
    para(title, true),
    ...paragraphs.map((p) => para(p)),
  ].join("");
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

// Tiny PNG encoder — generates a readable "document / photo" placeholder image.
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
export function buildPng(width = 480, height = 320, tint = 0): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  let off = 0;
  for (let y = 0; y < height; y++) {
    raw[off++] = 0;
    for (let x = 0; x < width; x++) {
      const border = x < 8 || x > width - 9 || y < 8 || y > height - 9;
      const band = y > height * 0.12 && y < height * 0.24;
      let r = 244, g = 242, b = 236;
      if (border) { r = 180; g = 148; b = 42; }
      else if (band) { r = 30 + tint * 10; g = 58; b = 92; }
      else if ((x + y + tint * 37) % 97 < 3 || (y > height * 0.38 && y < height * 0.38 + 12 && x > 40 && x < width - 40)) {
        r = 40; g = 52; b = 68;
      }
      raw[off++] = r; raw[off++] = g; raw[off++] = b; raw[off++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}

export const SIGNATURE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export async function hashPassword(pw: string) {
  return argon2.hash(pw, { type: argon2.argon2id });
}

/** Small batched createMany with fallback progress logging. */
export async function bulkInsert(label: string, model: any, rows: any[], chunkSize = 1500) {
  if (!rows.length) { console.log(`  ${label}: 0`); return 0; }
  let done = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const ch = rows.slice(i, i + chunkSize);
    const res = await model.createMany({ data: ch });
    done += res.count ?? ch.length;
    if (rows.length > 20000 && (i / chunkSize) % 10 === 0) {
      console.log(`  ${label}: ${Math.min(i + chunkSize, rows.length)}/${rows.length}`);
    }
  }
  console.log(`  ${label}: ${done}`);
  return done;
}

export async function mainBootstrap(): Promise<{ syId: string; terms: Record<number, string>; staff: Record<string, { id: string; email: string; fullName: string }>; syStart: Date; syEnd: Date }> {
  const sy = await prisma.schoolYear.findFirst({ where: { name: SY_NAME }, include: { terms: true } });
  if (!sy) throw new Error(`School year ${SY_NAME} not found — run the base wipe/seed first.`);
  const existingSections = await prisma.section.count({ where: { schoolYearId: sy.id } });
  if (existingSections > 0) {
    throw new Error(`SY ${SY_NAME} already has ${existingSections} sections. Run prisma/wipe-keep-desk-roles.ts --apply first or remove data.`);
  }
  const terms: Record<number, string> = {};
  for (const t of TERMS) {
    let row = sy.terms.find((x) => x.termNumber === t.n);
    if (!row) row = await prisma.term.create({ data: { schoolYearId: sy.id, termNumber: t.n, startDate: t.start, endDate: t.end } });
    else if (!row.startDate || !row.endDate) row = await prisma.term.update({ where: { id: row.id }, data: { startDate: t.start, endDate: t.end } });
    terms[t.n] = row.id;
  }
  const staff: Record<string, any> = {};
  for (const email of DESK_EMAILS) {
    const u = await prisma.user.findUnique({ where: { email } });
    if (!u) throw new Error(`Missing desk account ${email} — run seed-roles-only / wipe-keep-desk-roles first.`);
    staff[u.role] = { id: u.id, email: u.email, fullName: u.fullName };
  }
  return { syId: sy.id, terms, staff, syStart: sy.startDate, syEnd: sy.endDate };
}
