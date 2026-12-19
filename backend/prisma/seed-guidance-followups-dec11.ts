import "dotenv/config";
import { PrismaClient, type ActionType } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Continues the Dec 11 adviser activity chain on the guidance desk:
 * after the adviser referrals filed Dec 11, 2026 (seed-adviser-referrals-dec11),
 * guidance triages each case and books a follow-up counseling session dated
 * Dec 14–20, 2026 with a different setup per case (individual, parent
 * conference, group, home visit), plus an ADM parent meeting for the ADM
 * consultation referrals (in-school or home visitation).
 *
 *   npx tsx prisma/seed-guidance-followups-dec11.ts           # dry run
 *   npx tsx prisma/seed-guidance-followups-dec11.ts --apply   # write
 *
 * Idempotent by deterministic session/meeting ids and referral+action audits.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GUIDANCE_EMAIL = "guidance_counselor@zentra.test";
const COORDINATOR_EMAIL = "adm_coordinator@zentra.test";
const NURSE_EMAIL = "nurse@zentra.test";
const TERM_NUMBER = 2;

type SessionType = "individual" | "parent_conference" | "group" | "home_visit";

interface CounselingSeed {
  slug: string;
  email: string;
  learnerName: string;
  acceptAt: [number, number, number, number]; // month(0-based), day, hour, minute
  priority: "low" | "normal" | "high";
  intakeNotes: string;
  sessionType: SessionType;
  sessionAt: [number, number, number, number];
  venue: string;
  /** Same-day Dec 11 session marked done. */
  doneNotes: string;
  doneOutcome: string;
}

interface NurseSeed {
  slug: string;
  email: string;
  learnerName: string;
  acceptAt: [number, number, number, number];
  intakeNotes: string;
  sessionAt: [number, number, number, number];
  completedAt: [number, number, number, number];
  venue: string;
  sessionNotes: string;
  outcome: string;
}

interface AdmSeed {
  slug: string;
  email: string;
  learnerName: string;
  reviewAt: [number, number, number, number];
  recommendation: string;
  sessionType: SessionType;
  sessionAt: [number, number, number, number];
  venue: string;
  /** Same-day Dec 11 consultation session marked done. */
  doneNotes: string;
  doneOutcome: string;
  meeting: {
    venue: "school" | "home";
    at: [number, number, number, number];
    attended: boolean;
    minutesOfMeeting: string;
    attendees: Array<{ name: string; role: string }>;
  };
}

const COUNSELING: CounselingSeed[] = [
  {
    slug: "alyesa-counsel",
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Alyesa Mae S. Eligon",
    acceptAt: [11, 11, 13, 5],
    priority: "high",
    intakeNotes: "late work and misses classes often",
    sessionType: "individual",
    sessionAt: [11, 15, 9, 30],
    venue: "Guidance Office",
    doneNotes: "talked about deadlines and weekly study plan",
    doneOutcome: "will follow weekly study plan",
  },
  {
    slug: "nathaniel-counsel",
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Nathaniel Bautista",
    acceptAt: [11, 11, 13, 12],
    priority: "normal",
    intakeNotes: "talking in group work needs listening practice",
    sessionType: "group",
    sessionAt: [11, 16, 10, 0],
    venue: "Guidance Activity Room",
    doneNotes: "group chat about listening and taking turns",
    doneOutcome: "will raise hand before speaking",
  },
  {
    slug: "benjou-counsel",
    email: "maecindy@gmail.com",
    learnerName: "Benjou B. Maynopas",
    acceptAt: [11, 11, 12, 50],
    priority: "normal",
    intakeNotes: "late three mornings needs parent conference",
    sessionType: "parent_conference",
    sessionAt: [11, 17, 14, 0],
    venue: "Guidance Conference Room",
    doneNotes: "called parent about morning tardiness",
    doneOutcome: "parent will wake him earlier",
  },
  {
    slug: "dorothy-counsel",
    email: "nicolejay30@gmail.com",
    learnerName: "Dorothy R. Zafra",
    acceptAt: [11, 11, 12, 55],
    priority: "low",
    intakeNotes: "doing well needs quiz bee support",
    sessionType: "individual",
    sessionAt: [11, 18, 13, 30],
    venue: "Guidance Office",
    doneNotes: "talked about quiz bee nerves and review",
    doneOutcome: "will keep practising after class",
  },
  {
    slug: "gabriel-counsel",
    email: "nicolejay30@gmail.com",
    learnerName: "Gabriel Dominic Mercado",
    acceptAt: [11, 11, 13, 0],
    priority: "normal",
    intakeNotes: "recess argument settled home visit check in",
    sessionType: "home_visit",
    sessionAt: [11, 19, 10, 0],
    venue: "Home visit",
    doneNotes: "talked about staying calm with classmates",
    doneOutcome: "will check in again after home visit",
  },
];

