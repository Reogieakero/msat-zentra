import { prisma } from "../../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { logger } from "../../lib/pino.js";
import { fanoutNotification, fanoutToRole } from "../../lib/notify.js";
import { uploadFile, sf10ObjectPath, getSf10Bucket } from "../../lib/storage.js";
import {
  archivedAdvisoryLearnerIds,
  archivedAdvisoryLrns,
  excludeArchivedProfiles,
  excludeArchivedRosters,
} from "../../lib/learnerVisibility.js";
import { getEnv } from "../../config/env.js";
import {
  applyPdfColumnRatings,
  extractPdfRows,
  extractPdfText,
  extractSubjectsFromGrid,
  extractSubjectsFromGridShs,
  extractXlsxGrid,
  isShsForm,
  isXlsxUpload,
  tryWorker,
} from "./ocr-text.service.js";
import { isImageUpload, ocrFileToSubjects, pdfHasImages } from "./ocr-image.service.js";

// Photo OCR budget per file (tesseract WASM, background or slow requests).
const OCR_TIMEOUT_MS = 180_000;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + " timed out after " + ms + "ms")), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
import {
  extractIdentityFromCells,
  extractIdentityFromText,
  findMalformedLrn,
  type LearnerIdentity,
} from "./learner-identity.service.js";
import { matchLearnerCandidates } from "./learner-match.service.js";
import { buildDeficiencyMap, buildSubjectMap } from "./subject-map.service.js";
import {
  GRADE_LABEL,
  GRADE_ORDER,
  assertAdviserSf10Access,
  assertDeskAccess,
  assertRecordAccess,
  resolveGradeBand,
} from "../../modules/sf10/sf10.repository.js";
import { canUploadGradeLevel, deskForRole, deskForUpload } from "../../lib/roles.js";
import type { Sf10Context } from "./sf10.types.js";
import {
  renderAutoFillFile,
  type OriginalSf10File,
} from "./generated-file.service.js";

const SF10_PDF_MIME = "application/pdf";
const SF10_XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Fetch the registrar/record-keeper upload so auto-fill can derive a new file
 * in the same format. Returns null when the record has no file (or storage is
 * unreachable) — callers then fall back to the standard workbook.
 */
async function downloadOriginalSf10File(
  url: string | null | undefined,
): Promise<OriginalSf10File | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    const path = url.split(/[?#]/)[0] ?? url;
    const match = path.match(/\.([a-z0-9]+)$/i);
    const ext = match ? match[1].toLowerCase() : "";
    const headerMime = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    const mimeType =
      headerMime ||
      (ext === "pdf" ? SF10_PDF_MIME : ext === "xlsx" ? SF10_XLSX_MIME : "");
    return { buffer, ext, mimeType };
  } catch (e) {
    logger.warn({ err: e }, "[sf10-autofill] could not fetch the original file");
    return null;
  }
}

// Interactive-tx budget: hosted DB latency spikes past Prisma's 5s default.
const SF10_TX_OPTS = { timeout: 30_000, maxWait: 15_000 };

/**
 * LRNs of learners the advisory desks have archived. SF10 records no longer
 * join `StudentProfile`, so the archived-learner filter has to be expressed as
 * an LRN set instead of a relation clause.
 */
async function archivedLearnerLrns(): Promise<Set<string>> {
  const ids = await archivedAdvisoryLearnerIds();
  return new Set(await archivedAdvisoryLrns(ids));
}

const GRADE_SEQUENCE = ["G7", "G8", "G9", "G10", "G11", "G12"] as const;

/**
 * Highest grade level the file itself classifies (its JHS/SHS blocks), or the
 * grades its subject rows are tagged with. This is what keys the record's desk
 * band and grade tables when no learner account exists to ask.
 */
function highestGradeFromSubjects(
  subjects: Array<{ gradeLevel?: string | null }>,
  learner?: LearnerIdentity | null,
): string | null {
  const found = new Set<string>();
  for (const s of subjects) {
    const g = typeof s.gradeLevel === "string" ? s.gradeLevel.toUpperCase() : "";
    if ((GRADE_SEQUENCE as readonly string[]).includes(g)) found.add(g);
  }
  if (found.size === 0 && learner) {
    // Fall through to nothing — the caller decides the fallback.
  }
  let best: string | null = null;
  for (const g of found) {
    if (best === null || GRADE_SEQUENCE.indexOf(g as never) > GRADE_SEQUENCE.indexOf(best as never)) {
      best = g;
    }
  }
  return best;
}

/** Grade level stored on the record, or the highest one its payload mentions. */
function recordGradeOf(
  record: { gradeLevel: string | null; ocrExtractedData: unknown },
): string | null {
  if (record.gradeLevel) return record.gradeLevel;
  const payload = record.ocrExtractedData as unknown as OcrPayload | null;
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.subjects)) return null;
  return highestGradeFromSubjects(payload.subjects);
}

export async function getSummary() {
  const archivedLrns = await archivedLearnerLrns();
  const records = await prisma.sf10Record.findMany({
    where: archivedLrns.size > 0 ? { lrn: { notIn: [...archivedLrns] } } : {},
    select: { lrn: true, gradeLevel: true, status: true },
  });

  const byGrade: Record<
    string,
    { attach: number; available: number; missing: number; released: number }
  > = {};
  for (const g of GRADE_ORDER) byGrade[g] = { attach: 0, available: 0, missing: 0, released: 0 };

  const filedLrns = new Set(records.map((r) => r.lrn));
  for (const r of records) {
    if (!r.gradeLevel) continue;
    const g = String(r.gradeLevel);
    if (!byGrade[g]) byGrade[g] = { attach: 0, available: 0, missing: 0, released: 0 };
    byGrade[g][r.status] += 1;
  }

  // "Missing" = an enrolled learner (account or roster-only) whose LRN has no
  // file on record. The store is keyed by LRN, so this is an LRN comparison.
  const archivedLearners = await archivedAdvisoryLearnerIds();
  const [profiles, rosterLrns] = await Promise.all([
    prisma.studentProfile.findMany({
      where: excludeArchivedProfiles(archivedLearners),
      select: { lrn: true, gradeLevel: true },
    }),
    prisma.studentRoster.findMany({
      where: excludeArchivedRosters(archivedLearners),
      select: { lrn: true, gradeLevel: true },
    }),
  ]);
  const seen = new Set<string>();
  for (const p of profiles) {
    if (filedLrns.has(p.lrn) || seen.has(p.lrn)) continue;
    seen.add(p.lrn);
    const g = String(p.gradeLevel);
    if (!byGrade[g]) byGrade[g] = { attach: 0, available: 0, missing: 0, released: 0 };
    byGrade[g].missing += 1;
  }
  for (const r of rosterLrns) {
    if (filedLrns.has(r.lrn) || seen.has(r.lrn)) continue;
    seen.add(r.lrn);
    const g = String(r.gradeLevel);
    if (!byGrade[g]) byGrade[g] = { attach: 0, available: 0, missing: 0, released: 0 };
    byGrade[g].missing += 1;
  }

  const levels = GRADE_ORDER.map((g) => ({ grade: GRADE_LABEL[g], ...byGrade[g] }));
  return { levels };
}

export interface RecordsQuery {
  desk: "registrar" | "record_keeper" | null;
  page: number;
  pageSize: number;
  q: string;
  /** `review` = every record still in the verify/validate pipeline. */
  status: "attach" | "available" | "released" | "review" | null;
}

