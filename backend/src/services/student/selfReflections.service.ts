import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutNotification } from "../../lib/notify.js";
import { learnerSectionForTerm } from "../../lib/portalAccess.js";
import {
  selfReflectionObjectPath,
  uploadFile,
} from "../../lib/storage.js";

export interface SelfReflectionCtx {
  userId: string;
  termId: string;
  schoolYearId: string;
  /** Term that is actually running; historical terms stay read-only. */
  activeTermId: string | null;
}

export interface SubmissionFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

interface ReflectionProfile {
  userId: string;
  name: string;
}

const ALLOWED_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
];
const ALLOWED_EXT = ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"];

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

export function reflectionRow(row: {
  id: string;
  submissionKind: "link" | "file" | "physical";
  submissionUrl: string | null;
  fileUrl: string | null;
  fileName: string | null;
  submittedAt: Date;
  remarks: string | null;
}) {
  return {
    id: row.id,
    submissionKind: row.submissionKind,
    submissionUrl: row.submissionUrl,
    fileUrl: row.fileUrl,
    fileName: row.fileName,
    submittedAt: iso(row.submittedAt),
    remarks: row.remarks,
  };
}

async function loadProfile(userId: string): Promise<ReflectionProfile> {
  const profile = await prisma.studentProfile.findUnique({
    where: { userId },
    select: {
      userId: true,
      user: { select: { fullName: true } },
    },
  });
  if (!profile) {
    throw new AppError(
      404,
      "STUDENT_PROFILE_NOT_FOUND",
      "No learner profile is linked to this account",
    );
  }
  return {
    userId: profile.userId,
    name: profile.user.fullName,
  };
}

/** Only the term that is currently running accepts new reflection entries. */
async function writableProfile(ctx: SelfReflectionCtx): Promise<ReflectionProfile> {
  const profile = await loadProfile(ctx.userId);
  if (!ctx.activeTermId || ctx.termId !== ctx.activeTermId) {
    throw new AppError(
      409,
      "TERM_CLOSED",
      "This term is closed — reflections are only accepted for the current term",
    );
  }
  return profile;
}

async function insertEntry(
  ctx: SelfReflectionCtx,
  profile: ReflectionProfile,
  input: {
    submissionKind: "link" | "file" | "physical";
    submissionUrl?: string | null;
    fileUrl?: string | null;
    fileName?: string | null;
    fileMimeType?: string | null;
    fileSize?: number | null;
    remarks?: string | null;
  },
) {
  const sectionId = await learnerSectionForTerm(ctx.userId, {
    id: ctx.termId,
    schoolYearId: ctx.schoolYearId,
  });
  const saved = await prisma.selfReflection.create({
    data: {
      studentId: ctx.userId,
      termId: ctx.termId,
      sectionId,
      submissionKind: input.submissionKind,
      submissionUrl:
        input.submissionKind === "link"
          ? input.submissionUrl?.trim() || null
          : null,
      fileUrl:
        input.submissionKind === "link"
          ? null
          : input.fileUrl?.trim() || null,
      fileName: input.submissionKind === "link" ? null : input.fileName ?? null,
      fileMimeType:
        input.submissionKind === "link" ? null : input.fileMimeType ?? null,
      fileSize:
        input.submissionKind === "link" ? null : input.fileSize ?? null,
      remarks: input.remarks?.trim() || null,
    },
  });

  await writeAudit({
    userId: ctx.userId,
    actionType: "create",
    sourceTable: "self_reflections",
    sourceId: saved.id,
    reason: "Learner submitted a self-reflection",
    newValue: {
      studentId: ctx.userId,
      termId: ctx.termId,
      sectionId,
      submissionKind: saved.submissionKind,
      submissionUrl: saved.submissionUrl,
      fileUrl: saved.fileUrl,
    },
  });

  const section = sectionId
    ? await prisma.section.findUnique({
        where: { id: sectionId },
        select: { name: true, adviserId: true },
      })
    : null;
  const adviserId = section?.adviserId ?? null;
  if (adviserId && adviserId !== ctx.userId) {
    await fanoutNotification({
      userId: adviserId,
      sourceTable: "self_reflections",
      action: "submit",
      sourceId: saved.id,
      message: `${profile.name} submitted a self-reflection${
        section?.name ? ` (${section.name})` : ""
      }.`,
    });
  }

  return saved.id;
}

/** Every reflection entry the learner wrote for the viewed term, newest first. */
export async function listStudentSelfReflections(ctx: SelfReflectionCtx) {
  await loadProfile(ctx.userId);
  const rows = await prisma.selfReflection.findMany({
    where: { studentId: ctx.userId, termId: ctx.termId },
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
  });
  return {
    canSubmit: Boolean(ctx.activeTermId && ctx.termId === ctx.activeTermId),
    reflections: rows.map(reflectionRow),
  };
}

/** Learner pastes a link to their reflection. */
export async function submitStudentSelfReflectionLink(
  ctx: SelfReflectionCtx,
  input: { submissionUrl: string; remarks?: string | null },
) {
  const profile = await writableProfile(ctx);
  return insertEntry(ctx, profile, {
    submissionKind: "link",
    submissionUrl: input.submissionUrl,
    remarks: input.remarks ?? null,
  });
}

/** Learner hands a written reflection to the adviser in person. */
export async function submitStudentSelfReflectionPhysical(
  ctx: SelfReflectionCtx,
  input: { remarks?: string | null },
) {
  const profile = await writableProfile(ctx);
  return insertEntry(ctx, profile, {
    submissionKind: "physical",
    remarks: input.remarks ?? null,
  });
}

/** Learner uploads a file/photo of their reflection (or proof of a hand-in). */
export async function uploadStudentSelfReflection(
  ctx: SelfReflectionCtx,
  input: { kind: "file" | "physical"; remarks?: string | null },
  file: SubmissionFile | undefined,
) {
  if (!file) {
    throw new AppError(400, "BAD_REQUEST", "Attach the file to submit");
  }
  // Check the term and profile before writing an object to storage, so a
  // closed term never leaves an orphan file behind.
  const profile = await writableProfile(ctx);

  const ext = file.originalname.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_MIME.includes(file.mimetype) && !ALLOWED_EXT.includes(ext)) {
    throw new AppError(
      400,
      "INVALID_FILE",
      "Only PDF, Word, or image files are accepted",
    );
  }

  const fileUrl = await uploadFile(
    file.buffer,
    selfReflectionObjectPath(ctx.userId, file.originalname),
    file.mimetype,
  );

  return insertEntry(ctx, profile, {
    submissionKind: input.kind,
    fileUrl,
    fileName: file.originalname.slice(0, 200),
    fileMimeType: file.mimetype,
    fileSize: file.size,
    remarks: input.remarks ?? null,
  });
}