const NURSE: NurseSeed[] = [
  {
    slug: "hannah-nurse",
    email: "jamayma.bastian@gmail.com",
    learnerName: "Hannah Grace Rivera",
    acceptAt: [11, 11, 11, 55],
    intakeNotes: "dizzy before lunch needs clinic rest",
    sessionAt: [11, 11, 12, 10],
    completedAt: [11, 11, 12, 35],
    venue: "School clinic",
    sessionNotes: "rested after eating felt better",
    outcome: "okay after resting reminded to eat breakfast",
  },
];

const ADM: AdmSeed[] = [
  {
    slug: "alyesa-adm",
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Alyesa Mae S. Eligon",
    reviewAt: [11, 11, 13, 20],
    recommendation: "endorses ADM consult needs parent meeting",
    sessionType: "home_visit",
    sessionAt: [11, 19, 9, 0],
    venue: "Home visit",
    doneNotes: "reviewed absences and weekly catch up plan",
    doneOutcome: "will follow weekly catch up schedule",
    meeting: {
      venue: "school",
      at: [11, 15, 10, 0],
      attended: true,
      minutesOfMeeting: "agreed weekly catch up schedule and home routine",
      attendees: [
        { name: "Parent/Guardian", role: "parent_guardian" },
        { name: "Section Adviser", role: "teacher" },
        { name: "Guidance Counselor", role: "guidance_counselor" },
      ],
    },
  },
  {
    slug: "benjou-adm",
    email: "maecindy@gmail.com",
    learnerName: "Benjou B. Maynopas",
    reviewAt: [11, 11, 12, 58],
    recommendation: "endorses ADM consult recommends home visitation",
    sessionType: "parent_conference",
    sessionAt: [11, 17, 10, 0],
    venue: "Guidance Conference Room",
    doneNotes: "discussed waking up late with him",
    doneOutcome: "will sign daily attendance slip",
    meeting: {
      venue: "home",
      at: [11, 16, 14, 0],
      attended: true,
      minutesOfMeeting: "agreed morning routine and daily attendance slip",
      attendees: [
        { name: "Parent/Guardian", role: "parent_guardian" },
        { name: "Section Adviser", role: "teacher" },
        { name: "ADM Coordinator", role: "other" },
      ],
    },
  },
  {
    slug: "dorothy-adm",
    email: "nicolejay30@gmail.com",
    learnerName: "Dorothy R. Zafra",
    reviewAt: [11, 11, 13, 8],
    recommendation: "endorses ADM review needs flexible setup",
    sessionType: "group",
    sessionAt: [11, 18, 15, 0],
    venue: "Guidance Activity Room",
    doneNotes: "talked about missed work pile up",
    doneOutcome: "agreed to flexible arrangement",
    meeting: {
      venue: "school",
      at: [11, 20, 9, 0],
      attended: false,
      minutesOfMeeting: "",
      attendees: [],
    },
  },
  {
    slug: "hannah-adm",
    email: "jamayma.bastian@gmail.com",
    learnerName: "Hannah Grace Rivera",
    reviewAt: [11, 11, 13, 15],
    recommendation: "endorses ADM consult coordinate with clinic",
    sessionType: "individual",
    sessionAt: [11, 20, 10, 0],
    venue: "Guidance Office",
    doneNotes: "checked health related absences with her",
    doneOutcome: "will follow clinic care plan",
    meeting: {
      venue: "home",
      at: [11, 14, 9, 30],
      attended: true,
      minutesOfMeeting: "family will send medical notes and care plan",
      attendees: [
        { name: "Parent/Guardian", role: "parent_guardian" },
        { name: "Guidance Counselor", role: "guidance_counselor" },
        { name: "School Nurse", role: "nurse" },
      ],
    },
  },
];

