/**
 * Stage 6 — the 8 enrolled ADM cases: approved profiles (stage
 * enrollment_monitoring / completion), parent meetings + invitees + docs,
 * devices, forms with real uploaded files, and ADM modules with real files.
 */
import crypto from "node:crypto";
import {
  prisma, rng, TERMS, atUTC, addDays, uploadBuffer, buildPdf, buildDocx, buildPng,
  safeSlug, SIGNATURE_DATA_URL,
} from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult, LearnerSpec } from "./stage2-learners.js";
import type { BehavioralResult } from "./stage5-behavioral.js";

const TODAY = new Date("2026-12-17T08:00:00Z");

export interface AdmResult {
  profiles: { id: string; learner: LearnerSpec; stage: string; referralId: string; termId: string; approvedAt: Date }[];
  moduleUrls: string[];
  formUrls: string[];
}

const MODULE_TITLES = [
  { name: "Module 1: Reading Comprehension and Study Skills", desc: "Strategies for active reading, note-taking, and answering comprehension questions independently.", file: "pdf" as const },
  { name: "Module 2: Fractions, Decimals, and Percent Review", desc: "Worked examples and practice exercises on basic operations with fractions, decimals, and percent.", file: "docx" as const },
  { name: "Module 3: Personal Development and Goal Setting", desc: "Reflection activities on strengths, interests, study habits, and short-term learning goals.", file: "pdf" as const },
  { name: "Module 4: Science in Daily Life", desc: "Home-based observation activities connecting science concepts to everyday situations.", file: "docx" as const },
];

