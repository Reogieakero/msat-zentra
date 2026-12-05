import { prisma } from "../../lib/prisma.js";
import { isReferralEffectivelyDone } from "../referrals/openReferral.js";
import {
  portalCategoryLabel,
  portalReferralMeta,
  portalVenueLabel,
} from "./referralAttention.js";

export interface PortalBookedSession {
  kind: "counseling" | "parent_meeting";
  sessionType: string;
  scheduledAt: string;
  venue: string | null;
}

export interface PortalReferralAttention {
  id: string;
  type: "adm" | "clinic" | "guidance" | "principal";
  typeLabel: string;
  category: string | null;
  categoryLabel: string | null;
  status: string;
  currentDesk: string;
  /** Earliest audit entry (the filing moment), falling back to the anecdote. */
  referredAt: string | null;
  bookedSession: PortalBookedSession | null;
}

/**
 * Live referrals for the learner's own portal home.
 *
 * The learner sees that a case is open and which desk holds it, but not the
 * reason/notes/intake text — those stay on the staff desks. Resolved,
 * dismissed and effectively-finished cases are omitted so "Needs attention"
 * only lists work that is still moving.
 */
export async function getLearnerReferrals(
  studentId: string,
  termId: string,
): Promise<PortalReferralAttention[]> {
  const rows = await prisma.referral.findMany({
    where: {
      studentId,
      termId,
      status: { notIn: ["resolved", "dismissed"] },
    },
    select: {
      id: true,
      status: true,
      referredToRole: true,
      escalatedTo: true,
      consultReviewer: true,
      consultReviewedAt: true,
      anecdotalRecord: {
        select: { category: true, observationDatetime: true },
      },
      counselingSessions: {
        orderBy: { scheduledAt: "asc" },
        select: {
          status: true,
          scheduledAt: true,
          sessionType: true,
          venue: true,
        },
      },
      admProfiles: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { stage: true },
      },
      admMeetings: {
        where: { attended: false },
        orderBy: { meetingDatetime: "asc" },
        take: 1,
        select: { meetingDatetime: true, venue: true },
      },
    },
    orderBy: { id: "desc" },
  });
  if (rows.length === 0) return [];

  // Referral has no createdAt column. Every desk derives the filed moment from
  // the first audit row (with the anecdote's observation time as a fallback),
  // so the portal shows the same date instead of an arbitrary row id.
  const firstLogs = await prisma.auditLog.groupBy({
    by: ["sourceId"],
    where: {
      sourceTable: "referrals",
      sourceId: { in: rows.map((row) => row.id) },
    },
    _min: { createdAt: true },
  });
  const referredAtById = new Map<string, Date>();
  for (const log of firstLogs) {
    if (log._min.createdAt) {
      referredAtById.set(log.sourceId, log._min.createdAt);
    }
  }

  const out: PortalReferralAttention[] = [];
  for (const row of rows) {
    const admStage = row.admProfiles[0]?.stage ?? null;
    if (
      isReferralEffectivelyDone({
        id: row.id,
        status: row.status,
        referredToRole: row.referredToRole,
        counselingSessions: row.counselingSessions,
        admProfiles: row.admProfiles,
      })
    ) {
      continue;
    }

    const meta = portalReferralMeta({
      status: row.status,
      referredToRole: row.referredToRole,
      escalatedTo: row.escalatedTo,
      consultReviewer: row.consultReviewer,
      consultReviewedAt: row.consultReviewedAt,
      admStage,
    });

    const scheduled = row.counselingSessions.find(
      (session) => session.status === "scheduled",
    );
    const meeting = row.admMeetings[0] ?? null;
    let bookedSession: PortalBookedSession | null = scheduled
      ? {
          kind: "counseling",
          sessionType: scheduled.sessionType,
          scheduledAt: scheduled.scheduledAt.toISOString(),
          venue: portalVenueLabel(scheduled.venue),
        }
      : null;
    if (
      meeting &&
      (!bookedSession ||
        meeting.meetingDatetime.getTime() <
          Date.parse(bookedSession.scheduledAt))
    ) {
      bookedSession = {
        kind: "parent_meeting",
        sessionType: "parent_conference",
        scheduledAt: meeting.meetingDatetime.toISOString(),
        venue: portalVenueLabel(meeting.venue),
      };
    }

    const referredAt =
      referredAtById.get(row.id) ??
      row.anecdotalRecord.observationDatetime ??
      null;
    out.push({
      id: row.id,
      type: meta.type,
      typeLabel: meta.typeLabel,
      category: row.anecdotalRecord.category,
      categoryLabel: portalCategoryLabel(row.anecdotalRecord.category),
      status: row.status,
      currentDesk: meta.currentDesk,
      referredAt: referredAt ? referredAt.toISOString() : null,
      bookedSession,
    });
  }

  out.sort((a, b) =>
    (b.referredAt ?? "").localeCompare(a.referredAt ?? ""),
  );
  return out;
}
