import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { fanoutNotification, fanoutToRole } from "../../lib/notify.js";
import { deskForRole } from "../../lib/roles.js";
import { convertXlsxToPdf } from "./xlsx-to-pdf.service.js";
import type {
  Prisma,
  Sf10Desk,
  Sf10SubmissionStatus,
} from "../../generated/prisma/client.js";

export interface SubmissionContext {
  userId: string;
  role: string;
}

export interface SubmissionSubject {
  subject: string;
  quarters: Array<number | null>;
  rating: number | null;
  remarks: string | null;
}

const DESK_ROLE: Record<Sf10Desk, string> = {
  registrar: "registrar",
  record_keeper: "record_keeper",
};

function deskLabel(desk: Sf10Desk): string {
  return desk === "registrar" ? "registrar" : "record keeper";
}

/** Registry desks only see their own submissions; the principal may read all. */
function assertDeskAccess(ctx: SubmissionContext, desk: Sf10Desk) {
  if (ctx.role === "principal") return;
  const own = deskForRole(ctx.role);
  if (own !== desk) {
    throw new AppError(403, "FORBIDDEN", "This SF10 submission belongs to the other registry desk");
  }
}

function historySubjectOf(raw: unknown): SubmissionSubject | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const subject =
    typeof r.rawName === "string"
      ? r.rawName
      : typeof r.subject === "string"
        ? r.subject
        : "";
  if (!subject.trim()) return null;
  const quarters =
    Array.isArray(r.quarters) && r.quarters.length === 4
      ? r.quarters.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null))
      : [null, null, null, null];
  const rating =
    typeof r.rating === "number" && Number.isFinite(r.rating)
      ? r.rating
      : typeof r.grade === "number" && Number.isFinite(r.grade)
        ? r.grade
        : null;
  return {
    subject,
    quarters,
    rating,
    remarks: typeof r.remarks === "string" && r.remarks ? r.remarks : null,
  };
}

function extractionOf(snapshot: unknown): SubmissionSubject[] {
  const snap = (snapshot ?? {}) as { subjects?: unknown };
  if (!Array.isArray(snap.subjects)) return [];
  return snap.subjects
    .map(historySubjectOf)
    .filter((s): s is SubmissionSubject => !!s);
}

export interface SubmitInput {
  sectionId: string;
  lrn: string;
  recordId: string;
  versionNumber: number;
  /** Term the adviser was working in when sending — shown on the review drawer. */
  termNumber?: number | null;
}

/**
 * File one auto-fill version with the banded registry desk. The render itself
 * already lives on the SF10 record version; this only routes it to the desk
 * that owns the learner's grade band and snapshots the extraction for review.
 * Re-sending a rejected/pending version resets it to pending; an approved
 * version is final.
 */
