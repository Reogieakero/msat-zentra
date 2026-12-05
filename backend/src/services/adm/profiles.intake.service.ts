import argon2 from "argon2";
import crypto from "crypto";
import { prisma } from "../../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutNotification, fanoutToRole, notifyLearnerAudience } from "../../lib/notify.js";
import { actorName, ensureAdmForm } from "../../modules/adm/adm.repository.js";
import { evaluateAdmEligibility } from "../adm.js";
import { mascotForUnique, sectionTakenMascots } from "../mascot.js";
import type { AdmContext } from "./adm.types.js";

export interface CreateProfileInput {
  studentId?: string;
  referralId: string;
  termId: string;
  certificationDetails?: Record<string, unknown>;
}

export async function createProfile(ctx: AdmContext, input: CreateProfileInput) {
  const referral = await prisma.referral.findUnique({
    where: { id: input.referralId },
    include: {
      student: { select: { userId: true, user: { select: { fullName: true } } } },
      roster: {
        select: { lrn: true, fullName: true, gradeLevel: true, sectionId: true, mascot: true },
      },
    },
  });
  if (!referral) throw new AppError(404, "REFERRAL_NOT_FOUND", "Referral required for ADM profile");

  if (referral.referredToRole !== "adm_coordinator") {
    throw new AppError(400, "NOT_ADM_REFERRAL", "Only referrals directed to the ADM Coordinator can become ADM cases");
  }

  // A referral owns exactly one ADM case. The create-profile action is
  // reachable from the referrals board, the case page and the detail drawer,
  // so a slow/double submit used to mint a second, empty profile for the same
  // referral — the newer row then shadowed the real case (which already held
  // the attended meeting and certification) and every desk showed it stuck at
  // "Parent meeting needed". Reuse the existing case and sweep any booking
  // still filed against the referral instead of creating a duplicate.
  const existingProfile = await prisma.admLearnerProfile.findFirst({
    where: { referralId: referral.id },
    orderBy: { createdAt: "asc" },
  });
  if (existingProfile) {
    await prisma.admParentMeeting.updateMany({
      where: { referralId: referral.id },
      data: { admLearnerProfileId: existingProfile.id, referralId: null },
    });
    return { profile: existingProfile, provisioned: false };
  }

  let studentId = input.studentId;
  let provisioned = false;
  if (studentId) {

    if (referral.student?.userId !== studentId) {
      throw new AppError(400, "STUDENT_MISMATCH", "Student account does not match this referral");
    }
  } else if (referral.student?.userId) {
    studentId = referral.student.userId;
  } else if (referral.roster) {

    const roster = referral.roster;
    const existing = await prisma.studentProfile.findUnique({
      where: { lrn: roster.lrn },
      select: { userId: true },
    });
    if (existing) {
      studentId = existing.userId;
    } else {
      const email = `${roster.lrn}@adm-provisioned.local`;
      const stray = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
      let userId: string;
      if (stray) {
        userId = stray.id;
      } else {

        const passwordHash = await argon2.hash(crypto.randomBytes(32).toString("hex"));
        const user = await prisma.user.create({
          data: {
            email,
            passwordHash,
            role: "student",
            fullName: roster.fullName,
            lrn: roster.lrn,
          },
        });
        userId = user.id;
      }
      const taken = await sectionTakenMascots(prisma, roster.sectionId);
      await prisma.studentProfile.create({
        data: {
          userId,
          lrn: roster.lrn,
          // Keep the mascot the learner already wears on the roster/advisory
          // lists; re-picking here could hand the new account a different
          // character and make the referrals desk disagree with every other desk.
          mascot: roster.mascot ?? mascotForUnique(roster.fullName, roster.lrn, taken),
          gradeLevel: roster.gradeLevel,
          sectionId: roster.sectionId,
        },
      });
      studentId = userId;
      provisioned = true;
    }
  } else {
    throw new AppError(400, "NO_STUDENT", "Referral has neither an account nor a roster enlistment");
  }

  const me = ctx.userId;
  const profile = await prisma.$transaction(async (tx) => {
    // A parent meeting already logged against the referral as attended is the
    // parent-meeting stage, so the profile must start at certification. Hard-
    // coding `meeting_parents` used to drop that progress (the case regressed
    // to "booked"/parent-meeting right after the profile was created).
    const attendedOnReferral = await tx.admParentMeeting.count({
      where: { referralId: referral.id, attended: true },
    });
    const stage = attendedOnReferral > 0 ? "certification" : "meeting_parents";
    const created = await tx.admLearnerProfile.create({
      data: {
        studentId: studentId as string,
        referralId: referral.id,
        termId: input.termId,
        ...(input.certificationDetails !== undefined
          ? { certificationDetails: input.certificationDetails as Prisma.InputJsonValue }
          : {}),

        stage,

        eligibilityStatus: "pending",
        preparedBy: me,
      },
    });

    await tx.admParentMeeting.updateMany({
      where: { referralId: referral.id },
      data: { admLearnerProfileId: created.id, referralId: null },
    });

    await ensureAdmForm(created.id, "REFERRAL_FORM", "Referral form", me, tx);
    if (referral.anecdotalRecordId) {
      await ensureAdmForm(created.id, "ANECDOTAL_REPORT", "Anecdotal report", me, tx);
    }
    if (attendedOnReferral > 0) {
      await ensureAdmForm(created.id, "MINUTES_OF_MEETING", "Minutes of meeting", me, tx);
    }

    if (stage === "certification") {
      const [forms, meetings] = await Promise.all([
        tx.admForm.findMany({
          where: { admLearnerProfileId: created.id },
          select: { formType: true, status: true },
        }),
        tx.admParentMeeting.findMany({
          where: { admLearnerProfileId: created.id },
          select: { attended: true },
        }),
      ]);
      const eligibilityStatus = evaluateAdmEligibility({
        stage: "certification",
        forms,
        parentMeetings: meetings,
      });
      return tx.admLearnerProfile.update({
        where: { id: created.id },
        data: { eligibilityStatus },
      });
    }
    return created;
  });
  await writeAudit({ userId: me, actionType: "adm_edit", sourceTable: "adm_learner_profiles", sourceId: profile.id, reason: provisioned ? "ADM learner profile created (student auto-provisioned from roster)" : "ADM learner profile created" });

  const studentName =
    referral.student?.user?.fullName ??
    referral.roster?.fullName ??
    "your student";
  const actor = await actorName(me);
  const nextStep =
    profile.stage === "certification"
      ? "the parent meeting is on file, so the case is at recommendation & certification"
      : "the case is now at the parent-meeting stage";
  if (referral.referredBy !== me) {
    void fanoutNotification({
      userId: referral.referredBy,
      sourceTable: "referrals",
      action: "status",
      message: `${actor} created the learner profile for ${studentName} — ${nextStep}.`,
      sourceId: referral.id,
    });
  }

  void fanoutToRole("adm_coordinator", {
    sourceTable: "referrals",
    action: "status",
    message: `Learner profile created — ${nextStep}.`,
    sourceId: referral.id,
    excludeUserId: me,
    messageFor: (r) =>
      `${actor} created the learner profile for ${studentName} — sent to you, ${r.fullName}; ${nextStep}.`,
  });
  void notifyLearnerAudience({
    studentId: profile.studentId,
    sourceTable: "adm_learner_profiles",
    action: "learner_open",
    studentMessage: () => "An ADM support case was opened for you.",
    guardianMessage: (learnerName) =>
      `An ADM support case was opened for ${learnerName}.`,
  });
  return { profile, provisioned };
}
