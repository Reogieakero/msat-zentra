import { prisma } from "./prisma.js";
import { logger } from "./pino.js";
import { invalidateTags } from "./cache.js";
import { CACHE_TAGS } from "./cacheTags.js";
import { sendPushToUser } from "./push.js";
import { plainText } from "./plainText.js";
import type { NotifChannel } from "../generated/prisma/client.js";

const TYPE_MAP: Record<string, string> = {
  "adm_learner_profiles:certify": "new_adm_case",
  "adm_learner_profiles:principal_approve": "new_adm_case",
  "users:approve": "account_approval",
  "users:approve_self": "account_approval",
  "users:reject_self": "account_approval",
  "interventions:approve": "intervention_approved",
  "interventions:detect": "intervention_detected",
  "interventions:session": "intervention_session",
  "interventions:session_self": "intervention_session_self",
  "interventions:assign": "intervention_assigned",
  "interventions:principal_alert": "intervention_alert",
  "interventions:assign_self": "intervention_assigned_self",
  "interventions:outcome": "intervention_outcome",
  "interventions:outcome_self": "intervention_outcome_self",
  "sf10_records:validate": "sf10_validated",
  "audit_logs:alert": "audit_alert",
  "anecdotal_record_followups:create": "new_followup",
  "referrals:status": "referral_status_change",
  "adviser_sf10_access_requests:approve": "sf10_access_decision",
  "adviser_sf10_access_requests:deny": "sf10_access_decision",
  "adviser_sf10_access_requests:create": "sf10_access_requested",
  "adviser_sf10_access_requests:decide_self": "sf10_access_decision",
  "users:pending_signup": "account_pending",
  "final_grades:adviser_approved": "finals_ready",
  "final_grades:grade_locked": "grade_locked",
  "sf10_records:verified": "sf10_needs_validation",
  "sf10_records:autofill": "sf10_needs_validation",
  "sf10_records:validate_self": "sf10_validated",
  "sf10_records:release_self": "sf10_released",
  "sf10_submissions:submit": "sf10_submission",
  "sf10_submissions:approve": "sf10_submission_decision",
  "sf10_submissions:reject": "sf10_submission_decision",
  "subjects:mutate_self": "academics_updated",
  "sections:adviser_assigned": "adviser_assigned",
  "teacher_subject_assignments:assigned": "assignment_created",
  "teacher_subject_assignments:removed": "assignment_removed",
  "sections:mutate_self": "academics_updated",
  "teacher_subject_assignments:mutate_self": "academics_updated",
  "adm_devices:issue": "device_issued",
  "adm_devices:return": "device_returned",
  "adm_devices:issue_self": "device_issued_self",
  "adm_devices:return_self": "device_returned_self",
  "adm_devices:overdue": "device_overdue",
  "attendance_records:subject_create": "attendance_subject_alert",
  "attendance_records:subject_submit": "attendance_submitted",
  "adm_parent_meetings:book": "meeting_booked",
  "adm_parent_meetings:reschedule": "meeting_rescheduled",
  "adm_parent_meetings:outcome": "meeting_outcome",
  "adm_parent_meetings:book_self": "meeting_booked_self",
  "adm_parent_meetings:reschedule_self": "meeting_rescheduled_self",
  "adm_parent_meetings:outcome_self": "meeting_outcome_self",
  "adm_parent_meetings:cancel": "meeting_cancelled",
  "adm_learner_profiles:decide": "adm_decision",
  "adm_learner_profiles:decide_self": "adm_decision_self",
  "adm_learner_profiles:endorse": "adm_endorse",
  "adm_learner_profiles:endorse_self": "adm_endorse_self",
  "adm_learner_profiles:forward_self": "adm_forward_self",
  "adm_learner_profiles:certify_self": "adm_certify_self",
  "adm_learner_profiles:complete_self": "adm_complete_self",
  "adm_learner_profiles:principal_verdict": "principal_verdict",
  "referrals:filed": "new_adm_referral",
  "referrals:form": "referral_form_saved",
  "referrals:form_self": "referral_form_saved_self",
  "referrals:delete_self": "referral_deleted_self",
  "attendance_records:create": "attendance_created",
  "attendance_records:sweep": "attendance_sweep",
  "student_grades:score": "score_saved",
  "student_grades:score_self": "score_saved_self",
  "student_roster:create": "roster_enlisted",
  "student_roster:create_self": "roster_enlisted_self",
  "student_roster:update": "roster_updated",
  "student_roster:update_self": "roster_updated_self",
  "adviser_archived_students:create": "roster_archived",
  "adviser_archived_students:create_self": "roster_archived_self",
  "adviser_archived_students:delete": "roster_restored",
  "adviser_archived_students:delete_self": "roster_restored_self",
  "anecdotal_records:create": "anecdotal_filed",
  "anecdotal_records:create_self": "anecdotal_filed_self",
  "counseling_sessions:delete": "session_deleted",
  "counseling_sessions:delete_self": "session_deleted_self",
  "counseling_sessions:cancel": "session_cancelled",
  "counseling_sessions:cancel_self": "session_cancelled_self",
  "session_attachments:create": "attachment_created",
  "session_attachments:create_self": "attachment_created_self",
  "session_attachments:delete": "attachment_deleted",
  "session_attachments:delete_self": "attachment_deleted_self",
  "section_timetable_entries:submit": "schedule_submitted",
  "section_timetable_entries:approve": "schedule_approved",
  "section_timetable_entries:reject": "schedule_rejected",
  "teacher_names:claim": "teacher_code_claimed",
  "teacher_names:claim_self": "teacher_code_claimed_self",
  "section_timetable_entries:schedule_update": "schedule_updated",
  "teacher_names:unclaim": "teacher_code_released",
  "teacher_names:attendance_unlock": "attendance_unlocked",
  "grade_flags:open": "grade_flag_opened",
  "grade_flags:open_self": "grade_flag_opened_self",
  "grade_flags:resolve": "grade_flag_resolved",
  "grade_flags:resolve_self": "grade_flag_resolved_self",
  "advisory_module_submissions:submit": "module_submitted",
  "self_reflections:submit": "self_reflection_submitted",
  "student_roster:link": "account_linked",
  "parent_student_links:create": "account_link_requested",
  "parent_student_links:approve": "child_linked",
  "parent_student_links:reject": "child_link_declined",
  "parent_student_links:unlink": "child_unlinked",
  // Learner-facing copies. These are separate types from the staff rows so
  // push titles and portal labels never read like a teacher's desk update.
  "final_grades:learner_lock": "learner_grade_locked",
  "adm_learner_profiles:learner_open": "learner_adm_opened",
  "adm_learner_profiles:learner_update": "learner_adm_update",
  "adm_parent_meetings:learner_update": "learner_adm_meeting",
  "adm_devices:learner_update": "learner_adm_device",
  "interventions:learner_open": "learner_intervention_opened",
  "interventions:learner_session": "learner_intervention_session",
  "interventions:learner_outcome": "learner_intervention_outcome",
};

