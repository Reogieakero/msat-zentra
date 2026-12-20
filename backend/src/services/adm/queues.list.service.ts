import { prisma } from "../../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { AdmStage } from "../adm.js";
import { ELIGIBILITY_LABEL, ENROLLED_STAGES, GRADE_LABEL, RECENT_APPROVAL_DAYS, REFERRAL_STAGES } from "../../modules/adm/adm.repository.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedLearnerRows,
} from "../../lib/learnerVisibility.js";
import type { AdmContext } from "./adm.types.js";

export async function listReferrals(ctx: AdmContext) {
  const archivedLearners = await archivedAdvisoryLearnerIds();
  const profiles = await prisma.admLearnerProfile.findMany({
    where: {
      ...(archivedLearners.studentIds.length > 0
        ? { studentId: { notIn: archivedLearners.studentIds } }
        : {}),
      ...(ctx.schoolYearId ? { term: { schoolYearId: ctx.schoolYearId } } : {}),
    },
    include: {
      student: { include: { user: true } },
      preparedByUser: true,
    },
    orderBy: { id: "asc" },
  });
  const out = profiles.map((p) => {
    const signed = !!p.approvedBy;
    const base = {
      id: p.id,
      lrn: p.student.lrn,
      student: p.student.user.fullName,
      grade: GRADE_LABEL[p.student.gradeLevel] ?? p.student.gradeLevel,
      status: signed ? "signed" : "pending_signature",
      eligibility: ELIGIBILITY_LABEL[p.eligibilityStatus] ?? p.eligibilityStatus,
      preparedBy: p.preparedByUser.fullName,
    };

    return ctx.role === "principal" ? base : { ...base, studentId: p.studentId };
  });
  return out;
}

export interface AllReferralsQuery {
  page: number;
  limit: number;
  q: string;
  stageParam: string;
  eligibilityParam: string;
}

