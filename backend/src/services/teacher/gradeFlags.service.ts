import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { fanoutNotification } from "../../lib/notify.js";
import { runEscalation } from "../gradeFlags.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedProfiles,
  excludeArchivedRosters,
} from "../../lib/learnerVisibility.js";
import {
  flagInclude,
  serializeFlag,
  teacherScope,
} from "../../modules/teacher/grade-flags.repository.js";
import type { TeacherContext } from "./teacher.types.js";

export interface FlagListQuery {
  scope: "mine" | "against-me" | "advisees";
  status?: "open" | "resolved" | "escalated";
  q?: string;
  page?: number;
  pageSize?: number;
  limit?: number;
}

export async function listFlags(ctx: TeacherContext, query: FlagListQuery) {
  const teacherId = ctx.userId;
  const { scope, status, q, page, pageSize, limit } = query;
  const scopeTermId = ctx.termId;
  const termFilter = scopeTermId ? { termId: scopeTermId } : {};

  const rawSize = pageSize ?? limit;
  // Strict 15-record ceiling for normal lists.
  const effPageSize = rawSize && rawSize > 0 ? Math.min(Math.floor(rawSize), 15) : 15;
  const effPage = Math.max(1, page ?? 1);
  // Always paginate: unbounded full-dataset fetch is never allowed for flags.
  const hasPaginationParams = true;

  const needle = q?.trim() ? q.trim() : null;
  const queryFilter = needle
    ? {
        OR: [
          { student: { user: { fullName: { contains: needle, mode: "insensitive" as const } } } },
          { student: { lrn: { contains: needle, mode: "insensitive" as const } } },
          { subject: { name: { contains: needle, mode: "insensitive" as const } } },
        ],
      }
    : {};

  const pagedFlags = async (
    where: Record<string, unknown>,
  ): Promise<unknown> => {
    if (!hasPaginationParams) {
      const rows = await prisma.gradeFlag.findMany({
        where,
        include: flagInclude(),
        orderBy: { createdAt: "desc" },
      });
      return rows.map(serializeFlag);
    }
    const [total, rows] = await Promise.all([
      prisma.gradeFlag.count({ where }),
      prisma.gradeFlag.findMany({
        where,
        include: flagInclude(),
        orderBy: { createdAt: "desc" },
        skip: (effPage - 1) * effPageSize,
        take: effPageSize,
      }),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / effPageSize));
    const safePage = Math.min(effPage, totalPages);
    const data = rows.map(serializeFlag);
    return {
      data,
      rows: data,
      total,
      unfilteredTotal: total,
      summary: { total, filtered: total },
      page: safePage,
      totalPages,
      limit: effPageSize,
      pageSize: effPageSize,
    };
  };

  await runEscalation();

  if (scope === "advisees") {
    const advised = await prisma.section.findMany({
      where: { adviserId: teacherId },
      select: { id: true },
    });
    if (advised.length === 0) {
      throw new AppError(403, "FORBIDDEN", "Adviser scope requires an advisory section");
    }
    const archivedLearners = await archivedAdvisoryLearnerIds();
    const adviseeIds = (
      await prisma.studentProfile.findMany({
        where: {
          sectionId: { in: advised.map((s) => s.id) },
          ...excludeArchivedProfiles(archivedLearners),
        },
        select: { userId: true },
      })
    ).map((s) => s.userId);
    return pagedFlags({
      studentId: { in: adviseeIds },
      ...(status ? { status } : {}),
      ...termFilter,
      ...queryFilter,
    });
  }

  const where =
    scope === "mine"
      ? { raisedBy: teacherId }
      : { ownerId: teacherId };
  return pagedFlags({
    ...where,
    ...(status ? { status } : {}),
    ...termFilter,
    ...queryFilter,
  });
}

export interface FlagOptionsQuery {
  termId: string | null;
  /**
   * `advisory` narrows the payload to the sections this teacher advises.
   * Bama anecdotal filing is adviser-only (`createRecord` rejects any other
   * section), so the picker must never offer learners from sections the
   * teacher merely teaches a subject in.
   */
  scope?: "advisory";
}