export async function submitSf10Version(ctx: SubmissionContext, input: SubmitInput) {
  const section = await prisma.section.findUnique({
    where: { id: input.sectionId },
    select: {
      id: true,
      name: true,
      gradeLevel: true,
      adviserId: true,
      schoolYear: { select: { name: true } },
    },
  });
  if (!section) throw new AppError(404, "NOT_FOUND", "Section not found");
  if (section.adviserId !== ctx.userId) {
    throw new AppError(403, "FORBIDDEN", "You can only send SF10 files for your own advisory section");
  }

  const record = await prisma.sf10Record.findUnique({
    where: { id: input.recordId },
    select: { id: true, lrn: true, learnerName: true, gradeLevel: true, desk: true },
  });
  if (!record) throw new AppError(404, "NOT_FOUND", "SF10 record not found");
  if (record.lrn !== input.lrn) {
    throw new AppError(400, "BAD_REQUEST", "The record does not belong to this learner");
  }

  // The learner must actually sit on this advisory section — the section id is
  // not enough on its own to prove the adviser may send this record.
  const [profile, roster] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { lrn: record.lrn },
      select: { sectionId: true },
    }),
    prisma.studentRoster.findFirst({
      where: { lrn: record.lrn, sectionId: section.id },
      select: { id: true },
    }),
  ]);
  if (!roster && profile?.sectionId !== section.id) {
    throw new AppError(403, "FORBIDDEN", "This learner is not on your advisory section");
  }

  const version = await prisma.sf10RecordVersion.findFirst({
    where: { sf10RecordId: record.id, versionNumber: input.versionNumber },
    select: { versionNumber: true, dataSnapshot: true, changedAt: true },
  });
  if (!version) throw new AppError(404, "NOT_FOUND", "SF10 version not found");

  const snapshot = (version.dataSnapshot ?? {}) as {
    engine?: string;
    generatedFileUrl?: unknown;
    generatedXlsxUrl?: unknown;
    subjects?: unknown;
  };
  if (snapshot.engine !== "grading-auto-fill-v1") {
    throw new AppError(
      400,
      "BAD_REQUEST",
      "Only a Bama auto-fill render can be sent to the registry desk",
    );
  }
  const fileUrl =
    typeof snapshot.generatedFileUrl === "string" && snapshot.generatedFileUrl
      ? snapshot.generatedFileUrl
      : typeof snapshot.generatedXlsxUrl === "string" && snapshot.generatedXlsxUrl
        ? snapshot.generatedXlsxUrl
        : null;
  if (!fileUrl) {
    throw new AppError(
      409,
      "NO_FILE",
      "This auto-fill version has no rendered file — re-run the auto-fill and send again",
    );
  }

  const extraction = extractionOf(version.dataSnapshot);

  const existing = await prisma.sf10Submission.findUnique({
    where: {
      recordId_versionNumber: { recordId: record.id, versionNumber: version.versionNumber },
    },
    select: { id: true, status: true },
  });
  if (existing?.status === "approved") {
    throw new AppError(409, "ALREADY_APPROVED", "This version was already approved by the registry desk");
  }

  const data = {
    recordId: record.id,
    versionNumber: version.versionNumber,
    lrn: record.lrn,
    learnerName: record.learnerName,
    gradeLevel: record.gradeLevel,
    desk: record.desk,
    sectionId: section.id,
    sectionName: section.name,
    termNumber: input.termNumber ?? null,
    schoolYearName: section.schoolYear.name,
    adviserId: ctx.userId,
    fileUrl,
    extraction: extraction as unknown as Prisma.InputJsonValue,
    status: "pending" as Sf10SubmissionStatus,
    note: null,
    reviewedBy: null,
    reviewedAt: null,
  };

  const submission = existing
    ? await prisma.sf10Submission.update({ where: { id: existing.id }, data })
    : await prisma.sf10Submission.create({ data });

  const adviser = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: { fullName: true },
  });
  const who = `${record.learnerName ?? record.lrn}${section.name ? ` (${section.name})` : ""}`;
  await fanoutToRole(DESK_ROLE[record.desk], {
    sourceTable: "sf10_submissions",
    action: "submit",
    message: `SF10 sent for review: ${who} — v${version.versionNumber} by ${adviser?.fullName ?? "an adviser"}.`,
    sourceId: submission.id,
    excludeUserId: ctx.userId,
  });

  return {
    id: submission.id,
    status: submission.status,
    desk: submission.desk,
    versionNumber: submission.versionNumber,
    submittedAt: submission.createdAt.toISOString(),
  };
}

export interface SubmissionListQuery {
  desk: Sf10Desk | null;
  status: Sf10SubmissionStatus | null;
  page: number;
  pageSize: number;
  q: string;
}

