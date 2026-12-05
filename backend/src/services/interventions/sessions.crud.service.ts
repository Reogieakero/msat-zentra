import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutNotification, notifyLearnerAudience } from "../../lib/notify.js";
import { assertSessionSlotFree } from "../../lib/sessionConflict.js";
import { ensureWorkable, formatSession, formatWhen, getIntervention, getInterventionSession, isSessionType, notifyInterventionAdviser, parseScheduledAt, truncate, adviserOf } from "../../modules/interventions/interventions.repository.js";
import type { InterventionContext } from "./intervention.types.js";

const SESSION_LABELS: Record<string, string> = {
  individual: "individual session",
  parent_conference: "parent conference",
  group: "group session",
  home_visit: "home visit",
};

function sessionLabel(type: string): string {
  return SESSION_LABELS[type] ?? type.replace(/_/g, " ");
}

export interface BookSessionInput {
  scheduledAt: string;
  sessionType: string;
  venue?: string;
}

export async function bookSession(
  ctx: InterventionContext,
  interventionId: string,
  input: BookSessionInput,
) {
  const row = await getIntervention(interventionId, ctx.termId);
  ensureWorkable(row);
  if (!isSessionType(input.sessionType)) {
    throw new AppError(400, "INVALID_ACTION", "Unknown session type");
  }
  // One live booking per learner/plan: the desk hides the Book-session action
  // while a session is scheduled, and this guard keeps a stale tab or a direct
  // API call from stacking a second one.
  const alreadyBooked = await prisma.counselingSession.count({
    where: { interventionId: row.id, status: "scheduled" },
  });
  if (alreadyBooked > 0) {
    throw new AppError(
      409,
      "SESSION_ALREADY_BOOKED",
      "This learner already has a booked session. Finish or cancel it before booking another one.",
    );
  }
  const scheduledAt = parseScheduledAt(input.scheduledAt);
  await assertSessionSlotFree(prisma, { scheduledAt, counselorId: ctx.userId });
  const created = await prisma.counselingSession.create({
    data: {
      interventionId: row.id,
      sessionType: input.sessionType,
      scheduledAt,
      venue: input.venue?.trim() || null,
      status: "scheduled",
      createdBy: ctx.userId,
    },
  });
  await writeAudit({ userId: ctx.userId, actionType: "session_scheduled", sourceTable: "counseling_sessions", sourceId: created.id, reason: "Counseling session scheduled", oldValue: null, newValue: { sessionType: created.sessionType, scheduledAt: created.scheduledAt } });
  const when = formatWhen(created.scheduledAt);
  const venue = created.venue?.trim() ? ` at ${created.venue.trim()}` : "";
  let bookedFor = "the student";
  try {
    bookedFor = (await adviserOf(row)).studentName;
  } catch {

  }
  if (row.assignedTo && row.assignedTo !== ctx.userId) {
    void fanoutNotification({
      userId: row.assignedTo,
      sourceTable: "interventions",
      action: "session",
      message: `Guidance booked an intervention session for ${bookedFor} (${created.sessionType}, ${when}${venue}).`,
      sourceId: row.id,
    });
  }
  notifyInterventionAdviser(
    row,
    ctx.userId,
    (name) => `Guidance booked an intervention session for ${name} (${created.sessionType}, ${when}${venue}).`
  );
  void fanoutNotification({
    userId: ctx.userId,
    sourceTable: "interventions",
    action: "session_self",
    message: `You booked an intervention session (${created.sessionType}, ${when}${venue}).`,
    sourceId: row.id,
  });
  if (row.studentId) {
    void notifyLearnerAudience({
      studentId: row.studentId,
      sourceTable: "interventions",
      action: "learner_session",
      studentMessage: () =>
        `Guidance booked a guidance session for you (${sessionLabel(created.sessionType)}) on ${when}${venue}.`,
      guardianMessage: (learnerName) =>
        `Guidance booked a guidance session for ${learnerName} (${sessionLabel(created.sessionType)}) on ${when}${venue}.`,
    });
  }
  return formatSession(created);
}

export interface CompleteSessionInput {
  sessionNotes: string;
  outcome?: string;
  followUpSession?: { scheduledAt: string; sessionType: string; venue?: string };
}