export async function listRecords(query: RecordsQuery) {
  const { desk, page, pageSize, q, status } = query;
  const archivedLrns = await archivedLearnerLrns();
  // Each desk sees only the records it filed — never the other desk's.
  const deskWhere =
    desk != null
      ? ({ desk } as Prisma.Sf10RecordWhereInput)
      : ({} as Prisma.Sf10RecordWhereInput);
  const archivedWhere: Prisma.Sf10RecordWhereInput =
    archivedLrns.size > 0 ? { lrn: { notIn: [...archivedLrns] } } : {};

  const where: Prisma.Sf10RecordWhereInput = {
    ...deskWhere,
    ...archivedWhere,
    ...(status
      ? status === "review"
        ? { status: { in: ["attach", "available"] as const } }
        : { status }
      : {}),
    ...(q
      ? {
          OR: [
            { learnerName: { contains: q, mode: "insensitive" } },
            { lrn: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, counts, records] = await Promise.all([
    prisma.sf10Record.count({ where }),
    prisma.sf10Record.groupBy({
      by: ["status"],
      where: { ...deskWhere, ...archivedWhere },
      _count: { _all: true },
    }),
    prisma.sf10Record.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        lrn: true,
        learnerName: true,
        gradeLevel: true,
        desk: true,
        source: true,
        status: true,
        uploadedFileUrl: true,
        uploadedAt: true,
        verifiedBy: true,
        verifiedAt: true,
        validatedBy: true,
        validatedAt: true,
        releasedAt: true,
        archivedAt: true,
        currentVersion: true,
        updatedAt: true,
      },
    }),
  ]);
  const countBy = { attach: 0, available: 0, released: 0 };
  for (const c of counts) countBy[c.status] = c._count._all;

  // Adviser access is a separate grant (adviser-access desk), not an SF10
  // lifecycle step — surface it per record so the board never mistakes a
  // granted read-access for a cross-school release. A grant is either
  // per-LRN (approvedLrns) or a whole-request approval, whose section roster
  // contributes the covered LRNs.
  const pageLrns = records.map((r) => r.lrn);
  // Section is display-only context borrowed from the owning profile when the
  // LRN has one; the record itself stays LRN-keyed and profile-independent.
  const sectionRows =
    pageLrns.length > 0
      ? await prisma.studentProfile.findMany({
          where: { lrn: { in: pageLrns } },
          select: { lrn: true, section: { select: { name: true } } },
        })
      : [];
  const sectionByLrn = new Map(
    sectionRows.map((r) => [r.lrn, r.section?.name ?? "—"]),
  );
  const accessRows =
    pageLrns.length > 0
      ? await prisma.adviserSf10AccessRequest.findMany({
          where: { OR: [{ approvedLrns: { hasSome: pageLrns } }, { status: "approved" }] },
          select: { approvedLrns: true, sectionId: true, status: true },
        })
      : [];
  const accessLrns = new Set(accessRows.flatMap((r) => r.approvedLrns ?? []));
  const approvedSectionIds = [
    ...new Set(accessRows.filter((r) => r.status === "approved").map((r) => r.sectionId)),
  ];
  if (approvedSectionIds.length > 0) {
    const [secProfiles, secRoster] = await Promise.all([
      prisma.studentProfile.findMany({
        where: { sectionId: { in: approvedSectionIds } },
        select: { lrn: true },
      }),
      prisma.studentRoster.findMany({
        where: { sectionId: { in: approvedSectionIds } },
        select: { lrn: true },
      }),
    ]);
    for (const r of [...secProfiles, ...secRoster]) accessLrns.add(r.lrn);
  }

  return {
    records: records.map((r) => ({
      id: r.id,
      desk: r.desk,
      lrn: r.lrn,
      fullName: r.learnerName?.trim() ? r.learnerName : r.lrn,
      gradeLevel: r.gradeLevel ? String(r.gradeLevel) : null,
      section: sectionByLrn.get(r.lrn) ?? "—",
      source: r.source,
      status: r.status,
      uploadedFileUrl: r.uploadedFileUrl,
      uploadedAt: r.uploadedAt,
      verifiedBy: r.verifiedBy,
      verifiedAt: r.verifiedAt,
      validatedBy: r.validatedBy,
      validatedAt: r.validatedAt,
      releasedAt: r.releasedAt,
      archivedAt: r.archivedAt,
      currentVersion: r.currentVersion,
      updatedAt: r.updatedAt,
      adviserAccess: accessLrns.has(r.lrn),
    })),
    total,
    page,
    pageSize,
    counts: { ...countBy, total: countBy.attach + countBy.available + countBy.released },
  };
}

export interface OcrSubjectPayload {
  rawName: string;
  norm: string;
  grade?: number | null;
  /** Final rating. Null/0 = blank → NOT TAKEN (policy); any score = taken. */
  rating?: number | null;
  /** Grade the row belongs to (G7..G12). Null = untagged → current grade only. */
  gradeLevel?: string | null;
  /** Quarterly ratings Q1–Q4 in column order, if read. */
  quarters?: Array<number | null> | null;
  /** SHS only: per-semester finals [1st sem, 2nd sem], if read. */
  semFinals?: Array<number | null> | null;
  /** PASSED / FAILED … as printed, if read. */
  remarks?: string | null;
}

export interface OcrLearnerPayload {
  lrn: string | null;
  lastName: string | null;
  firstName: string | null;
  middleName: string | null;
  suffix: string | null;
  fullName: string | null;
}

export interface OcrPayload {
  subjects: OcrSubjectPayload[];
  /** Learner read from the file itself (Learner's Information block). */
  learner: OcrLearnerPayload | null;
  rawTextPreview?: string;
  confidence: number;
  engine: string;
  ocrAt: string;
  needsReview: boolean;
  /** Photo OCR state: "processing" fills subjects in later via local OCR. */
  ocrStatus?: "ready" | "processing";
  /** File rendered from this payload (auto-fill), kept with the version. */
  generatedFileUrl?: string;
  /** Spreadsheet render of the same auto-fill, kept beside the PDF. */
  generatedXlsxUrl?: string;
}

/**
 * How long a "processing" payload may stay unresolved before it is treated as
 * settled. Background OCR is capped at OCR_TIMEOUT_MS, so a payload older than
 * that budget belongs to a job that will never finish (the process restarted,
 * the worker died, the upload was replaced) — reporting "processing" forever
 * would keep the desk spinning on a file that is already stored.
 */
const OCR_STALE_MS = OCR_TIMEOUT_MS + 60_000;

/**
 * Stored OCR state with a staleness guard. "ready" unless the payload says
 * "processing" *and* that job is still inside its own time budget; an empty or
 * unknown payload is ready (nothing was queued for it). `needsReview` stays
 * true on an empty payload, so a failed read surfaces as "review this", not as
 * an endless progress strip.
 */
function resolveOcrStatus(payload: OcrPayload | null | undefined): "ready" | "processing" {
  if (!payload || typeof payload !== "object") return "ready";
  if (payload.ocrStatus !== "processing") return "ready";
  const ocrAt = typeof payload.ocrAt === "string" ? Date.parse(payload.ocrAt) : Number.NaN;
  if (!Number.isFinite(ocrAt)) return "ready";
  return Date.now() - ocrAt < OCR_STALE_MS ? "processing" : "ready";
}

async function storeOcrPayload(
  recordId: string,
  userId: string,
  payload: OcrPayload,
  reason: string,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const record = await tx.sf10Record.findUnique({
      where: { id: recordId },
      select: { id: true, ocrExtractedData: true, currentVersion: true },
    });
    if (!record) return 0;
    // `currentVersion` can lag behind the version table on records uploaded by
    // the older upload path, so take the higher of the two as the base.
    const latest = await tx.sf10RecordVersion.findFirst({
      where: { sf10RecordId: recordId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextVersion = Math.max(record.currentVersion, latest?.versionNumber ?? 0) + 1;
    await tx.sf10Record.update({
      where: { id: recordId },
      data: {
        ocrExtractedData: payload as unknown as Prisma.InputJsonValue,
        currentVersion: nextVersion,
      },
    });
    await tx.sf10RecordVersion.create({
      data: {
        sf10RecordId: recordId,
        versionNumber: nextVersion,
        dataSnapshot: payload as unknown as Prisma.InputJsonValue,
        changedBy: userId,
        changeReason: reason,
      },
    });
    await tx.auditLog.create({
      data: {
        userId,
        actionType: "sf10_update",
        sourceTable: "sf10_records",
        sourceId: recordId,
        reason,
      },
    });
    return nextVersion;
  }, SF10_TX_OPTS);
}

export interface LocalExtraction {
  payload: OcrPayload;
  subjects: OcrSubjectPayload[];
  learner: LearnerIdentity;
  rawText: string;
}

/**
 * Grades the registrar's desk owns. An SF10 covers every year, but the
 * registrar only files the SHS (G11/G12) rows — JHS rows belong to the
 * record keeper. Untagged rows stay: the reader could not prove they are out
 * of scope, and dropping them would silently lose grades still on the form.
 */
const REGISTRAR_GRADE_SCOPE = new Set(["G11", "G12"]);

function inUploadGradeScope(
  subject: { gradeLevel?: string | null },
  role: string,
): boolean {
  return role !== "registrar" || !subject.gradeLevel || REGISTRAR_GRADE_SCOPE.has(subject.gradeLevel);
}

/** Drop out-of-band subject rows from an extracted payload (registrar = G11/G12 only). */
function scopePayloadSubjects(payload: OcrPayload, role: string): OcrPayload {
  const subjects = payload.subjects.filter((s) => inUploadGradeScope(s, role));
  return {
    ...payload,
    subjects,
    needsReview: subjects.length === 0,
  };
}

/**
 * Extraction-first: read subjects + learner off the file itself (XLSX cells
 * or PDF text — no OCR worker needed), ready to store synchronously.
 */
export async function buildLocalPayload(file: {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}): Promise<LocalExtraction> {
  if (isXlsxUpload(file.mimetype, file.originalname)) {
    const grid = await extractXlsxGrid(file.buffer);
    const subjects = (isShsForm(grid) ? extractSubjectsFromGridShs(grid) : extractSubjectsFromGrid(grid)).map((s) => ({
      rawName: s.rawName,
      norm: s.norm,
      grade: s.rating,
      rating: s.rating,
      gradeLevel: s.gradeLevel,
      quarters: s.quarters,
      semFinals: s.semFinals ?? null,
      remarks: s.remarks,
    }));
    const learner = extractIdentityFromCells(grid);
    const rawText = grid.map((r) => r.join(" ")).join("\n").slice(0, 20_000);
    const payload: OcrPayload = {
      subjects,
      learner,
      rawTextPreview: rawText.slice(0, 2000),
      confidence: rawText.length > 20 ? 0.9 : 0.2,
      engine: "local-xlsx-v1",
      ocrAt: new Date().toISOString(),
      needsReview: subjects.length === 0,
    };
    return { payload, subjects, learner, rawText };
  }
  if (file.mimetype === "application/pdf") {
    const rawText = extractPdfText(file.buffer);
    const { extractRatedSubjectsFromText } = await import("./subject-aliases.js");
    // Flat text loses the column a grade sits in (Q4 vs FINAL RATING), so the
    // positioned rows re-assign every value to its real quarter/final column.
    const rated = applyPdfColumnRatings(
      extractRatedSubjectsFromText(rawText),
      extractPdfRows(file.buffer),
    );
    const subjects = rated.map((s) => ({
      rawName: s.rawName,
      norm: s.norm,
      grade: s.rating,
      rating: s.rating,
      gradeLevel: s.gradeLevel,
      quarters: s.quarters,
      remarks: s.remarks,
    }));
    const learner = extractIdentityFromText(rawText);
    // No digital text but embedded photos: local OCR fills this in.
    const needsPhotoOcr = subjects.length === 0 && pdfHasImages(file.buffer);
    const payload: OcrPayload = {
      subjects,
      learner,
      rawTextPreview: rawText.slice(0, 2000),
      confidence: rawText.length > 50 ? 0.65 : 0.2,
      engine: "local-pdf-text-v1",
      ocrAt: new Date().toISOString(),
      needsReview: subjects.length === 0,
      ocrStatus: needsPhotoOcr ? "processing" : "ready",
    };
    return { payload, subjects, learner, rawText };
  }
  if (isImageUpload(file.mimetype, file.originalname)) {
    // Phone/direct photos: subjects arrive via background local OCR.
    const learner: LearnerIdentity = {
      lrn: null,
      lastName: null,
      firstName: null,
      middleName: null,
      suffix: null,
      fullName: null,
      confidence: 0,
    };
    const payload: OcrPayload = {
      subjects: [],
      learner,
      confidence: 0,
      engine: "local-ocr-queued",
      ocrAt: new Date().toISOString(),
      needsReview: true,
      ocrStatus: "processing",
    };
    return { payload, subjects: [], learner, rawText: "" };
  }
  const learner: LearnerIdentity = {
    lrn: null,
    lastName: null,
    firstName: null,
    middleName: null,
    suffix: null,
    fullName: null,
    confidence: 0,
  };
  const payload: OcrPayload = {
    subjects: [],
    learner,
    confidence: 0,
    engine: "none-image-needs-worker",
    ocrAt: new Date().toISOString(),
    needsReview: true,
    ocrStatus: "ready",
  };
  return { payload, subjects: [], learner, rawText: "" };
}

/**
 * Worker enrichment for files local extraction cannot read (scanned
 * images/PDFs) — fills the payload later when OCR_WORKER_URL is set.
 */
function runWorkerEnrichment(input: {
  recordId: string;
  userId: string;
  role: string;
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}) {
  void (async () => {
    try {
      const worker = await tryWorker(input.buffer, input.mimetype, input.originalname);
      if (!worker) return;
      const record = await prisma.sf10Record.findUnique({
        where: { id: input.recordId },
        select: { ocrExtractedData: true },
      });
      const prior = record?.ocrExtractedData as unknown as OcrPayload | null;
      const { extractRatedSubjectsFromText } = await import("./subject-aliases.js");
      const subjects = extractRatedSubjectsFromText(worker.rawText).map((s) => ({
        rawName: s.rawName,
        norm: s.norm,
        grade: s.rating,
        rating: s.rating,
        gradeLevel: s.gradeLevel,
        quarters: s.quarters,
        remarks: s.remarks,
      }));
      await storeOcrPayload(
        input.recordId,
        input.userId,
        scopePayloadSubjects(
          {
            subjects,
            learner: prior && typeof prior === "object" ? (prior.learner ?? null) : null,
            rawTextPreview: worker.rawText.slice(0, 2000),
            confidence: worker.confidence,
            engine: worker.engine,
            ocrAt: new Date().toISOString(),
            needsReview: subjects.length === 0,
          },
          input.role,
        ),
        "SF10 worker OCR enrichment",
      );
    } catch (e) {
      logger.warn({ err: e, recordId: input.recordId }, "[sf10-ocr] worker enrichment failed");
    }
  })();
}

/**
 * Background photo OCR for files stored as "processing" (scanned PDFs and
 * direct photos). Fills subjects + learner, then the detail page stops
 * polling on its own. Failures land in needs-review instead of hanging.
 */
function runLocalOcr(input: {
  recordId: string;
  userId: string;
  role: string;
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}) {
  void (async () => {
    try {
      const result = await withTimeout(
        ocrFileToSubjects({ buffer: input.buffer, mimetype: input.mimetype, originalname: input.originalname }),
        OCR_TIMEOUT_MS,
        "photo OCR",
      );
      const record = await prisma.sf10Record.findUnique({
        where: { id: input.recordId },
        select: { ocrExtractedData: true },
      });
      const prior = record?.ocrExtractedData as unknown as OcrPayload | null;
      if (prior && Array.isArray(prior.subjects) && prior.subjects.length > 0) {
        // Subjects are already on the record — only the flag can still be
        // waiting. Settle it so the report stops showing a progress strip for
        // a file that has already been read.
        if (prior.ocrStatus === "processing") {
          await prisma.sf10Record.update({
            where: { id: input.recordId },
            data: {
              ocrExtractedData: { ...prior, ocrStatus: "ready" } as unknown as Prisma.InputJsonValue,
            },
          });
        }
        return;
      }
      if (!result || (result.subjects.length === 0 && !result.learner.lrn)) {
        await storeOcrPayload(
          input.recordId,
          input.userId,
          {
            subjects: [],
            learner: prior && typeof prior === "object" ? (prior.learner ?? null) : null,
            confidence: 0,
            engine: "local-ocr-failed",
            ocrAt: new Date().toISOString(),
            needsReview: true,
            ocrStatus: "ready",
          },
          "SF10 photo OCR found nothing readable",
        );
        return;
      }
      await storeOcrPayload(
        input.recordId,
        input.userId,
        scopePayloadSubjects(
          {
            subjects: result.subjects,
            learner: {
              lrn: result.learner.lrn,
              lastName: result.learner.lastName,
              firstName: result.learner.firstName,
              middleName: result.learner.middleName,
              suffix: result.learner.suffix,
              fullName: result.learner.fullName,
            },
            rawTextPreview: result.rawText.slice(0, 2000),
            confidence: result.confidence,
            engine: "local-ocr-tesseract-v1",
            ocrAt: new Date().toISOString(),
            needsReview: result.subjects.length === 0,
            ocrStatus: "ready",
          },
          input.role,
        ),
        "SF10 photo OCR",
      );
    } catch (e) {
      logger.warn({ err: e, recordId: input.recordId }, "[sf10-ocr] local OCR enrichment failed");
      try {
        await storeOcrPayload(
          input.recordId,
          input.userId,
          {
            subjects: [],
            learner: null,
            confidence: 0,
            engine: "local-ocr-failed",
            ocrAt: new Date().toISOString(),
            needsReview: true,
            ocrStatus: "ready",
          },
          "SF10 photo OCR failed",
        );
      } catch {
        // Record already shows needs-review; nothing more to do.
      }
    }
  })();
}

export interface UploadInput {
  studentId: string;
  file: { buffer: Buffer; originalname: string; mimetype: string };
}

/**
 * Upload-first learner detection: extract LRN + 4-part name from the file
 * itself, then match against enrolled profiles. No rows are written.
 */
export async function analyzeUpload(
  ctx: Sf10Context,
  file: { buffer: Buffer; originalname: string; mimetype: string },
) {
  let learner = isXlsxUpload(file.mimetype, file.originalname)
    ? extractIdentityFromCells(await extractXlsxGrid(file.buffer))
    : extractIdentityFromText(extractPdfText(file.buffer));
  if (!learner.lrn && !learner.fullName) {
    try {
      const ocr = await withTimeout(ocrFileToSubjects(file), OCR_TIMEOUT_MS, "photo OCR");
      if (ocr && (ocr.subjects.length > 0 || ocr.learner.lrn)) learner = ocr.learner;
    } catch (e) {
      logger.warn({ err: e }, "[sf10-ocr] analyze photo OCR failed");
    }
  }
  const { candidates, rosterOnlyLrn } = await matchLearnerCandidates(
    { userId: ctx.userId, role: ctx.role },
    learner,
  );
  return { learner, candidates, rosterOnlyLrn };
}

export async function uploadRecord(ctx: Sf10Context, input: UploadInput) {
  const { studentId, file } = input;
  if (!studentId) throw new AppError(400, "BAD_REQUEST", "studentId is required");

  const student = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: { userId: true, lrn: true, gradeLevel: true, user: { select: { fullName: true } } },
  });
  if (!student) throw new AppError(404, "NOT_FOUND", "Student not found");

  const isRegistrar = ctx.role === "registrar";

  const band = await resolveGradeBand(ctx.role, ctx.userId);
  if (band.length > 0 && !band.includes(student.gradeLevel)) {
    throw new AppError(403, "GRADE_SCOPE", "You do not handle this student's grade level");
  }

  const ext = file.originalname.split(".").pop() ?? "pdf";
  const path = sf10ObjectPath(student.lrn, ext);

  // Extraction first: read subjects + learner off the file before anything
  // is named or stored.
  const local = await buildLocalPayload(file);
  const fileUrl = await uploadFile(file.buffer, path, file.mimetype, getSf10Bucket());
  // The owner picker wins: this path exists to correct a misread LRN. The
  // record is still stored under the LRN (its identity), never an account id.
  // Grade comes from the whole form; the stored subjects follow the desk
  // scope (registrar reads only the SHS rows).
  const fileGrade = highestGradeFromSubjects(local.subjects, local.learner);
  local.payload = scopePayloadSubjects(local.payload, ctx.role);
  local.subjects = local.payload.subjects;

  const source = isRegistrar ? "manual" : "ocr_upload";
  const changeReason = isRegistrar ? "Manual registrar upload" : "Initial OCR upload";
  const auditReason = isRegistrar ? "SF10 uploaded by registrar" : "SF10 OCR upload";

  // Atomic: record (with extracted payload) + version + audit in one tx.
  // Filed under the uploader's own desk (one record per LRN per desk).
  const record = await prisma.$transaction(async (tx) => {
    const row = await storeSf10UploadTx(tx, {
      userId: ctx.userId,
      lrn: student.lrn,
      learnerName: local.learner?.fullName ?? student.user.fullName,
      gradeLevel: (fileGrade ?? String(student.gradeLevel)) as never,
      desk: deskForUpload(ctx.role, String(student.gradeLevel)),
      fileUrl,
      source,
      changeReason,
      auditReason,
      payload: local.payload,
    });
    return row;
  }, SF10_TX_OPTS);

  const ocrStatus = local.payload.ocrStatus ?? "ready";
  if (local.payload.ocrStatus === "processing") {
    runLocalOcr({
      recordId: record.id,
      userId: ctx.userId,
      role: ctx.role,
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
  }
  if (getEnv().OCR_WORKER_URL?.trim() && local.subjects.length === 0) {
    runWorkerEnrichment({
      recordId: record.id,
      userId: ctx.userId,
      role: ctx.role,
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
  }

  return {
    id: record.id,
    source: record.source,
    uploadedFileUrl: fileUrl,
    ocrStatus,
    learner: local.learner,
  };
}

type Sf10TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function storeSf10UploadTx(
  tx: Sf10TxClient,
  input: {
    userId: string;
    lrn: string;
    learnerName: string | null;
    gradeLevel: string | null;
    desk: "registrar" | "record_keeper";
    fileUrl: string;
    source: "manual" | "ocr_upload" | "auto_populated";
    changeReason: string;
    auditReason: string;
    payload?: OcrPayload | null;
  },
) {
  // One OPEN record per (LRN, desk): each desk files and keeps its own file.
  // The LRN is the record's identity — no learner account is referenced or
  // made. A released record is archived, so a later school year files into a
  // fresh open row instead of rewriting the vault copy (the partial unique
  // index `Sf10Record_open_lrn_desk_key` enforces exactly one open row).
  const open = await tx.sf10Record.findFirst({
    where: { lrn: input.lrn, desk: input.desk, archivedAt: null },
    select: { id: true },
  });
  const row = open
    ? await tx.sf10Record.update({
        where: { id: open.id },
        data: {
          learnerName: input.learnerName ?? undefined,
          gradeLevel: (input.gradeLevel ?? undefined) as never,
          source: input.source,
          uploadedFileUrl: input.fileUrl,
          uploadedAt: new Date(),
          // Re-uploads stay stored as-is too — never kicked back to approvals.
          status: "attach",
          verifiedBy: null,
          verifiedAt: null,
          validatedBy: null,
          validatedAt: null,
          releasedAt: null,
          archivedAt: null,
          ...(input.payload ? { ocrExtractedData: input.payload as unknown as Prisma.InputJsonValue } : {}),
        },
      })
    : await tx.sf10Record.create({
        data: {
          lrn: input.lrn,
          learnerName: input.learnerName,
          gradeLevel: input.gradeLevel as never,
          desk: input.desk,
          source: input.source,
          // Storage model: an upload is stored as-is (attached). No approvals,
          // no middle state — release archives it straight from attached.
          status: "attach",
          uploadedFileUrl: input.fileUrl,
          uploadedAt: new Date(),
          validatedBy: null,
          validatedAt: null,
          ...(input.payload ? { ocrExtractedData: input.payload as unknown as Prisma.InputJsonValue } : {}),
        },
      });
  const existing = await tx.sf10RecordVersion.count({ where: { sf10RecordId: row.id } });
  const nextVersion = existing + 1;
  await tx.sf10RecordVersion.create({
    data: {
      sf10RecordId: row.id,
      versionNumber: nextVersion,
      // The snapshot carries the file this version was filed from, so a later
      // re-upload doesn't rewrite the scan an older version points at.
      dataSnapshot: {
        ...((row.ocrExtractedData as object) ?? {}),
        uploadedFileUrl: input.fileUrl,
      },
      changedBy: input.userId,
      changeReason: input.changeReason,
    },
  });
  // Keep the record's pointer in sync so the next storeOcrPayload (auto-fill,
  // manual correction) appends a genuinely new version instead of reusing this
  // number and leaving `currentVersion` stale.
  await tx.sf10Record.update({
    where: { id: row.id },
    data: { currentVersion: nextVersion },
  });
  await tx.auditLog.create({
    data: {
      userId: input.userId,
      actionType: "sf10_update",
      sourceTable: "sf10_records",
      sourceId: row.id,
      reason: input.auditReason,
    },
  });
  return { ...row, currentVersion: nextVersion };
}

const PROVISION_GRADES = ["G7", "G8", "G9", "G10", "G11", "G12"];

async function summarizeDeficiencies(
  subjects: OcrSubjectPayload[],
  studentGrade: string,
) {
  const idx = PROVISION_GRADES.indexOf(studentGrade);
  const grades = (idx >= 0 ? PROVISION_GRADES.slice(0, idx + 1) : [studentGrade]) as never[];
  const catalog = await prisma.subject.findMany({
    where: { gradeLevel: { in: grades } },
    orderBy: [{ gradeLevel: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, gradeLevel: true, category: true },
  });
  const map = buildDeficiencyMap(
    catalog.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      gradeLevel: String(s.gradeLevel),
      category: String(s.category),
    })),
    subjects.map((s) => ({
      rawName: s.rawName,
      norm: s.norm,
      rating: s.rating ?? s.grade ?? null,
      gradeLevel: s.gradeLevel ?? null,
      quarters: s.quarters ?? null,
      semFinals: s.semFinals ?? null,
      remarks: s.remarks ?? null,
    })),
    studentGrade,
  );
  return map.deficiencies;
}

/**
 * No-picker upload. Extraction runs first: subjects + learner are read off
 * the file, and the LRN written on it is the record's identity. Uploading is
 * storage, never enrolment — no student/user rows are created or required.
 * A file may be filed for a learner the school has never enrolled: the record
 * waits under its LRN and is matched to an adviser's request by that LRN.
 */
export async function uploadAuto(
  ctx: Sf10Context,
  input: {
    file: { buffer: Buffer; originalname: string; mimetype: string };
  },
) {
  const { file } = input;
  // 1) Extraction first — the learner identity (LRN) and the subjects come
  // from the file itself, never from a picker.
  const local = await buildLocalPayload(file);
  if (local.subjects.length === 0) {
    // Scanned PDF or direct photo: read it now (slow) so the LRN and the
    // subjects can still be read off the file.
    try {
      const ocr = await withTimeout(ocrFileToSubjects(file), OCR_TIMEOUT_MS, "photo OCR");
      if (ocr && (ocr.subjects.length > 0 || ocr.learner.lrn)) {
        local.subjects = ocr.subjects;
        local.learner = ocr.learner;
        local.rawText = ocr.rawText;
        local.payload = {
          subjects: ocr.subjects,
          learner: {
            lrn: ocr.learner.lrn,
            lastName: ocr.learner.lastName,
            firstName: ocr.learner.firstName,
            middleName: ocr.learner.middleName,
            suffix: ocr.learner.suffix,
            fullName: ocr.learner.fullName,
          },
          rawTextPreview: ocr.rawText.slice(0, 2000),
          confidence: ocr.confidence,
          engine: "local-ocr-tesseract-v1",
          ocrAt: new Date().toISOString(),
          needsReview: ocr.subjects.length === 0,
          ocrStatus: "ready",
        };
      }
    } catch (e) {
      logger.warn({ err: e }, "[sf10-ocr] upload photo OCR failed");
    }
  }
  // Grade detection reads the whole form (a JHS-completer SF10 still opens the
  // registrar's SHS record); the stored subjects follow the desk scope.
  const detectedGrade = highestGradeFromSubjects(local.subjects, local.learner);
  local.payload = scopePayloadSubjects(local.payload, ctx.role);
  local.subjects = local.payload.subjects;
  const { learner } = local;

  // The LRN is the only key the store needs. Nothing is created from an
  // upload and no account has to exist for the learner.
  if (!learner.lrn) {
    // Name the digit run that was probably meant to be the LRN — "no LRN" is
    // otherwise confusing when the form visibly has one (a 11-digit entry, or a
    // leading zero Excel stored as a number).
    const malformed = findMalformedLrn(local.rawText);
    throw new AppError(
      409,
      "NEEDS_LRN",
      malformed
        ? `The LRN "${malformed}" has ${malformed.length} digits — a DepEd LRN must be exactly 12 digits. Correct it in the file (keep any leading zero as text) and upload again.`
        : "No LRN could be read from the file — an SF10 is stored under the LRN written on it.",
    );
  }
  const lrn = learner.lrn;

  // Optional context only: when the learner does have a row (account or
  // roster) we can borrow its grade for the desk band. It never gates the
  // upload and is never rewritten.
  const [student, rosterRow] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { lrn },
      select: { gradeLevel: true, user: { select: { fullName: true } } },
    }),
    prisma.studentRoster.findFirst({
      where: { lrn },
      select: { gradeLevel: true, fullName: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const fileGrade = detectedGrade;
  const learnerName =
    learner.fullName ?? student?.user.fullName ?? rosterRow?.fullName ?? null;
  const gradeLevel =
    fileGrade ??
    (student ? String(student.gradeLevel) : rosterRow ? String(rosterRow.gradeLevel) : null);

  const isRegistrar = ctx.role === "registrar";
  const source = isRegistrar ? "manual" : "ocr_upload";
  const ext = file.originalname.split(".").pop() ?? "pdf";
  const band = await resolveGradeBand(ctx.role, ctx.userId);
  // Without a grade on the file the desk is simply the uploader's own — the
  // band gate only applies when the file says which grade it belongs to.
  if (gradeLevel) {
    if (!canUploadGradeLevel(ctx.role, band as string[], gradeLevel)) {
      throw new AppError(403, "GRADE_SCOPE", "This record's grade level is outside your grade band");
    }
  }
  const desk = gradeLevel
    ? deskForUpload(ctx.role, gradeLevel)
    : (deskForRole(ctx.role) ?? "record_keeper");

  const fileUrl = await uploadFile(
    file.buffer,
    sf10ObjectPath(lrn, ext),
    file.mimetype,
    getSf10Bucket(),
  );
  const record = await prisma.$transaction(async (tx) => {
    return storeSf10UploadTx(tx, {
      userId: ctx.userId,
      lrn,
      learnerName,
      gradeLevel,
      desk,
      fileUrl,
      source,
      changeReason: "SF10 upload (filed by LRN)",
      auditReason: `SF10 stored for LRN ${lrn}${learnerName ? ` (${learnerName})` : ""}`,
      payload: local.payload,
    });
  }, SF10_TX_OPTS);
  if (local.payload.ocrStatus === "processing") {
    runLocalOcr({
      recordId: record.id,
      userId: ctx.userId,
      role: ctx.role,
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
  }
  if (getEnv().OCR_WORKER_URL?.trim() && local.subjects.length === 0) {
    runWorkerEnrichment({
      recordId: record.id,
      userId: ctx.userId,
      role: ctx.role,
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
  }
  const deficiencies = gradeLevel ? await summarizeDeficiencies(local.subjects, gradeLevel) : [];
  return {
    id: record.id,
    source: record.source,
    uploadedFileUrl: fileUrl,
    ocrStatus: local.payload.ocrStatus ?? "ready",
    // Always false: an upload stores a file, it never adds a learner.
    studentCreated: false,
    learner,
    lrn,
    learnerName,
    // Whether the LRN already belongs to a learner the school has on file —
    // informational only; the file is stored either way.
    matched: student
      ? { kind: "lrn-exact", score: 100, fullName: student.user.fullName }
      : rosterRow
        ? { kind: "roster-lrn", score: 100, fullName: rosterRow.fullName }
        : { kind: "no-account", score: 0, fullName: learnerName },
    gradeLevel,
    deficiencies,
    // Extraction summary for the upload desk: what the reader pulled out of
    // the file, so the queue row can show real work instead of a spinner.
    subjectsRead: local.subjects.length,
    engine: local.payload.engine,
    confidence: local.payload.confidence,
  };
}

export async function listVersions(ctx: Sf10Context, recordId: string) {
  const record = await assertRecordAccess(recordId, ctx);
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  const versions = await prisma.sf10RecordVersion.findMany({
    where: { sf10RecordId: recordId },
    orderBy: { versionNumber: "asc" },
    select: {
      versionNumber: true,
      changedBy: true,
      changeReason: true,
      changedAt: true,
      dataSnapshot: true,
    },
  });
  return {
    versions: versions.map((v) => {
      // The file each version holds: an auto-fill snapshot keeps its own
      // rendered file; uploads fall back to the file stored with the record
      // (and to the snapshot's copy of it when the record was re-uploaded
      // since, so an older version never shows the newer scan).
      const snapshot = (v.dataSnapshot ?? {}) as {
        generatedFileUrl?: unknown;
        uploadedFileUrl?: unknown;
      };
      const generated =
        typeof snapshot.generatedFileUrl === "string" && snapshot.generatedFileUrl.length > 0
          ? snapshot.generatedFileUrl
          : null;
      const uploaded =
        generated ??
        (typeof snapshot.uploadedFileUrl === "string" && snapshot.uploadedFileUrl.length > 0
          ? snapshot.uploadedFileUrl
          : record.uploadedFileUrl);
      return {
        versionNumber: v.versionNumber,
        changedBy: v.changedBy,
        changeReason: v.changeReason,
        changedAt: v.changedAt,
        fileUrl: uploaded,
        fileKind: generated ? ("generated" as const) : ("uploaded" as const),
      };
    }),
  };
}

export async function getOcrResult(ctx: Sf10Context, recordId: string) {
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      desk: true,
      ocrExtractedData: true,
      source: true,
      gradeLevel: true,
    },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  await assertDeskAccess(record.desk, ctx, recordGradeOf(record));
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  const payload = record.ocrExtractedData as unknown as OcrPayload | null;
  return {
    id: record.id,
    ocrExtractedData: record.ocrExtractedData,
    source: record.source,
    ocrStatus: resolveOcrStatus(payload),
  };
}

export async function updateOcrSubjects(
  ctx: Sf10Context,
  recordId: string,
  subjects: Array<{
    rawName: string;
    grade?: number | null;
    rating?: number | null;
    gradeLevel?: string | null;
    quarters?: Array<number | null> | null;
    remarks?: string | null;
  }>,
) {
  const record = await assertRecordAccess(recordId, ctx);
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  const validGrades = new Set(["G7", "G8", "G9", "G10", "G11", "G12"]);
  const cleanQuarters = (q: unknown): Array<number | null> | null => {
    if (!Array.isArray(q) || q.length !== 4) return null;
    if (!q.some((v) => typeof v === "number")) return null;
    return q.map((v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null));
  };
  const cleaned = subjects
    .map((s) => {
      const rating =
        typeof s.rating === "number" && Number.isFinite(s.rating)
          ? Math.round(s.rating)
          : typeof s.grade === "number" && Number.isFinite(s.grade)
            ? Math.round(s.grade)
            : null;
      const gradeLevel =
        typeof s.gradeLevel === "string" && validGrades.has(s.gradeLevel.toUpperCase())
          ? s.gradeLevel.toUpperCase()
          : null;
      const remarks =
        typeof s.remarks === "string" && s.remarks.trim() ? s.remarks.trim().slice(0, 20).toUpperCase() : null;
      return {
        rawName: String(s.rawName ?? "").trim().slice(0, 120),
        grade: rating,
        rating,
        gradeLevel,
        quarters: cleanQuarters(s.quarters),
        remarks,
      };
    })
    .filter((s) => s.rawName.length > 0)
    .slice(0, 120);
  if (cleaned.length === 0) throw new AppError(400, "BAD_REQUEST", "At least one subject is required");
  const { normalizeSubjectName } = await import("./subject-aliases.js");
  const prior = record.ocrExtractedData as unknown as OcrPayload | null;
  const payload: OcrPayload = {
    subjects: cleaned.map((s) => ({
      rawName: s.rawName,
      norm: normalizeSubjectName(s.rawName),
      grade: s.grade,
      rating: s.rating,
      gradeLevel: s.gradeLevel,
      quarters: s.quarters,
      remarks: s.remarks,
    })),
    learner: prior && typeof prior === "object" ? (prior.learner ?? null) : null,
    confidence: 1,
    engine: "manual-correction",
    ocrStatus: "ready",
    ocrAt: new Date().toISOString(),
    needsReview: false,
  };
  await storeOcrPayload(record.id, ctx.userId, payload, "SF10 subjects corrected manually");
  return { id: record.id, subjects: payload.subjects };
}

export interface AutoFillWriteResult {
  recordId: string;
  version: number;
  status: string;
  replaced: number;
  added: number;
  wasVerified: boolean;
  /** Grades matched the last auto-fill, so no new version was appended. */
  unchanged?: boolean;
  /** The write went into a new open record opened from a released one. */
  carriedForward?: boolean;
}

/**
 * Start this school year's SF10 for a learner whose previous form is already
 * released into the vault.
 *
 * A released record is the archival copy for that year and is never rewritten
 * (its release, signature trail and audit stay intact). Instead the first
 * auto-fill after release opens a NEW record for the same LRN and desk, seeded
 * with the released form's identity, file and every grade block read out of it,
 * so the adviser's fill appends the new year on top of the old grades. Version
 * 1 of the new record is that carried copy and points back at its source.
 *
 * Idempotent: an already-open record for the learner is reused, so a re-run
 * (or two advisers filling at once) never stacks open forms.
 */
async function carryForwardReleasedRecord(
  ctx: Sf10Context,
  releasedId: string,
  gradeLevel: string | null,
): Promise<string> {
  const released = await prisma.sf10Record.findUnique({
    where: { id: releasedId },
    select: {
      id: true,
      lrn: true,
      learnerName: true,
      gradeLevel: true,
      desk: true,
      status: true,
      uploadedFileUrl: true,
      ocrExtractedData: true,
    },
  });
  if (!released) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  if (released.status !== "released") return released.id;
  // A released form already carrying this grade is this school year's closed
  // form — re-filling must not spawn a second copy of the same year. Only a
  // form for an EARLIER grade is carried forward (G7 form when filling G8, the
  // SHS form filed as G11 when writing G12).
  if (gradeLevel && released.gradeLevel && String(released.gradeLevel) === gradeLevel) {
    throw new AppError(
      409,
      "SF10_RELEASED",
      "This SF10 record was already released and cannot be auto-filled.",
    );
  }

  const open = await prisma.sf10Record.findFirst({
    where: { lrn: released.lrn, desk: released.desk, archivedAt: null },
    select: { id: true },
  });
  if (open) return open.id;

  const payload = (released.ocrExtractedData ?? null) as OcrPayload | null;
  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.sf10Record.create({
      data: {
        lrn: released.lrn,
        learnerName: released.learnerName,
        // The grade on the file stays the highest one it classifies; the fill
        // below is what actually writes the new year's block.
        gradeLevel: (gradeLevel ?? released.gradeLevel ?? null) as never,
        desk: released.desk,
        source: "auto_populated",
        status: "attach",
        uploadedFileUrl: released.uploadedFileUrl,
        uploadedAt: new Date(),
        currentVersion: 1,
        ...(payload ? { ocrExtractedData: payload as unknown as Prisma.InputJsonValue } : {}),
      },
      select: { id: true },
    });
    await tx.sf10RecordVersion.create({
      data: {
        sf10RecordId: row.id,
        versionNumber: 1,
        dataSnapshot: {
          ...((payload ?? {}) as object),
          carriedFromRecordId: released.id,
        },
        changedBy: ctx.userId,
        changeReason: "Carried forward from the released SF10",
      },
    });
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        actionType: "sf10_update",
        sourceTable: "sf10_records",
        sourceId: row.id,
        reason: `SF10 carried forward from released record ${released.id} (LRN ${released.lrn})`,
      },
    });
    return row;
  }, SF10_TX_OPTS);

  // The banded desk owns the new open form, so tell it what just appeared
  // rather than letting the vault copy look like it vanished.
  await fanoutToRole(released.desk === "record_keeper" ? "record_keeper" : "registrar", {
    sourceTable: "sf10_records",
    action: "autofill",
    message: `SF10 carried forward for ${released.learnerName ?? released.lrn} — a new open form was started from the released copy.`,
    sourceId: created.id,
    excludeUserId: ctx.userId,
  });

  return created.id;
}

/**
 * Create an empty/auto-populated SF10 record for a learner the registry desk
 * has not uploaded a form for (the JHS template flow). The generated file is
 * the record's first upload, so the record keeper opens exactly what the
 * adviser downloaded. Subjects are layered on afterwards by
 * `applyAutoFilledSubjects`, which appends the next version.
 */
export async function createAutoPopulatedRecord(
  ctx: Sf10Context,
  input: {
    lrn: string;
    learnerName: string | null;
    gradeLevel: string;
    desk: "registrar" | "record_keeper";
    fileUrl: string;
  },
): Promise<{ id: string; version: number }> {
  const row = await prisma.$transaction(
    (tx) =>
      storeSf10UploadTx(tx, {
        userId: ctx.userId,
        lrn: input.lrn,
        learnerName: input.learnerName,
        gradeLevel: input.gradeLevel,
        desk: input.desk,
        fileUrl: input.fileUrl,
        source: "auto_populated",
        changeReason: "SF10 generated from the JHS template",
        auditReason: `SF10 template generated for LRN ${input.lrn}`,
      }),
    SF10_TX_OPTS,
  );
  return { id: row.id, version: row.currentVersion };
}

/**
 * Double-submit guard: a re-run that repeats the exact same grades as the last
 * stored auto-fill, less than this long after it, is treated as the same click
 * (the drawer's Build + Bama run, a double tap) and appends no version. Any
 * later deliberate re-run appends one, even when the grades did not move, so a
 * re-render (template look, header values) becomes a visible version.
 */
const AUTOFILL_DUPLICATE_WINDOW_MS = 90_000;

/**
 * A subject row's grade-bearing fields as a stable comparable string. Only the
 * values auto-fill actually writes are compared — `ocrAt` and `generatedFileUrl`
 * change on every run even when the grades did not.
 */
function subjectSignature(s: OcrSubjectPayload): string {
  return JSON.stringify([
    s.norm,
    s.gradeLevel ?? null,
    s.rating ?? s.grade ?? null,
    s.quarters ?? null,
    s.remarks ?? null,
  ]);
}

function sameSubjectContent(a: OcrSubjectPayload[], b: OcrSubjectPayload[]): boolean {
  if (a.length !== b.length) return false;
  const left = a.map(subjectSignature).sort();
  const right = b.map(subjectSignature).sort();
  return left.every((sig, i) => sig === right[i]);
}

/**
 * Merge grading-portal rows into an SF10 record for one grade level.
 *
 * Only the rows tagged with `gradeLevel` are replaced; prior years and untagged
 * add-on rows are kept. Every write still appends a version + audit through
 * `storeOcrPayload`, so the permanent record keeps its history. A verified
 * (`available`) record drops back to unverified so the records desk re-checks.
 */
export async function applyAutoFilledSubjects(
  ctx: Sf10Context,
  recordId: string,
  gradeLevel: string,
  rows: OcrSubjectPayload[],
  options?: {
    /**
     * Already-uploaded render (the JHS template flow builds its file before the
     * record exists). When set the patching/render below is skipped.
     */
    generatedFileUrl?: string;
    /**
     * Already-uploaded spreadsheet render of the same form, filed beside the
     * PDF so a version can be previewed as either format.
     */
    generatedXlsxUrl?: string;
    /**
     * Adviser auto-fill for a Grade 7 or Grade 11 section: G7 enrolment is the
     * learner's first SF10 and G11 anchors the SHS form, so the advisory desk
     * fills both without a registry approval. Only the Bama auto-fill/template
     * flow passes this, and only for those grades.
     */
    skipAdviserAccessCheck?: boolean;
    /**
     * The caller is the section's adviser (verified by the advisory flow) and
     * the record grade may not match the section being filled — the SHS form is
     * filed as G11 while the G12 year is written. Skip the registry grade-band
     * gate; advisory access is still enforced by the LRN grant below.
     */
    skipGradeBandCheck?: boolean;
    /**
     * Build the printed form (PDF + spreadsheet) from the school's current
     * template when a version is actually going to be written. The advisory
     * auto-fill flows always pass this, so every filed version can be previewed
     * as the real DepEd form instead of a patched upload or the built-in
     * approximation — even when the adviser never pressed Build.
     */
    renderFiles?: () => Promise<{ pdf: Buffer; xlsx: Buffer }>;
    /**
     * Current enrollment, written into the patched registry upload's scholastic
     * header (school, grade, section, school year, adviser) so auto-fill fills
     * the form's header too, not just the subject rows.
     */
    header?: { sectionName: string; schoolYear: string; adviserName: string | null };
    /**
     * The caller may append this school year's grades to a learner whose form
     * is already released: instead of failing, a new open record is started
     * from the released copy (`carryForwardReleasedRecord`) and written there,
     * leaving the vault copy untouched. Passed by the adviser auto-fill/template
     * flows only — a caller that did not prove advisory access still gets 409.
     */
    carryForwardReleased?: boolean;
  },
): Promise<AutoFillWriteResult> {
  let record = await assertRecordAccess(recordId, ctx, {
    skipGradeBand: options?.skipGradeBandCheck === true,
  });
  // Advisory desks (role `adviser`, or a `subject_teacher` who advises the
  // section) are authorized by the LRN grant, never by a grade band.
  if (
    !options?.skipAdviserAccessCheck &&
    (ctx.role === "adviser" || ctx.role === "subject_teacher")
  ) {
    await assertAdviserSf10Access(ctx.userId, recordId);
  }
  let carriedForward = false;
  if (record.status === "released") {
    if (!options?.carryForwardReleased) {
      throw new AppError(
        409,
        "SF10_RELEASED",
        "This SF10 record was already released and cannot be auto-filled.",
      );
    }
    // The released row stays the vault copy for its school year; this year's
    // grades go into a fresh open record seeded from it.
    const carriedId = await carryForwardReleasedRecord(
      ctx,
      record.id,
      gradeLevel,
    );
    if (carriedId !== record.id) {
      record = await assertRecordAccess(carriedId, ctx, {
        skipGradeBand: options?.skipGradeBandCheck === true,
      });
      carriedForward = true;
    }
  }

  const prior = record.ocrExtractedData as unknown as OcrPayload | null;
  const priorSubjects = prior && Array.isArray(prior.subjects) ? prior.subjects : [];
  const autoNorms = new Set(rows.map((r) => r.norm));
  const kept: OcrSubjectPayload[] = [];
  const priorNormsAtGrade = new Set<string>();
  let replaced = 0;

  for (const s of priorSubjects) {
    const sameGrade = (s.gradeLevel ?? null) === gradeLevel;
    if (sameGrade) priorNormsAtGrade.add(s.norm);
    if (sameGrade && autoNorms.has(s.norm)) {
      replaced += 1;
      continue;
    }
    kept.push(s);
  }
  const added = rows.filter((r) => !priorNormsAtGrade.has(r.norm)).length;

  const learnerName = record.learnerName ?? prior?.learner?.fullName ?? null;

  // Auto-fill leaves a real updated file in the original's format: a patched
  // copy of the registrar/record-keeper workbook, or a PDF when the upload was
  // a PDF. Untouched grade blocks and every non-rating cell stay as uploaded.
  const generatedAt = new Date();
  const mergedSubjects = [...kept, ...rows];

  // A double-submit must not append a duplicate version: identical grades
  // within the guard window are treated as the same click. A deliberate re-run
  // later always appends, so a re-render (template look, header values) is a
  // visible version instead of silently keeping the previous file.
  const lastFilledAt = prior?.ocrAt ? Date.parse(prior.ocrAt) : Number.NaN;
  const unchanged =
    prior?.engine === "grading-auto-fill-v1" &&
    typeof prior.generatedFileUrl === "string" &&
    prior.generatedFileUrl.length > 0 &&
    sameSubjectContent(priorSubjects, mergedSubjects) &&
    Number.isFinite(lastFilledAt) &&
    Date.now() - lastFilledAt < AUTOFILL_DUPLICATE_WINDOW_MS;
  if (unchanged) {
    return {
      recordId: record.id,
      version: record.currentVersion,
      status: record.status,
      replaced,
      added,
      wasVerified: false,
      unchanged: true,
      ...(carriedForward ? { carriedForward: true } : {}),
    };
  }

  let generatedFileUrl: string | undefined = options?.generatedFileUrl;
  let generatedXlsxUrl: string | undefined = options?.generatedXlsxUrl;
  if ((!generatedFileUrl || !generatedXlsxUrl) && options?.renderFiles) {
    try {
      const files = await options.renderFiles();
      const [pdfUrl, xlsxUrl] = await Promise.all([
        uploadFile(
          files.pdf,
          sf10ObjectPath(record.lrn, "pdf"),
          SF10_PDF_MIME,
          getSf10Bucket(),
        ),
        uploadFile(
          files.xlsx,
          sf10ObjectPath(record.lrn, "xlsx"),
          SF10_XLSX_MIME,
          getSf10Bucket(),
        ),
      ]);
      generatedFileUrl = generatedFileUrl ?? pdfUrl;
      generatedXlsxUrl = generatedXlsxUrl ?? xlsxUrl;
    } catch (e) {
      logger.warn(
        { err: e, recordId },
        "[sf10-autofill] could not build the template render — patching the stored file",
      );
    }
  }
  if (!generatedFileUrl) {
    try {
      const original = await downloadOriginalSf10File(record.uploadedFileUrl);
      const rendered = await renderAutoFillFile({
        learnerName: learnerName ?? record.lrn,
        lrn: record.lrn,
        gradeLevel,
        subjects: mergedSubjects,
        generatedAt,
        original,
        sectionName: options?.header?.sectionName ?? null,
        schoolYear: options?.header?.schoolYear ?? null,
        adviserName: options?.header?.adviserName ?? null,
        filled: rows.map((r) => ({
          norm: r.norm,
          rawName: r.rawName,
          gradeLevel: r.gradeLevel ?? gradeLevel,
          quarters: r.quarters ?? null,
          rating: r.rating ?? r.grade ?? null,
          remarks: r.remarks ?? null,
        })),
      });
      const url = await uploadFile(
        rendered.buffer,
        sf10ObjectPath(record.lrn, rendered.ext),
        rendered.mimeType,
        getSf10Bucket(),
      );
      if (rendered.ext === "xlsx" && !generatedXlsxUrl) generatedXlsxUrl = url;
      else generatedFileUrl = url;
    } catch (e) {
      logger.warn(
        { err: e, recordId },
        "[sf10-autofill] could not render the updated file — keeping the previous file",
      );
    }
  }

  const payload: OcrPayload = {
    subjects: mergedSubjects,
    learner: prior?.learner ?? null,
    confidence: 1,
    engine: "grading-auto-fill-v1",
    ocrStatus: "ready",
    ocrAt: generatedAt.toISOString(),
    needsReview: false,
    ...(generatedFileUrl ? { generatedFileUrl } : {}),
    ...(generatedXlsxUrl ? { generatedXlsxUrl } : {}),
  };

  const wasVerified = record.status === "available";
  const version = await storeOcrPayload(
    record.id,
    ctx.userId,
    payload,
    carriedForward
      ? "SF10 auto-filled from locked grades (carried forward from the released form)"
      : "SF10 auto-filled from locked grades",
  );
  if (wasVerified) {
    await prisma.sf10Record.update({
      where: { id: record.id },
      data: { verifiedBy: null, verifiedAt: null },
    });
  }
  return {
    recordId: record.id,
    version,
    status: record.status,
    replaced,
    added,
    wasVerified,
    ...(carriedForward ? { carriedForward: true } : {}),
  };
}

export async function getSubjectMap(ctx: Sf10Context, recordId: string) {
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      lrn: true,
      desk: true,
      ocrExtractedData: true,
      source: true,
      gradeLevel: true,
    },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  const gradeLevel = recordGradeOf(record);
  await assertDeskAccess(record.desk, ctx, gradeLevel);
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  const schoolSubjects = gradeLevel
    ? await prisma.subject.findMany({
        where: { gradeLevel: gradeLevel as never },
        orderBy: [{ code: "asc" }],
        select: { id: true, code: true, name: true },
      })
    : [];
  const payload = record.ocrExtractedData as unknown as OcrPayload | null;
  const ocrSubjects =
    payload && typeof payload === "object" && Array.isArray(payload.subjects)
      ? payload.subjects.map((s) => ({
          rawName: s.rawName,
          norm: s.norm,
          grade: s.grade ?? s.rating ?? null,
          rating: s.rating ?? s.grade ?? null,
          gradeLevel: s.gradeLevel ?? null,
          quarters: s.quarters ?? null,
          semFinals: s.semFinals ?? null,
          remarks: s.remarks ?? null,
        }))
      : [];
  // Current-grade view only: rows tagged with the record's grade. Other
  // years belong to their grade sections; untagged rows are add-ons — but
  // when the form never printed a grade level, the untagged rows ARE the
  // current view, so still show what was read instead of an empty board.
  const currentGradeSubjects = gradeLevel
    ? ocrSubjects.filter((s) => s.gradeLevel === gradeLevel)
    : ocrSubjects.filter((s) => !s.gradeLevel);
  const map = buildSubjectMap(schoolSubjects, currentGradeSubjects);
  // Per-year deficiency: catalog for every grade up to the record's grade
  // (strict per-grade match, no cross-grade credit; rating null/0 = not
  // taken, any other score = taken).
  const gradeOrder = ["G7", "G8", "G9", "G10", "G11", "G12"];
  const currentIdx = gradeLevel ? gradeOrder.indexOf(gradeLevel) : -1;
  const grades = gradeLevel
    ? currentIdx >= 0
      ? gradeOrder.slice(0, currentIdx + 1)
      : [gradeLevel]
    : [];
  const fullCatalog =
    grades.length > 0
      ? await prisma.subject.findMany({
          where: { gradeLevel: { in: grades as never[] } },
          orderBy: [{ gradeLevel: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, gradeLevel: true, category: true },
        })
      : [];
  const deficiency = gradeLevel
    ? buildDeficiencyMap(
        fullCatalog.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          gradeLevel: String(s.gradeLevel),
          category: String(s.category),
        })),
        ocrSubjects,
        gradeLevel,
      )
    : { perGrade: [], deficiencies: [], addons: [], coverage: { gradesDetected: [] } };
  return {
    id: record.id,
    lrn: record.lrn,
    gradeLevel,
    ocrStatus: resolveOcrStatus(payload),
    confidence: payload?.confidence ?? 0,
    learner: payload && typeof payload === "object" ? (payload.learner ?? null) : null,
    // Extraction provenance: the desk shows what read the file, when, and the
    // raw text it parsed, so a misread row can be traced to the source scan.
    engine: payload?.engine ?? null,
    ocrAt: payload?.ocrAt ?? null,
    rawTextPreview: payload?.rawTextPreview ?? null,
    schoolSubjectCount: schoolSubjects.length,
    ocrSubjectCount: ocrSubjects.length,
    ...map,
    perGrade: deficiency.perGrade,
    deficiencies: deficiency.deficiencies,
    addons: deficiency.addons,
    coverage: deficiency.coverage,
    needsReview:
      map.needsReview ||
      deficiency.deficiencies.length > 0 ||
      (payload?.needsReview ?? true),
  };
}

