import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { mintUniqueLearnerLinkCode } from "../src/modules/academics/learnerCode.js";
import { mascotForUnique, sectionTakenMascots } from "../src/services/mascot.js";

/**
 * Seeds ONE learner account that can sign in (known password) and is already
 * registered as an ADM learner: roster row, anecdotal record, guidance-endorsed
 * ADM referral, Principal-signed case at `enrollment_monitoring` (attendance-
 * exempt), parent meeting, home visitation, evidence forms, modules and a
 * device — enough for the learner portal's ADM menus and every ADM desk.
 *
 * Idempotent: keyed by LRN + account email. Re-running repairs the case and
 * resets the demo password; `--reset` removes the learner and the case.
 *
 * Usage:
 *   npx tsx prisma/seed-adm-student.ts
 *   npx tsx prisma/seed-adm-student.ts --section "Rizal"
 *   npx tsx prisma/seed-adm-student.ts --reset
 */

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const LRN = "136130990002";
const FULL_NAME = "Mikaela D. Santiago";
const GUARDIAN = "Rosario D. Santiago";
const ADDRESS = "Purok 5, Barangay Dahican, Mati City, Davao Oriental";
const BIRTHDATE = new Date("2013-06-18T00:00:00.000Z");
const EMAIL = "adm.student@zentra.test";
const PASSWORD = "AdmStudent2025!";

const AUDIT_PREFIX = "seed:adm-student · ";
const DRIVE = "https://drive.google.com/drive/folders/zentra-adm-santiago";

/** 1x1 transparent PNG — stands in for the Principal's drawn signature. */
const SIGNATURE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const FORM_TITLES = {
  REFERRAL_FORM: "GCForm-03 · ADM Referral Form",
  ANECDOTAL_REPORT: "Anecdotal Report",
  MINUTES_OF_MEETING: "Minutes of Meeting · Parent Conference",
  HV_FORM: "Home Visitation Form",
  CERTIFICATION: "ADM Certification & Recommendation",
  PRINCIPAL_SIGNAGE: "Principal Signage",
} as const;

const MODULES = [
  { name: "Week 1 · English — Context Clues", submitted: true },
  { name: "Week 2 · Mathematics — Linear Equations", submitted: true },
  { name: "Week 3 · Science — Forces in Daily Life", submitted: true },
  { name: "Week 4 · Araling Panlipunan — Kabihasnang Klasikal", submitted: false },
];

function daysAgo(n: number, hour = 9, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function sectionArg(): string | null {
  const i = process.argv.indexOf("--section");
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

async function staffByEmail(email: string, label: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, fullName: true },
  });
  if (!user) throw new Error(`Missing ${label} account ${email} — run the base/roles seed first.`);
  return user;
}

