/**
 * Stage 5 — anecdotal records/folders, referrals, counseling sessions +
 * attachments, interventions, health records and home visitations.
 */
import crypto from "node:crypto";
import {
  prisma, rng, TERMS, schoolDaysForTerm, atUTC, addDays, uploadBuffer, buildPdf, buildPng,
  safeSlug, SIGNATURE_DATA_URL,
} from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult, LearnerSpec } from "./stage2-learners.js";

export interface AdmReferralInfo {
  referralId: string;
  anecdoteId: string;
  termId: string;
  termN: number;
  referralDate: Date;
}
export interface BehavioralResult {
  referrals: { id: string; learner: LearnerSpec; target: string; status: string; termId: string; termN: number; reason: string; referralDate: Date }[];
  admReferralByLearner: Map<string, AdmReferralInfo>;
  interventions: { id: string; learner: LearnerSpec; termId: string; termN: number }[];
  anecdotes: { id: string; learner: LearnerSpec; termId: string; termN: number; observerId: string }[];
  sessions: { id: string; referralId?: string; interventionId?: string; status: string; scheduledAt: Date; sessionType: string }[];
  folders: { id: string; ownerId: string; name: string }[];
}

const REASONS = {
  behavioral: [
    "Repeated disruptive behavior during class discussions; needs guidance counseling and behavior support.",
    "Frequent tardiness and incomplete requirements; adviser requests a counseling session.",
    "Peer conflict during recess; learner was referred for mediation and counseling.",
    "Declining classroom participation and motivation observed over the past two weeks.",
  ],
  academic: [
    "Persistent low performance in major subjects; teacher requests academic counseling and study-plan support.",
    "Frequent missing assignments and failed assessments; needs academic intervention planning.",
    "Difficulty coping with lessons after absences; referred for academic support.",
  ],
  attendance: [
    "Frequent absences and tardiness affecting learning continuity; referred for attendance follow-up.",
    "Three consecutive absences without prior notice; adviser requests home follow-up.",
    "Pattern of Monday absences; needs attendance monitoring and family conference.",
  ],
  health: [
    "Recurring headache and dizziness reported in class; referred to the school clinic for evaluation.",
    "Learner complained of stomach pain and fatigue; endorsed to the school nurse.",
    "Minor injury during physical activity; referred to clinic for assessment.",
  ],
  bullying: [
    "Reported being teased by classmates; endorsed to guidance for counseling and mediation.",
    "Witnessed verbal conflict between learners; referred for guidance intervention.",
  ],
};

const ACTIONS = [
  "Parent/guardian was informed through the class adviser. Learner will be monitored for two weeks.",
  "Conference with the learner conducted; behavior contract signed. Follow-up after one week.",
  "Referred to the guidance office for appropriate counseling support and monitoring.",
  "Referred to the school clinic; teacher will adjust seat plan and monitor the learner.",
  "Home visitation recommended if absences persist; attendance monitored daily.",
];

function randomSchoolDate(termN: number): Date {
  const days = schoolDaysForTerm(termN);
  const d = rng.pick(days);
  return atUTC(d, rng.int(8, 14), rng.int(0, 59));
}
function dateInTerm(termN: number, dayOffset: number, hour = 9, min = 0): Date {
  const t = TERMS.find((x) => x.n === termN)!;
  return atUTC(addDays(t.start, dayOffset), hour, min);
}
function idFor(learner: LearnerSpec) {
  return learner.isAdm ? { studentId: learner.profileUserId!, rosterId: null } : { studentId: null, rosterId: learner.id };
}