export async function getFlagOptions(ctx: TeacherContext, query: FlagOptionsQuery) {
  const teacherId = ctx.userId;
  const { assignedSectionIds, advisedSectionIds } = await teacherScope(teacherId);
  const advisoryOnly = query.scope === "advisory";
  const sectionIds = advisoryOnly
    ? advisedSectionIds
    : Array.from(new Set([...assignedSectionIds, ...advisedSectionIds]));

  const scopeTermId = query.termId;
  const termFilter = scopeTermId ? { termId: scopeTermId } : {};

  const archivedLearners = await archivedAdvisoryLearnerIds();
  const [profiles, rosterEntries, assignments, sectionClasses, timetableEntries] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { sectionId: { in: sectionIds }, ...excludeArchivedProfiles(archivedLearners) },
      select: {
        userId: true,
        lrn: true,
        sectionId: true,
        mascot: true,
        user: { select: { fullName: true } },
      },
      orderBy: { user: { fullName: "asc" } },
    }),

    prisma.studentRoster.findMany({
      where: { sectionId: { in: sectionIds }, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, lrn: true, fullName: true, sectionId: true, mascot: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.teacherSubjectAssignment.findMany({
      where: {
        teacherId,
        ...termFilter,
        ...(advisoryOnly ? { sectionId: { in: advisedSectionIds } } : {}),
      },
      include: {
        subject: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
        term: { select: { id: true, termNumber: true } },
      },
    }),

    // Section-wide class list, across the whole school year: the picker must
    // offer every subject the section actually has in its timetable, so both
    // the assignment rows and the timetable rows ignore the term filter here
    // (dedup is by section+subject below). A report's term is resolved by the
    // server; the picked row only needs to identify the class.
    prisma.teacherSubjectAssignment.findMany({
      where: { sectionId: { in: sectionIds } },
      include: {
        subject: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
        term: { select: { id: true, termNumber: true } },
        teacher: { select: { id: true, fullName: true } },
      },
      orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
    }),

    // Every subject placed in a section's timetable is a class option, even
    // before the grid is published (DRAFT/SUBMITTED): the admin grid shows it
    // and the teacher reports against it, so filtering by status hid subjects
    // like English that were added after the last publish.
    prisma.sectionTimetableEntry.findMany({
      where: { sectionId: { in: sectionIds } },
      select: {
        subjectId: true,
        sectionId: true,
        subject: { select: { id: true, name: true } },
        section: { select: { id: true, name: true } },
        term: { select: { id: true, termNumber: true } },
        teacherName: { select: { name: true } },
      },
      orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
    }),
  ]);

  const registeredLrns = new Set(profiles.map((s) => s.lrn));
  // The class picker offers every subject that is actually in the section —
  // assignment rows first, then timetable entries for pairs the section has
  // no assignment row for. Dedup is by section+subject (a subject taught in
  // several terms is still one class in the picker), so a section with
  // assignments for some subjects still surfaces the timetable-only ones.
  const seenPairs = new Set<string>();
  const sectionClassRows: {
    subjectId: string;
    subjectName: string;
    sectionId: string;
    sectionName: string;
    termId: string;
    termNumber: number;
    ownerName: string;
  }[] = [];
  for (const a of sectionClasses) {
    const pair = `${a.section.id}|${a.subject.id}`;
    if (seenPairs.has(pair)) continue;
    seenPairs.add(pair);
    sectionClassRows.push({
      subjectId: a.subject.id,
      subjectName: a.subject.name,
      sectionId: a.section.id,
      sectionName: a.section.name,
      termId: a.term.id,
      termNumber: a.term.termNumber,
      ownerName: a.teacher.fullName,
    });
  }
  for (const t of timetableEntries) {
    if (!t.subject || !t.section || !t.term) continue;
    const pair = `${t.sectionId}|${t.subjectId}`;
    if (seenPairs.has(pair)) continue;
    seenPairs.add(pair);
    sectionClassRows.push({
      subjectId: t.subject.id,
      subjectName: t.subject.name,
      sectionId: t.section.id,
      sectionName: t.section.name,
      termId: t.term.id,
      termNumber: t.term.termNumber,
      ownerName: t.teacherName?.name ?? "Timetable",
    });
  }
  return {
    students: [
      ...profiles.map((s) => ({
        id: s.userId,
        name: s.user.fullName,
        lrn: s.lrn,
        sectionId: s.sectionId,
        mascot: s.mascot,
        hasAccount: true as const,
      })),
      ...rosterEntries
        .filter((r) => !registeredLrns.has(r.lrn))
        .map((r) => ({
          id: `roster:${r.id}`,
          name: r.fullName,
          lrn: r.lrn,
          sectionId: r.sectionId,
          mascot: r.mascot,
          hasAccount: false as const,
        })),
    ],
    classes: assignments.map((a) => ({
      subjectId: a.subject.id,
      subjectName: a.subject.name,
      sectionId: a.section.id,
      sectionName: a.section.name,
      termId: a.term.id,
      termNumber: a.term.termNumber,
    })),
    sectionClasses: sectionClassRows,
  };
}

export interface RaiseFlagInput {
  studentId: string;
  subjectId: string;
  sectionId: string;
  termId: string;
  reason: "wrong_score" | "missing_assessment" | "transmutation_error" | "late_submission" | "other";
  note?: string;
}

