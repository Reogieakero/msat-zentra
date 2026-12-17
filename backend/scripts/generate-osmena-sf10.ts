/**
 * One-off: build SF10-JHS template workbooks for the Grade 9 Osmena learners
 * (Grade 7 + Grade 8 synthesized scholastic blocks) into Desktop\SF10\JHS,
 * then optionally upload them to the record keeper desk.
 *
 *   npx tsx scripts/generate-osmena-sf10.ts            # generate files only
 *   npx tsx scripts/generate-osmena-sf10.ts --upload   # generate + upload
 */
import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  SF10_JHS_LAYOUT,
  applySf10JhsLook,
  applySf10PrintSetup,
  assignSubjectRows,
  writeJhsBlockHeader,
} from "../src/services/sf10/template-file.service.js";
import { buildLocalPayload, uploadAuto } from "../src/services/sf10/records.service.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type ExcelJSModule = typeof import("exceljs");
type Workbook = import("exceljs").Workbook;
type Worksheet = import("exceljs").Worksheet;

async function excelJs(): Promise<ExcelJSModule> {
  const imported = (await import("exceljs")) as unknown as ExcelJSModule & { default?: ExcelJSModule };
  return imported.default ?? imported;
}

const TEMPLATE_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "services",
  "sf10",
  "assets",
  "sf10-template.xlsx",
);

const OUT_DIR = path.join(os.homedir(), "OneDrive", "Desktop", "SF10", "JHS");
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const SUBJECT_BASES = [
  "English",
  "Mathematics",
  "Filipino",
  "Science",
  "Araling Panlipunan",
  "TLE",
  "MAPEH",
  "Edukasyon sa Pagpapakatao",
];

interface QuarterRow {
  subject: string;
  quarters: Array<number | null>;
  rating: number;
  remarks: "PASSED" | "FAILED";
}

interface SynthGradeBlock {
  gradeKey: "G7" | "G8";
  schoolYear: string;
  rows: QuarterRow[];
  generalAverage: number;
}