export function deriveNotifType(sourceTable: string, action: string): string {
  return TYPE_MAP[`${sourceTable}:${action}`] ?? `generic_${sourceTable}_${action}`;
}

export interface NotifyInput {
  userId: string;
  sourceTable: string;
  action: string;
  message: string;
  sourceId?: string;
  channel?: NotifChannel[];
}

export async function fanoutNotification(input: NotifyInput) {
  try {
    const type = deriveNotifType(input.sourceTable, input.action);

    const message = plainText(input.message ?? "");
    const created = await prisma.$transaction(async (tx) => {
      if (input.sourceId) {
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          `${input.userId}|${type}|${input.sourceTable}|${input.sourceId}|${message}`,
        );
        const recent = await tx.notification.findFirst({
          where: {
            userId: input.userId,
            type,
            sourceTable: input.sourceTable,
            sourceId: input.sourceId,
            message,
            createdAt: { gte: new Date(Date.now() - 60_000) },
          },
          select: { id: true },
        });
        if (recent) return null;
      }
      return tx.notification.create({
        data: {
          userId: input.userId,
          type,
          sourceTable: input.sourceTable,
          sourceId: input.sourceId,
          message,
          channel: input.channel ?? ["web", "mobile", "email"],
        },
        select: { id: true },
      });
    });
    // Bust cached notification lists immediately so bell badges, rows, and
    // realtime fallback polls see the new row without waiting out the TTL.
    void invalidateTags([CACHE_TAGS.notifications]);
    // Mirror the row onto the user's devices. `_self` types are the actor's
    // own action echoing back into their bell — never worth a system push.
    if (created && !type.endsWith("_self")) {
      void sendPushToUser(input.userId, {
        notificationId: created.id,
        type,
        sourceTable: input.sourceTable,
        sourceId: input.sourceId ?? null,
        message,
      });
    }
  } catch (e) {
    logger.error({ err: e, userId: input.userId }, "notification fanout failed");
  }
}

export interface LearnerAudienceNotice {
  /** StudentProfile.userId — also the notification's sourceId. */
  studentId: string;
  sourceTable: string;
  action: string;
  studentMessage: (learnerName: string) => string;
  guardianMessage: (learnerName: string) => string;
}