export async function listAllReferrals(ctx: AdmContext, query: AllReferralsQuery) {
  const { page, limit, q, stageParam, eligibilityParam } = query;
  const skip = (page - 1) * limit;
  // Archived (adviser soft-deleted) learners are hidden everywhere until the
  // adviser restores them — cases, pre-profile referrals and counts alike.
  const archivedLearners = await archivedAdvisoryLearnerIds();
  const archivedRows = excludeArchivedLearnerRows(archivedLearners);
  // The desk follows the school year picked in Settings: cases and pre-profile
  // referrals belong to the year of the term they were filed in.
  const yearProfileWhere: Prisma.AdmLearnerProfileWhereInput = ctx.schoolYearId
    ? { term: { schoolYearId: ctx.schoolYearId } }
    : {};
  const yearReferralWhere: Prisma.ReferralWhereInput = ctx.schoolYearId
    ? { term: { schoolYearId: ctx.schoolYearId } }
    : {};
  const notArchivedProfile: Prisma.AdmLearnerProfileWhereInput = {
    ...(archivedLearners.studentIds.length > 0
      ? { studentId: { notIn: archivedLearners.studentIds } }
      : {}),
    ...yearProfileWhere,
  };
  const ACTIVE_STAGES: AdmStage[] = [...REFERRAL_STAGES, "consultation", ...ENROLLED_STAGES];
  const stageFilter: AdmStage | "" =
    stageParam && (ACTIVE_STAGES as string[]).includes(stageParam)
      ? (stageParam as AdmStage)
      : "";

  const eligibilityFilter: "pending" | "eligible" | "ineligible" | "" =
    eligibilityParam === "pending" ||
    eligibilityParam === "eligible" ||
    eligibilityParam === "ineligible"
      ? eligibilityParam
      : "";

  const recentApprovalWhere: Prisma.AdmLearnerProfileWhereInput = {
    stage: { in: ENROLLED_STAGES },
    approvedAt: {
      gte: new Date(Date.now() - RECENT_APPROVAL_DAYS * 86_400_000),
    },
  };
  const effectiveStageFilter: AdmStage | { in: AdmStage[] } =
    stageFilter === "principal_approval" && ctx.role === "principal"
      ? { in: ["principal_approval", "enrollment_monitoring"] as AdmStage[] }
      : (stageFilter as AdmStage);

  // The coordinator desk only surfaces cases the nurse / guidance counselor
  // endorsed — never every ADM case, and never the enrolled / monitoring /
  // completed stages. The principal desk keeps the full view.
  const coordinatorIntake = ctx.role === "adm_coordinator";
  // "Endorsed" differs per reviewer. The clinic completes `referralFormReady`
  // before it can forward, so a form-ready clinic case is a real hand-off.
  // Guidance's consultation review *is* the endorsement — it has no separate
  // referral-form step — and its queue also picks up referrals filed with no
  // reviewer chosen, which keep `consultReviewer: null`.
  const endorsedReviewerWhere: Prisma.ReferralWhereInput = {
    OR: [
      { consultReviewer: "nurse", referralFormReady: true },
      { consultReviewer: "guidance_counselor" },
      { consultReviewer: null },
    ],
  };
  // A profile only exists once the coordinator has taken the case in, so the
  // status doesn't need re-checking there (a closed case must stay visible for
  // the enrolled/monitoring counters).
  const endorsedProfileReferralWhere: Prisma.ReferralWhereInput = endorsedReviewerWhere;
  // A pre-profile (early) referral only reached the coordinator after an
  // endorsement, which always flips it off `pending`; a rejection parks it at
  // `dismissed`, and those withdrawn rows stay off the desk.
  const endorsedEarlyReferralWhere: Prisma.ReferralWhereInput = {
    AND: [
      endorsedReviewerWhere,
      { status: { notIn: ["pending", "dismissed"] } },
    ],
  };
  // No profile exists at the "consultation" stage (forwards live as pre-profile
  // referrals), so a consultation filter matches zero profiles. Any stage
  // outside the coordinator-readable set also matches zero. The enrolled stages
  // (enrollment_monitoring / completion) are readable here so the coordinator's
  // Enrolled page works; the endorsed-referral filter below still scopes them
  // to real pipeline cases.
  const coordinatorReadableStages = [...REFERRAL_STAGES, ...ENROLLED_STAGES];
  const coordinatorStageWhere: Prisma.AdmLearnerProfileWhereInput["stage"] =
    stageFilter === ""
      ? { in: REFERRAL_STAGES }
      : (coordinatorReadableStages as string[]).includes(stageFilter)
        ? effectiveStageFilter
        : { in: [] as AdmStage[] };

  const qProfileWhere: Prisma.AdmLearnerProfileWhereInput["OR"] = q
    ? [
        { student: { user: { fullName: { contains: q, mode: "insensitive" as const } } } },
        { student: { lrn: { contains: q } } },
        { id: { contains: q } },
      ]
    : undefined;

  // The principal desk also keeps cases it returned for revision, even though
  // they now sit at the coordinator's certification desk — the "Returned" lane
  // needs them until re-certification clears the marker.
  const principalReturnedWhere: Prisma.AdmLearnerProfileWhereInput | null =
    ctx.role === "principal" && stageFilter === "principal_approval"
      ? {
          OR: [
            { stage: { in: ["principal_approval", ...ENROLLED_STAGES] } },
            { stage: "certification", returnedAt: { not: null } },
          ],
        }
      : null;

  const where: Prisma.AdmLearnerProfileWhereInput = coordinatorIntake
    ? {
        stage: coordinatorStageWhere,
        referral: endorsedProfileReferralWhere,
        ...notArchivedProfile,
        ...(eligibilityFilter ? { eligibilityStatus: eligibilityFilter } : {}),
        ...(qProfileWhere ? { OR: qProfileWhere } : {}),
      }
    : {
        ...(principalReturnedWhere
          ? { AND: [principalReturnedWhere] }
          : stageFilter && stageFilter !== "consultation"
            ? { stage: effectiveStageFilter }
            : stageFilter === ""
              ? { OR: [{ stage: { in: REFERRAL_STAGES } }, recentApprovalWhere] }
              : { OR: [recentApprovalWhere] }),
        ...notArchivedProfile,
        ...(eligibilityFilter ? { eligibilityStatus: eligibilityFilter } : {}),
        ...(qProfileWhere ? { OR: qProfileWhere } : {}),
      };

  const includeEarly =
    (!stageFilter || stageFilter === "consultation") &&
    (!eligibilityFilter || eligibilityFilter === "pending");

  const qReferralWhere: Prisma.ReferralWhereInput["OR"] = q
    ? [
        { student: { user: { fullName: { contains: q, mode: "insensitive" as const } } } },
        { student: { lrn: { contains: q } } },
        { roster: { fullName: { contains: q, mode: "insensitive" as const } } },
        { roster: { lrn: { contains: q } } },
        { id: { contains: q } },
      ]
    : undefined;

  const earlyWhere: Prisma.ReferralWhereInput = coordinatorIntake
    ? {
        referredToRole: "adm_coordinator",
        admProfiles: { none: {} },
        ...endorsedEarlyReferralWhere,
        ...yearReferralWhere,
        ...archivedRows,
        ...(qReferralWhere ? { OR: qReferralWhere } : {}),
      }
    : {
        referredToRole: "adm_coordinator",
        admProfiles: { none: {} },
        NOT: {
          status: "pending",
          consultReviewer: { in: ["nurse", "guidance_counselor"] },
        },
        ...yearReferralWhere,
        ...archivedRows,
        ...(qReferralWhere ? { OR: qReferralWhere } : {}),
      };

  const referredWhere: Prisma.AdmLearnerProfileWhereInput = coordinatorIntake
    ? { stage: { in: REFERRAL_STAGES }, referral: endorsedProfileReferralWhere, ...notArchivedProfile }
    : { stage: { in: REFERRAL_STAGES }, ...notArchivedProfile };

  const useDbPaging = !includeEarly;
  const [profileItems, stageGroups, totalReferredProfiles, earlyItems, totalProfiles] = await Promise.all([
    prisma.admLearnerProfile.findMany({
      where,
      include: {
        student: {
          select: {
            lrn: true,
            gradeLevel: true,
            mascot: true,
            user: { select: { fullName: true } },
            // The section's grade is the current grade; StudentProfile.gradeLevel
            // is the registration-time grade and can go stale after a transfer.
            section: { select: { id: true, name: true, gradeLevel: true } },
          },
        },

        referral: {
          select: {
            anecdotalRecordId: true,
            status: true,
            consultReviewer: true,
            // Category drives the anecdotal folder colour in the forms overlay.
            anecdotalRecord: { select: { category: true } },
          },
        },
        preparedByUser: { select: { fullName: true } },
        forms: { orderBy: { uploadedAt: "desc" }, take: 8 },

        parentMeetings: {
          orderBy: { meetingDatetime: "desc" },
          take: 1,
          include: { invitees: { select: { userId: true } } },
        },

        modules: { select: { submitted: true } },
      },

      orderBy: [
        { approvedAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      ...(useDbPaging ? { skip, take: limit } : {}),
    }),
    prisma.admLearnerProfile.groupBy({
      by: ["stage"],
      where: referredWhere,
      _count: { _all: true },
    }),
    prisma.admLearnerProfile.count({ where: referredWhere }),
    includeEarly
      ? prisma.referral.findMany({
          where: earlyWhere,
          include: {
            student: {
              select: {
                lrn: true,
                gradeLevel: true,
                mascot: true,
                user: { select: { fullName: true } },
                section: { select: { name: true, gradeLevel: true } },
              },
            },
            roster: {
              select: {
                lrn: true,
                fullName: true,
                gradeLevel: true,
                mascot: true,
                section: { select: { name: true, gradeLevel: true } },
              },
            },
            referredByUser: { select: { fullName: true } },
            anecdotalRecord: { select: { observationDatetime: true, category: true } },
          },
          orderBy: { id: "desc" },
        })
      : Promise.resolve([]),
    useDbPaging
      ? prisma.admLearnerProfile.count({ where })
      : Promise.resolve(0),
  ]);

  // Module progress spans the case's own AdmModule rows and the section-wide
  // ADM modules the adviser released from the Modules desk (kind: "adm").
  // Same merge the teacher/ADM case desk uses, so the numbers match everywhere.
  const sectionIds = [
    ...new Set(
      profileItems
        .map((p) => p.student.section?.id)
        .filter((v): v is string => !!v),
    ),
  ];
  const profileStudentIds = profileItems.map((p) => p.studentId);
  // Section ADM modules are term-scoped, so the merge must read only the term
  // each case was filed in — never another term's modules.
  const profileTermIds = [
    ...new Set(profileItems.map((p) => p.termId).filter((v): v is string => !!v)),
  ];
  const sectionModules = sectionIds.length && profileTermIds.length
    ? await prisma.advisoryModule.findMany({
        where: {
          sectionId: { in: sectionIds },
          kind: "adm",
          termId: { in: profileTermIds },
        },
        select: { id: true, sectionId: true, termId: true },
      })
    : [];
  const sectionSubmissions =
    sectionModules.length && profileStudentIds.length
      ? await prisma.advisoryModuleSubmission.findMany({
          where: {
            moduleId: { in: sectionModules.map((m) => m.id) },
            studentId: { in: profileStudentIds },
            submitted: true,
          },
          select: { moduleId: true, studentId: true },
        })
      : [];
  // The roster keeps the learner's original mascot pick; the account profile can
  // carry a different character (profiles created before the mascot was copied
  // over, or a student re-pick). Both the referrals and the enrolled desks read
  // this list, so the roster pick wins for enlisted learners — otherwise the
  // same learner wears two different mascots across the two desks.
  const rosterLrns = [
    ...new Set(
      [
        ...profileItems.map((p) => p.student.lrn),
        ...earlyItems.map((r) => r.student?.lrn ?? r.roster?.lrn),
      ].filter((v): v is string => !!v),
    ),
  ];
  const rosterMascotByLrn = new Map<string, string>();
  if (rosterLrns.length > 0) {
    const rosterMascots = await prisma.studentRoster.findMany({
      where: { lrn: { in: rosterLrns }, mascot: { not: null } },
      select: { lrn: true, mascot: true },
      orderBy: { createdAt: "desc" },
    });
    for (const r of rosterMascots) {
      if (r.mascot && !rosterMascotByLrn.has(r.lrn)) {
        rosterMascotByLrn.set(r.lrn, r.mascot);
      }
    }
  }

  const sectionByModule = new Map(sectionModules.map((m) => [m.id, m]));
  const sectionModuleCount = new Map<string, number>();
  for (const m of sectionModules) {
    const key = `${m.sectionId}:${m.termId}`;
    sectionModuleCount.set(key, (sectionModuleCount.get(key) ?? 0) + 1);
  }
  const sectionSubmittedCount = new Map<string, number>();
  for (const s of sectionSubmissions) {
    const mod = sectionByModule.get(s.moduleId);
    if (!mod || !s.studentId) continue;
    const key = `${s.studentId}:${mod.sectionId}:${mod.termId}`;
    sectionSubmittedCount.set(key, (sectionSubmittedCount.get(key) ?? 0) + 1);
  }

  const countsByStage: Record<string, number> = {};
  for (const g of stageGroups) countsByStage[g.stage] = g._count?._all ?? 0;
  countsByStage.consultation = (countsByStage.consultation ?? 0) + earlyItems.length;

  const totalReferred = totalReferredProfiles + earlyItems.length;

  // "Need review by ADM" = endorsed hand-offs still waiting for intake. The
  // consultation bucket above also holds withdrawn (dismissed/resolved)
  // referrals, so it cannot be used as the desk's actionable count.
  const needsReview = coordinatorIntake
    ? earlyItems.filter(
        (r) => r.status !== "resolved" && r.status !== "dismissed",
      ).length
    : 0;

  const profileRows = profileItems.map((p) => {
    const stage = p.stage;
    const latestMeeting = (p as unknown as { parentMeetings?: { id: string; meetingDatetime: Date; venue: string; attended: boolean; parentConfirmedAt: Date | null; invitees?: { userId: string }[] }[] }).parentMeetings?.[0] ?? null;
    // Prefer the section's grade — StudentProfile.gradeLevel is set at
    // registration and can be stale after a mid-year transfer.
    const currentGradeLevel =
      p.student.section?.gradeLevel ?? p.student.gradeLevel;
    const sectionId = p.student.section?.id ?? null;
    const caseSubmitted = p.modules.filter((m) => m.submitted).length;
    const sectionSubmitted = sectionId
      ? (sectionSubmittedCount.get(`${p.studentId}:${sectionId}:${p.termId}`) ?? 0)
      : 0;
    const sectionTotal = sectionId
      ? (sectionModuleCount.get(`${sectionId}:${p.termId}`) ?? 0)
      : 0;
    const base = {
      id: p.id,
      lrn: p.student.lrn,
      student: p.student.user.fullName,
      grade: GRADE_LABEL[currentGradeLevel] ?? currentGradeLevel,
      mascot: rosterMascotByLrn.get(p.student.lrn) ?? p.student.mascot ?? null,
      section: p.student.section?.name ?? "",
      anecdotalRecordId: p.referral?.anecdotalRecordId ?? null,
      anecdotalCategory: p.referral?.anecdotalRecord?.category ?? null,
      stage,
      eligibilityStatus:
        p.eligibilityStatus === "eligible"
          ? ("eligible" as const)
          : p.eligibilityStatus === "ineligible"
          ? ("ineligible" as const)
          : ("pending" as const),
      preparedBy: p.preparedByUser.fullName,
      datePrepared: p.createdAt ? p.createdAt.toISOString().slice(0, 10) : null,
      approvedBy: p.approvedBy ? "Principal" : null,
      approvalDate: p.approvedAt ? p.approvedAt.toISOString().slice(0, 10) : null,
      approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
      returnedAt: p.returnedAt ? p.returnedAt.toISOString().slice(0, 10) : null,
      returnReason: p.returnReason ?? null,

      referralStatus: p.referral?.status ?? null,

      consultReviewer: p.referral?.consultReviewer ?? null,
      forms: p.forms.map((f) => ({
        id: f.id,
        formType: f.formType,
        title: f.title,
        status: f.status,
        // Principal signage stores the drawn signature as a PNG data URL.
        fileUrl: f.fileUrl ?? null,
        notes: f.notes ?? null,
        uploadedAt: f.uploadedAt ? f.uploadedAt.toISOString() : null,
      })),
      meeting: latestMeeting
        ? {
            id: latestMeeting.id,
            datetime: latestMeeting.meetingDatetime.toISOString(),
            venue: latestMeeting.venue,
            attended: latestMeeting.attended,
            parentConfirmedAt: latestMeeting.parentConfirmedAt
              ? latestMeeting.parentConfirmedAt.toISOString()
              : null,
            inviteeIds: (latestMeeting.invitees ?? []).map((i) => i.userId),
          }
        : null,

      modulesSubmitted: caseSubmitted + sectionSubmitted,
      modulesTotal: p.modules.length + sectionTotal,
    };

    return ctx.role === "principal" ? base : { ...base, studentId: p.studentId };
  });

  const endorsedAtById = new Map<string, string>();
  if (earlyItems.length > 0) {
    const endorseLogs = await prisma.auditLog.findMany({
      where: {
        sourceTable: "referrals",
        sourceId: { in: earlyItems.map((r) => r.id) },
      },
      select: { sourceId: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    for (const log of endorseLogs) {
      if (!endorsedAtById.has(log.sourceId)) {
        endorsedAtById.set(log.sourceId, log.createdAt.toISOString());
      }
    }
  }

  const meetingByReferralId = new Map<string, { id: string; datetime: string; venue: string; attended: boolean; parentConfirmedAt: string | null; inviteeIds: string[] }>();
  if (earlyItems.length > 0) {
    const referralMeetings = await prisma.admParentMeeting.findMany({
      where: { referralId: { in: earlyItems.map((r) => r.id) } },
      include: { invitees: { select: { userId: true } } },
      orderBy: { meetingDatetime: "desc" },
    });
    for (const m of referralMeetings) {
      if (m.referralId && !meetingByReferralId.has(m.referralId)) {
        meetingByReferralId.set(m.referralId, {
          id: m.id,
          datetime: m.meetingDatetime.toISOString(),
          venue: m.venue,
          attended: m.attended,
          parentConfirmedAt: m.parentConfirmedAt ? m.parentConfirmedAt.toISOString() : null,
          inviteeIds: m.invitees.map((i) => i.userId),
        });
      }
    }
  }

  const earlyRows = earlyItems.map((r) => {
    const currentGradeLevel =
      r.student?.section?.gradeLevel ??
      r.roster?.section?.gradeLevel ??
      r.student?.gradeLevel ??
      r.roster?.gradeLevel ??
      "";
    const lrn = r.student?.lrn ?? r.roster?.lrn ?? "";
    const base = {
      id: `referral:${r.id}`,
      lrn,
      student: r.student?.user.fullName ?? r.roster?.fullName ?? "",
      grade: GRADE_LABEL[currentGradeLevel] ?? "",
      mascot: rosterMascotByLrn.get(lrn) ?? r.student?.mascot ?? r.roster?.mascot ?? null,
      section: r.student?.section?.name ?? r.roster?.section?.name ?? "",
      anecdotalRecordId: r.anecdotalRecordId ?? null,
      anecdotalCategory: r.anecdotalRecord.category ?? null,
      stage: "consultation" as const,
      eligibilityStatus: "pending" as const,
      preparedBy: r.referredByUser.fullName,
      datePrepared: r.anecdotalRecord.observationDatetime.toISOString().slice(0, 10),

      endorsedAt: endorsedAtById.get(r.id) ?? null,
      approvedBy: null as string | null,
      approvalDate: null as string | null,
      approvedAt: null as string | null,

      consultReviewer: r.consultReviewer ?? null,
      referralStatus: r.status,
      forms: [] as { id: string; formType: string; title: string; status: string }[],
      meeting: meetingByReferralId.get(r.id) ?? null,

      modulesSubmitted: 0,
      modulesTotal: 0,
    };
    return ctx.role === "principal" ? base : { ...base, studentId: "" };
  });

  const sortTime = (row: {
    datePrepared: string | null;
    endorsedAt?: string | null;
    approvalDate?: string | null;
    approvedAt?: string | null;
  }) => {
    const preferred =
      row.approvedAt ?? row.approvalDate ?? row.endorsedAt ?? row.datePrepared ?? null;
    if (!preferred) return 0;
    // Dates are day-scoped; endorsement timestamps are full ISO strings. Normalise
    // both so same-day hand-offs still sort newest-first.
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(preferred)
      ? `${preferred}T00:00:00`
      : preferred;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? t : 0;
  };
  const merged = [...profileRows, ...earlyRows].sort(
    (a, b) => sortTime(b) - sortTime(a),
  );

  const total = useDbPaging ? totalProfiles : merged.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const clampedPage = Math.min(page, totalPages);
  const slice = useDbPaging
    ? merged
    : merged.slice((clampedPage - 1) * limit, clampedPage * limit);

  const withAction = await (async () => {
    const refIds = new Set<string>();
    const profIds = new Set<string>();
    const meetingIds = new Set<string>();
    const referralByProfile = new Map(profileItems.map((p) => [p.id, p.referralId]));
    const profileByReferral = new Map<string, string>();
    for (const [pid, rid] of referralByProfile) {
      if (!profileByReferral.has(rid)) profileByReferral.set(rid, pid);
    }
    const meetingToCase = new Map<string, string>();
    for (const row of slice as { id: string; meeting?: { id: string } | null }[]) {
      if (row.id.startsWith("referral:")) {
        const rid = row.id.slice("referral:".length);
        refIds.add(rid);
        if (row.meeting) {
          meetingIds.add(row.meeting.id);
          meetingToCase.set(row.meeting.id, row.id);
        }
      } else {
        profIds.add(row.id);
        const rid = referralByProfile.get(row.id);
        if (rid) refIds.add(rid);
        if (row.meeting) {
          meetingIds.add(row.meeting.id);
          meetingToCase.set(row.meeting.id, row.id);
        }
      }
    }
    const lastActionByCase = new Map<string, { type: string; at: string; reason: string | null }>();
    if (refIds.size > 0 || profIds.size > 0 || meetingIds.size > 0) {
      const logs = await prisma.auditLog.findMany({
        where: {
          OR: [
            ...(refIds.size > 0 ? [{ sourceTable: "referrals", sourceId: { in: [...refIds] } }] : []),
            ...(profIds.size > 0 ? [{ sourceTable: "adm_learner_profiles", sourceId: { in: [...profIds] } }] : []),
            ...(meetingIds.size > 0 ? [{ sourceTable: "adm_parent_meetings", sourceId: { in: [...meetingIds] } }] : []),
          ],
        },
        select: { sourceId: true, sourceTable: true, actionType: true, reason: true, createdAt: true },
        orderBy: { createdAt: "desc" },

        take: 1000,
      });
      for (const log of logs) {
        let caseKey: string | null = null;
        if (log.sourceTable === "referrals") {
          const pid = profileByReferral.get(log.sourceId);
          caseKey = pid ?? `referral:${log.sourceId}`;
        } else if (log.sourceTable === "adm_learner_profiles") {
          caseKey = log.sourceId;
        } else {
          caseKey = meetingToCase.get(log.sourceId) ?? null;
        }
        if (!caseKey || lastActionByCase.has(caseKey)) continue;
        lastActionByCase.set(caseKey, {
          type: String(log.actionType),
          at: log.createdAt.toISOString(),
          reason: log.reason ?? null,
        });
      }
    }
    return slice.map((row) => ({
      ...row,
      lastActionAt: lastActionByCase.get(row.id)?.at ?? null,
      lastActionType: lastActionByCase.get(row.id)?.type ?? null,
      lastActionReason: lastActionByCase.get(row.id)?.reason ?? null,
    }));
  })();

  return {
    rows: withAction,
    total,
    unfilteredTotal: totalReferred,
    complete: totalReferred,
    totalReferred,
    stageCounts: countsByStage,
    needsReview,
    page: clampedPage,
    totalPages,
    limit,
    pageSize: limit,
  };
}