/** Single-record detail for the dedicated report page: header + versions + map. */
export async function getRecordDetail(ctx: Sf10Context, recordId: string) {
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      lrn: true,
      learnerName: true,
      gradeLevel: true,
      desk: true,
      source: true,
      status: true,
      uploadedFileUrl: true,
      uploadedAt: true,
      verifiedBy: true,
      verifiedAt: true,
      verifiedByUser: { select: { fullName: true } },
      validatedBy: true,
      validatedAt: true,
      validatedByUser: { select: { fullName: true } },
      releasedAt: true,
      archivedAt: true,
      currentVersion: true,
      updatedAt: true,
      ocrExtractedData: true,
    },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  const gradeLevel = recordGradeOf(record);
  await assertDeskAccess(record.desk, ctx, gradeLevel);
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  // The owning account is optional now: its section (when it exists) only
  // widens the whole-request approval match below.
  const owner = await prisma.studentProfile.findUnique({
    where: { lrn: record.lrn },
    select: { sectionId: true, section: { select: { name: true } } },
  });
  const [versions, map, adviserAccessCount] = await Promise.all([
    listVersions(ctx, record.id),
    getSubjectMap(ctx, record.id),
    // Read access granted on the adviser-access desk is tracked separately
    // from the SF10 lifecycle status (release = issued to another school).
    // Per-LRN grants and whole-request section approvals both count.
    prisma.adviserSf10AccessRequest.count({
      where: {
        OR: [
          { approvedLrns: { has: record.lrn } },
          ...(owner?.sectionId
            ? [{ status: "approved" as const, sectionId: owner.sectionId }]
            : []),
        ],
      },
    }),
  ]);
  return {
    record: {
      id: record.id,
      desk: record.desk,
      lrn: record.lrn,
      fullName: record.learnerName?.trim() ? record.learnerName : record.lrn,
      gradeLevel,
      section: owner?.section?.name ?? "—",
      source: record.source,
      status: record.status,
      uploadedFileUrl: record.uploadedFileUrl,
      uploadedAt: record.uploadedAt,
      verifiedBy: record.verifiedBy,
      verifiedByName: record.verifiedByUser?.fullName ?? null,
      verifiedAt: record.verifiedAt,
      validatedBy: record.validatedBy,
      validatedByName: record.validatedByUser?.fullName ?? null,
      validatedAt: record.validatedAt,
      releasedAt: record.releasedAt,
      archivedAt: record.archivedAt,
      currentVersion: record.currentVersion,
      updatedAt: record.updatedAt,
      adviserAccess: adviserAccessCount > 0,
    },
    versions: versions.versions,
    map,
  };
}