/** Bounded concurrency, mirroring fanoutToRole. */
const LEARNER_FANOUT_CONCURRENCY = 25;

/**
 * Deliver a learner-facing notice to the learner and every approved guardian.
 *
 * The sourceId is deliberately the learner's user id (not the event row), so
 * the mobile portal can preselect the right child when a guardian taps the
 * notification. Only approved links to active guardian accounts are used; a
 * roster-only learner has no inbox and is skipped. Best-effort: a fanout
 * failure is logged and never fails the grade/case write that called this.
 */
export async function notifyLearnerAudience(input: LearnerAudienceNotice) {
  await notifyLearnerAudiences([input]);
}

export async function notifyLearnerAudiences(inputs: LearnerAudienceNotice[]) {
  if (inputs.length === 0) return;
  try {
    const byStudent = new Map<string, LearnerAudienceNotice[]>();
    for (const input of inputs) {
      const list = byStudent.get(input.studentId);
      if (list) list.push(input);
      else byStudent.set(input.studentId, [input]);
    }
    const studentIds = [...byStudent.keys()];
    const [profiles, links] = await Promise.all([
      prisma.studentProfile.findMany({
        where: { userId: { in: studentIds } },
        select: {
          userId: true,
          user: { select: { fullName: true, status: true } },
        },
      }),
      prisma.parentStudentLink.findMany({
        where: {
          studentId: { in: studentIds },
          approvedBy: { not: null },
          parent: { user: { status: "active", role: "parent" } },
        },
        select: { studentId: true, parentId: true },
      }),
    ]);
    const profileById = new Map(profiles.map((p) => [p.userId, p]));
    const guardiansByStudent = new Map<string, string[]>();
    for (const link of links) {
      const list = guardiansByStudent.get(link.studentId);
      if (list) list.push(link.parentId);
      else guardiansByStudent.set(link.studentId, [link.parentId]);
    }

    const recipients: Array<{ userId: string; notice: LearnerAudienceNotice; message: string }> = [];
    for (const [studentId, notices] of byStudent) {
      const profile = profileById.get(studentId);
      if (!profile) continue;
      const learnerName = profile.user.fullName?.trim() || "the learner";
      for (const notice of notices) {
        if (profile.user.status === "active") {
          recipients.push({
            userId: studentId,
            notice,
            message: notice.studentMessage(learnerName),
          });
        }
        for (const parentId of guardiansByStudent.get(studentId) ?? []) {
          recipients.push({
            userId: parentId,
            notice,
            message: notice.guardianMessage(learnerName),
          });
        }
      }
    }

    for (let i = 0; i < recipients.length; i += LEARNER_FANOUT_CONCURRENCY) {
      await Promise.all(
        recipients.slice(i, i + LEARNER_FANOUT_CONCURRENCY).map((r) =>
          fanoutNotification({
            userId: r.userId,
            sourceTable: r.notice.sourceTable,
            action: r.notice.action,
            sourceId: r.notice.studentId,
            message: r.message,
          }),
        ),
      );
    }
  } catch (e) {
    logger.error({ err: e }, "learner notification fanout failed");
  }
}

export async function notifyInterventionDetected(input: {
  level: string;
  /** Null when the learner was flagged but no intervention row was opened. */
  interventionId: string | null;
  /** True only when this detection created/opened a new case. */
  opened?: boolean;
  studentId?: string | null;
  rosterId?: string | null;
}) {
  try {
    let name = "A student";
    let section = "";
    let adviserId: string | null = null;
    if (input.studentId) {
      const s = await prisma.studentProfile.findUnique({
        where: { userId: input.studentId },
        select: {
          user: { select: { fullName: true } },
          section: { select: { name: true, adviserId: true } },
        },
      });
      if (s) {
        name = s.user.fullName;
        section = s.section?.name ?? "";
        adviserId = s.section?.adviserId ?? null;
      }
    } else if (input.rosterId) {
      const r = await prisma.studentRoster.findUnique({
        where: { id: input.rosterId },
        select: {
          fullName: true,
          section: { select: { name: true, adviserId: true } },
        },
      });
      if (r) {
        name = r.fullName;
        section = r.section?.name ?? "";
        adviserId = r.section?.adviserId ?? null;
      }
    }
    const who = `${name}${section ? ` (${section})` : ""}`;
    await fanoutToRole("guidance_counselor", {
      sourceTable: "interventions",
      action: "detect",
      message: `New ${input.level}-risk intervention: ${who} — auto-flagged for follow-up.`,
      sourceId: input.interventionId ?? undefined,
    });
    if (adviserId) {
      await fanoutNotification({
        userId: adviserId,
        sourceTable: "interventions",
        action: "detect",
        message: input.interventionId
          ? `Your advisee ${who} was flagged ${input.level} risk — a guidance intervention was opened.`
          : `Your advisee ${who} was flagged ${input.level} risk — Guidance has been notified.`,
        sourceId: input.interventionId ?? undefined,
      });
    }
    // Families only hear about a newly opened follow-up, never a bare risk flag
    // or another factor on an existing case. No risk level or factor detail
    // goes into this message.
    if (input.studentId && input.interventionId && input.opened) {
      await notifyLearnerAudience({
        studentId: input.studentId,
        sourceTable: "interventions",
        action: "learner_open",
        studentMessage: () => "Guidance opened a support follow-up for you.",
        guardianMessage: (learnerName) =>
          `Guidance opened a support follow-up for ${learnerName}.`,
      });
    }
    // A fresh detection changes the live at-risk counters the guidance shell
    // polls for its alert sound / tab-title badge, so bust those desks now
    // instead of letting them serve a stale summary for the cache TTL.
    void invalidateTags(["interventions", "alerts", "guidance", "overview", "risk"]);
  } catch (e) {
    logger.error({ err: e, interventionId: input.interventionId }, "intervention detect fanout failed");
  }
}