export async function runStage5(core: CoreResult, learners: LearnerResult): Promise<BehavioralResult> {
  console.log("Stage 5: behavioral records, referrals, sessions, interventions, health & home visits…");
  const guidance = core.staff.guidance_counselor;
  const nurse = core.staff.nurse;
  const coordinator = core.staff.adm_coordinator;
  const principal = core.staff.principal;

  // Shared uploaded evidence files (real, viewable)
  const sharedNoteUrl = await uploadBuffer(
    await buildPdf("Guidance Session Notes", [
      "Session documentation filed by the Guidance Office.",
      "SY 2026-2027 — Mati School of Arts and Trades.",
      "This record contains the session summary, learner response, and follow-up agreements.",
    ], "Confidential — Guidance & Counseling Office"),
    `seed2026/shared/guidance-session-notes-${Date.now()}.pdf`,
    "application/pdf",
  );
  const sharedClinicPhotoUrl = await uploadBuffer(
    buildPng(480, 320, 3),
    `seed2026/shared/clinic-visit-record-${Date.now()}.png`,
    "image/png",
  );

  // --- Folders for advisers + some teachers ---
  const folders: BehavioralResult["folders"] = [];
  const folderRows: any[] = [];
  const folderByOwner = new Map<string, string>();
  for (const t of [...learners.sections.map((s) => s.adviser), ...core.subjectTeachers.slice(0, 12)]) {
    const id = crypto.randomUUID();
    const name = t.role === "adviser" ? "Advisory Concerns SY 2026-2027" : "Classroom Observations";
    folderRows.push({ id, ownerId: t.id, name, createdAt: new Date("2026-06-15T08:00:00Z") });
    folderByOwner.set(t.id, id);
    folders.push({ id, ownerId: t.id, name });
  }
  await prisma.anecdotalFolder.createMany({ data: folderRows });

  // --- Anecdotal records ---
  const anecdoteRows: any[] = [];
  const anecdotes: BehavioralResult["anecdotes"] = [];
  const candidatePool = learners.all.filter(
    (l) => !l.isAdm && (l.behavioral || l.ability < 76 || l.attendanceRate < 0.91),
  );
  console.log(`  anecdote candidates (non-ADM): ${candidatePool.length}`);

  const createAnecdote = (learner: LearnerSpec, category: string, termN: number, date: Date, observerId: string, overrides?: Partial<any>) => {
    const id = crypto.randomUUID();
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    const reasons = (REASONS as any)[category] ?? REASONS.behavioral;
    const row: any = {
      id,
      ...idFor(learner),
      observerId,
      sectionId: sec.id,
      observationDatetime: date,
      descriptionOfIncident: overrides?.description ?? rng.pick(reasons),
      descriptionOfLocation: overrides?.location ?? rng.pick(["Classroom", "School grounds", "Hallway", "Gymnasium", "Computer laboratory", "Library"]),
      notesRecommendationsActions: overrides?.actions ?? rng.pick(ACTIONS),
      classPerformance: overrides?.classPerformance ?? (learner.ability >= 80 ? "Satisfactory" : "Needs improvement"),
      attendanceSummary: `${Math.round(learner.attendanceRate * 100)}% present this term`,
      termId: core.terms[termN],
      category,
      confidentialityLevel: category === "health" || category === "bullying" ? "confidential" : "restricted",
      folderId: folderByOwner.get(observerId) ?? null,
      attachmentUrl: overrides?.attachmentUrl ?? null,
    };
    anecdoteRows.push(row);
    anecdotes.push({ id, learner, termId: core.terms[termN], termN, observerId });
    return row;
  };

  for (const learner of candidatePool) {
    const termN = rng.next() < 0.55 ? 1 : 2;
    const date = randomSchoolDate(termN);
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    let category: string;
    if (learner.behavioral) category = rng.pick(["behavioral", "behavioral", "bullying", "academic"]);
    else if (learner.attendanceRate < 0.91) category = rng.pick(["attendance", "attendance", "health"]);
    else if (learner.ability < 76) category = "academic";
    else category = rng.pick(["behavioral", "academic", "attendance"]);
    createAnecdote(learner, category, termN, date, sec.adviser.id);
  }

  // ADM learners each get an anecdote (the ADM referral's source record)
  const admReferralByLearner = new Map<string, AdmReferralInfo>();
  const ADM_TERM_BY_IDX = [1, 1, 1, 1, 2, 2, 2, 2];
  learners.adm.forEach((learner, idx) => {
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    const termN = ADM_TERM_BY_IDX[idx];
    const refDate = dateInTerm(termN, 8 + idx * 2, 10, 15);
    const category = idx % 3 === 0 ? "attendance" : idx % 3 === 1 ? "behavioral" : "academic";
    const desc =
      idx % 2 === 0
        ? "Persistent absences, incomplete module submissions, and difficulty coping with the regular class schedule. Learner is at risk of dropping out and is endorsed for the ADM program."
        : "Learner has accumulated multiple absences and failing marks due to family and health circumstances. Adviser recommends ADM case evaluation and flexible learning support.";
    const row = createAnecdote(learner, category, termN, refDate, sec.adviser.id, {
      description: desc,
      actions: "Endorsed to the ADM Coordinator for case evaluation; parent/guardian informed through a home visitation and conference.",
      classPerformance: "Needs improvement",
      attachmentUrl: sharedNoteUrl,
    });
    admReferralByLearner.set(learner.id, {
      referralId: "", anecdoteId: row.id, termId: core.terms[termN], termN, referralDate: refDate,
    });
  });

  await prisma.anecdotalRecord.createMany({ data: anecdoteRows });
  console.log(`  AnecdotalRecord: ${anecdoteRows.length}`);

  // Follow-ups on some anecdotes
  const followups: any[] = [];
  for (const a of rng.shuffle([...anecdotes]).slice(0, Math.floor(anecdotes.length * 0.35))) {
    const sec = learners.sections.find((s) => s.id === a.learner.sectionId)!;
    followups.push({
      id: crypto.randomUUID(),
      anecdotalRecordId: a.id,
      followupBy: sec.adviser.id,
      followupDate: addDays(atUTC(new Date(/* approximate */ 2026, 5, 1), 9), rng.int(10, 60)),
      notes: rng.pick([
        "Follow-up conversation with the learner; improvement noted.",
        "Parent acknowledgement received; learner continues to be monitored.",
        "Referred to guidance office and awaiting schedule of counseling session.",
        "Attendance improved after check-in; no further concerns this week.",
      ]),
    });
  }
  await prisma.anecdotalRecordFollowup.createMany({ data: followups });

  // --- Referrals ---
  const referralRows: any[] = [];
  const referrals: BehavioralResult["referrals"] = [];
  const sessions: BehavioralResult["sessions"] = [];
  const sessionRows: any[] = [];
  const attachments: any[] = [];
  const referralStatusPlan: { status: string; weight: number }[] = [
    { status: "pending", weight: 3 },
    { status: "in_progress", weight: 5 },
    { status: "resolved", weight: 5 },
    { status: "escalated", weight: 2 },
    { status: "info_requested", weight: 2 },
    { status: "dismissed", weight: 1 },
    { status: "follow_up", weight: 3 },
  ];
  const pickStatus = () => rng.weighted(referralStatusPlan.map((p) => p.status), referralStatusPlan.map((p) => p.weight));

  const createReferral = (
    anecdote: { id: string; learner: LearnerSpec; termId: string; termN: number },
    target: "guidance_counselor" | "nurse" | "principal" | "adm_coordinator",
    opts?: { status?: string; date?: Date; extra?: Partial<any> },
  ) => {
    const id = crypto.randomUUID();
    const sec = learners.sections.find((s) => s.id === anecdote.learner.sectionId)!;
    const refDate = opts?.date ?? randomSchoolDate(anecdote.termN);
    const status = opts?.status ?? pickStatus();
    const category = anecdoteRows.find((r) => r.id === anecdote.id)?.category ?? "behavioral";
    const reason = rng.pick((REASONS as any)[category] ?? REASONS.behavioral);
    const row: any = {
      id,
      anecdotalRecordId: anecdote.id,
      referredToRole: target,
      referredBy: sec.adviser.id,
      reason,
      status,
      notes: null,
      priority: rng.pick(["high", "medium", "medium", "low"]),
      ...idFor(anecdote.learner),
      termId: anecdote.termId,
      ...(opts?.extra ?? {}),
    };
    if (["in_progress", "resolved", "escalated", "follow_up"].includes(status)) {
      row.acceptedAt = addDays(refDate, rng.int(1, 3));
      row.intakeNotes = rng.pick([
        "Initial intake conducted. Learner was cooperative and shared concerns about academic load.",
        "Case accepted for counseling. Family context and attendance patterns reviewed.",
        "Referred for individual counseling; priority set based on urgency of concern.",
      ]);
    }
    if (status === "resolved") {
      row.resolvedAt = addDays(refDate, rng.int(8, 20));
      row.resolutionSummary = "Learner completed counseling sessions and showed improved attendance and classroom participation. Case closed with follow-up monitoring.";
    }
    if (status === "escalated") {
      row.escalationReason = rng.pick(["Concern requires higher-level intervention and parent conference.", "Case needs coordinated support from guidance and administration."]);
      row.escalatedTo = target === "guidance_counselor" ? "guidance_counselor" : "principal";
    }
    if (status === "info_requested") {
      row.notes = "Additional information requested from the class adviser regarding recent attendance and performance.";
    }
    if (status === "follow_up") {
      row.followUpDate = addDays(new Date(Math.min(Date.now(), new Date("2026-12-17T00:00:00Z").getTime())), rng.int(1, 10));
    }
    if (status === "dismissed") {
      row.resolutionSummary = "After review, concern was resolved through adviser-level intervention; no further specialist action needed.";
      row.resolvedAt = addDays(refDate, rng.int(3, 8));
    }
    if (target === "adm_coordinator") {
      row.consultReviewer = "guidance_counselor";
      row.consultReviewedAt = addDays(refDate, 2);
      row.referralFormReady = true;
    }
    referralRows.push(row);
    referrals.push({ id, learner: anecdote.learner, target, status, termId: anecdote.termId, termN: anecdote.termN, reason: reason as string, referralDate: refDate });
    return row;
  };

  // ADM referrals
  for (const learner of learners.adm) {
    const info = admReferralByLearner.get(learner.id)!;
    const anec = anecdotes.find((a) => a.id === info.anecdoteId)!;
    const row = createReferral(anec, "adm_coordinator", {
      status: "in_progress",
      date: info.referralDate,
      extra: {
        priority: "high",
        intakeNotes: "Guidance reviewed the case and endorsed it to the ADM Coordinator for evaluation and possible enrollment in the ADM program.",
        notes: "ADM consultation endorsed by the Guidance Office. Parent/guardian will be invited to a conference.",
      },
    });
    info.referralId = row.id;
    referrals[referrals.length - 1].id = row.id;
  }

  // Non-ADM referrals: pick from anecdote pool (exclude the ADM learners' anecdotes)
  const admAnecdoteIds = new Set([...admReferralByLearner.values()].map((x) => x.anecdoteId));
  const eligible = rng.shuffle(anecdotes.filter((a) => !admAnecdoteIds.has(a.id)));
  const targetCycle = [
    "guidance_counselor", "guidance_counselor", "guidance_counselor", "nurse", "guidance_counselor",
    "nurse", "guidance_counselor", "principal", "guidance_counselor", "nurse",
    "guidance_counselor", "guidance_counselor", "nurse", "guidance_counselor", "principal",
    "guidance_counselor", "nurse", "guidance_counselor", "guidance_counselor", "nurse",
    "guidance_counselor", "guidance_counselor", "principal", "nurse", "guidance_counselor",
    "guidance_counselor", "nurse", "guidance_counselor", "principal", "guidance_counselor",
    "nurse", "guidance_counselor",
  ] as const;
  const usedForReferral = new Set<string>();
  for (let i = 0; i < Math.min(targetCycle.length, eligible.length); i++) {
    const anec = eligible[i];
    // one referral per learner to keep the one-live-referral-per-type-per-term rule trivially satisfied
    if (usedForReferral.has(anec.learner.id)) continue;
    usedForReferral.add(anec.learner.id);
    createReferral(anec, targetCycle[i]);
  }

  await prisma.referral.createMany({ data: referralRows });
  console.log(`  Referral: ${referralRows.length}`);

  // --- Counseling sessions for referrals ---
  const completedSessionReferrals = new Set<string>();
  const sessionAttachmentSessions: { sessionId: string; uploaderId: string; fileUrl: string; fileName: string; mime: string; size: number }[] = [];
  for (const ref of referrals) {
    const baseDate: Date = ref.referralDate;
    const target = ref.target;
    const creatorId = target === "nurse" ? nurse.id : target === "principal" ? principal.id : guidance.id;
    const status = ref.status;
    let specs: { type: string; status: "completed" | "scheduled" | "cancelled"; dayOffset: number; venue: string }[] = [];

    if (status === "resolved" || status === "in_progress" || status === "follow_up" || status === "escalated") {
      specs.push({ type: target === "nurse" ? "individual" : "individual", status: "completed", dayOffset: rng.int(2, 5), venue: target === "nurse" ? "School Clinic" : "Guidance Office" });
      if (target === "adm_coordinator") specs.push({ type: "parent_conference", status: "completed", dayOffset: 4, venue: "Guidance Conference Room" });
      if (rng.next() < 0.6) specs.push({ type: target === "adm_coordinator" ? "home_visit" : "parent_conference", status: "completed", dayOffset: rng.int(6, 12), venue: target === "nurse" ? "School Clinic" : "Guidance Office" });
      if (status === "in_progress" || status === "follow_up") {
        specs.push({ type: "individual", status: "scheduled", dayOffset: rng.int(20, 38), venue: "Guidance Office" });
      }
      if (rng.next() < 0.25) specs.push({ type: "individual", status: "cancelled", dayOffset: rng.int(8, 16), venue: "Guidance Office" });
    } else if (status === "pending" || status === "info_requested") {
      if (rng.next() < 0.35) specs.push({ type: "individual", status: "scheduled", dayOffset: rng.int(4, 12), venue: target === "nurse" ? "School Clinic" : "Guidance Office" });
    } else if (status === "dismissed") {
      // no session needed
    }
    for (const s of specs) {
      const sid = crypto.randomUUID();
      const scheduledAt = addDays(baseDate, s.dayOffset);
      // clamp future scheduled sessions to before SY end / around today
      if (s.status === "scheduled" && scheduledAt < new Date("2026-12-17T00:00:00Z")) {
        scheduledAt.setTime(new Date("2026-12-17T09:00:00Z").getTime() + rng.int(1, 2) * 86_400_000);
      }
      const srow: any = {
        id: sid,
        referralId: ref.id,
        sessionType: s.type,
        scheduledAt,
        venue: s.venue,
        status: s.status,
        createdBy: creatorId,
        createdAt: addDays(baseDate, 1),
      };
      if (s.status === "completed") {
        srow.completedAt = new Date(scheduledAt.getTime() + rng.int(30, 75) * 60_000);
        srow.sessionNotes = rng.pick([
          "Learner openly discussed concerns. Explored coping strategies and set short-term goals.",
          "Reviewed attendance and academic progress with the learner; agreed on a weekly check-in plan.",
          "Parent/guardian conference conducted. Family committed to supporting the learner's study routine.",
          "Counseling session focused on strengths, support systems, and concrete action steps.",
          "Clinic assessment completed; learner was given appropriate care and rest.",
        ]);
        srow.outcome = rng.pick([
          "Learner demonstrated improved insight and agreed to follow-up.",
          "Immediate concern addressed; continue monitoring.",
          "Action plan agreed with learner and guardian.",
        ]);
        completedSessionReferrals.add(ref.id);
      } else if (s.status === "cancelled") {
        srow.cancelReason = rng.pick(["Learner was absent", "Parent requested reschedule", "Class schedule conflict"]);
      }
      sessionRows.push(srow);
      sessions.push({ id: sid, referralId: ref.id, status: s.status, scheduledAt, sessionType: s.type });
      if (s.status === "completed" && rng.next() < (target === "nurse" ? 0.65 : 0.35)) {
        const isNurse = target === "nurse";
        sessionAttachmentSessions.push({
          sessionId: sid, uploaderId: creatorId,
          fileUrl: isNurse ? sharedClinicPhotoUrl : sharedNoteUrl,
          fileName: isNurse ? "clinic-visit-record.png" : "guidance-session-notes.pdf",
          mime: isNurse ? "image/png" : "application/pdf",
          size: isNurse ? 40_000 : 30_000,
        });
      }
    }
  }

  // --- Interventions (for at-risk learners) ---
  const interventions: BehavioralResult["interventions"] = [];
  const interventionRows: any[] = [];
  const atRisk = learners.all.filter((l) => l.ability < 79 || l.attendanceRate < 0.91 || l.behavioral);
  const interventionPool = rng.shuffle([...atRisk]);
  for (let i = 0; i < Math.min(30, interventionPool.length); i++) {
    const learner = interventionPool[i];
    const termN = rng.next() < 0.5 ? 1 : 2;
    const termId = core.terms[termN];
    const date = randomSchoolDate(termN);
    const id = crypto.randomUUID();
    const high = learner.ability < 73 || learner.attendanceRate < 0.87;
    const outcomeStatus = rng.weighted(["resolved", "ongoing", "unresolved"], [45, 40, 15]);
    const approvalStatus = rng.weighted(["approved", "approved", "approved", "pending", "modified"], [1, 1, 1, 1, 1]);
    const row: any = {
      id,
      ...idFor(learner),
      riskLevelAtFlag: high ? "High" : "Moderate",
      recommendedAction: rng.pick([
        "Weekly individual counseling and academic monitoring with the class adviser.",
        "Parent conference and structured study plan; review attendance every week.",
        "Guidance follow-up sessions focusing on motivation, attendance, and coping skills.",
        "Referral to barangay/community support for family concerns affecting school attendance.",
      ]),
      assignedTo: guidance.id,
      assignedAt: addDays(date, 2),
      approvalStatus,
      outcomeStatus,
      outcomeNotes: outcomeStatus === "resolved"
        ? "Learner completed the intervention plan with improved grades/attendance and positive feedback from teachers."
        : outcomeStatus === "unresolved"
          ? "Limited progress due to continued absences; case remains open for intensified family support."
          : null,
      priority: high ? "high" : "medium",
      intakeNotes: "Detected through the risk monitoring dashboard. Initial review completed by the Guidance Office.",
      termId,
    };
    interventionRows.push(row);
    interventions.push({ id, learner, termId, termN });

    // Intervention counseling sessions
    const sessionCount = outcomeStatus === "resolved" ? 2 : 1;
    for (let j = 0; j < sessionCount; j++) {
      const sid = crypto.randomUUID();
      const scheduledAt = addDays(date, 5 + j * 10);
      const completed = outcomeStatus === "resolved" || j === 0;
      const srow: any = {
        id: sid,
        interventionId: id,
        sessionType: j === 0 ? "individual" : rng.pick(["individual", "parent_conference", "group"]),
        scheduledAt,
        venue: "Guidance Office",
        status: completed ? "completed" : "scheduled",
        createdBy: guidance.id,
        createdAt: addDays(date, 3),
      };
      if (completed) {
        srow.completedAt = new Date(Math.min(Date.now(), new Date("2026-12-17T00:00:00Z").getTime()));
        if (srow.completedAt < scheduledAt) srow.completedAt = new Date(scheduledAt.getTime() + 45 * 60_000);
        srow.sessionNotes = "Intervention follow-up session: reviewed goals, progress, and next steps with the learner.";
        srow.outcome = "Learner engaged in the plan and will continue with teacher monitoring.";
      }
      if (srow.status === "scheduled" && scheduledAt < new Date("2026-12-17T00:00:00Z")) {
        srow.scheduledAt = new Date("2026-12-17T10:00:00Z");
      }
      sessionRows.push(srow);
      sessions.push({ id: sid, interventionId: id, status: srow.status, scheduledAt: srow.scheduledAt, sessionType: srow.sessionType });
    }
  }
  await prisma.intervention.createMany({ data: interventionRows });
  console.log(`  Intervention: ${interventionRows.length}`);

  // Ensure resolved referrals actually have ≥1 completed session
  for (const ref of referrals) {
    if (ref.status === "resolved" && !completedSessionReferrals.has(ref.id)) {
      const sid = crypto.randomUUID();
      const scheduledAt = addDays(ref.referralDate, 4);
      const srow: any = {
        id: sid, referralId: ref.id, sessionType: "individual", scheduledAt, venue: "Guidance Office",
        status: "completed", createdBy: ref.target === "nurse" ? nurse.id : guidance.id,
        createdAt: addDays(ref.referralDate, 1), completedAt: new Date(scheduledAt.getTime() + 45 * 60_000),
        sessionNotes: "Counseling session conducted; learner shared progress and remaining concerns.",
        outcome: "Learner agreed to follow-up plan.",
      };
      sessionRows.push(srow);
      sessions.push({ id: sid, referralId: ref.id, status: "completed", scheduledAt, sessionType: "individual" });
      completedSessionReferrals.add(ref.id);
    }
  }

  await prisma.counselingSession.createMany({ data: sessionRows });
  console.log(`  CounselingSession: ${sessionRows.length}`);

  for (const a of sessionAttachmentSessions) {
    attachments.push({
      id: crypto.randomUUID(),
      sessionId: a.sessionId,
      fileUrl: a.fileUrl,
      fileName: a.fileName,
      mimeType: a.mime,
      fileSize: a.size,
      uploadedBy: a.uploaderId,
      uploadedAt: new Date("2026-10-15T10:00:00Z"),
    });
  }
  if (attachments.length) await prisma.clinicSessionAttachment.createMany({ data: attachments });
  console.log(`  ClinicSessionAttachment: ${attachments.length}`);

  // --- Health records (ADM learners have StudentProfile accounts) ---
  const healthRows: any[] = [];
  const complaints = [
    ["Headache and dizziness", "Tension headache / fatigue", "Rest, hydration, and paracetamol per clinic protocol; advised to rest."],
    ["Stomach ache and nausea", "Mild gastritis", "Provided warm compress and oral rehydration; advised to eat breakfast."],
    ["Cough and colds", "Upper respiratory tract infection (mild)", "Rest, warm fluids, and health teaching; guardian notified."],
    ["Sprain on right ankle", "Mild ankle sprain", "RICE protocol applied; elastic bandage and crutches provided."],
    ["Elevated temperature", "Viral fever", "Temperature monitoring, fluids, and paracetamol; sent home after guardian notification."],
  ];
  for (let i = 0; i < learners.adm.length; i++) {
    const learner = learners.adm[i];
    const info = admReferralByLearner.get(learner.id)!;
    const visits = 2 + (i % 2);
    for (let v = 0; v < visits; v++) {
      const c = complaints[(i + v) % complaints.length];
      const date = v === 0 ? addDays(info.referralDate, 6) : randomSchoolDate(info.termN);
      healthRows.push({
        id: crypto.randomUUID(),
        studentId: learner.profileUserId!,
        referralId: v === 0 ? info.referralId : null,
        visitDatetime: atUTC(date, rng.int(9, 14), rng.int(0, 59)),
        complaint: c[0], diagnosis: c[1], treatmentGiven: c[2],
        recordedBy: nurse.id,
        termId: info.termId,
        confidentialityLevel: v === 0 ? "confidential" : "restricted",
      });
    }
  }
  await prisma.healthRecord.createMany({ data: healthRows });
  console.log(`  HealthRecord: ${healthRows.length}`);

  // --- Home visitation records (ADM learners) ---
  const homeRows: any[] = [];
  const homeConditions = [
    "Concrete house in a quiet residential area; adequate study space but limited lighting.",
    "Semi-concrete dwelling near the coastline; shared living space with extended family.",
    "Wooden house in a rural barangay; learner helps with household chores after school.",
    "Boarded with relatives near the school; parents work outside the city.",
  ];
  const familyConditions = [
    "Both parents are self-employed; family is supportive of the learner's schooling but faces occasional financial strain.",
    "Single-parent household; mother works as a vendor and needs support in monitoring study time.",
    "Parents are farmers; income is seasonal and transportation to school is a challenge.",
    "Guardian is supportive; learner helps care for younger siblings after class.",
  ];
  for (let i = 0; i < learners.adm.length; i++) {
    const learner = learners.adm[i];
    const info = admReferralByLearner.get(learner.id)!;
    homeRows.push({
      id: crypto.randomUUID(),
      studentId: learner.profileUserId!,
      referralId: info.referralId,
      personVisited: "Parent/guardian and the learner",
      homeCondition: homeConditions[i % homeConditions.length],
      familyCondition: familyConditions[i % familyConditions.length],
      agreements: "Family agreed to ensure regular module submission and attend follow-up conferences. School will provide flexible learning materials and quarterly monitoring.",
      parentSignature: SIGNATURE_DATA_URL,
      studentSignature: SIGNATURE_DATA_URL,
      certificationBy: i % 2 === 0 ? coordinator.id : guidance.id,
      termId: info.termId,
      confidentialityLevel: "restricted",
    });
    if (i % 3 === 0) {
      homeRows.push({
        id: crypto.randomUUID(),
        studentId: learner.profileUserId!,
        referralId: info.referralId,
        personVisited: "Parent/guardian",
        homeCondition: homeConditions[(i + 1) % homeConditions.length],
        familyCondition: familyConditions[(i + 1) % familyConditions.length],
        agreements: "Follow-up home visit scheduled after the first quarter to review module progress and attendance.",
        parentSignature: SIGNATURE_DATA_URL,
        studentSignature: SIGNATURE_DATA_URL,
        certificationBy: coordinator.id,
        termId: info.termId,
        confidentialityLevel: "restricted",
      });
    }
  }
  await prisma.homeVisitationRecord.createMany({ data: homeRows });
  console.log(`  HomeVisitationRecord: ${homeRows.length}`);

  return { referrals, admReferralByLearner, interventions, anecdotes, sessions, folders };
}