export async function listSubmissions(query: SubmissionListQuery) {
  const { desk, status, page, pageSize, q } = query;
  const where = {
    ...(desk ? { desk } : {}),
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { learnerName: { contains: q, mode: "insensitive" as const } },
            { lrn: { contains: q, mode: "insensitive" as const } },
            { sectionName: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, counts, rows] = await Promise.all([
    prisma.sf10Submission.count({ where }),
    prisma.sf10Submission.groupBy({
      by: ["status"],
      where: desk ? { desk } : {},
      _count: { _all: true },
    }),
    prisma.sf10Submission.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        lrn: true,
        learnerName: true,
        gradeLevel: true,
        desk: true,
        sectionName: true,
        termNumber: true,
        schoolYearName: true,
        versionNumber: true,
        fileUrl: true,
        extraction: true,
        status: true,
        note: true,
        reviewedAt: true,
        createdAt: true,
        adviser: { select: { fullName: true } },
        reviewer: { select: { fullName: true } },
      },
    }),
  ]);

  const countBy = { pending: 0, approved: 0, rejected: 0 };
  for (const c of counts) countBy[c.status] = c._count._all;

  return {
    submissions: rows.map((row) => ({
      id: row.id,
      lrn: row.lrn,
      learnerName: row.learnerName,
      gradeLevel: row.gradeLevel,
      desk: row.desk,
      sectionName: row.sectionName,
      termNumber: row.termNumber,
      schoolYearName: row.schoolYearName,
      versionNumber: row.versionNumber,
      fileUrl: row.fileUrl,
      subjects: extractionOf(row.extraction),
      status: row.status,
      note: row.note,
      adviserName: row.adviser.fullName,
      reviewerName: row.reviewer?.fullName ?? null,
      reviewedAt: row.reviewedAt,
      createdAt: row.createdAt,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    counts: countBy,
  };
}

/**
 * One submission for the vault's full-page preview (desk-scoped, like the
 * board). Same shape as a list row so the preview page reuses its types.
 */
export async function getSubmission(ctx: SubmissionContext, id: string) {
  const row = await prisma.sf10Submission.findUnique({
    where: { id },
    select: {
      id: true,
      lrn: true,
      learnerName: true,
      gradeLevel: true,
      desk: true,
      sectionName: true,
      termNumber: true,
      schoolYearName: true,
      versionNumber: true,
      fileUrl: true,
      extraction: true,
      status: true,
      note: true,
      reviewedAt: true,
      createdAt: true,
      adviser: { select: { fullName: true } },
      reviewer: { select: { fullName: true } },
    },
  });
  if (!row) throw new AppError(404, "NOT_FOUND", "SF10 submission not found");
  assertDeskAccess(ctx, row.desk);

  return {
    id: row.id,
    lrn: row.lrn,
    learnerName: row.learnerName,
    gradeLevel: row.gradeLevel,
    desk: row.desk,
    sectionName: row.sectionName,
    termNumber: row.termNumber,
    schoolYearName: row.schoolYearName,
    versionNumber: row.versionNumber,
    fileUrl: row.fileUrl,
    subjects: extractionOf(row.extraction),
    status: row.status,
    note: row.note,
    adviserName: row.adviser.fullName,
    reviewerName: row.reviewer?.fullName ?? null,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
  };
}

const previewCache = new Map<
  string,
  { buffer: Buffer; contentType: string; fileName: string }
>();
const PREVIEW_CACHE_MAX = 50;

/**
 * Render the adviser's sent file for the preview page / drawer.
 *
 * The adviser's auto-fill can leave an XLSX render (older runs saved the
 * workbook instead of the PDF), and a browser downloads a spreadsheet instead
 * of showing it. Serving it through the API lets the desk read it in place:
 * PDFs pass straight through, XLSX/XLS is converted with the same LibreOffice
 * pipeline the SF10 printer uses (the converted PDF is cached by workbook hash).
 */
export async function submissionPreview(
  ctx: SubmissionContext,
  id: string,
): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
  const submission = await loadSubmission(ctx, id);
  const cacheKey = `${submission.id}:${submission.versionNumber}`;
  const cached = previewCache.get(cacheKey);
  if (cached) return cached;

  const ext = (submission.fileUrl.split("?")[0].split(".").pop() ?? "").toLowerCase();
  const baseName = `sf10-${submission.lrn}-v${submission.versionNumber}`;

  const fileRes = await fetch(submission.fileUrl, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!fileRes.ok) {
    throw new AppError(502, "FILE_UNAVAILABLE", "Could not load the rendered SF10 file");
  }
  const buffer = Buffer.from(await fileRes.arrayBuffer());

  const remember = (value: { buffer: Buffer; contentType: string; fileName: string }) => {
    previewCache.set(cacheKey, value);
    while (previewCache.size > PREVIEW_CACHE_MAX) {
      const oldest = previewCache.keys().next().value;
      if (oldest === undefined) break;
      previewCache.delete(oldest);
    }
    return value;
  };

  if (ext === "pdf") {
    return remember({ buffer, contentType: "application/pdf", fileName: `${baseName}.pdf` });
  }
  if (ext === "xlsx" || ext === "xls") {
    const pdf = await convertXlsxToPdf(buffer);
    if (!pdf) {
      throw new AppError(
        409,
        "PREVIEW_UNAVAILABLE",
        "This render is a spreadsheet and the PDF preview service is unavailable — open the original file instead",
      );
    }
    return remember({ buffer: pdf, contentType: "application/pdf", fileName: `${baseName}.pdf` });
  }
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    return remember({
      buffer,
      contentType: `image/${ext === "jpg" ? "jpeg" : ext}`,
      fileName: `${baseName}.${ext}`,
    });
  }
  throw new AppError(
    409,
    "PREVIEW_UNAVAILABLE",
    "This file type cannot be previewed inline — open the original file instead",
  );
}