export async function runStage6(core: CoreResult, learners: LearnerResult, behavioral: BehavioralResult): Promise<AdmResult> {
  console.log("Stage 6: 8 ADM cases (profiles, meetings, devices, forms, modules + files)…");
  const coordinator = core.staff.adm_coordinator;
  const principal = core.staff.principal;
  const guidance = core.staff.guidance_counselor;
  const nurse = core.staff.nurse;

  // Shared meeting documentation files (uploaded once, real & viewable)
  const meetingMinutesUrl = await uploadBuffer(
    await buildPdf("ADM Parent Meeting Minutes", [
      "Attendance and agreements from the ADM parent/guardian conference.",
      "SY 2026-2027 — Mati School of Arts and Trades.",
      "Agreements: regular module submission, weekly adviser monitoring, and parent check-ins.",
    ], "ADM Program — Confidential"),
    `seed2026/shared/adm-meeting-minutes-${Date.now()}.pdf`,
    "application/pdf",
  );
  const meetingPhotoUrl = await uploadBuffer(
    buildPng(480, 320, 5),
    `seed2026/shared/adm-meeting-photo-${Date.now()}.png`,
    "image/png",
  );
  const meetingLogUrl = await uploadBuffer(
    buildPng(480, 320, 7),
    `seed2026/shared/adm-meeting-logbook-${Date.now()}.png`,
    "image/png",
  );

  const profiles: AdmResult["profiles"] = [];
  const moduleUrls: string[] = [];
  const formUrls: string[] = [];
  const completedReferralIds: string[] = [];

  // two cases at completion (the two G11/G12 term-2 cases), six enrollment_monitoring
  const completionIdx = new Set([6, 7]);

  for (let idx = 0; idx < learners.adm.length; idx++) {
    const learner = learners.adm[idx];
    const info = behavioral.admReferralByLearner.get(learner.id)!;
    const sec = learners.sections.find((s) => s.id === learner.sectionId)!;
    const adviser = sec.adviser;
    const slug = safeSlug(`${learner.fullName}-${idx}`);
    const profileId = crypto.randomUUID();
    const stage = completionIdx.has(idx) ? "completion" : "enrollment_monitoring";
    const approvedAt = addDays(info.referralDate, 24);
    const certifiedAt = addDays(approvedAt, -1);
    const createdAt = addDays(info.referralDate, 1);

    const profileRow: any = {
      id: profileId,
      studentId: learner.profileUserId!,
      referralId: info.referralId,
      createdAt,
      eligibilityStatus: "eligible",
      stage,
      preparedBy: coordinator.id,
      approvedBy: principal.id,
      approvedAt: atUTC(approvedAt, 11, 20),
      returnedAt: null,
      returnReason: null,
      certificationDetails: {
        recommendation: completionIdx.has(idx)
          ? "ADM case completed. Learner demonstrated consistent module submission and improved academic performance; recommend continued monitoring under regular class advisory."
          : "Learner is eligible for the ADM program. Recommend approval and immediate release of learning modules and device.",
        certifiedBy: coordinator.id,
        certifiedAt: atUTC(certifiedAt, 15, 40).toISOString(),
        eligibilityBasis: {
          parentMeetingAttended: true,
          homeVisitationConducted: true,
          documentsVerified: ["SF10 / Permanent Record", "Anecdotal Record", "Referral Form", "Home Visitation Form", "Parent Conference Minutes"],
        },
      },
      termId: info.termId,
      confidentialityLevel: "restricted",
    };
    await prisma.admLearnerProfile.create({ data: profileRow });
    profiles.push({
      id: profileId, learner, stage, referralId: info.referralId, termId: info.termId,
      approvedAt: atUTC(approvedAt, 11, 20),
    });
    if (completionIdx.has(idx)) completedReferralIds.push(info.referralId);

    // --- Parent meetings (2 per case, first school then home/school) ---
    const meetingDates = [addDays(info.referralDate, 6), addDays(info.referralDate, 16)];
    for (let m = 0; m < meetingDates.length; m++) {
      const meetingId = crypto.randomUUID();
      const meetingAt = atUTC(meetingDates[m], m === 0 ? 9 : 14, 0);
      const venue = m === 0 ? "school" : idx % 2 === 0 ? "home" : "school";
      const attendees = [
        { name: "Parent/Guardian", role: "Parent/Guardian" },
        { name: learner.fullName, role: "Student" },
        { name: adviser.fullName, role: "Class Adviser" },
        { name: core.staff.guidance_counselor.fullName, role: "Guidance Counselor" },
        ...(m === 1 ? [{ name: core.staff.nurse.fullName, role: "School Nurse" }] : []),
      ];
      await prisma.admParentMeeting.create({
        data: {
          id: meetingId,
          admLearnerProfileId: profileId,
          recordedBy: coordinator.id,
          meetingDatetime: meetingAt,
          venue,
          attended: true,
          parentConfirmedAt: addDays(meetingAt, -1),
          minutesOfMeeting:
            m === 0
              ? `Initial ADM conference with the parent/guardian and learner. Discussed the learner's attendance concerns, academic progress, and the benefits of the ADM program. Agreements: learner will follow the module schedule, submit outputs weekly, and attend follow-up sessions.`
              : `Follow-up conference. Reviewed module progress and attendance. Parent committed to home study supervision; coordinator confirmed release of learning materials and device.`,
          attendanceLogbookRef: `ADM-LOG-2026-${String(idx + 1).padStart(2, "0")}${m + 1}`,
          attendees,
        },
      });
      const invitees = [guidance.id, adviser.id, nurse.id].slice(0, m === 0 ? 2 : 3);
      for (const userId of invitees) {
        await prisma.admMeetingInvitee.create({ data: { meetingId, userId, invitedAt: addDays(meetingAt, -2) } });
      }
      await prisma.admMeetingAttachment.createMany({
        data: [
          {
            id: crypto.randomUUID(), meetingId, fileUrl: meetingMinutesUrl,
            fileName: `minutes-${slug}-meeting-${m + 1}.pdf`, mimeType: "application/pdf", fileSize: 32_000,
            uploadedBy: coordinator.id, uploadedAt: addDays(meetingAt, 1),
          },
          {
            id: crypto.randomUUID(), meetingId, fileUrl: m === 0 ? meetingPhotoUrl : meetingLogUrl,
            fileName: m === 0 ? `meeting-photo-${slug}.png` : `attendance-logbook-${slug}.png`,
            mimeType: "image/png", fileSize: 48_000,
            uploadedBy: coordinator.id, uploadedAt: addDays(meetingAt, 1),
          },
        ],
      });
    }

    // --- Forms (6 per case; real uploaded files except the principal signature data URL) ---
    const formSpecs: { type: "REFERRAL_FORM" | "ANECDOTAL_REPORT" | "CERTIFICATION" | "MINUTES_OF_MEETING" | "HV_FORM" | "PRINCIPAL_SIGNAGE"; title: string; uploadedBy: string; status: "submitted" | "verified" }[] = [
      { type: "REFERRAL_FORM", title: "ADM Referral Form (GCForm-03)", uploadedBy: guidance.id, status: "verified" },
      { type: "ANECDOTAL_REPORT", title: "Anecdotal Report", uploadedBy: adviser.id, status: "verified" },
      { type: "CERTIFICATION", title: "ADM Eligibility Certification", uploadedBy: coordinator.id, status: "verified" },
      { type: "MINUTES_OF_MEETING", title: "Minutes of Parent Meeting", uploadedBy: coordinator.id, status: "verified" },
      { type: "HV_FORM", title: "Home Visitation Form", uploadedBy: coordinator.id, status: "verified" },
      { type: "PRINCIPAL_SIGNAGE", title: "Principal Approval Signage", uploadedBy: principal.id, status: "verified" },
    ];
    for (let f = 0; f < formSpecs.length; f++) {
      const fs = formSpecs[f];
      let fileUrl: string;
      if (fs.type === "PRINCIPAL_SIGNAGE") {
        fileUrl = SIGNATURE_DATA_URL;
      } else {
        const pdf = await buildPdf(fs.title, [
          `Learner: ${learner.fullName}`,
          `LRN: ${learner.lrn}`,
          `Section: ${sec.name}`,
          `School Year: 2026-2027`,
          `Case filed: ${info.referralDate.toISOString().slice(0, 10)}`,
          `Prepared by: ${fs.uploadedBy === coordinator.id ? coordinator.fullName : fs.uploadedBy === guidance.id ? guidance.fullName : adviser.fullName}`,
          ...(fs.type === "REFERRAL_FORM"
            ? ["Referral reason: Learner is at risk of dropping out due to accumulated absences and incomplete requirements.", "Endorsed to: ADM Coordinator"]
            : fs.type === "CERTIFICATION"
              ? ["Certification: The learner has met the criteria for the ADM program based on records and interviews.", `Certified by: ${coordinator.fullName}`, "Recommendation: For approval of the Principal."]
              : fs.type === "HV_FORM"
                ? ["Home visitation conducted with the parent/guardian present.", "Home and family conditions documented. Agreements signed by parent/guardian and learner."]
                : ["This document is part of the learner's ADM case record."]),
          `Principal/Coordinator action date: ${addDays(approvedAt, f - 4).toISOString().slice(0, 10)}`,
        ], "Mati School of Arts and Trades — ADM Program");
        fileUrl = await uploadBuffer(pdf, `seed2026/adm-forms/${slug}/${fs.type.toLowerCase()}.pdf`, "application/pdf");
        formUrls.push(fileUrl);
      }
      await prisma.admForm.create({
        data: {
          id: crypto.randomUUID(),
          admLearnerProfileId: profileId,
          formType: fs.type,
          title: fs.title,
          fileUrl,
          status: fs.status,
          uploadedBy: fs.uploadedBy,
          uploadedAt: addDays(info.referralDate, 4 + f * 2),
          notes: fs.type === "PRINCIPAL_SIGNAGE" ? "Principal signature captured on approval." : null,
        },
      });
    }

    // --- Devices (1-2 per case) ---
    const devices = [
      { deviceType: "Tablet (Android)", serial: `MSAT-TAB-2026-${String(idx + 1).padStart(3, "0")}`, notes: "Issued with charger and protective case. Learner and guardian acknowledged receipt." },
    ];
    if (idx % 2 === 0) devices.push({ deviceType: "USB Mobile Data Modem", serial: `MSAT-MDM-2026-${String(idx + 1).padStart(3, "0")}`, notes: "Issued for home-based module research; to be returned at end of school year." });
    for (const d of devices) {
      await prisma.admDevice.create({
        data: {
          id: crypto.randomUUID(),
          admLearnerProfileId: profileId,
          deviceType: d.deviceType,
          deviceSerial: d.serial,
          issuedBy: coordinator.id,
          issuedDate: addDays(approvedAt, 2),
          returnedDate: null,
          conditionNotes: d.notes,
        },
      });
    }

    // --- ADM Modules (4 per case) with real uploaded PDF/Word files + answered samples ---
    for (let m = 0; m < MODULE_TITLES.length; m++) {
      const spec = MODULE_TITLES[m];
      const releaseDate = addDays(approvedAt, 4 + m * 10);
      const dueDate = addDays(releaseDate, 7);
      let moduleBuffer: Buffer;
      const lines = [
        `ADM Learner Module — ${spec.name}`,
        `Learner: ${learner.fullName}    LRN: ${learner.lrn}`,
        `Section: ${sec.name}    Grade: ${learner.gradeNum}`,
        `Released: ${releaseDate.toISOString().slice(0, 10)}    Due: ${dueDate.toISOString().slice(0, 10)}`,
        `Description: ${spec.desc}`,
        "Learning Objectives:",
        "1. Understand the key concepts and vocabulary introduced in the module.",
        "2. Apply the concepts through guided and independent practice activities.",
        "3. Reflect on the learning experience and submit the answered activities to the class adviser.",
        "Instructions for the Learner:",
        "Read each lesson carefully. Answer all activities in your notebook or on separate sheets. Submit a photo/scan or link of your answered module on or before the due date. Ask your adviser or guardian for help if you encounter difficulties.",
        "Assessment Rubric: Accuracy 40%, Completeness 30%, Neatness and Organization 20%, Reflection 10%.",
      ];
      const contentType = spec.file === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      moduleBuffer = spec.file === "pdf"
        ? await buildPdf(spec.name, lines, "ADM Learning Module — SY 2026-2027")
        : await buildDocx(spec.name, lines);
      const moduleUrl = await uploadBuffer(
        moduleBuffer,
        `seed2026/adm-modules/${slug}/module-${m + 1}.${spec.file}`,
        contentType,
      );
      moduleUrls.push(moduleUrl);

      // Submission window closes on dueDate; today's data seeded through Dec 17 2026.
      const isPastDue = dueDate <= TODAY;
      let submitted = false;
      let submittedDate: Date | null = null;
      let studentSubmissionUrl: string | null = null;
      if (isPastDue ? rng.next() < (completionIdx.has(idx) ? 0.98 : 0.82) : rng.next() < 0.15) {
        submitted = true;
        submittedDate = addDays(dueDate, -rng.int(0, 2));
        if (submittedDate > TODAY) submittedDate = new Date(TODAY.getTime() - 86_400_000);
        const answerPdf = await buildPdf(`Answered Module — ${spec.name}`, [
          `Learner: ${learner.fullName}    LRN: ${learner.lrn}`,
          `Section: ${sec.name}`,
          `Module: ${spec.name}`,
          `Date submitted: ${submittedDate.toISOString().slice(0, 10)}`,
          "Learner's Answers:",
          "1. The key idea of this lesson is understanding the main concept and how it applies in daily life.",
          "2. My worked solution follows the steps shown in the example. I checked my answer by reviewing each step.",
          "3. Reflection: I learned that consistent practice and asking questions help me understand the lesson better. I will complete my next module on time.",
          "Adviser remark: Submitted on time and answered completely. Keep up the good work!",
        ], "ADM Answered Module");
        studentSubmissionUrl = await uploadBuffer(
          answerPdf,
          `seed2026/adm-modules/${slug}/module-${m + 1}-answered.pdf`,
          "application/pdf",
        );
        moduleUrls.push(studentSubmissionUrl);
      }

      await prisma.admModule.create({
        data: {
          id: crypto.randomUUID(),
          admLearnerProfileId: profileId,
          moduleName: spec.name,
          releaseDate,
          dueDate,
          submitted,
          submissionDate: submittedDate,
          submissionUrl: moduleUrl,
          studentSubmissionUrl,
          remarks: submitted
            ? "Module submitted and checked by the class adviser."
            : isPastDue
              ? "Not yet submitted. Adviser followed up with the learner and guardian."
              : "Module released; awaiting submission.",
          recordedBy: adviser.id,
          createdAt: releaseDate,
          updatedAt: submittedDate ?? releaseDate,
        },
      });
    }
    console.log(`  ADM case ${idx + 1}/8: ${learner.fullName} (${sec.name}) — ${stage}`);
  }

  // Completion cases: resolve their linked referral.
  if (completedReferralIds.length) {
    await prisma.referral.updateMany({
      where: { id: { in: completedReferralIds } },
      data: {
        status: "resolved",
        resolvedAt: atUTC(addDays(TODAY, -25), 15, 0),
        resolutionSummary: "ADM case completed. Learner completed all modules and met the monitoring requirements. Referral resolved by the ADM Coordinator.",
      },
    });
  }

  console.log(`  AdmLearnerProfile: ${profiles.length}, uploads (module/form): ${moduleUrls.length + formUrls.length}`);
  return { profiles, moduleUrls, formUrls };
}
