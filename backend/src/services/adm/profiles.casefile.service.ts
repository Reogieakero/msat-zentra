import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isFinalLock } from "../../lib/grades.js";
import { learnerSectionForTerm } from "../../lib/portalAccess.js";
import { learnerSubjectMeetupTotals } from "../attendance.rate.service.js";
import { GRADE_LABEL, formatMeetingAttachment, meetingInviteeInclude, meetingInviteeList } from "../../modules/adm/adm.repository.js";
import { ADM_STAGES } from "../adm.js";
import { caseSlug } from "./monitoring.service.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface AttendanceCounts {
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
}

function emptyCounts(): AttendanceCounts {
  return { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
}

function tally(cell: AttendanceCounts, status: string, count: number) {
  if (status === "present") cell.present += count;
  else if (status === "late") cell.late += count;
  else if (status === "excused") cell.excused += count;
  else cell.absent += count;
  cell.total += count;
}

function rate(cell: AttendanceCounts): number | null {
  return cell.total > 0 ? cell.present / cell.total : null;
}

/**
 * The coordinator desk addresses a case by the learner's name
 * (`ma-juana-dela-cruz`), never the UUID, so shared links stay readable.
 * Legacy UUID / `referral:` links still resolve. The newest profile wins.
 */
async function resolveCaseSlug(
  slug: string,
  schoolYearId: string | null,
): Promise<string> {
  const needle = slug.trim().toLowerCase();
  if (!needle) throw new AppError(404, "NOT_FOUND", "ADM case not found");

  const profiles = await prisma.admLearnerProfile.findMany({
    where: schoolYearId ? { term: { schoolYearId } } : {},
    select: {
      id: true,
      stage: true,
      referralId: true,
      student: { select: { user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  const matched = profiles.filter(
    (p) => caseSlug(p.student.user.fullName) === needle,
  );
  if (matched.length > 0) {
    // The slug addresses a learner, but a learner can hold more than one ADM
    // case across terms and a referral can (historically) carry a duplicate
    // profile row. Resolve to the newest referral's most advanced case so an
    // empty duplicate can never shadow the file that holds the meeting and
    // certification.
    const newestReferral = matched[0].referralId;
    const sameReferral = matched.filter((p) => p.referralId === newestReferral);
    const rank = (stage: string) => ADM_STAGES.indexOf(stage as (typeof ADM_STAGES)[number]);
    return sameReferral.reduce((best, p) => (rank(p.stage) > rank(best.stage) ? p : best)).id;
  }

  // Referral-only cases (no learner profile yet) resolve too.
  const referrals = await prisma.referral.findMany({
    where: schoolYearId ? { term: { schoolYearId } } : {},
    select: {
      id: true,
      student: { select: { user: { select: { fullName: true } } } },
      roster: { select: { fullName: true } },
    },
    orderBy: { id: "desc" },
  });
  const referral = referrals.find(
    (r) =>
      caseSlug(r.student?.user.fullName ?? r.roster?.fullName ?? "") === needle,
  );
  if (referral) return `referral:${referral.id}`;

  throw new AppError(404, "NOT_FOUND", "ADM case not found");
}

export async function getCaseFile(id: string, schoolYearId: string | null = null) {
  const referralPrefix = "referral:";
  let raw = id;
  if (!raw.startsWith(referralPrefix) && !UUID_RE.test(raw)) {
    raw = await resolveCaseSlug(raw, schoolYearId);
  }
  const asReferralId = raw.startsWith(referralPrefix)
    ? raw.slice(referralPrefix.length)
    : null;

  let profile: {
    id: string;
    stage: string;
    eligibilityStatus: string;
    referralId: string;
    termId: string;
    createdAt: Date;
    approvedAt: Date | null;
    certificationDetails: unknown;
    student: {
      userId: string;
      lrn: string;
      gradeLevel: string;
      user: { fullName: string };
      section: { name: string } | null;
    };
    preparedByUser: { fullName: string };
    approvedByUser: { fullName: string } | null;
    forms: {
      id: string;
      formType: string;
      title: string;
      status: string;
      notes: string | null;
      uploadedAt: Date | null;
    }[];
  } | null = null;
  let referralId: string | null = asReferralId;

  if (!referralId) {
    profile = await prisma.admLearnerProfile.findUnique({
      where: { id: raw },
      include: {
        student: {
          include: {
            user: { select: { fullName: true } },
            section: { select: { name: true } },
          },
        },
        preparedByUser: { select: { fullName: true } },
        approvedByUser: { select: { fullName: true } },
        forms: { orderBy: { uploadedAt: "desc" } },
      },
    });
    if (profile) {
      referralId = profile.referralId;
    } else {

      const direct = await prisma.referral.findUnique({
        where: { id: raw },
        select: { id: true },
      });
      if (!direct) throw new AppError(404, "NOT_FOUND", "ADM case not found");
      referralId = direct.id;
    }
  }

  const referral = referralId
    ? await prisma.referral.findUnique({
        where: { id: referralId },
        include: {
          anecdotalRecord: {
            include: {
              observer: { select: { fullName: true } },
              section: { select: { name: true } },
            },
          },
          referredByUser: { select: { fullName: true } },
          student: {
            select: {
              lrn: true,
              gradeLevel: true,
              user: { select: { fullName: true } },
              section: { select: { name: true } },
            },
          },
          roster: {
            select: { lrn: true, fullName: true, gradeLevel: true, sectionId: true },
          },
          counselingSessions: {
            orderBy: { scheduledAt: "asc" },
            select: {
              id: true,
              sessionType: true,
              scheduledAt: true,
              venue: true,
              status: true,
              sessionNotes: true,
              outcome: true,
            },
          },
        },
      })
    : null;
  if (referralId && !referral) {
    throw new AppError(404, "NOT_FOUND", "ADM case not found");
  }

  if (!profile && referralId) {
    const linked = await prisma.admLearnerProfile.findFirst({
      where: { referralId },
      include: {
        student: {
          include: {
            user: { select: { fullName: true } },
            section: { select: { name: true } },
          },
        },
        preparedByUser: { select: { fullName: true } },
        approvedByUser: { select: { fullName: true } },
        forms: { orderBy: { uploadedAt: "desc" } },
      },
    });
    if (linked) profile = linked;
  }

  // The desk follows the school year picked in Settings — a direct link into a
  // case filed in another year resolves as not found.
  if (schoolYearId) {
    const caseTermId = profile?.termId ?? referral?.termId ?? null;
    if (caseTermId) {
      const caseTerm = await prisma.term.findUnique({
        where: { id: caseTermId },
        select: { schoolYearId: true },
      });
      if (caseTerm?.schoolYearId !== schoolYearId) {
        throw new AppError(404, "NOT_FOUND", "ADM case not found");
      }
    }
  }

  const meetings = profile
    ? await prisma.admParentMeeting.findMany({
        where: { admLearnerProfileId: profile.id },
        include: {
          recorder: { select: { fullName: true } },
          ...meetingInviteeInclude,
          attachments: {
            select: {
              id: true,
              fileUrl: true,
              fileName: true,
              mimeType: true,
              fileSize: true,
              uploadedAt: true,
            },
            orderBy: { uploadedAt: "asc" },
          },
        },
        orderBy: { meetingDatetime: "asc" },
      })
    : referralId
      ? await prisma.admParentMeeting.findMany({
          where: { referralId },
          include: {
            recorder: { select: { fullName: true } },
            ...meetingInviteeInclude,
            attachments: {
              select: {
                id: true,
                fileUrl: true,
                fileName: true,
                mimeType: true,
                fileSize: true,
                uploadedAt: true,
              },
              orderBy: { uploadedAt: "asc" },
            },
          },
          orderBy: { meetingDatetime: "asc" },
        })
      : [];

  const anecdotal = referral?.anecdotalRecord ?? null;
  const studentName =
    profile?.student.user.fullName ??
    referral?.student?.user.fullName ??
    referral?.roster?.fullName ??
    "";
  const lrn =
    profile?.student.lrn ?? referral?.student?.lrn ?? referral?.roster?.lrn ?? "";
  const gradeRaw =
    profile?.student.gradeLevel ??
    referral?.student?.gradeLevel ??
    referral?.roster?.gradeLevel ??
    "";
  const sectionName =
    profile?.student.section?.name ??
    referral?.student?.section?.name ??
    anecdotal?.section?.name ??
    "";
  const rowId = profile ? profile.id : `referral:${referralId}`;

  // The coordinator's case drawer shows the learner's academic record for the
  // term the case was filed in — final grades per subject plus the attendance
  // marks behind them. Dual identity: a profile case reads by studentId, an
  // enlisted (roster-only) learner reads by rosterId.
  const caseTermId = profile?.termId ?? referral?.termId ?? null;
  const academicStudentId = profile?.student.userId ?? referral?.studentId ?? null;
  const academicRosterId =
    !profile && !academicStudentId ? (referral?.rosterId ?? null) : null;
  const hasAcademicSubject =
    !!caseTermId && (!!academicStudentId || !!academicRosterId);

  const [termInfo, finalGrades, attendanceGroups] = await Promise.all([
    caseTermId
      ? prisma.term.findUnique({
          where: { id: caseTermId },
          select: {
            termNumber: true,
            schoolYearId: true,
            schoolYear: { select: { name: true } },
          },
        })
      : Promise.resolve(null),
    hasAcademicSubject
      ? prisma.finalGrade.findMany({
          where: {
            termId: caseTermId as string,
            ...(academicStudentId
              ? { studentId: academicStudentId }
              : { rosterId: academicRosterId }),
          },
          select: {
            subjectId: true,
            computedAverage: true,
            transmutedGrade: true,
            remarks: true,
            lockStatus: true,
            subject: { select: { name: true, code: true } },
          },
          orderBy: { subject: { name: "asc" } },
        })
      : Promise.resolve([]),
    hasAcademicSubject
      ? prisma.attendanceRecord.groupBy({
          by: ["subjectId", "status"],
          where: {
            termId: caseTermId as string,
            ...(academicStudentId
              ? { studentId: academicStudentId }
              : { rosterId: academicRosterId }),
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ]);

  const attendanceBySubject = new Map<string, AttendanceCounts>();
  const recordedOverall = emptyCounts();
  const legacyAttendance = emptyCounts();
  for (const row of attendanceGroups) {
    const count = row._count._all;
    tally(recordedOverall, row.status, count);
    if (!row.subjectId) {
      // Legacy AM/PM marks carry no subject — kept apart so per-subject totals
      // stay honest while the overall rate still reflects every recorded mark.
      tally(legacyAttendance, row.status, count);
      continue;
    }
    const cell = attendanceBySubject.get(row.subjectId) ?? emptyCounts();
    tally(cell, row.status, count);
    attendanceBySubject.set(row.subjectId, cell);
  }

  // Attendance is read term-to-date against the elapsed meetups (term start →
  // today, no-class days honoured), not against however many rows a teacher
  // happened to record. Sections without a published timetable fall back to
  // the recorded rows below.
  const academicSectionId = caseTermId
    ? academicStudentId
      ? termInfo
        ? await learnerSectionForTerm(academicStudentId, {
            id: caseTermId,
            schoolYearId: termInfo.schoolYearId,
          })
        : null
      : (referral?.roster?.sectionId ?? null)
    : null;
  const academicWho = academicStudentId
    ? { studentId: academicStudentId }
    : academicRosterId
      ? { rosterId: academicRosterId }
      : null;
  const meetupTotals =
    academicSectionId && academicWho && caseTermId
      ? await learnerSubjectMeetupTotals(
          academicWho,
          academicSectionId,
          caseTermId,
        )
      : new Map();

  const subjectIds = [
    ...new Set([
      ...finalGrades.map((g) => g.subjectId),
      ...attendanceBySubject.keys(),
      ...meetupTotals.keys(),
    ]),
  ];
  const subjectMeta = subjectIds.length
    ? await prisma.subject.findMany({
        where: { id: { in: subjectIds } },
        select: { id: true, name: true, code: true },
      })
    : [];
  const subjectById = new Map(subjectMeta.map((s) => [s.id, s]));

  const academicRows = new Map<
    string,
    {
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      computedAverage: number | null;
      transmutedGrade: number | null;
      remarks: string | null;
      lockStatus: string;
      isFinal: boolean;
      attendance: AttendanceCounts;
      attendanceRate: number | null;
    }
  >();
  const academicRow = (subjectId: string) => {
    const existing = academicRows.get(subjectId);
    if (existing) return existing;
    // Meetup totals win: the term's elapsed classes are the denominator. Only
    // a subject with no published meetups falls back to the recorded rows.
    const meetup = meetupTotals.get(subjectId);
    const attendance = meetup
      ? { ...meetup }
      : (attendanceBySubject.get(subjectId) ?? emptyCounts());
    const created = {
      subjectId,
      subjectName: subjectById.get(subjectId)?.name ?? "Subject",
      subjectCode: subjectById.get(subjectId)?.code ?? "",
      computedAverage: null as number | null,
      transmutedGrade: null as number | null,
      remarks: null as string | null,
      lockStatus: "unlocked",
      isFinal: false,
      attendance,
      attendanceRate: rate(attendance),
    };
    academicRows.set(subjectId, created);
    return created;
  };
  for (const subjectId of subjectIds) academicRow(subjectId);
  for (const g of finalGrades) {
    const row = academicRow(g.subjectId);
    row.computedAverage = g.computedAverage;
    row.transmutedGrade = g.transmutedGrade;
    row.remarks = g.remarks;
    row.lockStatus = g.lockStatus;
    row.isFinal = isFinalLock(g.lockStatus);
  }

  const gradedRows = [...academicRows.values()].filter(
    (r) => r.transmutedGrade != null || r.computedAverage != null,
  );
  const gradeAverage = gradedRows.length > 0
      ? Math.round(
          (gradedRows.reduce(
            (sum, r) => sum + (r.transmutedGrade ?? r.computedAverage ?? 0),
            0,
          ) /
            gradedRows.length) *
            100,
        ) / 100
      : null;

  // Overall attendance: the mean of the subjects' term-to-date rates (the same
  // figure the risk engine reads). Rows without a published timetable keep the
  // recorded-marks rate so legacy sections are not blank.
  const meetupRatedRows = [...academicRows.values()].filter(
    (r) => meetupTotals.has(r.subjectId) && r.attendance.total > 0,
  );
  const overallAttendance = emptyCounts();
  let attendanceRate: number | null;
  if (meetupRatedRows.length > 0) {
    let sum = 0;
    for (const row of meetupRatedRows) {
      overallAttendance.present += row.attendance.present;
      overallAttendance.late += row.attendance.late;
      overallAttendance.excused += row.attendance.excused;
      overallAttendance.absent += row.attendance.absent;
      overallAttendance.total += row.attendance.total;
      sum += row.attendance.present / row.attendance.total;
    }
    attendanceRate = sum / meetupRatedRows.length;
  } else {
    Object.assign(overallAttendance, recordedOverall);
    attendanceRate = rate(recordedOverall);
  }

  return {
    id: rowId,
    kind: profile ? ("profile" as const) : ("referral" as const),
    profileId: profile?.id ?? null,
    referralId,
    student: studentName,
    lrn,
    grade: GRADE_LABEL[gradeRaw] ?? gradeRaw,
    section: sectionName,
    stage: profile?.stage ?? "consultation",
    eligibilityStatus: profile?.eligibilityStatus ?? "pending",
    preparedBy:
      profile?.preparedByUser.fullName ?? referral?.referredByUser.fullName ?? "",
    datePrepared: profile
      ? profile.createdAt.toISOString().slice(0, 10)
      : (anecdotal ? anecdotal.observationDatetime.toISOString().slice(0, 10) : null),
    approvedBy: profile?.approvedByUser?.fullName ?? null,
    approvalDate: profile?.approvedAt
      ? profile.approvedAt.toISOString().slice(0, 10)
      : null,
    approvedAt: profile?.approvedAt ? profile.approvedAt.toISOString() : null,
    certificationDetails: profile?.certificationDetails ?? null,
    referral: referral
      ? {
          id: referral.id,
          reason: referral.reason,
          status: referral.status,
          consultReviewer: referral.consultReviewer,
          referralFormReady: referral.referralFormReady,
          notes: referral.notes,
          priority: referral.priority,
          intakeNotes: referral.intakeNotes,
          resolutionSummary: referral.resolutionSummary,
          referredBy: referral.referredByUser.fullName,
        }
      : null,
    anecdotal: anecdotal
      ? {
          id: anecdotal.id,
          observationDatetime: anecdotal.observationDatetime.toISOString(),
          observationDate: anecdotal.observationDatetime.toISOString().slice(0, 10),
          category: anecdotal.category,
          confidentialityLevel: anecdotal.confidentialityLevel,
          descriptionOfIncident: anecdotal.descriptionOfIncident,
          descriptionOfLocation: anecdotal.descriptionOfLocation,

          recommendations: anecdotal.notesRecommendationsActions,
          classPerformance: anecdotal.classPerformance,
          attendanceSummary: anecdotal.attendanceSummary,
          observer: anecdotal.observer.fullName,
          section: anecdotal.section.name,
        }
      : null,

    gcForm03: referral
      ? { ready: referral.referralFormReady }
      : null,
    forms: (profile?.forms ?? []).map((f) => ({
      id: f.id,
      formType: f.formType,
      title: f.title,
      status: f.status,
      notes: f.notes,
      uploadedAt: f.uploadedAt ? f.uploadedAt.toISOString() : null,
    })),
    meetings: meetings.map((m) => ({
      id: m.id,
      meetingDatetime: m.meetingDatetime.toISOString(),
      venue: m.venue,
      attended: m.attended,
      parentConfirmedAt: m.parentConfirmedAt ? m.parentConfirmedAt.toISOString() : null,
      minutesOfMeeting: m.minutesOfMeeting,
      attendanceLogbookRef: m.attendanceLogbookRef,
      attendees: m.attendees ?? [],
      invitees: meetingInviteeList(m),
      attachments: m.attachments.map(formatMeetingAttachment),
      recordedBy: m.recorder.fullName,
    })),
    sessions: (referral?.counselingSessions ?? []).map((s) => ({
      id: s.id,
      sessionType: s.sessionType,
      scheduledAt: s.scheduledAt.toISOString(),
      venue: s.venue,
      status: s.status,
      sessionNotes: s.sessionNotes,
      outcome: s.outcome,
    })),
    academics: {
      term: termInfo
        ? {
            id: caseTermId,
            termNumber: termInfo.termNumber,
            schoolYear: termInfo.schoolYear.name,
          }
        : null,
      average: gradeAverage,
      hasGrades: gradedRows.length > 0,
      attendance: {
        ...overallAttendance,
        rate: attendanceRate,
        legacy: legacyAttendance,
        hasMarks: overallAttendance.total > 0,
      },
      subjects: [...academicRows.values()].sort((a, b) =>
        a.subjectName.localeCompare(b.subjectName),
      ),
    },
  };
}