export async function completeSession(
  ctx: InterventionContext,
  interventionId: string,
  sessionId: string,
  input: CompleteSessionInput,
) {
  const row = await getIntervention(interventionId, ctx.termId);
  ensureWorkable(row);
  const session = await getInterventionSession(row.id, sessionId);
  if (session.status !== "scheduled") {
    throw new AppError(400, "INVALID_ACTION", "Only an upcoming session can be marked done");
  }
  if (input.followUpSession && !isSessionType(input.followUpSession.sessionType)) {
    throw new AppError(400, "INVALID_ACTION", "Unknown follow-up session type");
  }

  const { updated, next } = await prisma.$transaction(async (tx) => {
    const done = await tx.counselingSession.update({
      where: { id: session.id },
      data: {
        status: "completed",
        sessionNotes: input.sessionNotes.trim(),
        outcome: input.outcome?.trim() || null,
        completedAt: new Date(),
      },
    });
    let created: { id: string; sessionType: string; scheduledAt: Date } | null = null;
    if (input.followUpSession) {
      const nextAt = parseScheduledAt(input.followUpSession.scheduledAt);
      await assertSessionSlotFree(tx, { scheduledAt: nextAt, counselorId: ctx.userId });
      created = await tx.counselingSession.create({
        data: {
          interventionId: row.id,
          sessionType: input.followUpSession.sessionType,
          scheduledAt: nextAt,
          venue: input.followUpSession.venue?.trim() || null,
          status: "scheduled",
          createdBy: ctx.userId,
        },
      });
    }
    return { updated: done, next: created };
  });
  await writeAudit({ userId: ctx.userId, actionType: "session_completed", sourceTable: "counseling_sessions", sourceId: session.id, reason: "Counseling session completed", oldValue: { status: session.status }, newValue: { status: "completed" } });
  if (next) {
    await writeAudit({ userId: ctx.userId, actionType: "session_scheduled", sourceTable: "counseling_sessions", sourceId: next.id, reason: "Follow-up session booked", oldValue: null, newValue: { sessionType: next.sessionType, scheduledAt: next.scheduledAt } });
  }

  let autoClosed = false;
  if (!next && row.approvalStatus !== "pending") {
    const remaining = await prisma.counselingSession.count({
      where: { interventionId: row.id, status: "scheduled" },
    });
    if (remaining === 0) {
      const closedOn = (updated.completedAt ?? new Date()).toISOString().slice(0, 10);
      const record = [
        `Automatically closed after the final session on ${closedOn}.`,
        updated.outcome ? `Outcome: ${updated.outcome}` : "",
        updated.sessionNotes ? `Last session notes: ${updated.sessionNotes}` : "",
      ]
        .filter(Boolean)
        .join(" ")
        .slice(0, 2000);
      await prisma.intervention.update({
        where: { id: row.id },
        data: { outcomeStatus: "resolved", outcomeNotes: record },
      });
      autoClosed = true;
      await writeAudit({ userId: ctx.userId, actionType: "intervention_outcome", sourceTable: "interventions", sourceId: row.id, reason: "Auto-closed: final session done, no follow-up booked", oldValue: { outcomeStatus: row.outcomeStatus }, newValue: { outcomeStatus: "resolved" } });
    }
  }
  const doneWhen = formatWhen(updated.scheduledAt);
  let doneFor = "the student";
  try {
    doneFor = (await adviserOf(row)).studentName;
  } catch {

  }
  if (row.assignedTo && row.assignedTo !== ctx.userId) {
    void fanoutNotification({
      userId: row.assignedTo,
      sourceTable: "interventions",
      action: "session",
      message: `Guidance completed an intervention session for ${doneFor} (${updated.sessionType}, ${doneWhen}).`,
      sourceId: row.id,
    });
  }
  notifyInterventionAdviser(
    row,
    ctx.userId,
    (name) => `Guidance completed an intervention session for ${name} (${updated.sessionType}, ${doneWhen}).`
  );
  void fanoutNotification({
    userId: ctx.userId,
    sourceTable: "interventions",
    action: "session_self",
    message: `You completed an intervention session (${updated.sessionType}, ${doneWhen}).`,
    sourceId: row.id,
  });
  if (row.studentId) {
    void notifyLearnerAudience({
      studentId: row.studentId,
      sourceTable: "interventions",
      action: "learner_session",
      studentMessage: () =>
        `Guidance completed your guidance session (${sessionLabel(updated.sessionType)}) on ${doneWhen}.`,
      guardianMessage: (learnerName) =>
        `Guidance completed the guidance session for ${learnerName} (${sessionLabel(updated.sessionType)}) on ${doneWhen}.`,
    });
  }
  if (autoClosed && row.studentId) {
    void notifyLearnerAudience({
      studentId: row.studentId,
      sourceTable: "interventions",
      action: "learner_outcome",
      studentMessage: () =>
        "Guidance closed your support follow-up as resolved.",
      guardianMessage: (learnerName) =>
        `Guidance closed the support follow-up for ${learnerName} as resolved.`,
    });
  }
  return formatSession(updated);
}