async function loadSubmission(ctx: SubmissionContext, id: string) {  const submission = await prisma.sf10Submission.findUnique({
    where: { id },
    select: {
      id: true,
      recordId: true,
      desk: true,
      lrn: true,
      learnerName: true,
      sectionName: true,
      versionNumber: true,
      fileUrl: true,
      adviserId: true,
      status: true,
    },
  });
  if (!submission) throw new AppError(404, "NOT_FOUND", "SF10 submission not found");
  assertDeskAccess(ctx, submission.desk);
  return submission;
}

/**
 * Approve the adviser's sent render: it becomes the record's original file and
 * the record moves into the desk's validated/available shelf (the vault).
 */
export async function approveSubmission(ctx: SubmissionContext, id: string) {
  const submission = await loadSubmission(ctx, id);
  if (submission.status === "approved") {
    throw new AppError(409, "ALREADY_APPROVED", "This SF10 submission is already approved");
  }
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.sf10Submission.update({
      where: { id },
      data: {
        status: "approved",
        reviewedBy: ctx.userId,
        reviewedAt: now,
        note: null,
      },
      select: {
        id: true,
        status: true,
        reviewedAt: true,
        versionNumber: true,
        fileUrl: true,
      },
    });
    await tx.sf10Record.update({
      where: { id: submission.recordId },
      data: {
        uploadedFileUrl: submission.fileUrl,
        status: "available",
        verifiedBy: ctx.userId,
        verifiedAt: now,
        validatedBy: ctx.userId,
        validatedAt: now,
        releasedAt: null,
        archivedAt: null,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        actionType: "sf10_update",
        sourceTable: "sf10_submissions",
        sourceId: submission.id,
        reason: `Approved adviser SF10 v${submission.versionNumber}`,
      },
    });
    return row;
  });

  await fanoutNotification({
    userId: submission.adviserId,
    sourceTable: "sf10_submissions",
    action: "approve",
    message: `SF10 approved: ${submission.learnerName ?? submission.lrn} (${submission.sectionName ?? "—"}) v${submission.versionNumber} was approved by the ${deskLabel(submission.desk)}.`,
    sourceId: submission.id,
  });

  return {
    id: updated.id,
    status: updated.status,
    reviewedAt: updated.reviewedAt?.toISOString() ?? null,
  };
}

export async function rejectSubmission(
  ctx: SubmissionContext,
  id: string,
  note: string | null,
) {
  const submission = await loadSubmission(ctx, id);
  if (submission.status === "approved") {
    throw new AppError(409, "ALREADY_APPROVED", "This SF10 submission is already approved");
  }
  const now = new Date();
  const updated = await prisma.sf10Submission.update({
    where: { id },
    data: {
      status: "rejected",
      reviewedBy: ctx.userId,
      reviewedAt: now,
      note: note?.trim() || null,
    },
    select: { id: true, status: true, reviewedAt: true, note: true },
  });

  await fanoutNotification({
    userId: submission.adviserId,
    sourceTable: "sf10_submissions",
    action: "reject",
    message:
      `SF10 returned by the ${deskLabel(submission.desk)}: ` +
      `${submission.learnerName ?? submission.lrn} v${submission.versionNumber}` +
      `${note?.trim() ? ` — ${note.trim()}` : ""}.`,
    sourceId: submission.id,
  });

  return {
    id: updated.id,
    status: updated.status,
    note: updated.note,
    reviewedAt: updated.reviewedAt?.toISOString() ?? null,
  };
}
