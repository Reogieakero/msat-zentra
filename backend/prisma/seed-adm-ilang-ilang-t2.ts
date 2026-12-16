import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { mascotForUnique, sectionTakenMascots } from "../src/services/mascot.js";

/**
 * Seeds FOUR fully-enrolled ADM learners in the G7 "Ilang-Ilang" section for
 * the **2nd term** of the active school year, so the adviser's ADM monitoring
 * desk and the ADM coordinator's case desk both have live, believable work.
 *
 * The section is seeded roster-only (30 learners, `seed-ilang-ilang-30.ts`).
 * An ADM case needs a real account (`AdmLearnerProfile.studentId`), so the
 * first four roster learners are provisioned into accounts here. Each case
 * ends up with:
 *
 *   adviser      anecdotal record (signed) → ADM referral endorsed by guidance
 *   guidance     completed parent conference
 *   nurse        clinic visit on the same learner
 *   coordinator  parent meeting (minutes + invitees), home visitation,
 *                certification, issued device, mixed-submission modules
 *   principal    signed approval → case is attendance-exempt from there on
 *   advisory     one section-wide `kind: adm` module + per-learner submission
 *
 * Idempotent: keyed by LRN + the seeded rows' own identity. `--reset` removes
 * the four ADM cases (the roster rows stay — they belong to the enlistment
 * seed).
 *
 * Usage (from `backend/`):
 *   npx tsx prisma/seed-adm-ilang-ilang-t2.ts            # write (idempotent)
 *   npx tsx prisma/seed-adm-ilang-ilang-t2.ts --reset    # remove the seeded cases
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const SECTION_NAME = "Ilang-Ilang";
const GRADE = "G7" as const;
const TERM_NUMBER = 2;
const LEARNER_COUNT = 4;
const LEARNER_PASSWORD = "Zentra2025!";
const EMAIL_DOMAIN = "ilang-ilang-adm.zentra.test";

/** Marker so `--reset` (and the desks' audit panels) can find this seed. */
const AUDIT_PREFIX = "seed:adm-ilang-ilang-t2 · ";
const ADVISORY_MODULE_NAME = "ADM Term 2 · Ilang-Ilang Learning Package";

/** 1x1 transparent PNG — stands in for a drawn signature. */
const SIGNATURE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const REASONS = [
  "ADM consultation — chronic absenteeism; the learner works at the family fish stall before school and needs home-based modular delivery.",
  "ADM consultation — repeated unexcused absences after the family relocated within the barangay; daily travel is no longer feasible.",
  "ADM consultation — prolonged illness; the doctor advised home-based learning for the rest of the term.",
  "ADM consultation — working student caring for younger siblings; needs flexible modular delivery with weekly module tracking.",
];

const INCIDENTS = [
  "The learner has missed ten school days this term and arrives late on market mornings. Outputs in Filipino and Araling Panlipunan dropped sharply.",
  "The learner missed two straight weeks after the family moved; guardians could not be reached by phone and no excuse letters were filed.",
  "The learner was absent for a month under a medical certificate for dengue recovery; classroom attendance is not advised until cleared.",
  "The learner has been absent every other week to care for younger siblings while both parents work; submitted outputs are incomplete.",
];

const SUMMARIES = [
  "Ten absences this term, all unexcused, plus five tardies.",
  "Twelve consecutive absences this term; no excuse letters on file.",
  "Twenty school days absent under a medical certificate.",
  "Nine absences this term, mostly Mondays and Fridays.",
];

const MODULE_TITLES = [
  "Week 1 · Filipino — Maikling Kuwento",
  "Week 2 · Mathematics — Rational Numbers",
  "Week 3 · Araling Panlipunan — Heograpiya ng Asya",
  "Week 4 · Science — Ecosystem Interactions",
];

const DRIVE = "https://drive.google.com/drive/folders/zentra-ilang-ilang-adm-t2";

function daysAgo(n: number, hour = 9, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d;
}

async function staffByRole(role: string, preferred: string[]) {
  const candidates = await prisma.user.findMany({
    where: { role: role as never, status: "active" },
    select: { id: true, fullName: true, email: true },
  });
  const hit = candidates.find((u) => preferred.includes(u.email)) ?? candidates[0];
  if (!hit) throw new Error(`No active ${role} account — run the base/roles seed first.`);
  return hit;
}