/** Notification fanout is the desk's realtime feed — never truncate the role. */
const FANOUT_PAGE_SIZE = 200;
/** Bounded concurrency: each recipient opens its own transaction. */
const FANOUT_CONCURRENCY = 25;

export async function fanoutToRole(
  role: string,
  input: Omit<NotifyInput, "userId"> & {
    excludeUserId?: string;
    messageFor?: (recipient: { id: string; fullName: string }) => string;
  },
) {
  try {
    // Every active holder of the role gets the row. This used to `take: 10`,
    // which silently dropped recipients 11+ (a school has more than ten
    // teachers), so those users never saw the notification — neither in the
    // bell nor on their realtime channel. Page through the role instead of
    // loading it in one shot, and keep the per-recipient concurrency bounded.
    let cursor: string | undefined;
    let delivered = 0;
    for (;;) {
      const users = await prisma.user.findMany({
        where: { role: role as never, status: "active" },
        select: { id: true, fullName: true },
        orderBy: { id: "asc" },
        take: FANOUT_PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const recipients = users.filter((u) => u.id !== input.excludeUserId);
      for (let i = 0; i < recipients.length; i += FANOUT_CONCURRENCY) {
        await Promise.all(
          recipients.slice(i, i + FANOUT_CONCURRENCY).map((u) =>
            fanoutNotification({
              userId: u.id,
              sourceTable: input.sourceTable,
              action: input.action,
              message: input.messageFor?.(u) ?? input.message,
              sourceId: input.sourceId,
              channel: input.channel,
            }),
          ),
        );
      }
      delivered += recipients.length;
      if (users.length < FANOUT_PAGE_SIZE) break;
      cursor = users[users.length - 1].id;
    }
    if (delivered === 0) {
      logger.debug({ role }, "role notification fanout had no active recipients");
    }
  } catch (e) {
    logger.error({ err: e, role }, "role notification fanout failed");
  }
}

export async function notifyAcademicsSelf(input: {
  userId: string;
  sourceTable: "subjects" | "sections" | "teacher_subject_assignments";
  verb: "created" | "updated" | "assigned" | "removed";
  label: string;
  sourceId: string;
}) {
  try {
    await fanoutNotification({
      userId: input.userId,
      sourceTable: input.sourceTable,
      action: "mutate_self",
      message: `You ${input.verb} ${input.label}.`,
      sourceId: input.sourceId,
    });
  } catch (e) {
    logger.error({ err: e, sourceId: input.sourceId }, "academics self fanout failed");
  }
}

export async function notifyAccessRequestCreated(input: {
  requestId: string;
  adviserName: string;
  sectionName: string;
  adviseeCount: number;
  reason?: string | null;
  excludeUserId?: string;
}) {
  try {
    const reason = input.reason?.trim() ? ` — ${input.reason.trim()}` : "";
    await fanoutToRole("registrar", {
      sourceTable: "adviser_sf10_access_requests",
      action: "create",
      message:
        `SF10 access requested: Adviser ${input.adviserName} — ` +
        `${input.sectionName} (${input.adviseeCount} advisees)${reason}`,
      sourceId: input.requestId,
      excludeUserId: input.excludeUserId,
    });
  } catch (e) {
    logger.error({ err: e, requestId: input.requestId }, "access request fanout failed");
  }
}