export async function rescheduleSession(
  ctx: InterventionContext,
  interventionId: string,
  sessionId: string,
  scheduledAt: string,
  sessionType?: string,
) {
  const row = await getIntervention(interventionId, ctx.termId);
  ensureWorkable(row);
  const session = await getInterventionSession(row.id, sessionId);
  if (session.status !== "scheduled") {
    throw new AppError(400, "INVALID_ACTION", "Only an upcoming session can be moved");
  }
  if (sessionType !== undefined && !isSessionType(sessionType)) {
    throw new AppError(400, "INVALID_ACTION", "Unknown session type");
  }
  const nextDate = parseScheduledAt(scheduledAt);
  await assertSessionSlotFree(prisma, {
    scheduledAt: nextDate,
    counselorId: ctx.userId,
    excludeSessionId: session.id,
  });
  const updated = await prisma.counselingSession.update({
    where: { id: session.id },
    data: {
      scheduledAt: nextDate,
      // Same picker as the booking overlay — persist a changed kind.
      ...(sessionType ? { sessionType } : {}),
    },
  });
  await writeAudit({ userId: ctx.userId, actionType: "session_rescheduled", sourceTable: "counseling_sessions", sourceId: session.id, reason: "Counseling session moved", oldValue: { scheduledAt: session.scheduledAt, sessionType: session.sessionType }, newValue: { scheduledAt: nextDate, sessionType: updated.sessionType } });
  const wasMoved = formatWhen(session.scheduledAt);
  const nowMoved = formatWhen(nextDate);
  let movedFor = "the student";
  try {
    movedFor = (await adviserOf(row)).studentName;
  } catch {

  }
  if (row.assignedTo && row.assignedTo !== ctx.userId) {
    void fanoutNotification({
      userId: row.assignedTo,
      sourceTable: "interventions",
      action: "session",
      message: `Guidance rescheduled an intervention session for ${movedFor} — now ${nowMoved} (was ${wasMoved}).`,
      sourceId: row.id,
    });
  }
  notifyInterventionAdviser(
    row,
    ctx.userId,
    (name) => `Guidance rescheduled an intervention session for ${name} — now ${nowMoved} (was ${wasMoved}).`
  );
  void fanoutNotification({
    userId: ctx.userId,
    sourceTable: "interventions",
    action: "session_self",
    message: `You rescheduled an intervention session — now ${nowMoved} (was ${wasMoved}).`,
    sourceId: row.id,
  });
  if (row.studentId) {
    void notifyLearnerAudience({
      studentId: row.studentId,
      sourceTable: "interventions",
      action: "learner_session",
      studentMessage: () =>
        `Guidance moved your guidance session to ${nowMoved} (was ${wasMoved}).`,
      guardianMessage: (learnerName) =>
        `Guidance moved the guidance session for ${learnerName} to ${nowMoved} (was ${wasMoved}).`,
    });
  }
  return formatSession(updated);
}

export async function cancelSession(
  ctx: InterventionContext,
  interventionId: string,
  sessionId: string,
  cancelReason?: string,
) {
  const row = await getIntervention(interventionId, ctx.termId);
  ensureWorkable(row);
  const session = await getInterventionSession(row.id, sessionId);
  if (session.status !== "scheduled") {
    throw new AppError(400, "INVALID_ACTION", "Only an upcoming session can be cancelled");
  }
  const updated = await prisma.counselingSession.update({
    where: { id: session.id },
    data: {
      status: "cancelled",
      cancelReason: cancelReason?.trim() || null,
    },
  });
  await writeAudit({ userId: ctx.userId, actionType: "session_cancelled", sourceTable: "counseling_sessions", sourceId: session.id, reason: cancelReason?.trim() || "Counseling session cancelled", oldValue: { status: session.status }, newValue: { status: "cancelled" } });
  const wasDropped = formatWhen(session.scheduledAt);
  const whyDropped = truncate(cancelReason, 120);
  let droppedFor = "the student";
  try {
    droppedFor = (await adviserOf(row)).studentName;
  } catch {

  }
  if (row.assignedTo && row.assignedTo !== ctx.userId) {
    void fanoutNotification({
      userId: row.assignedTo,
      sourceTable: "interventions",
      action: "session",
      message: `Guidance cancelled an intervention session for ${droppedFor} (${session.sessionType}, ${wasDropped})${whyDropped ? ` — ${whyDropped}` : ""}.`,
      sourceId: row.id,
    });
  }
  notifyInterventionAdviser(
    row,
    ctx.userId,
    (name) => `Guidance cancelled an intervention session for ${name} (${session.sessionType}, ${wasDropped})${whyDropped ? ` — ${whyDropped}` : ""}.`
  );
  void fanoutNotification({
    userId: ctx.userId,
    sourceTable: "interventions",
    action: "session_self",
    message: `You cancelled an intervention session (${session.sessionType}, ${wasDropped}).`,
    sourceId: row.id,
  });
  if (row.studentId) {
    void notifyLearnerAudience({
      studentId: row.studentId,
      sourceTable: "interventions",
      action: "learner_session",
      studentMessage: () =>
        `Guidance cancelled your guidance session (${sessionLabel(session.sessionType)}, ${wasDropped}).`,
      guardianMessage: (learnerName) =>
        `Guidance cancelled the guidance session for ${learnerName} (${sessionLabel(session.sessionType)}, ${wasDropped}).`,
    });
  }
  return formatSession(updated);
}

export async function listSessions(ctx: InterventionContext, interventionId: string) {
  const row = await getIntervention(interventionId, ctx.termId);
  const sessions = await prisma.counselingSession.findMany({
    where: { interventionId: row.id },
    orderBy: { scheduledAt: "asc" },
  });
  return sessions.map(formatSession);
}