export async function verifyRecord(ctx: Sf10Context, recordId: string) {
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      lrn: true,
      learnerName: true,
      gradeLevel: true,
      desk: true,
      status: true,
    },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  if (record.status === "released") {
    throw new AppError(409, "BAD_STATUS", "This record is released & archived — verification is closed");
  }
  if (ctx.role === "adviser") await assertAdviserSf10Access(ctx.userId, recordId);
  // Desk roles stamp records too (record-keeper / registrar) — keep them
  // inside their own desk scope.
  if (deskForRole(ctx.role))
    await assertDeskAccess(record.desk, ctx, record.gradeLevel ? String(record.gradeLevel) : null);
  const updated = await prisma.sf10Record.update({ where: { id: record.id }, data: { verifiedBy: ctx.userId, verifiedAt: new Date() } });

  void (async () => {
    try {
      const owner = await prisma.studentProfile.findUnique({
        where: { lrn: record.lrn },
        select: {
          user: { select: { fullName: true } },
          section: { select: { name: true, adviserId: true } },
        },
      });
      const name = record.learnerName ?? owner?.user.fullName ?? record.lrn;
      const section = owner?.section?.name ?? "—";
      await fanoutToRole(record.desk, {
        sourceTable: "sf10_records",
        action: "verified",
        message: `SF10 verified: ${name} (${section}) — needs validation.`,
        sourceId: record.id,
        excludeUserId: ctx.userId,
      });
      const adviserId = owner?.section?.adviserId ?? null;
      if (adviserId && adviserId !== ctx.userId) {
        await fanoutNotification({
          userId: adviserId,
          sourceTable: "sf10_records",
          action: "validate",
          message: `SF10 verified for your advisee ${name} (${section}) — ready for validation.`,
          sourceId: record.id,
        });
      }
    } catch {

    }
  })();
  return updated;
}