async function reset() {
  const profile = await prisma.studentProfile.findUnique({
    where: { lrn: LRN },
    select: { userId: true },
  });
  const roster = await prisma.studentRoster.findFirst({ where: { lrn: LRN }, select: { id: true } });
  if (!profile && !roster) {
    // The account may exist without a profile (link refused earlier).
    const orphan = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
    if (orphan) await prisma.user.delete({ where: { id: orphan.id } });
    console.log(`Reset: nothing seeded for LRN ${LRN}.`);
    return;
  }
  if (profile) {
    // User → StudentProfile cascades the referral, case, forms, meetings,
    // modules, devices and anecdote.
    await prisma.user.delete({ where: { id: profile.userId } });
  }
  if (roster) await prisma.studentRoster.delete({ where: { id: roster.id } });
  await prisma.auditLog.deleteMany({ where: { reason: { startsWith: AUDIT_PREFIX } } });
  console.log(`Reset: removed the seeded ADM learner (LRN ${LRN}) and their case.`);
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

  const terms = await prisma.term.findMany({
    where: { schoolYearId: schoolYear.id },
    select: { id: true, termNumber: true, startDate: true, endDate: true },
    orderBy: { termNumber: "asc" },
  });
  const now = new Date();
  const term =
    terms.find((t) => t.startDate && t.endDate && t.startDate <= now && now <= t.endDate) ??
    terms.find((t) => t.termNumber === 2) ??
    terms[0];
  if (!term) throw new Error("No term found for the active school year.");

  const principal = await staffByEmail("principal@zentra.test", "principal");
  const adm = await staffByEmail("adm_coordinator@zentra.test", "ADM coordinator");
  const guidance = await staffByEmail("guidance_counselor@zentra.test", "guidance counselor");
  const nurse = await staffByEmail("nurse@zentra.test", "nurse");

  // ---- Section: named one, else a G7 section with an adviser, else any ----
  const wanted = sectionArg();
  const sections = await prisma.section.findMany({
    where: {
      schoolYearId: schoolYear.id,
      adviserId: { not: null },
      ...(wanted ? { name: { equals: wanted, mode: "insensitive" as const } } : {}),
    },
    select: { id: true, name: true, gradeLevel: true, adviserId: true },
    orderBy: [{ gradeLevel: "asc" }, { name: "asc" }],
  });
  if (sections.length === 0) {
    throw new Error(
      wanted
        ? `Section "${wanted}" has no adviser in ${schoolYear.name}.`
        : `No section with an adviser in ${schoolYear.name} — run the base seed first.`,
    );
  }
  const section =
    sections.find((s) => s.gradeLevel === "G7") ?? sections.find((s) => s.gradeLevel === "G8") ?? sections[0];
  const adviserId = section.adviserId as string;
  const adviser = await prisma.user.findUniqueOrThrow({
    where: { id: adviserId },
    select: { fullName: true },
  });

  // ---- 1. Learner account + roster row ----
  const existingProfile = await prisma.studentProfile.findUnique({
    where: { lrn: LRN },
    select: { userId: true },
  });
  const passwordHash = await argon2.hash(PASSWORD);
  const user =
    (existingProfile ? { id: existingProfile.userId } : null) ??
    (await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } })) ??
    (await prisma.user.create({
      data: {
        email: EMAIL,
        passwordHash,
        role: "student",
        status: "active",
        fullName: FULL_NAME,
        lrn: LRN,
      },
      select: { id: true },
    }));

  // Always reset the known demo password (and identity) on the owning account.
  await prisma.user.update({
    where: { id: user.id },
    data: { fullName: FULL_NAME, lrn: LRN, role: "student", status: "active", passwordHash },
  });

  const takenMascots = await sectionTakenMascots(prisma, section.id);
  const mascot = mascotForUnique(FULL_NAME, LRN, takenMascots);
  await prisma.studentProfile.upsert({
    where: { lrn: LRN },
    update: { sectionId: section.id, gradeLevel: section.gradeLevel, mascot },
    create: {
      userId: user.id,
      lrn: LRN,
      gradeLevel: section.gradeLevel,
      sectionId: section.id,
      birthdate: BIRTHDATE,
      gender: "female",
      address: ADDRESS,
      mascot,
    },
  });
  const studentId = user.id;

  const existingRoster = await prisma.studentRoster.findUnique({
    where: { lrn_schoolYearId: { lrn: LRN, schoolYearId: schoolYear.id } },
    select: { id: true, linkCode: true },
  });
  const linkCode = existingRoster?.linkCode ?? (await mintUniqueLearnerLinkCode());
  const roster = await prisma.studentRoster.upsert({
    where: { lrn_schoolYearId: { lrn: LRN, schoolYearId: schoolYear.id } },
    update: {
      fullName: FULL_NAME,
      gradeLevel: section.gradeLevel,
      sectionId: section.id,
      learnerType: "regular",
      mascot,
    },
    create: {
      lrn: LRN,
      fullName: FULL_NAME,
      gradeLevel: section.gradeLevel,
      sectionId: section.id,
      schoolYearId: schoolYear.id,
      learnerType: "regular",
      enlistedTermId: term.id,
      mascot,
      linkCode,
      linkCodeIssuedAt: new Date(),
    },
    select: { id: true },
  });

  // ---- 2. Anecdotal record + guidance-endorsed ADM referral ----
  let referral = await prisma.referral.findFirst({
    where: { studentId, referredToRole: "adm_coordinator", status: { not: "dismissed" } },
    select: { id: true },
    orderBy: { id: "desc" },
  });
  const anecdoteId =
    (
      await prisma.anecdotalRecord.findFirst({
        where: { studentId, termId: term.id },
        select: { id: true },
        orderBy: { observationDatetime: "asc" },
      })
    )?.id ??
    (
      await prisma.anecdotalRecord.create({
        data: {
          studentId,
          rosterId: null,
          observerId: adviserId,
          sectionId: section.id,
          observationDatetime: daysAgo(42, 9, 20),
          descriptionOfLocation: `Room 203, ${section.name} classroom`,
          descriptionOfIncident:
            "Mikaela has been absent from first-period classes for two weeks. On most days she arrives " +
            "after recess carrying her younger sister, whose school in Dahican has suspended classes " +
            "after the typhoon. She asks to copy missed notes and stays after class to catch up but " +
            "cannot bring home the textbooks.",
          classPerformance:
            "Written-work scores dropped from the 87–90 range to 76–79 this quarter. Two performance " +
            "tasks were submitted late because she cannot study at home; she has no device of her own.",
          attendanceSummary:
            "Eight unexcused absences this quarter and four tardies. The guardian was reached once and " +
            "explained that the family's house was damaged and the learner now helps at home by day.",
          notesRecommendationsActions:
            "Referred for ADM consultation. Recommend home-based modular delivery for the rest of the " +
            "quarter, weekly module tracking by the adviser, and a loaned tablet so she can study in " +
            "the evening. Coordinator to validate the home situation.",
          category: "attendance",
          confidentialityLevel: "restricted",
          termId: term.id,
          signedBy: adviserId,
          signedAt: daysAgo(42, 16, 10),
          signatureImageUrl: SIGNATURE_DATA_URL,
        },
        select: { id: true },
      })
    ).id;

  if (!referral) {
    referral = await prisma.referral.create({
      data: {
        anecdotalRecordId: anecdoteId,
        referredToRole: "adm_coordinator",
        referredBy: adviserId,
        reason:
          "ADM consultation — family affected by the typhoon; learner caregivers for a younger sibling " +
          "and needs home-based modular delivery with a loaned device.",
        consultReviewer: "guidance_counselor",
        consultReviewedAt: daysAgo(40, 10, 15),
        referralFormReady: true,
        status: "in_progress",
        priority: "high",
        intakeNotes:
          "Guidance reviewed the anecdote and the attendance sheet. This is a family disruption, not " +
          "truancy; endorsed to ADM with a recommendation for device support.",
        acceptedAt: daysAgo(39, 9, 5),
        notes: "Guardian reached by phone; she agreed to a school conference and a home visit.",
        studentId,
        rosterId: null,
        termId: term.id,
      },
      select: { id: true },
    });
  }

  // ---- 3. Principal-signed ADM case (the attendance-exemption switch) ----
  let admProfile = await prisma.admLearnerProfile.findFirst({
    where: { referralId: referral.id },
    select: { id: true },
  });
  const caseData = {
    termId: term.id,
    stage: "enrollment_monitoring" as const,
    eligibilityStatus: "eligible" as const,
    preparedBy: adm.id,
    approvedBy: principal.id,
    approvedAt: daysAgo(18, 11, 20),
    returnedAt: null,
    returnReason: null,
    certificationDetails: {
      recommendation:
        "Home-based ADM with modular delivery for the rest of the quarter. Weekly module tracking by " +
        "the adviser, a loaned tablet for evening study, and a review at the end of the term.",
      certifiedBy: adm.id,
      certifiedAt: daysAgo(19, 15, 40).toISOString(),
      eligibilityBasis: {
        parentMeetingAttended: true,
        homeVisitationConducted: true,
        documentsVerified: ["REFERRAL_FORM", "ANECDOTAL_REPORT", "MINUTES_OF_MEETING", "HV_FORM"],
      },
    },
  };
  admProfile = admProfile
    ? await prisma.admLearnerProfile.update({
        where: { id: admProfile.id },
        data: caseData,
        select: { id: true },
      })
    : await prisma.admLearnerProfile.create({
        data: { studentId, referralId: referral.id, ...caseData },
        select: { id: true },
      });

  // ---- 4. Parent meeting + invitees ----
  const meetingAt = daysAgo(24, 10, 0);
  let meeting = await prisma.admParentMeeting.findFirst({
    where: { admLearnerProfileId: admProfile.id, meetingDatetime: meetingAt },
    select: { id: true },
  });
  if (!meeting) {
    meeting = await prisma.admParentMeeting.create({
      data: {
        admLearnerProfileId: admProfile.id,
        recordedBy: adm.id,
        meetingDatetime: meetingAt,
        venue: "school",
        attended: true,
        parentConfirmedAt: daysAgo(25, 16, 30),
        minutesOfMeeting:
          "1. Coordinator explained the ADM program: modular delivery, weekly tracking, device on loan.\n" +
          "2. Guardian confirmed the house damage and the learner's daytime caregiving.\n" +
          "3. Agreed study window: 7–9 p.m. daily; outputs passed to the adviser every Friday.\n" +
          "4. Tablet loan discussed; guardian signed the borrower's slip.\n" +
          "5. Home visit scheduled for the following week.\n" +
          "6. Review at the end of the quarter against the adviser's module report.",
        attendanceLogbookRef: "ADM-LB-2026-0152",
        attendees: [
          { name: GUARDIAN, role: "parent_guardian" },
          { name: adm.fullName, role: "other", userId: adm.id },
          { name: adviser.fullName, role: "teacher", userId: adviserId },
          { name: guidance.fullName, role: "guidance_counselor", userId: guidance.id },
          { name: FULL_NAME, role: "student", userId: studentId },
        ],
      },
      select: { id: true },
    });
  }
  for (const invitee of [adviserId, guidance.id, nurse.id]) {
    await prisma.admMeetingInvitee.upsert({
      where: { meetingId_userId: { meetingId: meeting.id, userId: invitee } },
      update: {},
      create: { meetingId: meeting.id, userId: invitee, invitedAt: daysAgo(27, 8, 45) },
    });
  }

  // ---- 5. Home visitation ----
  const hasHomeVisit = await prisma.homeVisitationRecord.findFirst({
    where: { studentId, referralId: referral.id },
    select: { id: true },
  });
  if (!hasHomeVisit) {
    await prisma.homeVisitationRecord.create({
      data: {
        studentId,
        referralId: referral.id,
        personVisited: `${GUARDIAN} (mother) and the learner`,
        homeCondition:
          "Two-room house in Purok 5 with a tarpaulin patch on the roof after the typhoon. Electricity " +
          "is connected; the learner shares a table lamp with her siblings.",
        familyCondition:
          "Mother does laundry work by day; father is a fisherman and is often at sea. Three younger " +
          "siblings, one still in elementary school. The learner prepares meals and tutors the youngest.",
        agreements:
          "Study window 7–9 p.m. daily; modules kept in the provided envelope; guardian to text the " +
          "adviser every Friday; coordinator to issue the tablet within one week.",
        parentSignature: SIGNATURE_DATA_URL,
        studentSignature: SIGNATURE_DATA_URL,
        certificationBy: adm.id,
        termId: term.id,
        confidentialityLevel: "restricted",
      },
    });
  }

  // ---- 6. Evidence forms ----
  const haveForms = new Set(
    (
      await prisma.admForm.findMany({
        where: { admLearnerProfileId: admProfile.id },
        select: { formType: true },
      })
    ).map((f) => f.formType),
  );
  const formUrls: Record<keyof typeof FORM_TITLES, string> = {
    REFERRAL_FORM: `${DRIVE}/gcform03-santiago.pdf`,
    ANECDOTAL_REPORT: `${DRIVE}/anecdotal-santiago.pdf`,
    MINUTES_OF_MEETING: `${DRIVE}/adm-minutes-2026-0152.pdf`,
    HV_FORM: `${DRIVE}/adm-home-visitation-santiago.pdf`,
    CERTIFICATION: `${DRIVE}/adm-certification-santiago.pdf`,
    PRINCIPAL_SIGNAGE: SIGNATURE_DATA_URL,
  };
  for (const formType of Object.keys(FORM_TITLES) as Array<keyof typeof FORM_TITLES>) {
    if (haveForms.has(formType)) continue;
    await prisma.admForm.create({
      data: {
        admLearnerProfileId: admProfile.id,
        formType,
        title: FORM_TITLES[formType],
        fileUrl: formUrls[formType],
        status: "verified",
        uploadedBy: formType === "PRINCIPAL_SIGNAGE" ? principal.id : adm.id,
        uploadedAt: daysAgo(formType === "PRINCIPAL_SIGNAGE" ? 18 : 30, 10),
        notes: "Seeded ADM evidence.",
      },
    });
  }

  // ---- 7. Modules (mixed submission) ----
  const moduleCount = await prisma.admModule.count({ where: { admLearnerProfileId: admProfile.id } });
  if (moduleCount === 0) {
    for (const [index, module] of MODULES.entries()) {
      await prisma.admModule.create({
        data: {
          admLearnerProfileId: admProfile.id,
          moduleName: module.name,
          releaseDate: daysAgo(21 - index * 7, 8),
          dueDate: daysAgo(14 - index * 7, 17),
          submitted: module.submitted,
          submissionDate: module.submitted ? daysAgo(15 - index * 7, 19) : null,
          submissionUrl: module.submitted ? `${DRIVE}/module-${index + 1}-answered.pdf` : null,
          studentSubmissionUrl: module.submitted ? `${DRIVE}/module-${index + 1}-santiago.pdf` : null,
          remarks: module.submitted ? "Received and checked." : "Released; due end of the week.",
          recordedBy: adviserId,
        },
      });
    }
  }

  // ---- 8. Device on loan ----
  const deviceSerial = "ZNT-ADM-2026-0512";
  const hasDevice = await prisma.admDevice.findFirst({
    where: { admLearnerProfileId: admProfile.id, deviceSerial },
    select: { id: true },
  });
  if (!hasDevice) {
    await prisma.admDevice.create({
      data: {
        admLearnerProfileId: admProfile.id,
        deviceType: "Learning tablet · 10.1\" Android 14, 64GB",
        deviceSerial,
        issuedBy: adm.id,
        issuedDate: daysAgo(17, 9, 50),
        conditionNotes:
          "Unit in good condition; pre-loaded with the offline module pack. Borrower's slip signed by " +
          "the guardian.",
      },
    });
  }

  // ---- 9. Case audit trail (the desks' history panels) ----
  const auditRows = [
    {
      userId: adviserId,
      actionType: "anecdotal_edit" as const,
      sourceTable: "anecdotal_records",
      sourceId: anecdoteId,
      reason: `${AUDIT_PREFIX}anecdotal record filed and adviser-signed (attendance)`,
      createdAt: daysAgo(42, 16, 12),
    },
    {
      userId: guidance.id,
      actionType: "referral_adm_initiated" as const,
      sourceTable: "referrals",
      sourceId: referral.id,
      reason: `${AUDIT_PREFIX}ADM consultation endorsed to the coordinator after guidance review`,
      createdAt: daysAgo(39, 9, 6),
    },
    {
      userId: adm.id,
      actionType: "adm_edit" as const,
      sourceTable: "adm_learner_profiles",
      sourceId: admProfile.id,
      reason: `${AUDIT_PREFIX}parent meeting logged (attended) — ADM-LB-2026-0152`,
      createdAt: daysAgo(24, 11, 35),
    },
    {
      userId: adm.id,
      actionType: "adm_edit" as const,
      sourceTable: "adm_learner_profiles",
      sourceId: admProfile.id,
      reason: `${AUDIT_PREFIX}coordinator certification created and endorsed to the Principal`,
      createdAt: daysAgo(19, 15, 45),
    },
    {
      userId: principal.id,
      actionType: "adm_edit" as const,
      sourceTable: "adm_learner_profiles",
      sourceId: admProfile.id,
      reason: `${AUDIT_PREFIX}Principal signed — ADM approved, case moved to enrollment monitoring`,
      createdAt: daysAgo(18, 11, 25),
    },
  ];
  for (const row of auditRows) {
    const exists = await prisma.auditLog.findFirst({ where: { reason: row.reason }, select: { id: true } });
    if (!exists) await prisma.auditLog.create({ data: { ...row } });
  }

  console.log(`Seeded 1 registered ADM learner in ${schoolYear.name} · Term ${term.termNumber}:`);
  console.log(`  ${FULL_NAME} (LRN ${LRN}) · ${section.name} (G${section.gradeLevel.slice(1)})`);
  console.log(`  Login: ${EMAIL} / ${PASSWORD}`);
  console.log(`  Adviser: ${adviser.fullName}`);
  console.log(`  Case ${admProfile.id} · stage enrollment_monitoring · approved by ${principal.fullName}`);
  console.log(`  Attendance exemption: active · parent meeting attended · home visit on file`);
  console.log(`  Modules ${MODULES.filter((m) => m.submitted).length}/${MODULES.length} submitted · device ${deviceSerial} issued`);
  console.log(`  Roster ${roster.id} · referral ${referral.id} · link code ${linkCode}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
