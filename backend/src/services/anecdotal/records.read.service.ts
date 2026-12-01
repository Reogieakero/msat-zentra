import { prisma } from "../../lib/prisma.js";
import { writeAudit } from "../../lib/audit.js";
import { buildOcForm01Buffer, CATEGORY_KEYS, CATEGORY_META, loadOcForm01Data } from "../../modules/anecdotal/anecdotal.repository.js";
import { gradeLabel } from "../../lib/grades.js";
import { buildOcForm01Pdf, ocForm01PdfFilename } from "../../modules/anecdotal/ocform01.pdf.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedLearnerRows,
} from "../../lib/learnerVisibility.js";
import { isReferralEffectivelyDone } from "../referrals/openReferral.js";
import type { AnecdotalContext } from "./anecdotal.types.js";

export interface RecordsSummaryQuery {
  termId?: string;
}

export async function getRecordsSummary(query: RecordsSummaryQuery) {
  const { termId } = query;
  const archivedLearners = await archivedAdvisoryLearnerIds();
  const where = {
    deletedAt: null,
    ...(termId ? { termId } : {}),
    ...excludeArchivedLearnerRows(archivedLearners),
  };

  const [counts, recent] = await Promise.all([
    prisma.anecdotalRecord.groupBy({
      by: ["category"],
      where,
      _count: { _all: true },
    }),
    prisma.anecdotalRecord.findMany({
      where,
      orderBy: { observationDatetime: "desc" },
      take: 5,
      select: {
        id: true,
        category: true,
        observationDatetime: true,
        student: {
          select: {
            lrn: true,
            gradeLevel: true,
            section: { select: { name: true } },
            user: { select: { fullName: true } },
          },
        },
        roster: {
          select: {
            lrn: true,
            fullName: true,
            gradeLevel: true,
            section: { select: { name: true } },
          },
        },
        observer: { select: { fullName: true } },
      },
    }),
  ]);

  const categories = CATEGORY_KEYS.map((key) => ({
    key,
    label: CATEGORY_META[key]?.label ?? key,
    color: CATEGORY_META[key]?.color ?? "#64748b",
    value: counts.find((c) => c.category === key)?._count._all ?? 0,
  }));

  const total = categories.reduce((s, c) => s + c.value, 0);

  const students = recent.map((r) => ({
    id: r.id,
    lrn: r.student?.lrn ?? r.roster?.lrn ?? "",
    section: r.student?.section?.name ?? r.roster?.section?.name ?? "",
    year: gradeLabel(r.student?.gradeLevel ?? r.roster?.gradeLevel ?? ""),
    dateAdded: r.observationDatetime.toISOString().slice(0, 10),
    adviser: r.observer.fullName,
  }));

  return { categories, total, students };
}

export interface ReferableQuery {
  isAdviser: boolean;
  userId: string;
  termId: string | null;
  overview?: boolean;
}