/**
 * Desk-side validation stamp: the record-keeper / registrar confirms the
 * filed record is good to release. Independent of verification (either
 * stamp can land first); released records are closed to both.
 */
export async function validateRecord(ctx: Sf10Context, recordId: string) {
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      lrn: true,
      learnerName: true,
      gradeLevel: true,
      desk: true,
      status: true,
    },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  await assertDeskAccess(record.desk, ctx, record.gradeLevel ? String(record.gradeLevel) : null);
  if (record.status === "released") {
    throw new AppError(409, "BAD_STATUS", "This record is released & archived — validation is closed");
  }
  const updated = await prisma.sf10Record.update({
    where: { id: record.id },
    data: { validatedBy: ctx.userId, validatedAt: new Date() },
  });

  await fanoutNotification({
    userId: ctx.userId,
    sourceTable: "sf10_records",
    action: "validate_self",
    message: `You validated an SF10 record — ready for release.`,
    sourceId: record.id,
  });
  void (async () => {
    try {
      const owner = await prisma.studentProfile.findUnique({
        where: { lrn: record.lrn },
        select: {
          user: { select: { fullName: true } },
          section: { select: { name: true, adviserId: true } },
        },
      });
      const adviserId = owner?.section?.adviserId ?? null;
      const name = record.learnerName ?? owner?.user.fullName ?? "your advisee";
      const section = owner?.section?.name ?? "—";
      if (adviserId && adviserId !== ctx.userId) {
        await fanoutNotification({
          userId: adviserId,
          sourceTable: "sf10_records",
          action: "validate",
          message: `SF10 validated for your advisee ${name} (${section}).`,
          sourceId: record.id,
        });
      }
    } catch { /* best-effort */ }
  })();
  return updated;
}