function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function unit(lrn: string, key: string): number {
  return (hash(`${lrn}|${key}`) % 10000) / 10000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function synthesizeBlock(
  lrn: string,
  gradeKey: "G7" | "G8",
  schoolYear: string,
  baseBySubject: Map<string, number>,
  fallbackBase: number,
): SynthGradeBlock {
  const gradeNum = gradeKey === "G8" ? 8 : 7;
  const rows: QuarterRow[] = SUBJECT_BASES.map((base) => {
    const g9 = baseBySubject.get(base) ?? fallbackBase;
    const key = `${gradeKey}:${base}`;
    const jitter = Math.round((unit(lrn, `${key}:bias`) - 0.5) * 6); // -3..3
    const target = clamp(Math.round(g9 + jitter), 76, 98);
    const quarters: number[] = [];
    for (let q = 0; q < 4; q += 1) {
      const qJitter = Math.round((unit(lrn, `${key}:q${q}`) - 0.5) * 6); // -3..3
      quarters.push(clamp(target + qJitter, 70, 100));
    }
    const rating = Math.round(quarters.reduce((a, b) => a + b, 0) / quarters.length);
    return {
      subject: `${base} ${gradeNum}`,
      quarters,
      rating,
      remarks: rating >= 75 ? "PASSED" : "FAILED",
    };
  });
  const generalAverage = Math.round(rows.reduce((a, r) => a + r.rating, 0) / rows.length);
  return { gradeKey, schoolYear, rows, generalAverage };
}

function writeCell(ws: Worksheet, row: number, col: number, value: string | number | null): void {
  ws.getRow(row).getCell(col).value = value;
}

function flattenRowsFormulas(ws: Worksheet, rows: number[], width: number): void {
  for (const r of new Set(rows)) {
    const row = ws.getRow(r);
    for (let c = 1; c <= width; c += 1) {
      const cell = row.getCell(c);
      const value = cell.value;
      if (!value || typeof value !== "object" || value instanceof Date) continue;
      const obj = value as { formula?: unknown; sharedFormula?: unknown; result?: unknown };
      if (typeof obj.formula !== "string" && typeof obj.sharedFormula !== "string") continue;
      const result = obj.result;
      cell.value =
        typeof result === "number" || typeof result === "string" || typeof result === "boolean"
          ? result
          : null;
    }
  }
}

async function buildWorkbook(input: {
  lastName: string;
  firstName: string;
  middleName: string;
  suffix: string;
  lrn: string;
  birthdate: string | null;
  sex: string | null;
  section: string;
  adviserName: string;
  blocks: SynthGradeBlock[];
}): Promise<Buffer> {
  const ExcelJS = await excelJs();
  const wb: Workbook = new ExcelJS.Workbook();
  await wb.xlsx.load((await readFile(TEMPLATE_PATH)) as unknown as ArrayBuffer);

  const L = SF10_JHS_LAYOUT;
  const sheet1 = wb.getWorksheet("Sheet1");
  const sheet2 = wb.getWorksheet("Sheet2");
  if (!sheet1 || !sheet2) throw new Error("SF10 template missing Sheet1/Sheet2");

  await applySf10JhsLook(wb);

  // Learner identity block (page 1).
  writeCell(sheet1, 6, 7, input.lastName);
  writeCell(sheet1, 6, 23, input.firstName);
  writeCell(sheet1, 6, 40, input.suffix);
  writeCell(sheet1, 6, 50, input.middleName);
  writeCell(sheet1, 7, 13, input.lrn);
  writeCell(sheet1, 7, 34, input.birthdate ?? "");
  writeCell(sheet1, 7, 48, input.sex ?? "");

  const writtenBlocks = new Set<string>();

  for (const blockData of input.blocks) {
    const layout = L.blocks[blockData.gradeKey as keyof typeof L.blocks];
    if (!layout) throw new Error(`Missing layout for ${blockData.gradeKey}`);
    const ws = wb.getWorksheet(layout.sheet);
    if (!ws) throw new Error(`Missing sheet ${layout.sheet}`);

    writeJhsBlockHeader(ws, layout, blockData.gradeKey, {
      section: input.section,
      schoolYear: blockData.schoolYear,
      adviserName: input.adviserName,
    });

    const blockRows: number[] = [];
    for (let r = layout.subjectStart; r <= layout.generalAverageRow; r += 1) blockRows.push(r);
    flattenRowsFormulas(ws, blockRows, ws.columnCount);

    const slots = assignSubjectRows(blockData.rows, (row) => row.subject);
    const writtenRows = new Set<number>();
    for (const [offset, row] of slots) {
      const rowNumber = layout.subjectStart + offset;
      writtenRows.add(rowNumber);
      writeCell(ws, rowNumber, L.subjectCol, row.subject);
      L.quarterCols.forEach((col, i) => {
        writeCell(ws, rowNumber, col, row.quarters[i] ?? null);
      });
      writeCell(ws, rowNumber, L.finalCol, row.rating);
      writeCell(ws, rowNumber, L.remarksCol, row.remarks);
    }
    for (const rowNumber of blockRows) {
      if (writtenRows.has(rowNumber) || rowNumber === layout.generalAverageRow) continue;
      for (const col of [...L.quarterCols, L.finalCol, L.remarksCol]) {
        const cell = ws.getCell(rowNumber, col);
        if (cell.value === 0 || cell.value === "0") cell.value = null;
      }
    }
    writeCell(ws, layout.generalAverageRow, L.finalCol, blockData.generalAverage);
    writeCell(ws, layout.generalAverageRow, L.remarksCol, "PROMOTED");
    writtenBlocks.add(blockData.gradeKey);
  }

  // Blank the untouched G9/G10 blocks (the template pre-prints 100 averages and
  // zero-cached formulas there).
  for (const gradeKey of ["G9", "G10"] as const) {
    if (writtenBlocks.has(gradeKey)) continue;
    const layout = L.blocks[gradeKey];
    const ws = wb.getWorksheet(layout.sheet);
    if (!ws) continue;
    const blockRows: number[] = [];
    for (let r = layout.subjectStart; r <= layout.generalAverageRow; r += 1) blockRows.push(r);
    flattenRowsFormulas(ws, blockRows, ws.columnCount);
    for (const rowNumber of blockRows) {
      for (const col of [...L.quarterCols, L.finalCol, L.remarksCol]) {
        const cell = ws.getCell(rowNumber, col);
        if (cell.value === 0 || cell.value === "0") cell.value = null;
      }
    }
    writeCell(ws, layout.generalAverageRow, L.finalCol, null);
  }

  applySf10PrintSetup(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function parseName(fullName: string): {
  lastName: string;
  firstName: string;
  middleName: string;
  suffix: string;
} {
  const cleaned = fullName.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const tokens = cleaned.split(" ").filter(Boolean);
  if (tokens.length === 0) return { lastName: "", firstName: "", middleName: "", suffix: "" };
  if (tokens.length === 1) return { lastName: tokens[0], firstName: "", middleName: "", suffix: "" };
  const lastName = tokens[tokens.length - 1]!;
  const firstName = tokens[0]!;
  const middle = tokens.slice(1, -1).join(" ");
  return { lastName, firstName, middleName: middle, suffix: "" };
}

async function main() {
  const upload = process.argv.includes("--upload");
  const section = await prisma.section.findFirst({
    where: { name: "Osmena", gradeLevel: "G9" },
    include: { adviser: { select: { fullName: true } } },
  });
  if (!section) throw new Error("Osmena G9 section not found");

  const roster = await prisma.studentRoster.findMany({
    where: { sectionId: section.id },
    orderBy: { fullName: "asc" },
  });
  console.log(`Found ${roster.length} Osmena G9 learners`);

  const profiles = await prisma.studentProfile.findMany({
    where: { lrn: { in: roster.map((r) => r.lrn) } },
    include: { user: { select: { fullName: true } } },
  });
  const profileByLrn = new Map(profiles.map((p) => [p.lrn, p]));

  await mkdir(OUT_DIR, { recursive: true });

  let rkUser: { id: string } | null = null;
  if (upload) {
    rkUser = await prisma.user.findFirst({
      where: { role: "record_keeper" },
      select: { id: true },
    });
    if (!rkUser) throw new Error("No record_keeper user found");
  }

  let generated = 0;
  let uploaded = 0;
  const errors: string[] = [];

  for (const learner of roster) {
    try {
      const profile = profileByLrn.get(learner.lrn) ?? null;
      const finalGrades = await prisma.finalGrade.findMany({
        where: {
          OR: [
            { rosterId: learner.id },
            ...(profile ? [{ studentId: profile.userId }] : []),
          ],
        },
        include: { subject: { select: { name: true } } },
      });

      const subjectSums = new Map<string, { total: number; count: number }>();
      for (const fg of finalGrades) {
        const grade = fg.transmutedGrade;
        if (grade == null || !Number.isFinite(grade)) continue;
        const base = fg.subject.name.replace(/\s+\d+$/, "").trim();
        const cur = subjectSums.get(base) ?? { total: 0, count: 0 };
        cur.total += grade;
        cur.count += 1;
        subjectSums.set(base, cur);
      }
      const baseBySubject = new Map<string, number>();
      for (const [base, { total, count }] of subjectSums) {
        baseBySubject.set(base, Math.round(total / count));
      }
      const allValues = [...baseBySubject.values()];
      const fallbackBase = allValues.length
        ? Math.round(allValues.reduce((a, b) => a + b, 0) / allValues.length)
        : 88;

      const names = parseName(profile?.user.fullName ?? learner.fullName);
      const birthdate = profile?.birthdate
        ? `${String(profile.birthdate.getUTCMonth() + 1).padStart(2, "0")}/${String(profile.birthdate.getUTCDate()).padStart(2, "0")}/${profile.birthdate.getUTCFullYear()}`
        : null;

      const blocks = [
        synthesizeBlock(learner.lrn, "G7", "2024-2025", baseBySubject, fallbackBase),
        synthesizeBlock(learner.lrn, "G8", "2025-2026", baseBySubject, fallbackBase),
      ];

      const buffer = await buildWorkbook({
        ...names,
        lrn: learner.lrn,
        birthdate,
        sex: profile?.gender ?? null,
        section: section.name,
        adviserName: section.adviser?.fullName ?? section.adviserLabel ?? "",
        blocks,
      });

      const filename = `JHS_${learner.lrn}_${names.lastName.replace(/[^A-Za-z0-9]/g, "")}.xlsx`;
      const outPath = path.join(OUT_DIR, filename);
      await writeFile(outPath, buffer);
      generated += 1;
      console.log(`  wrote ${filename} (${learner.fullName})`);

      if (upload && rkUser) {
        const existing = await prisma.sf10Record.findFirst({
          where: { lrn: learner.lrn, desk: "record_keeper", archivedAt: null },
          select: { id: true },
        });
        if (existing) {
          console.log(`    skipped upload (open record already exists: ${existing.id})`);
          continue;
        }
        const local = await buildLocalPayload({
          buffer,
          originalname: filename,
          mimetype: XLSX_MIME,
        });
        console.log(
          `    parsed: learner=${local.learner.fullName ?? "?"} lrn=${local.learner.lrn ?? "?"} subjects=${local.subjects.length} grades=${[...new Set(local.subjects.map((s) => s.gradeLevel))].join(",")}`,
        );
        if (local.subjects.length < 16) {
          throw new Error(`expected 16 subject rows (G7+G8), parsed ${local.subjects.length}`);
        }
        const res = await uploadAuto(
          { userId: rkUser.id, role: "record_keeper" },
          { file: { buffer, originalname: filename, mimetype: XLSX_MIME } },
        );
        // The file carries G7+G8 blocks, so file-detected grade is G8; these
        // are Grade 9 learners currently enrolled in Osmena, so file the
        // record under the learner's current grade (G9).
        await prisma.sf10Record.update({ where: { id: res.id }, data: { gradeLevel: "G9" } });
        uploaded += 1;
        console.log(`    uploaded record ${res.id}`);
      }
    } catch (e) {
      const msg = `${learner.lrn} ${learner.fullName}: ${e instanceof Error ? e.message : String(e)}`;
      errors.push(msg);
      console.error(`  ERROR ${msg}`);
    }
  }

  console.log(`\nDone: generated=${generated} uploaded=${uploaded} errors=${errors.length}`);
  if (errors.length) console.log(errors.join("\n"));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