async function reset() {
  const year = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!year) throw new Error("No active school year.");

  const section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, gradeLevel: GRADE, schoolYearId: year.id },
    select: { id: true },
  });
  if (!section) {
    console.log(`Reset: section ${SECTION_NAME} not found.`);
    return;
  }

  const roster = await prisma.studentRoster.findMany({
    where: { sectionId: section.id, schoolYearId: year.id },
    select: { lrn: true },
    orderBy: { lrn: "asc" },
    take: LEARNER_COUNT,
  });
  const profiles = await prisma.studentProfile.findMany({
    where: { lrn: { in: roster.map((r) => r.lrn) } },
    select: { userId: true, lrn: true },
  });

  for (const p of profiles) {
    // User → StudentProfile cascades the ADM case, forms, meetings, invitees,
    // devices, modules, referral + sessions, anecdote, health record, home
    // visitation, attendance and advisory submissions.
    await prisma.user.delete({ where: { id: p.userId } });
  }

  const advisory = await prisma.advisoryModule.findFirst({
    where: { sectionId: section.id, moduleName: ADVISORY_MODULE_NAME },
    select: { id: true },
  });
  if (advisory) {
    await prisma.advisoryModule.delete({ where: { id: advisory.id } });
  }

  await prisma.auditLog.deleteMany({ where: { reason: { startsWith: AUDIT_PREFIX } } });
  console.log(
    `Reset: removed ${profiles.length} ${SECTION_NAME} ADM case(s) (LRNs ${profiles.map((p) => p.lrn).join(", ") || "none"}); roster rows kept.`,
  );
}

