/**
 * Stage 8 — risk snapshots + roster risk flags, grade flags, self reflections,
 * notifications, audit logs, report snapshots, login events, refresh/device
 * tokens, email verifications, archived-student rows, staff presence.
 */
import crypto from "node:crypto";
import {
  prisma, rng, TERMS, SUBJECTS, atUTC, addDays, hashPassword, SIGNATURE_DATA_URL,
} from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult, LearnerSpec } from "./stage2-learners.js";
import type { GradebookResult } from "./stage3-gradebook.js";
import type { AttendanceResult } from "./stage4-attendance.js";
import type { BehavioralResult } from "./stage5-behavioral.js";
import type { AdmResult } from "./stage6-adm.js";
import type { ModulesSf10Result } from "./stage7-modules-sf10.js";

const NOW = new Date("2026-12-17T08:00:00Z");
const clampNow = (d: Date) => (d > NOW ? new Date(NOW.getTime() - rng.int(1, 48) * 3_600_000) : d);
const idFor = (l: LearnerSpec) => (l.isAdm ? { studentId: l.profileUserId!, rosterId: null } : { studentId: null, rosterId: l.id });

export interface SystemResult {
  riskSnapshotCount: number;
  notificationCount: number;
  auditCount: number;
}

export async function runStage8(
  core: CoreResult, learners: LearnerResult, grades: GradebookResult,
  attendance: AttendanceResult, behavioral: BehavioralResult, adm: AdmResult, modSf10: ModulesSf10Result,
): Promise<SystemResult> {
  console.log("Stage 8: risk, flags, notifications, audit, reports, sessions/tokens…");
  const activeTerms = TERMS.filter((t) => t.n === 1 || t.n === 2);
  const admExemptIds = new Set(learners.adm.map((l) => l.id));
  const anecdoteByLearnerTerm = new Map<string, number>();
  for (const a of behavioral.anecdotes) {
    const k = `${a.learner.id}|${a.termId}`;
    anecdoteByLearnerTerm.set(k, (anecdoteByLearnerTerm.get(k) ?? 0) + 1);
  }

  // --- Compute per learner per term flags ---
  interface RiskInfo {
    academic: boolean; attendance: boolean; behavioral: boolean;
    academicRaw: boolean; attendanceRaw: boolean; behavioralRaw: boolean;
    riskCount: number; riskLevel: "Low" | "Moderate" | "High";
    riskLevelRaw: "Low" | "Moderate" | "High";
  }
  const riskByLearnerTerm = new Map<string, RiskInfo>();
  const latestRisk = new Map<string, RiskInfo>();
  for (const term of activeTerms) {
    const termId = core.terms[term.n];
    for (const learner of learners.all) {
      const key = `${learner.id}|${termId}`;
      const avg = grades.termAverages.get(key) ?? 85;
      const st = attendance.stats.get(key) ?? { present: 100, total: 100 };
      const attRate = st.total ? st.present / st.total : 1;
      const academicRaw = avg < 75;
      const attendanceRaw = attRate < 0.8;
      const behavioralRaw = (anecdoteByLearnerTerm.get(key) ?? 0) > 0;
      const attendanceFlag = admExemptIds.has(learner.id) ? false : attendanceRaw;
      const flags = [academicRaw, attendanceFlag, behavioralRaw];
      const rawFlags = [academicRaw, attendanceRaw, behavioralRaw];
      const riskCount = flags.filter(Boolean).length;
      const rawCount = rawFlags.filter(Boolean).length;
      const level = (n: number): "Low" | "Moderate" | "High" => (n >= 2 ? "High" : n === 1 ? "Moderate" : "Low");
      const info: RiskInfo = {
        academic: academicRaw, attendance: attendanceFlag, behavioral: behavioralRaw,
        academicRaw, attendanceRaw, behavioralRaw,
        riskCount, riskLevel: level(riskCount), riskLevelRaw: level(rawCount),
      };
      riskByLearnerTerm.set(key, info);
      latestRisk.set(learner.id, info);
    }
  }

  // --- Risk snapshots (7 per learner per term) ---
  const snapshotRows: any[] = [];
  const offsets = [0, 14, 28, 42, 56, 70, 84];
  for (const term of activeTerms) {
    const termId = core.terms[term.n];
    for (const learner of learners.all) {
      const info = riskByLearnerTerm.get(`${learner.id}|${termId}`)!;
      for (let s = 0; s < offsets.length; s++) {
        const snapDate = atUTC(addDays(term.start, offsets[s]), 23, 0);
        // Early in the term (first snapshot) some learners look Low before flags accumulate.
        const earlyLow = s === 0 && rng.next() < 0.7;
        const academic = earlyLow ? false : info.academic;
        const attendance = earlyLow ? false : info.attendance;
        const behavioral = earlyLow ? false : info.behavioral;
        const count = [academic, attendance, behavioral].filter(Boolean).length;
        const level: "Low" | "Moderate" | "High" = count >= 2 ? "High" : count === 1 ? "Moderate" : "Low";
        snapshotRows.push({
          id: crypto.randomUUID(),
          ...idFor(learner),
          riskLevel: level,
          riskLevelRaw: earlyLow ? "Low" : info.riskLevelRaw,
          riskLevelFinal: level,
          academicFlag: academic,
          attendanceFlag: attendance,
          behavioralFlag: behavioral,
          academicFlagRaw: earlyLow ? false : info.academicRaw,
          attendanceFlagRaw: earlyLow ? false : info.attendanceRaw,
          behavioralFlagRaw: earlyLow ? false : info.behavioralRaw,
          riskCount: count,
          snapshotDate: snapDate,
          termId,
        });
      }
    }
  }
  for (let i = 0; i < snapshotRows.length; i += 2000) {
    await prisma.riskSnapshot.createMany({ data: snapshotRows.slice(i, i + 2000) });
  }
  console.log(`  RiskSnapshot: ${snapshotRows.length}`);

  // --- Update roster flags from latest (Term 2) risk ---
  const groups = new Map<string, { info: RiskInfo; rosterIds: string[] }>();
  for (const learner of learners.all) {
    const info = latestRisk.get(learner.id)!;
    const gk = `${info.riskLevel}|${info.riskCount}|${info.academic}|${info.attendance}|${info.behavioral}`;
    const g = groups.get(gk) ?? { info, rosterIds: [] };
    g.rosterIds.push(learner.id);
    groups.set(gk, g);
  }
  for (const { info, rosterIds } of groups.values()) {
    await prisma.studentRoster.updateMany({
      where: { id: { in: rosterIds } },
      data: {
        riskLevel: info.riskLevel,
        riskCount: info.riskCount,
        academicFlag: info.academic,
        attendanceFlag: info.attendance,
        behavioralFlag: info.behavioral,
      },
    });
  }
  for (const learner of learners.adm) {
    const info = latestRisk.get(learner.id)!;
    await prisma.studentProfile.update({
      where: { userId: learner.profileUserId! },
      data: {
        riskLevel: info.riskLevel, riskCount: info.riskCount,
        academicFlag: info.academic, attendanceFlag: info.attendance, behavioralFlag: info.behavioral,
      },
    });
  }
  console.log(`  roster risk flags updated (${groups.size} groups)`);

  // --- Grade flags (StudentProfile-only model → ADM learner accounts) ---
  const gradeFlagRows: any[] = [];
  const flagStatuses = ["open", "resolved", "escalated"] as const;
  const flagReasons = ["wrong_score", "missing_assessment", "transmutation_error", "late_submission", "other"] as const;
  learners.adm.forEach((learner, i) => {
    if (i % 4 === 3) return; // 6 of 8 learners have a grade flag
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    const subj = sec.subjects[i % sec.subjects.length];
    const termN = i % 2 === 0 ? 1 : 2;
    const termId = core.terms[termN];
    const teacherId = sec.assignments[termId][subj.id].teacherId;
    const status = flagStatuses[i % 3];
    const createdAt = atUTC(addDays(TERMS[termN - 1].start, 30 + i * 4), 10);
    const row: any = {
      id: crypto.randomUUID(),
      studentId: learner.profileUserId!,
      subjectId: subj.id,
      sectionId: sec.id,
      termId,
      reason: flagReasons[i % flagReasons.length],
      note: status === "resolved"
        ? "Score entry was reviewed and corrected by the subject teacher."
        : status === "escalated"
          ? "Flag remains unresolved beyond the prescribed period; escalated to the Principal."
          : "Please verify the recorded score for this assessment.",
      status,
      raisedBy: sec.adviser.id,
      ownerId: teacherId,
      resolvedBy: status === "resolved" ? teacherId : null,
      resolvedAt: status === "resolved" ? addDays(createdAt, 3) : null,
      resolutionNote: status === "resolved" ? "Score recomputed and confirmed correct after review." : null,
      escalatedAt: status === "escalated" ? addDays(createdAt, 7) : null,
      createdAt,
      updatedAt: status === "open" ? createdAt : addDays(createdAt, 3),
    };
    gradeFlagRows.push(row);
  });
  await prisma.gradeFlag.createMany({ data: gradeFlagRows });
  console.log(`  GradeFlag: ${gradeFlagRows.length}`);

  // --- Self reflections (StudentProfile-only → ADM learners) ---
  const reflectionRows: any[] = [];
  const reflectionUrls = [...modSf10.uploads, ...adm.moduleUrls];
  learners.adm.forEach((learner, i) => {
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    for (const term of activeTerms) {
      const termId = core.terms[term.n];
      const kind = (i + term.n) % 3 === 0 ? "file" : (i + term.n) % 3 === 1 ? "link" : "physical";
      const url = reflectionUrls[(i * 2 + term.n) % reflectionUrls.length];
      const submittedAt = clampNow(atUTC(addDays(term.start, 40 + i * 2), 15));
      reflectionRows.push({
        id: crypto.randomUUID(),
        studentId: learner.profileUserId!,
        termId,
        sectionId: sec.id,
        submissionKind: kind,
        submissionUrl: kind === "link" ? url : null,
        fileUrl: kind === "file" ? url : null,
        fileName: kind === "file" ? `self-reflection-${term.n}-${i + 1}.pdf` : null,
        fileMimeType: kind === "file" ? "application/pdf" : null,
        fileSize: kind === "file" ? 28_000 : null,
        remarks: kind === "physical"
          ? "Handed in personally to the adviser."
          : "Reflection on my learning progress and goals for the term.",
        submittedAt,
        createdAt: submittedAt,
        updatedAt: submittedAt,
      });
    }
  });
  await prisma.selfReflection.createMany({ data: reflectionRows });
  console.log(`  SelfReflection: ${reflectionRows.length}`);

  // --- Notifications ---
  const notifRows: any[] = [];
  const addNotif = (
    userId: string, type: string, sourceTable: string | null, sourceId: string | null,
    message: string, createdAt: Date, isRead = rng.next() < 0.55,
  ) => {
    notifRows.push({
      id: crypto.randomUUID(), userId, type, sourceTable, sourceId,
      channel: rng.pick([["web"], ["web", "mobile"], ["web", "mobile", "email"]]),
      message, isRead, createdAt: clampNow(createdAt),
    });
  };
  const staff = core.staff;
  const adviserBySection = new Map(learners.sections.map((s) => [s.id, s.adviser.id]));
  const deskForTarget = (t: string) =>
    t === "guidance_counselor" ? staff.guidance_counselor.id
      : t === "nurse" ? staff.nurse.id
        : t === "adm_coordinator" ? staff.adm_coordinator.id
          : staff.principal.id;

  for (const ref of behavioral.referrals) {
    const deskId = deskForTarget(ref.target);
    const sec = learners.sections.find((s) => s.id === ref.learner.sectionId)!;
    addNotif(
      deskId,
      ref.target === "adm_coordinator" ? "new_adm_referral" : ref.target === "nurse" ? "referral_received" : "new_referral",
      "referrals", ref.id,
      `New referral: ${ref.learner.fullName} (${sec.name}) — ${ref.reason.slice(0, 90)}`,
      ref.referralDate,
    );
    if (ref.status !== "pending") {
      addNotif(sec.adviser.id, "referral_status_change", "referrals", ref.id,
        `Referral update for ${ref.learner.fullName}: status is now ${ref.status.replace(/_/g, " ")}.`,
        addDays(ref.referralDate, 2));
    }
    const learnerUser = ref.learner.isAdm ? ref.learner.profileUserId : null;
    if (learnerUser) {
      addNotif(learnerUser, "referral_status_change", "referrals", ref.id,
        `Your referral is being processed by the ${ref.target.replace(/_/g, " ")} office.`, addDays(ref.referralDate, 1));
    }
  }

  for (const s of behavioral.sessions) {
    if (s.status === "completed") {
      addNotif(staff.guidance_counselor.id, "session_completed", "counseling_sessions", s.id,
        `Counseling session completed (${s.sessionType.replace(/_/g, " ")}). Notes recorded.`, s.scheduledAt);
    } else if (s.status === "scheduled") {
      const ref = behavioral.referrals.find((r) => r.id === s.referralId);
      addNotif(staff.guidance_counselor.id, "session_scheduled", "counseling_sessions", s.id,
        `Upcoming ${s.sessionType.replace(/_/g, " ")} session scheduled for ${s.scheduledAt.toISOString().slice(0, 10)}.`, s.scheduledAt);
      if (ref) addNotif(adviserBySection.get(learners.sections.find((x) => x.id === ref.learner.sectionId)!.id)!, "intervention_session", "counseling_sessions", s.id,
        `Guidance booked a session for ${ref.learner.fullName} on ${s.scheduledAt.toISOString().slice(0, 10)}.`, addDays(s.scheduledAt, -2));
    }
  }

  for (const intv of behavioral.interventions) {
    const title = `Intervention follow-up for ${intv.learner.fullName}`;
    addNotif(staff.guidance_counselor.id, "intervention_detected", "interventions", intv.id,
      `Risk detected: ${intv.learner.fullName} (${learners.sections.find((s) => s.id === intv.learner.sectionId)!.name}) requires follow-up.`, addDays(TERMS[intv.termN - 1].start, 20));
    addNotif(staff.guidance_counselor.id, "intervention_assigned", "interventions", intv.id,
      `${title}: action plan assigned and approved.`, addDays(TERMS[intv.termN - 1].start, 24));
    const sec = learners.sections.find((s) => s.id === intv.learner.sectionId)!;
    addNotif(sec.adviser.id, "intervention_alert", "interventions", intv.id,
      `${title}: guidance is monitoring this learner's intervention plan.`, addDays(TERMS[intv.termN - 1].start, 25));
    if (intv.learner.isAdm) {
      addNotif(intv.learner.profileUserId!, "intervention_session", "interventions", intv.id,
        "Guidance scheduled a follow-up session for you.", addDays(TERMS[intv.termN - 1].start, 28));
    }
  }

  for (const p of adm.profiles) {
    const sec = learners.sections.find((s) => s.id === p.learner.sectionId)!;
    addNotif(sec.adviser.id, "new_adm_case", "adm_learner_profiles", p.id,
      `ADM case for ${p.learner.fullName} has been approved by the Principal (${p.stage.replace(/_/g, " ")}).`, p.approvedAt);
    addNotif(p.learner.profileUserId!, "adm_decision", "adm_learner_profiles", p.id,
      "Your ADM case has been approved. Please coordinate with your adviser for the learning modules.", p.approvedAt);
    addNotif(staff.adm_coordinator.id, "meeting_booked", "adm_learner_profiles", p.id,
      `ADM parent meeting booked for ${p.learner.fullName}.`, addDays(p.approvedAt, -18));
    addNotif(staff.adm_coordinator.id, "device_issued", "adm_learner_profiles", p.id,
      `Device issued to ${p.learner.fullName}.`, addDays(p.approvedAt, 2));
    addNotif(staff.principal.id, "principal_verdict", "adm_learner_profiles", p.id,
      `ADM case certification for ${p.learner.fullName} is ready for your approval.`, addDays(p.approvedAt, -1));
  }

  for (const ref of behavioral.referrals.filter((r) => r.target === "adm_coordinator")) {
    if (ref.status === "resolved") {
      addNotif(adviserBySection.get(learners.sections.find((x) => x.id === ref.learner.sectionId)!.id)!, "adm_complete", "adm_learner_profiles", ref.id,
        `ADM case for ${ref.learner.fullName} has been marked complete.`, clampNow(addDays(new Date("2026-11-20T08:00:00Z"), 5)));
    }
  }

  // SF10 submissions & access requests
  const sf10Subs = await prisma.sf10Submission.findMany();
  for (const sub of sf10Subs) {
    const deskUser = sub.desk === "registrar" ? staff.registrar : staff.record_keeper;
    addNotif(deskUser.id, "sf10_submission", "sf10_submissions", sub.id,
      `SF10 auto-fill submission for ${sub.learnerName ?? sub.lrn} is ready for review.`, sub.createdAt);
    if (sub.status !== "pending") {
      addNotif(sub.adviserId, "sf10_submission_decision", "sf10_submissions", sub.id,
        `SF10 submission for ${sub.learnerName ?? sub.lrn} was ${sub.status}.`, sub.reviewedAt ?? sub.createdAt);
    }
  }
  const accessReqs = await prisma.adviserSf10AccessRequest.findMany();
  for (const ar of accessReqs) {
    const deskUser = ar.gradeLevel === "G11" || ar.gradeLevel === "G12" ? staff.registrar : staff.record_keeper;
    addNotif(deskUser.id, "sf10_access_requested", "adviser_sf10_access_requests", ar.id,
      `SF10 access requested by an adviser for ${ar.gradeLevel} records.`, ar.requestedAt);
    if (ar.status !== "pending") {
      addNotif(ar.adviserId, "sf10_access_decision", "adviser_sf10_access_requests", ar.id,
        `Your SF10 access request was ${ar.status}.`, ar.decidedAt ?? ar.requestedAt);
    }
  }

  // Teacher account approvals & notices
  for (const t of core.teachers) {
    addNotif(t.id, "account_approval", "users", t.id,
      "Your teacher account has been approved. Welcome to Mati School of Arts and Trades!", new Date("2026-05-21T09:00:00Z"), true);
    if (t.role === "adviser" && rng.next() < 0.45) {
      addNotif(t.id, "grade_locked", "final_grades", t.id,
        "Term 1 final grades have been finalized for your advisory section.", new Date("2026-09-12T10:30:00Z"));
    }
    if (t.role === "subject_teacher" && rng.next() < 0.35) {
      addNotif(t.id, "attendance_submitted", "attendance_records", t.id,
        "Attendance submission received for Term 2. Thank you!", clampNow(new Date("2026-12-10T10:00:00Z")));
    }
  }
  // Admin/principal system notices
  addNotif(staff.admin.id, "account_pending", "users", staff.admin.id,
    "3 new teacher sign-ups are waiting for account approval.", clampNow(new Date("2026-12-15T09:12:00Z")));
  addNotif(staff.admin.id, "audit_alert", "audit_logs", staff.admin.id,
    "Weekly audit summary: grade locks and SF10 access decisions recorded.", clampNow(new Date("2026-12-12T08:00:00Z")));
  addNotif(staff.principal.id, "report_refresh", "report_snapshots", staff.principal.id,
    "Term 2 risk and intervention reports have been refreshed.", clampNow(new Date("2026-12-14T07:30:00Z")));
  addNotif(staff.principal.id, "intervention_alert", "interventions", behavioral.interventions[0]?.id ?? staff.principal.id,
    "High-risk learners require Principal review for intensified intervention support.", clampNow(new Date("2026-12-09T10:00:00Z")));

  await prisma.notification.createMany({ data: notifRows });
  console.log(`  Notification: ${notifRows.length}`);

  // --- Audit logs ---
  const auditRows: any[] = [];
  const addAudit = (
    userId: string, actionType: string, sourceTable: string, sourceId: string,
    reason: string | null, oldValue: any, newValue: any, createdAt: Date,
  ) => {
    auditRows.push({
      id: crypto.randomUUID(), userId, actionType, sourceTable, sourceId,
      reason, oldValue, newValue, createdAt: clampNow(createdAt),
    });
  };
  for (const ref of behavioral.referrals.slice(0, 30)) {
    const sec = learners.sections.find((s) => s.id === ref.learner.sectionId)!;
    const deskId = deskForTarget(ref.target);
    addAudit(sec.adviser.id, "create", "Referral", ref.id, "Referral filed", null, { status: "pending", target: ref.target }, ref.referralDate);
    if (ref.status !== "pending") {
      addAudit(deskId, ref.status === "resolved" ? "referral_status_change" : "referral_accepted", "Referral", ref.id,
        "Referral status updated", { status: "pending" }, { status: ref.status }, addDays(ref.referralDate, 2));
    }
    if (ref.status === "resolved") {
      addAudit(deskId, "referral_status_change", "Referral", ref.id, "Case resolved", { status: "in_progress" }, { status: "resolved" }, addDays(ref.referralDate, 12));
    }
  }
  for (const s of behavioral.sessions.slice(0, 30)) {
    addAudit(staff.guidance_counselor.id, s.status === "completed" ? "session_completed" : s.status === "cancelled" ? "session_cancelled" : "session_scheduled",
      "CounselingSession", s.id, null, null, { status: s.status, type: s.sessionType }, s.scheduledAt);
  }
  for (const intv of behavioral.interventions) {
    addAudit(staff.guidance_counselor.id, "intervention_approval", "Intervention", intv.id, "Intervention plan reviewed",
      { approvalStatus: "pending" }, { approvalStatus: "approved" }, addDays(TERMS[intv.termN - 1].start, 22));
    addAudit(staff.guidance_counselor.id, "intervention_assigned", "Intervention", intv.id, "Assigned to guidance",
      null, { assignedTo: staff.guidance_counselor.id }, addDays(TERMS[intv.termN - 1].start, 23));
    addAudit(staff.guidance_counselor.id, "intervention_outcome", "Intervention", intv.id, "Outcome updated",
      { outcomeStatus: "ongoing" }, { outcomeStatus: "ongoing" }, addDays(TERMS[intv.termN - 1].start, 40));
  }
  for (const p of adm.profiles) {
    addAudit(staff.adm_coordinator.id, "adm_edit", "AdmLearnerProfile", p.id, "ADM case certified",
      { stage: "certification" }, { stage: p.stage, eligibility: "eligible" }, addDays(p.approvedAt, -1));
    addAudit(staff.principal.id, "adm_principal_approve", "AdmLearnerProfile", p.id, "Principal approved ADM case",
      { approvedBy: null }, { approvedBy: staff.principal.id, stage: p.stage }, p.approvedAt);
  }
  const sf10All = await prisma.sf10Record.findMany({ take: 40, where: { status: "released" } });
  for (const r of sf10All) {
    const deskUser = r.desk === "registrar" ? staff.registrar : staff.record_keeper;
    addAudit(deskUser.id, "sf10_update", "Sf10Record", r.id, "SF10 record released to vault",
      { status: "available" }, { status: "released" }, r.releasedAt ?? new Date("2026-09-10T08:00:00Z"));
  }
  for (const ar of accessReqs.filter((a) => a.status !== "pending")) {
    addAudit(ar.decidedBy ?? staff.registrar.id, ar.status === "approved" ? "sf10_access_grant" : "sf10_access_deny",
      "AdviserSf10AccessRequest", ar.id, ar.decisionReason ?? null,
      { status: "pending" }, { status: ar.status, approvedLrns: ar.approvedLrns }, ar.decidedAt ?? ar.requestedAt);
  }
  for (const gf of gradeFlagRows) {
    addAudit(gf.raisedBy, "grade_flag_raise", "GradeFlag", gf.id, gf.reason, null, { status: "open" }, gf.createdAt);
    if (gf.status !== "open" && gf.resolvedBy) {
      addAudit(gf.resolvedBy, "grade_flag_resolve", "GradeFlag", gf.id, gf.resolutionNote, { status: "open" }, { status: gf.status }, gf.resolvedAt ?? addDays(gf.createdAt, 3));
    }
  }
  // Sample attendance submissions + grade locks
  for (const sec of learners.sections.slice(0, 8)) {
    addAudit(sec.adviser.id, "attendance_submit", "AttendanceRecord", sec.id, "Attendance submitted for the week",
      null, { section: sec.name, term: 2 }, clampNow(new Date("2026-12-11T15:00:00Z")));
    for (const subj of sec.subjects.slice(0, 2)) {
      const teacherId = sec.assignments[core.terms[1]][subj.id].teacherId;
      addAudit(teacherId, "grade_lock", "FinalGrade", `${sec.id}-${subj.id}-T1`, "Term 1 final grades locked",
        { lockStatus: "unlocked" }, { lockStatus: "locked" }, new Date("2026-09-12T10:00:00Z"));
    }
  }
  addAudit(staff.admin.id, "account_approval", "User", staff.admin.id, "Desk accounts provisioned", null, { roles: ["principal", "adm_coordinator", "record_keeper", "registrar", "nurse", "guidance_counselor"] }, new Date("2026-05-15T08:00:00Z"));
  addAudit(staff.admin.id, "no_class_day_create", "NoClassDay", "2026-11-30", "Holiday declared", null, { reason: "Bonifacio Day" }, new Date("2026-06-01T08:00:00Z"));
  await prisma.auditLog.createMany({ data: auditRows });
  console.log(`  AuditLog: ${auditRows.length}`);

  // --- Report snapshots ---
  const reportRows: any[] = [];
  for (const term of activeTerms) {
    const termId = core.terms[term.n];
    const flagged = [...riskByLearnerTerm.entries()].filter(([k]) => k.endsWith(termId) && true);
    let moderate = 0, high = 0, low = 0;
    for (const [k, v] of riskByLearnerTerm) {
      if (!k.endsWith(`|${termId}`)) continue;
      if (v.riskLevel === "High") high++;
      else if (v.riskLevel === "Moderate") moderate++;
      else low++;
    }
    void flagged;
    const monthNames = ["June", "July", "August", "September", "October", "November", "December"];
    const months = term.n === 1 ? monthNames.slice(0, 4) : monthNames.slice(3, term.n === 2 ? 8 : 7);
    reportRows.push({
      id: crypto.randomUUID(), reportType: "trends", scope: "school", scopeId: null, termId,
      payload: {
        months: months.map((m, i) => ({
          month: m,
          opened: 6 + i * 3 + rng.int(0, 3),
          resolved: 4 + i * 2 + rng.int(0, 3),
          sessions: 10 + i * 5 + rng.int(0, 5),
        })),
        totals: { learners: learners.all.length, low, moderate, high },
      },
      generatedAt: clampNow(addDays(term.end, -1)),
    });
    reportRows.push({
      id: crypto.randomUUID(), reportType: "intervention_success", scope: "school", scopeId: null, termId,
      payload: {
        resolved: Math.floor(behavioral.interventions.length * 0.45),
        ongoing: Math.floor(behavioral.interventions.length * 0.4),
        unresolved: Math.ceil(behavioral.interventions.length * 0.15),
        successRate: 74.5,
        byRiskLevel: [{ level: "High", resolved: 5, total: 9 }, { level: "Moderate", resolved: 8, total: 11 }],
      },
      generatedAt: clampNow(addDays(term.end, -1)),
    });
    reportRows.push({
      id: crypto.randomUUID(), reportType: "heat_map", scope: "school", scopeId: null, termId,
      payload: {
        sections: learners.sections.map((s) => {
          const learnersIn = s.learners;
          const highC = learnersIn.filter((l) => riskByLearnerTerm.get(`${l.id}|${termId}`)?.riskLevel === "High").length;
          const modC = learnersIn.filter((l) => riskByLearnerTerm.get(`${l.id}|${termId}`)?.riskLevel === "Moderate").length;
          return { sectionId: s.id, section: s.name, grade: s.grade, high: highC, moderate: modC, low: learnersIn.length - highC - modC };
        }),
      },
      generatedAt: clampNow(addDays(term.end, -1)),
    });
    for (const grade of ["G7", "G8", "G9", "G10", "G11", "G12"]) {
      const gradeLearners = learners.all.filter((l) => l.grade === grade);
      const avg = gradeLearners.reduce((a, l) => a + (grades.termAverages.get(`${l.id}|${termId}`) ?? 0), 0) / Math.max(1, gradeLearners.length);
      reportRows.push({
        id: crypto.randomUUID(), reportType: "trends", scope: "grade", scopeId: grade, termId,
        payload: { grade, learners: gradeLearners.length, average: Math.round(avg * 100) / 100, attendanceRate: 98.1, riskFlags: { high, moderate } },
        generatedAt: clampNow(addDays(term.end, -1)),
      });
    }
    const top = learners.all
      .map((l) => ({ name: l.fullName, section: l.sectionName, average: grades.termAverages.get(`${l.id}|${termId}`) ?? 0 }))
      .sort((a, b) => b.average - a.average)
      .slice(0, 20);
    reportRows.push({
      id: crypto.randomUUID(), reportType: "honor_roll", scope: "school", scopeId: null, termId,
      payload: { candidates: top.filter((t) => t.average >= 90).map((t) => ({ ...t, withHonors: t.average >= 95 ? "With Highest Honors" : t.average >= 90 ? "With Honors" : "" })) },
      generatedAt: clampNow(addDays(term.end, -1)),
    });
  }
  await prisma.reportSnapshot.createMany({ data: reportRows });
  console.log(`  ReportSnapshot: ${reportRows.length}`);

  // --- Login events + refresh tokens + device tokens ---
  const allUsers: { id: string; role: string }[] = [
    ...Object.values(core.staff).map((s: any) => ({ id: s.id, role: "staff" })),
    ...core.teachers.map((t) => ({ id: t.id, role: t.role })),
    ...learners.adm.map((l) => ({ id: l.profileUserId!, role: "student" })),
  ];
  const loginRows: any[] = [];
  const refreshRows: any[] = [];
  const deviceRows: any[] = [];
  const ips = ["112.198.12.44", "112.198.15.23", "180.190.22.11", "49.145.33.87", "120.28.64.12"];
  for (const u of allUsers) {
    const nEvents = u.role === "staff" ? 10 : u.role === "student" ? 4 : 6;
    for (let e = 0; e < nEvents; e++) {
      const occurredAt = new Date(NOW.getTime() - rng.int(1, 85) * 86_400_000 - rng.int(0, 12) * 3_600_000);
      loginRows.push({
        id: crypto.randomUUID(), userId: u.id, ip: rng.pick(ips),
        kind: e % 2 === 0 ? "login" : "logout", occurredAt,
      });
    }
    refreshRows.push({
      id: crypto.randomUUID(), userId: u.id,
      tokenHash: crypto.createHash("sha256").update(`${u.id}-${crypto.randomUUID()}`).digest("hex"),
      expiresAt: addDays(NOW, 30), createdAt: new Date(NOW.getTime() - rng.int(1, 72) * 3_600_000),
    });
    if (rng.next() < 0.55) {
      deviceRows.push({
        id: crypto.randomUUID(), userId: u.id, token: `fcm-${crypto.randomUUID()}`,
        platform: rng.pick(["android", "ios", "web"]),
        createdAt: new Date("2026-06-15T08:00:00Z"),
        lastSeenAt: new Date(NOW.getTime() - rng.int(1, 96) * 3_600_000),
      });
    }
  }
  await prisma.loginEvent.createMany({ data: loginRows });
  await prisma.refreshToken.createMany({ data: refreshRows });
  await prisma.deviceToken.createMany({ data: deviceRows });
  console.log(`  LoginEvent: ${loginRows.length}, RefreshToken: ${refreshRows.length}, DeviceToken: ${deviceRows.length}`);

  // --- Staff presence (admin globe) ---
  for (const s of Object.values(core.staff) as any[]) {
    await prisma.user.update({
      where: { id: s.id },
      data: {
        lastActiveAt: new Date(NOW.getTime() - rng.int(1, 280) * 60_000),
        lastIp: rng.pick(ips),
        lastCity: "Mati City", lastCountry: "PH",
        lastLat: 6.9533 + rng.float(-0.015, 0.015),
        lastLng: 126.2165 + rng.float(-0.015, 0.015),
      },
    });
  }
  for (const t of core.teachers) {
    const active = rng.next() < 0.4;
    await prisma.user.update({
      where: { id: t.id },
      data: {
        lastActiveAt: new Date(NOW.getTime() - rng.int(1, active ? 30 : 900) * 60_000),
        lastCity: "Mati City", lastCountry: "PH",
        lastLat: 6.9533 + rng.float(-0.02, 0.02),
        lastLng: 126.2165 + rng.float(-0.02, 0.02),
      },
    });
  }

  // --- Email verifications (historic) ---
  const emailVerRows: any[] = [];
  for (let i = 0; i < 5; i++) {
    const created = new Date(NOW.getTime() - rng.int(5, 60) * 86_400_000);
    emailVerRows.push({
      id: crypto.randomUUID(),
      email: i < 2 ? core.subjectTeachers[i].email : `newteacher${i}@gmail.com`,
      purpose: i % 2 === 0 ? "teacher_signup" : "password_reset",
      codeHash: await hashPassword(String(rng.int(100000, 999999))),
      attempts: rng.int(0, 2),
      expiresAt: addDays(created, 0.007),
      consumedAt: i < 3 ? addDays(created, 0.001) : null,
      createdAt: created,
    });
  }
  await prisma.emailVerification.createMany({ data: emailVerRows });

  // --- Adviser archived students (soft-hide 2 roster learners from an adviser) ---
  const archivedRows: any[] = [];
  const sampleSections = learners.sections.slice(0, 2);
  for (const sec of sampleSections) {
    const l = sec.learners.find((x) => !x.isAdm);
    if (l) archivedRows.push({ id: crypto.randomUUID(), teacherId: sec.adviser.id, studentId: null, rosterId: l.id, createdAt: new Date("2026-11-05T08:00:00Z") });
  }
  await prisma.adviserArchivedStudent.createMany({ data: archivedRows });

  return { riskSnapshotCount: snapshotRows.length, notificationCount: notifRows.length, auditCount: auditRows.length };
}