export async function raiseFlag(ctx: TeacherContext, input: RaiseFlagInput) {
  const teacherId = ctx.userId;

  const termId = ctx.termId ?? input.termId;

  const [student, subject, section, term] = await Promise.all([
    prisma.studentProfile.findUnique({ where: { userId: input.studentId } }),
    prisma.subject.findUnique({ where: { id: input.subjectId } }),
    prisma.section.findUnique({ where: { id: input.sectionId } }),
    prisma.term.findUnique({ where: { id: termId } }),
  ]);
  if (!student || !subject || !section || !term) {
    throw new AppError(404, "FLAG_TARGET_NOT_FOUND", "Student, subject, section, or term not found");
  }

  const ownerAssignment = await prisma.teacherSubjectAssignment.findFirst({
    where: { subjectId: input.subjectId, sectionId: input.sectionId, termId },
    select: { teacherId: true },
  });

  const flag = await prisma.gradeFlag.create({
    data: {
      studentId: input.studentId,
      subjectId: input.subjectId,
      sectionId: input.sectionId,
      termId,
      reason: input.reason,
      note: input.note,
      raisedBy: teacherId,
      ownerId: ownerAssignment?.teacherId ?? null,
    },
    include: flagInclude(),
  });

  await writeAudit({
    userId: teacherId,
    actionType: "grade_flag_raise",
    sourceTable: "grade_flags",
    sourceId: flag.id,
    reason: `${input.reason} — ${subject.name} / ${section.name}`,
  });

  void (async () => {
    try {
      const studentName = (await prisma.studentProfile.findUnique({ where: { userId: input.studentId }, select: { user: { select: { fullName: true } }, section: { select: { adviserId: true } } } }));
      const adviserId = studentName?.section?.adviserId ?? (await prisma.section.findUnique({ where: { id: input.sectionId }, select: { adviserId: true } }))?.adviserId ?? null;
      const displayName = studentName?.user.fullName ?? "A student";
      const message = `${displayName}: grade flag opened in ${subject.name} (${section.name}) — ${input.reason}.`;
      if (flag.ownerId && flag.ownerId !== teacherId) {
        await fanoutNotification({ userId: flag.ownerId, sourceTable: "grade_flags", action: "open", message, sourceId: flag.id });
      }
      if (adviserId && adviserId !== teacherId && adviserId !== flag.ownerId) {
        await fanoutNotification({ userId: adviserId, sourceTable: "grade_flags", action: "open", message, sourceId: flag.id });
      }
      await fanoutNotification({ userId: teacherId, sourceTable: "grade_flags", action: "open_self", message: `You opened a grade flag for ${displayName} in ${subject.name}.`, sourceId: flag.id });
    } catch { /* best-effort */ }
  })();

  return serializeFlag(flag);
}

export async function resolveFlag(ctx: TeacherContext, flagId: string, resolutionNote: string) {
  const teacherId = ctx.userId;
  const flag = await prisma.gradeFlag.findUnique({
    where: { id: flagId },
    include: flagInclude(),
  });
  if (!flag) throw new AppError(404, "FLAG_NOT_FOUND", "Grade flag not found");
  if (flag.status === "resolved") {
    throw new AppError(409, "FLAG_ALREADY_RESOLVED", "Flag is already resolved");
  }
  if (flag.ownerId !== teacherId) {
    throw new AppError(403, "FORBIDDEN", "Only the gradebook owner can resolve this flag");
  }

  const updated = await prisma.gradeFlag.update({
    where: { id: flag.id },
    data: {
      status: "resolved",
      resolvedBy: teacherId,
      resolvedAt: new Date(),
      resolutionNote,
    },
    include: flagInclude(),
  });

  await writeAudit({
    userId: teacherId,
    actionType: "grade_flag_resolve",
    sourceTable: "grade_flags",
    sourceId: flag.id,
    reason: resolutionNote,
  });

  void (async () => {
    try {
      const message = `A grade flag was resolved — ${resolutionNote.slice(0, 140)}.`;
      if (flag.raisedBy !== teacherId) {
        await fanoutNotification({ userId: flag.raisedBy, sourceTable: "grade_flags", action: "resolve", message, sourceId: flag.id });
      }
      const sectionAdviser = flag.sectionId ? (await prisma.section.findUnique({ where: { id: flag.sectionId }, select: { adviserId: true } }))?.adviserId ?? null : null;
      if (sectionAdviser && sectionAdviser !== teacherId && sectionAdviser !== flag.raisedBy) {
        await fanoutNotification({ userId: sectionAdviser, sourceTable: "grade_flags", action: "resolve", message, sourceId: flag.id });
      }
      await fanoutNotification({ userId: teacherId, sourceTable: "grade_flags", action: "resolve_self", message: `You resolved a grade flag — ${resolutionNote.slice(0, 140)}.`, sourceId: flag.id });
    } catch { /* best-effort */ }
  })();

  return serializeFlag(updated);
}