async function main() {
  if (process.argv.includes("--reset")) {
    await reset();
    return;
  }

  const schoolYear = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });
  if (!schoolYear) throw new Error("No active school year — run the base seed first.");

  const term = await prisma.term.findFirst({
    where: { schoolYearId: schoolYear.id, termNumber: TERM_NUMBER },
    select: { id: true, termNumber: true },
  });
  if (!term) throw new Error(`Term ${TERM_NUMBER} not found in ${schoolYear.name}.`);

  const section = await prisma.section.findFirst({
    where: { name: SECTION_NAME, gradeLevel: GRADE, schoolYearId: schoolYear.id },
    select: { id: true, name: true, gradeLevel: true, adviserId: true },
  });
  if (!section) {
    throw new Error(
      `Section ${SECTION_NAME} (${GRADE}) not found in ${schoolYear.name} — run prisma:seed:sections-per-grade first.`,
    );
  }
  if (!section.adviserId) {
    throw new Error(`Section ${SECTION_NAME} has no adviser — assign one first.`);
  }
  const adviserId = section.adviserId;
  const adviser = await prisma.user.findUniqueOrThrow({
    where: { id: adviserId },
    select: { id: true, fullName: true, email: true },
  });

  const principal = await staffByRole("principal", ["principal@zentra.test"]);
  const adm = await staffByRole("adm_coordinator", ["adm@zentra.test", "adm_coordinator@zentra.test"]);
  const guidance = await staffByRole("guidance_counselor", [
    "guidance@zentra.test",
    "guidance_counselor@zentra.test",
  ]);
  const nurse = await staffByRole("nurse", ["nurse@zentra.test"]);

  const rosters = await prisma.studentRoster.findMany({
    where: { sectionId: section.id, schoolYearId: schoolYear.id },
    select: { id: true, lrn: true, fullName: true, gradeLevel: true },
    orderBy: { lrn: "asc" },
    take: LEARNER_COUNT,
  });
  if (rosters.length < LEARNER_COUNT) {
    throw new Error(
      `Expected ${LEARNER_COUNT} ${SECTION_NAME} roster learners, found ${rosters.length} — run prisma:seed:ilang-ilang-30 first.`,
    );
  }

  const passwordHash = await argon2.hash(LEARNER_PASSWORD);
  const takenMascots = await sectionTakenMascots(prisma, section.id);

  // ---- Section-wide ADM advisory module (the monitoring desk merges these) ----
  const advisoryModule =
    (await prisma.advisoryModule.findFirst({
      where: { sectionId: section.id, termId: term.id, kind: "adm", moduleName: ADVISORY_MODULE_NAME },
      select: { id: true },
    })) ??
    (await prisma.advisoryModule.create({
      data: {
        sectionId: section.id,
        termId: term.id,
        kind: "adm",
        moduleName: ADVISORY_MODULE_NAME,
        moduleUrl: `${DRIVE}/adm-t2-package`,
        description:
          "Printed + digital package for the Ilang-Ilang learners on ADM this term: one module per " +
          "week per subject, answer sheets and the submission schedule.",
        releaseDate: daysAgo(12, 8, 0),
        dueDate: daysAgo(-10, 17, 0),
        createdBy: adviserId,
      },
      select: { id: true },
    }));

  const report: string[] = [];

  for (const [index, roster] of rosters.entries()) {
    const fullName = roster.fullName;
    const lrn = roster.lrn;
    const studentEmail = `${lrn}@${EMAIL_DOMAIN}`;

    // ---- 1. Account + profile provisioned from the roster row ----
    let profile = await prisma.studentProfile.findUnique({
      where: { lrn },
      select: { userId: true },
    });
    if (!profile) {
      const user = await prisma.user.upsert({
        where: { email: studentEmail },
        update: { fullName, status: "active", passwordHash },
        create: {
          email: studentEmail,
          passwordHash,
          role: "student",
          fullName,
          lrn,
          status: "active",
        },
        select: { id: true },
      });
      const mascot = mascotForUnique(fullName, lrn, takenMascots);
      takenMascots.add(mascot);
      profile = await prisma.studentProfile.create({
        data: {
          userId: user.id,
          lrn,
          gradeLevel: roster.gradeLevel,
          sectionId: section.id,
          mascot,
        },
        select: { userId: true },
      });
      await prisma.studentRoster.update({ where: { id: roster.id }, data: { mascot } });
    } else {
      await prisma.studentProfile.update({
        where: { userId: profile.userId },
        data: { sectionId: section.id, gradeLevel: roster.gradeLevel },
      });
    }
    const studentId = profile.userId;

    // ---- 2. Signed anecdotal record behind the referral ----
    const anecdoteDate = daysAgo(40 - index, 9, 15);
    const anecdote =
      (await prisma.anecdotalRecord.findFirst({
        where: { studentId, observerId: adviserId, observationDatetime: anecdoteDate },
        select: { id: true },
      })) ??
      (await prisma.anecdotalRecord.create({
        data: {
          studentId,
          rosterId: null,
          observerId: adviserId,
          sectionId: section.id,
          observationDatetime: anecdoteDate,
          descriptionOfLocation: `Room 205, ${section.name} classroom (second floor, main building)`,
          descriptionOfIncident: INCIDENTS[index % INCIDENTS.length],
          classPerformance:
            "Written-work scores slid from the mid-80s in the first term to the mid-70s this term; " +
            "several outputs were submitted late or left incomplete.",
          attendanceSummary: SUMMARIES[index % SUMMARIES.length],
          notesRecommendationsActions:
            "Referred for ADM consultation: verify the home situation, arrange modular delivery of " +
            "the current term's lessons, and check whether a device is needed for evening study.",
          attachmentUrl: `${DRIVE}/anecdotal-${lrn}.pdf`,
          category: "attendance",
          confidentialityLevel: "restricted",
          termId: term.id,
          signedBy: adviserId,
          signedAt: daysAgo(40 - index, 16, 20),
          signatureImageUrl: SIGNATURE_DATA_URL,
        },
        select: { id: true },
      }));

    // ---- 3. Recorded absences behind the anecdote ----
    for (const n of [36, 30, 24, 18]) {
      const date = daysAgo(n + index, 7, 30);
      const exists = await prisma.attendanceRecord.findFirst({
        where: { studentId, date, subjectId: null, slot: 1 },
        select: { id: true },
      });
      if (exists) continue;
      await prisma.attendanceRecord.create({
        data: {
          studentId,
          rosterId: null,
          sectionId: section.id,
          date,
          session: "AM",
          status: "absent",
          recordedBy: adviserId,
          termId: term.id,
          slot: 1,
        },
      });
    }

    // ---- 4. ADM referral (endorsed by guidance) ----
    const referral =
      (await prisma.referral.findFirst({
        where: { studentId, referredToRole: "adm_coordinator", anecdotalRecordId: anecdote.id },
        select: { id: true },
      })) ??
      (await prisma.referral.create({
        data: {
          anecdotalRecordId: anecdote.id,
          referredToRole: "adm_coordinator",
          referredBy: adviserId,
          reason: REASONS[index % REASONS.length],
          consultReviewer: "guidance_counselor",
          consultReviewedAt: daysAgo(37 - index, 10, 25),
          referralFormReady: true,
          status: "in_progress",
          priority: index % 2 === 0 ? "high" : "normal",
          intakeNotes:
            "Guidance reviewed the anecdote and attendance sheet. This is a learning-access case, " +
            "not a discipline case. Endorsed to ADM for modular delivery and monitoring.",
          acceptedAt: daysAgo(36 - index, 9, 10),
          notes: "Guardian reached and open to a school conference and a home visit.",
          studentId,
          rosterId: null,
          termId: term.id,
        },
        select: { id: true },
      }));

    // ---- 5. Guidance: completed parent conference ----
    const sessionAt = daysAgo(34 - index, 14, 0);
    const hasSession = await prisma.counselingSession.findFirst({
      where: { referralId: referral.id, scheduledAt: sessionAt },
      select: { id: true },
    });
    if (!hasSession) {
      await prisma.counselingSession.create({
        data: {
          referralId: referral.id,
          sessionType: "parent_conference",
          scheduledAt: sessionAt,
          venue: "Guidance Office",
          status: "completed",
          completedAt: daysAgo(34 - index, 15, 10),
          sessionNotes:
            "Conference with the guardian. The barrier is the family's daily work routine, not " +
            "ability. The guardian is open to modular delivery, a fixed study window and a home visit.",
          outcome:
            "Agreed to: (1) ADM endorsement with module delivery, (2) a fixed evening study window, " +
            "(3) adviser to text progress every Friday, (4) coordinator to follow up on devices.",
          createdBy: guidance.id,
        },
      });
    }

    // ---- 6. Nurse: clinic visit on the same learner ----
    const visitAt = daysAgo(31 - index, 13, 5);
    const hasHealth = await prisma.healthRecord.findFirst({
      where: { studentId, visitDatetime: visitAt },
      select: { id: true },
    });
    if (!hasHealth) {
      await prisma.healthRecord.create({
        data: {
          studentId,
          referralId: referral.id,
          visitDatetime: visitAt,
          complaint: "Fatigue and headache after the morning break; reports poor sleep and skipped meals.",
          diagnosis: "Mild fatigue; no fever, normal blood pressure, no visual disturbance.",
          treatmentGiven:
            "Rested in the clinic, oral rehydration, advised regular meals and at least 7 hours of " +
            "sleep. Guardian notified by text. No medication given.",
          recordedBy: nurse.id,
          termId: term.id,
          confidentialityLevel: "restricted",
        },
      });
    }

    // ---- 7. Coordinator: home visitation ----
    const hasHomeVisit = await prisma.homeVisitationRecord.findFirst({
      where: { studentId, referralId: referral.id },
      select: { id: true },
    });
    if (!hasHomeVisit) {
      await prisma.homeVisitationRecord.create({
        data: {
          studentId,
          referralId: referral.id,
          personVisited: "Guardian and the learner",
          homeCondition:
            "Two-room house on a rented lot with electricity connected. The learner studies at a " +
            "low table near the door; one bulb, no desk lamp. Modules are kept in a plastic " +
            "container to stay dry.",
          familyCondition:
            "Both parents work daily; the learner helps with the family livelihood and younger " +
            "siblings. Guardians are supportive of modular delivery.",
          agreements:
            "Study window 7–9 p.m. daily; modules kept in the plastic container; guardian will text " +
            "the adviser every Friday with the week's outputs; coordinator to follow up on the device " +
            "within one week.",
          parentSignature: SIGNATURE_DATA_URL,
          studentSignature: SIGNATURE_DATA_URL,
          certificationBy: adm.id,
          termId: term.id,
          confidentialityLevel: "restricted",
        },
      });
    }

    // ---- 8. Case profile: coordinator certification + Principal approval ----
    const existingProfile = await prisma.admLearnerProfile.findFirst({
      where: { referralId: referral.id },
      select: { id: true },
    });
    const approvedAt = daysAgo(15 - index, 11, 15);
    const admProfile =
      existingProfile ??
      (await prisma.admLearnerProfile.create({
        data: {
          studentId,
          referralId: referral.id,
          termId: term.id,
          stage: "enrollment_monitoring",
          eligibilityStatus: "eligible",
          preparedBy: adm.id,
          approvedBy: principal.id,
          approvedAt,
          certificationDetails: {
            recommendation:
              "Home-based ADM with modular delivery for the rest of the second term. Weekly module " +
              "tracking by the adviser, a device loan for evening study, and a review at the end of " +
              "the term against the learner's outputs and attendance record.",
            certifiedBy: adm.id,
            certifiedAt: daysAgo(18 - index, 15, 30).toISOString(),
            eligibilityBasis: {
              parentMeetingAttended: true,
              homeVisitationConducted: true,
              documentsVerified: ["REFERRAL_FORM", "ANECDOTAL_REPORT", "MINUTES_OF_MEETING", "HV_FORM"],
            },
          },
        },
        select: { id: true },
      }));

    // ---- 9. Parent meeting owned by the case profile ----
    const meetingAt = daysAgo(26 - index, 10, 0);
    const meeting = await prisma.admParentMeeting.findFirst({
      where: { admLearnerProfileId: admProfile.id, meetingDatetime: meetingAt },
      select: { id: true },
    });
    const meetingId =
      meeting?.id ??
      (
        await prisma.admParentMeeting.create({
          data: {
            admLearnerProfileId: admProfile.id,
            recordedBy: adm.id,
            meetingDatetime: meetingAt,
            venue: "school",
            attended: true,
            parentConfirmedAt: daysAgo(27 - index, 16, 40),
            minutesOfMeeting:
              "1. Coordinator explained the ADM program and what it changes (modular delivery, weekly " +
              "module tracking, device on loan).\n" +
              "2. Guardian confirmed the family routine and the learner's evening study window.\n" +
              "3. Agreed schedule: modules in the evening, outputs passed to the adviser every Friday.\n" +
              "4. Device loan discussed; guardian signed the borrower's slip.\n" +
              "5. Home visit set for the following week to see the study space.\n" +
              "6. Review date: end of the second term, with the adviser's module report as the basis.",
            attendanceLogbookRef: `ADM-LB-2026-${String(200 + index).padStart(4, "0")}`,
            attendees: [
              { name: "Guardian", role: "parent_guardian" },
              { name: adm.fullName, role: "other", userId: adm.id },
              { name: adviser.fullName, role: "teacher", userId: adviserId },
              { name: guidance.fullName, role: "guidance_counselor", userId: guidance.id },
              { name: fullName, role: "student", userId: studentId },
            ],
          },
        })
      ).id;

    for (const invitee of [adviserId, guidance.id, nurse.id]) {
      await prisma.admMeetingInvitee.upsert({
        where: { meetingId_userId: { meetingId, userId: invitee } },
        update: {},
        create: { meetingId, userId: invitee, invitedAt: daysAgo(29 - index, 8, 45) },
      });
    }

    // ---- 10. Evidence forms ----
    const forms: Array<{
      formType: "REFERRAL_FORM" | "ANECDOTAL_REPORT" | "CERTIFICATION" | "MINUTES_OF_MEETING" | "HV_FORM" | "PRINCIPAL_SIGNAGE";
      title: string;
      fileUrl: string | null;
      uploadedBy: string;
      uploadedAt: Date;
      notes: string;
    }> = [
      {
        formType: "REFERRAL_FORM",
        title: "GCForm-03 · ADM Referral Form",
        fileUrl: `${DRIVE}/gcform03-${lrn}.pdf`,
        uploadedBy: adm.id,
        uploadedAt: daysAgo(37 - index, 10, 40),
        notes: "Signed by the adviser; endorsed to ADM after guidance consultation.",
      },
      {
        formType: "ANECDOTAL_REPORT",
        title: "Anecdotal Report (signed)",
        fileUrl: `${DRIVE}/anecdotal-${lrn}.pdf`,
        uploadedBy: adm.id,
        uploadedAt: daysAgo(40 - index, 16, 25),
        notes: "Adviser-signed anecdotal record behind the referral.",
      },
      {
        formType: "MINUTES_OF_MEETING",
        title: "Minutes of Meeting · Parent Conference",
        fileUrl: `${DRIVE}/adm-minutes-${lrn}.pdf`,
        uploadedBy: adm.id,
        uploadedAt: daysAgo(26 - index, 11, 25),
        notes: "Six action items, all accepted by the guardian.",
      },
      {
        formType: "HV_FORM",
        title: "Home Visitation Form",
        fileUrl: `${DRIVE}/adm-home-visitation-${lrn}.pdf`,
        uploadedBy: adm.id,
        uploadedAt: daysAgo(24 - index, 14, 10),
        notes: "Signed by the guardian, the learner and the coordinator.",
      },
      {
        formType: "CERTIFICATION",
        title: "ADM Certification & Recommendation",
        fileUrl: `${DRIVE}/adm-certification-${lrn}.pdf`,
        uploadedBy: adm.id,
        uploadedAt: daysAgo(18 - index, 15, 55),
        notes: "Coordinator certification — program fit, period covered and the device recommendation.",
      },
      {
        formType: "PRINCIPAL_SIGNAGE",
        title: "Principal Signage",
        fileUrl: SIGNATURE_DATA_URL,
        uploadedBy: principal.id,
        uploadedAt: approvedAt,
        notes: "Principal signature captured on approval.",
      },
    ];
    for (const f of forms) {
      const exists = await prisma.admForm.findFirst({
        where: { admLearnerProfileId: admProfile.id, formType: f.formType },
        select: { id: true },
      });
      if (exists) continue;
      await prisma.admForm.create({
        data: {
          admLearnerProfileId: admProfile.id,
          formType: f.formType,
          title: f.title,
          fileUrl: f.fileUrl,
          status: "verified",
          uploadedBy: f.uploadedBy,
          uploadedAt: f.uploadedAt,
          notes: f.notes,
        },
      });
    }

    // ---- 11. Device on loan (the tablet the modules live on) ----
    const serial = `ZNT-ADM-2026-${String(6000 + index)}`;
    const hasDevice = await prisma.admDevice.findFirst({
      where: { admLearnerProfileId: admProfile.id, deviceSerial: serial },
      select: { id: true },
    });
    if (!hasDevice) {
      await prisma.admDevice.create({
        data: {
          admLearnerProfileId: admProfile.id,
          deviceType: 'Learning tablet · 10.1" Android 14, 64GB',
          deviceSerial: serial,
          issuedBy: adm.id,
          issuedDate: daysAgo(14 - index, 9, 45),
          conditionNotes:
            "Unit in good condition, screen protector applied. Pre-loaded with the DepEd Commons " +
            "offline pack and this term's modules in PDF. Borrower's slip signed by the guardian.",
        },
      });
    }

    // ---- 12. Case modules (mixed submission keeps the monitoring board alive) ----
    const submittedCount = [3, 2, 1, 0][index] ?? 0;
    for (const [mIndex, moduleName] of MODULE_TITLES.entries()) {
      const exists = await prisma.admModule.findFirst({
        where: { admLearnerProfileId: admProfile.id, moduleName },
        select: { id: true },
      });
      if (exists) continue;
      const submitted = mIndex < submittedCount;
      const stillOpen = mIndex === MODULE_TITLES.length - 1;
      await prisma.admModule.create({
        data: {
          admLearnerProfileId: admProfile.id,
          moduleName,
          releaseDate: daysAgo(12 - mIndex, 8, 0),
          dueDate: stillOpen ? daysAgo(-4, 17, 0) : daysAgo(9 - mIndex, 17, 0),
          submitted,
          submissionDate: submitted ? daysAgo(8 - mIndex, 19, 20) : null,
          submissionUrl: submitted ? `${DRIVE}/${lrn}-module-${mIndex + 1}-answered.pdf` : null,
          studentSubmissionUrl: submitted ? `${DRIVE}/${lrn}-module-${mIndex + 1}.pdf` : null,
          remarks: submitted
            ? "Received and checked; minor corrections noted at the Friday check-in."
            : "Released; awaiting the learner's submission.",
          recordedBy: adviserId,
        },
      });
    }

    // ---- 13. Section-wide ADM module submission for this learner ----
    const hasSubmission = await prisma.advisoryModuleSubmission.findFirst({
      where: { moduleId: advisoryModule.id, studentId },
      select: { id: true },
    });
    if (!hasSubmission) {
      const submitted = index < 3;
      await prisma.advisoryModuleSubmission.create({
        data: {
          moduleId: advisoryModule.id,
          studentId,
          rosterId: null,
          submissionKind: submitted ? "physical" : "link",
          submitted,
          submittedAt: submitted ? daysAgo(6 + index, 16, 15) : null,
          submissionUrl: submitted ? null : `${DRIVE}/${lrn}-package-week-1.pdf`,
          remarks: submitted
            ? "Weeks 1–2 passed in person at the Friday drop-off; week 3 scanned to the adviser."
            : "Link sent; learner has not submitted the week 1 answer sheet yet.",
          recordedBy: adviserId,
        },
      });
    }

    // ---- 14. Audit trail ----
    const auditRows: Array<{
      userId: string;
      actionType: "anecdotal_edit" | "referral_adm_initiated" | "adm_edit" | "session_completed";
      sourceTable: string;
      sourceId: string;
      reason: string;
      createdAt: Date;
    }> = [
      {
        userId: adviserId,
        actionType: "anecdotal_edit",
        sourceTable: "anecdotal_records",
        sourceId: anecdote.id,
        reason: `${AUDIT_PREFIX}${lrn} anecdotal record filed and adviser-signed`,
        createdAt: daysAgo(40 - index, 16, 22),
      },
      {
        userId: adm.id,
        actionType: "referral_adm_initiated",
        sourceTable: "referrals",
        sourceId: referral.id,
        reason: `${AUDIT_PREFIX}${lrn} ADM consultation endorsed to the coordinator`,
        createdAt: daysAgo(36 - index, 9, 12),
      },
      {
        userId: guidance.id,
        actionType: "session_completed",
        sourceTable: "counseling_sessions",
        sourceId: referral.id,
        reason: `${AUDIT_PREFIX}${lrn} parent conference completed by guidance`,
        createdAt: daysAgo(34 - index, 15, 11),
      },
      {
        userId: adm.id,
        actionType: "adm_edit",
        sourceTable: "adm_learner_profiles",
        sourceId: admProfile.id,
        reason: `${AUDIT_PREFIX}${lrn} parent meeting logged (attended)`,
        createdAt: daysAgo(26 - index, 11, 30),
      },
      {
        userId: adm.id,
        actionType: "adm_edit",
        sourceTable: "adm_learner_profiles",
        sourceId: admProfile.id,
        reason: `${AUDIT_PREFIX}${lrn} home visitation recorded and certified`,
        createdAt: daysAgo(24 - index, 14, 15),
      },
      {
        userId: principal.id,
        actionType: "adm_edit",
        sourceTable: "adm_learner_profiles",
        sourceId: admProfile.id,
        reason: `${AUDIT_PREFIX}${lrn} Principal signed — ADM approved, case moved to enrollment monitoring`,
        createdAt: approvedAt,
      },
      {
        userId: adm.id,
        actionType: "adm_edit",
        sourceTable: "adm_devices",
        sourceId: serial,
        reason: `${AUDIT_PREFIX}${lrn} learning tablet issued on loan`,
        createdAt: daysAgo(14 - index, 9, 47),
      },
    ];
    for (const row of auditRows) {
      const exists = await prisma.auditLog.findFirst({
        where: { reason: row.reason },
        select: { id: true },
      });
      if (exists) continue;
      await prisma.auditLog.create({ data: row });
    }

    report.push(
      [
        `LRN ${lrn}`,
        fullName,
        studentEmail,
        `case ${admProfile.id}`,
        `modules ${submittedCount}/${MODULE_TITLES.length} submitted`,
      ].join(" | "),
    );
  }

  console.log("");
  console.log(`${schoolYear.name} · Term ${term.termNumber} · ${section.name} (${section.gradeLevel})`);
  console.log(`Adviser ${adviser.fullName} (${adviser.email})`);
  console.log(`Cases signed by ${principal.fullName}, prepared by ${adm.fullName}`);
  console.log("");
  for (const line of report) console.log(line);
  console.log("");
  console.log(`Password for every seeded learner: ${LEARNER_PASSWORD}`);
  console.log(`Seeded ${report.length} ADM-enrolled learners in ${section.name}.`);
  console.log("All four are attendance-exempt (Principal-signed, enrollment_monitoring).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