export async function releaseRecord(ctx: Sf10Context, recordId: string) {
  const record = await assertRecordAccess(recordId, ctx);
  if (record.status !== "attach") throw new AppError(409, "BAD_STATUS", "Only attached records can be released");
  const now = new Date();
  const updated = await prisma.$transaction([
    prisma.sf10Record.update({
      where: { id: record.id },
      data: { status: "released", releasedAt: now, archivedAt: now },
    }),
    prisma.auditLog.create({ data: { userId: ctx.userId, actionType: "sf10_update", sourceTable: "sf10_records", sourceId: record.id, reason: "SF10 released and archived" } }),
  ]);

  await fanoutNotification({
    userId: ctx.userId,
    sourceTable: "sf10_records",
    action: "release_self",
    message: `You released an SF10 record — archived.`,
    sourceId: record.id,
  });
  void (async () => {
    try {
      const owner = await prisma.studentProfile.findUnique({
        where: { lrn: record.lrn },
        select: {
          user: { select: { fullName: true } },
          section: { select: { adviserId: true } },
        },
      });
      const adviserId = owner?.section?.adviserId ?? null;
      const name = record.learnerName ?? owner?.user.fullName ?? "your advisee";
      if (adviserId && adviserId !== ctx.userId) {
        await fanoutNotification({
          userId: adviserId,
          sourceTable: "sf10_records",
          action: "validate",
          message: `SF10 released for your advisee ${name} — archived and ready.`,
          sourceId: record.id,
        });
      }
    } catch { /* best-effort */ }
  })();
  return updated[0];
}