const local = ([m, d, h, min]: [number, number, number, number]) => new Date(2026, m, d, h, min, 0);

const INVALIDATE_TAGS = ["teacher", "referrals", "guidance", "nurse", "overview", "risk", "principal", "adm", "interventions"];

async function upsertAudit(input: {
  userId: string;
  actionType: ActionType;
  sourceTable: string;
  sourceId: string;
  reason: string;
  createdAt: Date;
  oldValue?: unknown;
  newValue?: unknown;
}) {
  const existing = await prisma.auditLog.findFirst({
    where: {
      sourceTable: input.sourceTable,
      sourceId: input.sourceId,
      actionType: input.actionType,
      reason: input.reason,
    },
    select: { id: true },
  });
  const data = {
    userId: input.userId,
    reason: input.reason,
    oldValue: (input.oldValue ?? null) as object | null,
    newValue: (input.newValue ?? null) as object | null,
    createdAt: input.createdAt,
  };
  if (!DRY && existing) {
    await prisma.auditLog.update({ where: { id: existing.id }, data });
  } else if (!DRY) {
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        actionType: input.actionType,
        sourceTable: input.sourceTable,
        sourceId: input.sourceId,
        ...data,
      },
    });
  }
}

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term = await prisma.term.findFirstOrThrow({
    where: { schoolYearId: year.id, termNumber: TERM_NUMBER },
    select: { id: true, termNumber: true },
  });
  const guidance = await prisma.user.findUniqueOrThrow({
    where: { email: GUIDANCE_EMAIL },
    select: { id: true, fullName: true },
  });
  const coordinator = await prisma.user.findUniqueOrThrow({
    where: { email: COORDINATOR_EMAIL },
    select: { id: true, fullName: true },
  });
  const nurse = await prisma.user.findUniqueOrThrow({
    where: { email: NURSE_EMAIL },
    select: { id: true, fullName: true },
  });

  console.log(`Scope: ${year.name} · term ${term.termNumber} · DRY=${DRY}`);
  console.log(`Guidance: ${guidance.fullName} · Coordinator: ${coordinator.fullName} · Nurse: ${nurse.fullName}`);

  const resolveReferral = async (
    email: string,
    learnerName: string,
    role: "guidance_counselor" | "adm_coordinator" | "nurse",
  ) => {
    const adviser = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true, fullName: true } });
    const section = await prisma.section.findFirstOrThrow({
      where: { adviserId: adviser.id, schoolYearId: year.id },
      select: { id: true, name: true, gradeLevel: true },
    });
    const roster = await prisma.studentRoster.findFirstOrThrow({
      where: { sectionId: section.id, schoolYearId: year.id, fullName: learnerName },
      select: { id: true, fullName: true },
    });
    const referral = await prisma.referral.findFirstOrThrow({
      where: {
        rosterId: roster.id,
        referredBy: adviser.id,
        referredToRole: role,
        termId: term.id,
      },
      select: { id: true, status: true, notes: true, priority: true, intakeNotes: true },
    });
    return { adviser, section, roster, referral };
  };

  for (const c of COUNSELING) {
    const { section, roster, referral } = await resolveReferral(c.email, c.learnerName, "guidance_counselor");
    const acceptedAt = local(c.acceptAt);
    const scheduledAt = local(c.sessionAt);
    const doneSessionId = `sess-done-dec11-${c.slug}`;
    const doneScheduledAt = new Date(acceptedAt.getTime() + 60 * 60 * 1000);
    const doneAt = new Date(acceptedAt.getTime() + 90 * 60 * 1000);
    const sessionId = `sess-dec11-${c.slug}`;
    const followUpDateLabel = scheduledAt.toISOString().slice(0, 10);
    console.log(
      `\n${DRY ? "[dry]" : "[apply]"} COUNSELING · ${roster.fullName} (${section.gradeLevel} ${section.name}) · ${c.sessionType} done 12/11 @ ${doneAt.toLocaleString()} · follow-up @ ${scheduledAt.toLocaleString()}`,
    );
    if (DRY) continue;

    await prisma.referral.update({
      where: { id: referral.id },
      data: {
        status: "follow_up",
        priority: c.priority,
        intakeNotes: c.intakeNotes,
        acceptedAt,
        followUpDate: scheduledAt,
      },
    });
    await prisma.counselingSession.upsert({
      where: { id: doneSessionId },
      create: {
        id: doneSessionId,
        referralId: referral.id,
        sessionType: c.sessionType,
        scheduledAt: doneScheduledAt,
        venue: c.venue,
        status: "completed",
        sessionNotes: c.doneNotes,
        outcome: c.doneOutcome,
        createdBy: guidance.id,
        createdAt: acceptedAt,
        completedAt: doneAt,
      },
      update: {
        referralId: referral.id,
        sessionType: c.sessionType,
        scheduledAt: doneScheduledAt,
        venue: c.venue,
        status: "completed",
        sessionNotes: c.doneNotes,
        outcome: c.doneOutcome,
        createdBy: guidance.id,
        createdAt: acceptedAt,
        completedAt: doneAt,
      },
    });
    await prisma.counselingSession.upsert({
      where: { id: sessionId },
      create: {
        id: sessionId,
        referralId: referral.id,
        sessionType: c.sessionType,
        scheduledAt,
        venue: c.venue,
        status: "scheduled",
        createdBy: guidance.id,
        createdAt: doneAt,
      },
      update: {
        referralId: referral.id,
        sessionType: c.sessionType,
        scheduledAt,
        venue: c.venue,
        status: "scheduled",
        createdBy: guidance.id,
        createdAt: doneAt,
      },
    });
    // Older run tagged the follow-up session as the first session; clean that label up.
    await prisma.auditLog.deleteMany({
      where: {
        sourceTable: "counseling_sessions",
        sourceId: sessionId,
        actionType: "session_scheduled",
        reason: "First session booked on accept",
      },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "referral_accepted",
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: `Accepted with ${c.priority} priority`,
      createdAt: acceptedAt,
      oldValue: { status: "pending" },
      newValue: { status: "in_progress", priority: c.priority },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_scheduled",
      sourceTable: "counseling_sessions",
      sourceId: doneSessionId,
      reason: "First session booked on accept",
      createdAt: acceptedAt,
      oldValue: null,
      newValue: { sessionType: c.sessionType, scheduledAt: doneScheduledAt },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_completed",
      sourceTable: "counseling_sessions",
      sourceId: doneSessionId,
      reason: "Counseling session completed",
      createdAt: doneAt,
      oldValue: { status: "scheduled" },
      newValue: { status: "completed" },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_scheduled",
      sourceTable: "counseling_sessions",
      sourceId: sessionId,
      reason: "Follow-up session booked",
      createdAt: doneAt,
      oldValue: null,
      newValue: { sessionType: c.sessionType, scheduledAt },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "referral_follow_up",
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: `Follow-up on ${followUpDateLabel}`,
      createdAt: doneAt,
      oldValue: { status: "in_progress" },
      newValue: { status: "follow_up", followUpDate: followUpDateLabel },
    });
  }

  for (const n of NURSE) {
    const { section, roster, referral } = await resolveReferral(n.email, n.learnerName, "nurse");
    const acceptedAt = local(n.acceptAt);
    const scheduledAt = local(n.sessionAt);
    const completedAt = local(n.completedAt);
    const sessionId = `sess-done-dec11-${n.slug}`;
    console.log(
      `\n${DRY ? "[dry]" : "[apply]"} NURSE · ${roster.fullName} (${section.gradeLevel} ${section.name}) · clinic session done 12/11 @ ${completedAt.toLocaleString()}`,
    );
    if (DRY) continue;

    await prisma.referral.update({
      where: { id: referral.id },
      data: {
        status: "resolved",
        intakeNotes: n.intakeNotes,
        acceptedAt,
        resolvedAt: completedAt,
        resolutionSummary: n.outcome,
      },
    });
    await prisma.counselingSession.upsert({
      where: { id: sessionId },
      create: {
        id: sessionId,
        referralId: referral.id,
        sessionType: "individual",
        scheduledAt,
        venue: n.venue,
        status: "completed",
        sessionNotes: n.sessionNotes,
        outcome: n.outcome,
        createdBy: nurse.id,
        createdAt: acceptedAt,
        completedAt,
      },
      update: {
        referralId: referral.id,
        sessionType: "individual",
        scheduledAt,
        venue: n.venue,
        status: "completed",
        sessionNotes: n.sessionNotes,
        outcome: n.outcome,
        createdBy: nurse.id,
        createdAt: acceptedAt,
        completedAt,
      },
    });
    await upsertAudit({
      userId: nurse.id,
      actionType: "referral_accepted",
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: "Accepted by the clinic with a clinic session booked",
      createdAt: acceptedAt,
      oldValue: { status: "pending" },
      newValue: { status: "in_progress" },
    });
    await upsertAudit({
      userId: nurse.id,
      actionType: "session_scheduled",
      sourceTable: "counseling_sessions",
      sourceId: sessionId,
      reason: "First clinic session booked on accept",
      createdAt: acceptedAt,
      oldValue: null,
      newValue: { sessionType: "individual", scheduledAt },
    });
    await upsertAudit({
      userId: nurse.id,
      actionType: "session_completed",
      sourceTable: "counseling_sessions",
      sourceId: sessionId,
      reason: "Counseling session completed",
      createdAt: completedAt,
      oldValue: { status: "scheduled" },
      newValue: { status: "completed" },
    });
    await upsertAudit({
      userId: nurse.id,
      actionType: "referral_status_change",
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: "Clinic session completed - case closed",
      createdAt: completedAt,
      oldValue: { status: "in_progress" },
      newValue: { status: "resolved" },
    });
  }

  for (const a of ADM) {
    const { section, roster, referral } = await resolveReferral(a.email, a.learnerName, "adm_coordinator");
    const reviewedAt = local(a.reviewAt);
    const scheduledAt = local(a.sessionAt);
    const sessionId = `sess-dec11-${a.slug}`;
    const doneScheduledAt = new Date(reviewedAt.getTime() + 45 * 60 * 1000);
    const doneAt = new Date(reviewedAt.getTime() + 75 * 60 * 1000);
    const doneSessionId = `sess-done-dec11-${a.slug}`;
    const meetingId = `meet-dec11-${a.slug}`;
    const meetingAt = local(a.meeting.at);
    const bookedAt = new Date(reviewedAt.getTime() + 10 * 60 * 1000);
    console.log(
      `\n${DRY ? "[dry]" : "[apply]"} ADM · ${roster.fullName} (${section.gradeLevel} ${section.name}) · ${a.sessionType} done 12/11 @ ${doneAt.toLocaleString()} · follow-up @ ${scheduledAt.toLocaleString()} · meeting ${a.meeting.venue} @ ${meetingAt.toLocaleString()}`,
    );
    if (DRY) continue;

    const note = `[ADM consult] ${a.recommendation}`;
    const baseNotes = (referral.notes ?? "")
      .split("\n")
      .filter((line) => !line.startsWith("[ADM consult]"))
      .join("\n")
      .trim();
    await prisma.referral.update({
      where: { id: referral.id },
      data: {
        status: "in_progress",
        notes: baseNotes ? `${baseNotes}\n${note}` : note,
        consultReviewedAt: reviewedAt,
      },
    });
    await prisma.counselingSession.upsert({
      where: { id: doneSessionId },
      create: {
        id: doneSessionId,
        referralId: referral.id,
        sessionType: a.sessionType,
        scheduledAt: doneScheduledAt,
        venue: a.venue,
        status: "completed",
        sessionNotes: a.doneNotes,
        outcome: a.doneOutcome,
        createdBy: guidance.id,
        createdAt: reviewedAt,
        completedAt: doneAt,
      },
      update: {
        referralId: referral.id,
        sessionType: a.sessionType,
        scheduledAt: doneScheduledAt,
        venue: a.venue,
        status: "completed",
        sessionNotes: a.doneNotes,
        outcome: a.doneOutcome,
        createdBy: guidance.id,
        createdAt: reviewedAt,
        completedAt: doneAt,
      },
    });
    await prisma.counselingSession.upsert({
      where: { id: sessionId },
      create: {
        id: sessionId,
        referralId: referral.id,
        sessionType: a.sessionType,
        scheduledAt,
        venue: a.venue,
        status: "scheduled",
        createdBy: guidance.id,
        createdAt: reviewedAt,
      },
      update: {
        referralId: referral.id,
        sessionType: a.sessionType,
        scheduledAt,
        venue: a.venue,
        status: "scheduled",
        createdBy: guidance.id,
        createdAt: reviewedAt,
      },
    });
    await prisma.admParentMeeting.upsert({
      where: { id: meetingId },
      create: {
        id: meetingId,
        referralId: referral.id,
        recordedBy: coordinator.id,
        meetingDatetime: meetingAt,
        venue: a.meeting.venue,
        attended: a.meeting.attended,
        parentConfirmedAt: a.meeting.attended ? new Date(meetingAt.getTime() - 6 * 60 * 60 * 1000) : null,
        minutesOfMeeting: a.meeting.minutesOfMeeting || null,
        attendees: a.meeting.attendees,
      },
      update: {
        referralId: referral.id,
        recordedBy: coordinator.id,
        meetingDatetime: meetingAt,
        venue: a.meeting.venue,
        attended: a.meeting.attended,
        parentConfirmedAt: a.meeting.attended ? new Date(meetingAt.getTime() - 6 * 60 * 60 * 1000) : null,
        minutesOfMeeting: a.meeting.minutesOfMeeting || null,
        attendees: a.meeting.attendees,
      },
    });

    await upsertAudit({
      userId: guidance.id,
      actionType: "referral_status_change",
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: `ADM consultation endorsed: ${a.recommendation} with a session booked`,
      createdAt: reviewedAt,
      oldValue: { status: "pending" },
      newValue: { status: "in_progress" },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_scheduled",
      sourceTable: "counseling_sessions",
      sourceId: doneSessionId,
      reason: "First session booked on ADM consultation endorse",
      createdAt: reviewedAt,
      oldValue: null,
      newValue: { sessionType: a.sessionType, scheduledAt: doneScheduledAt },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_completed",
      sourceTable: "counseling_sessions",
      sourceId: doneSessionId,
      reason: "Counseling session completed",
      createdAt: doneAt,
      oldValue: { status: "scheduled" },
      newValue: { status: "completed" },
    });
    await upsertAudit({
      userId: guidance.id,
      actionType: "session_scheduled",
      sourceTable: "counseling_sessions",
      sourceId: sessionId,
      reason: "Session booked on ADM consultation endorse",
      createdAt: reviewedAt,
      oldValue: null,
      newValue: { sessionType: a.sessionType, scheduledAt },
    });
    await upsertAudit({
      userId: coordinator.id,
      actionType: "adm_edit",
      sourceTable: "adm_parent_meetings",
      sourceId: meetingId,
      reason: `Parent meeting booked (${a.meeting.venue === "home" ? "home visitation" : "in school"})`,
      createdAt: bookedAt,
    });
    if (a.meeting.attended) {
      await upsertAudit({
        userId: coordinator.id,
        actionType: "adm_edit",
        sourceTable: "adm_parent_meetings",
        sourceId: meetingId,
        reason: "Parent meeting outcome recorded (attended)",
        createdAt: new Date(meetingAt.getTime() + 60 * 60 * 1000),
        newValue: { attended: true },
      });
    }
  }

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