export async function getReferable(query: ReferableQuery) {
  const { isAdviser, userId, termId: scopeTermId, overview } = query;
  // Any teacher who advises a section is an adviser on this desk — the JWT
  // role can still read `subject_teacher` (advisory sections are claimed in
  // settings), so resolve the advisory scope before falling back to the
  // subject-teacher "my observed records" scope.
  const advised = await prisma.section.findMany({
    where: { adviserId: userId },
    select: { id: true },
  });
  const sectionIds = advised.map((s) => s.id);
  // An `adviser` with no advisory section has no advisees to refer.
  if (sectionIds.length === 0 && isAdviser) return [];

  const archivedLearners = await archivedAdvisoryLearnerIds();
  let where: {
    observerId?: string;
    OR?: object[];
    termId?: string;
    deletedAt: null;
    NOT?: object;
  } = { deletedAt: null, ...excludeArchivedLearnerRows(archivedLearners) };

  if (scopeTermId) where.termId = scopeTermId;

  if (sectionIds.length > 0) {
    // Advisees are resolved through the student/roster section, so records
    // filed by other staff about an advisee still surface here while records
    // about students outside the advisory section never do.
    where.OR = [
      { student: { sectionId: { in: sectionIds } } },
      { roster: { sectionId: { in: sectionIds } } },
      { sectionId: { in: sectionIds } },
    ];
  } else {
    where.observerId = userId;
  }

  const baseQuery = {
    where: where as never,
    orderBy: { observationDatetime: "desc" },
    take: overview ? 10 : undefined,
  } as const;

  if (overview) {
    const records = await prisma.anecdotalRecord.findMany({
      ...baseQuery,
      select: {
        id: true,
        observationDatetime: true,
        category: true,
        signedAt: true,
        student: {
          select: {
            user: { select: { fullName: true } },
            section: { select: { name: true } },
          },
        },
        roster: {
          select: { fullName: true, section: { select: { name: true } } },
        },
        section: { select: { name: true } },
      },
    });
    return records.map((r) => ({
      id: r.id,
      observationDate: r.observationDatetime.toISOString().slice(0, 10),
      category: r.category,
      studentName: r.student?.user.fullName ?? r.roster?.fullName ?? "",
      section: r.student?.section?.name ?? r.roster?.section?.name ?? r.section.name,
      signed: r.signedAt != null,
    }));
  }

  const records = await prisma.anecdotalRecord.findMany({
    ...baseQuery,
    select: {
      id: true,
      observationDatetime: true,
      category: true,
      confidentialityLevel: true,
      descriptionOfIncident: true,
      notesRecommendationsActions: true,
      referrals: {
        select: {
          id: true,
          status: true,
          termId: true,
          referredToRole: true,
          counselingSessions: { select: { status: true } },
          admProfiles: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { stage: true },
          },
        },
      },
      student: {
        select: {
          userId: true,
          lrn: true,
          mascot: true,
          user: { select: { fullName: true } },
          section: { select: { name: true } },
        },
      },
      roster: {
        select: {
          id: true,
          lrn: true,
          fullName: true,
          mascot: true,
          section: { select: { name: true } },
        },
      },
      section: { select: { name: true } },
    },
  });
  return records.map((r) => ({
    id: r.id,
    observationDatetime: r.observationDatetime,
    observationDate: r.observationDatetime.toISOString().slice(0, 10),
    category: r.category,
    confidentialityLevel: r.confidentialityLevel,
    incident: r.descriptionOfIncident,
    studentId: r.student?.userId ?? (r.roster ? `roster:${r.roster.id}` : ""),
    studentName: r.student?.user.fullName ?? r.roster?.fullName ?? "",
    lrn: r.student?.lrn ?? r.roster?.lrn ?? "",
    mascot: r.student?.mascot ?? r.roster?.mascot ?? null,
    section: r.student?.section?.name ?? r.roster?.section?.name ?? r.section.name,
    excerpt: r.descriptionOfIncident?.slice(0, 120) ?? "",
    // A record stays referable while it has no live referral for the current
    // term: cancelled/resolved cases, a clinic or guidance case whose session
    // is already done, and a completed ADM case all free the record again —
    // the same rule the POST guard applies (services/referrals/openReferral).
    hasReferral: r.referrals.some(
      (x) =>
        (!scopeTermId || x.termId === scopeTermId) &&
        !isReferralEffectivelyDone(x),
    ),
    referralCount: r.referrals.length,
    hasAccount: r.student != null,
  }));
}

export async function getRecordDetail(ctx: AnecdotalContext, recordId: string) {
  const {
    data,
    canEdit,
    category,
    confidentialityLevel,
    observationDatetime,
    canSign,
    signature,
  } = await loadOcForm01Data(recordId, ctx.userId, ctx.role, { signatureBytes: false });
  const { signatureImage: _omitted, ...sheet } = data;
  void _omitted;
  return {
    ...sheet,
    id: recordId,
    canEdit,
    category,
    confidentialityLevel,
    observationDatetime,
    canSign,
    signature,
  };
}

export async function exportRecord(ctx: AnecdotalContext, recordId: string) {
  const { data, filename, recordId: resolvedId } = await loadOcForm01Data(
    recordId,
    ctx.userId,
    ctx.role,
  );
  const buffer = await buildOcForm01Buffer(data);
  await writeAudit({
    userId: ctx.userId,
    actionType: "anecdotal_edit",
    sourceTable: "anecdotal_records",
    sourceId: resolvedId,
    reason: "OCForm-01 exported",
  });
  return { buffer, filename };
}

/** Mobile print preview uses the same authorized data and signature as web. */
export async function exportRecordPdf(ctx: AnecdotalContext, recordId: string) {
  const { data, observationDatetime, recordId: resolvedId } = await loadOcForm01Data(
    recordId,
    ctx.userId,
    ctx.role,
  );
  const buffer = Buffer.from(await buildOcForm01Pdf(data));
  const filename = ocForm01PdfFilename(data.studentName, new Date(observationDatetime));
  await writeAudit({
    userId: ctx.userId,
    actionType: "anecdotal_edit",
    sourceTable: "anecdotal_records",
    sourceId: resolvedId,
    reason: "OCForm-01 PDF exported",
  });
  return { buffer, filename };
}
