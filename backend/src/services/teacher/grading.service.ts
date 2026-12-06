import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { findTeacherTermGrant } from "../../lib/teacherGrant.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedProfiles,
  excludeArchivedRosters,
} from "../../lib/learnerVisibility.js";
import {
  DEPED_JHS_WEIGHTS,
  DEPED_SHS_WEIGHTS,
  type DepEdWeights,
} from "../grading.js";
import {
  COMPONENT_LABELS,
  assertAssignment,
  assertSubjectAccess,
  refreshFinals,
} from "../../modules/teacher/grading.repository.js";
import type { TeacherContext } from "./teacher.types.js";
import type { ArchivedLearnerIds } from "../../lib/learnerVisibility.js";
import { admCaseSnapshot } from "../adm/attendancePolicy.js";

export interface GradingContext extends TeacherContext {

  resolvedTermId: string | null;
}

function weightsForPreset(preset: "SHS" | "JHS_LANG" | "JHS_MATH_SCI" | "JHS_MAPEH_TLE"): DepEdWeights {
  if (preset === "SHS") return DEPED_SHS_WEIGHTS;
  const found = DEPED_JHS_WEIGHTS[
    preset === "JHS_LANG" ? 0 : preset === "JHS_MATH_SCI" ? 1 : 2
  ];
  return found.weights;
}

export async function getClassWorkspace(ctx: GradingContext, assignmentId: string) {
  const teacherId = ctx.userId;
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  // Shared-code gate (same as the gradebook list + classes + attendance):
  // code entry lives only on /teacher/classes, which writes the per-term grant.
  const termGrant = await findTeacherTermGrant(teacherId, termId);
  if (!termGrant) {
    throw new AppError(403, "TERM_NOT_VERIFIED", "Enter this term on the classes page first");
  }
  const a = await assertAssignment(teacherId, assignmentId, termId);
  const archivedLearners = await archivedAdvisoryLearnerIds();

  const [profiles, rosterEntries, components] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { sectionId: a.sectionId, ...excludeArchivedProfiles(archivedLearners) },
      select: {
        userId: true,
        lrn: true,
        user: { select: { fullName: true } },
      },
      orderBy: { user: { fullName: "asc" } },
    }),
    prisma.studentRoster.findMany({
      where: { sectionId: a.sectionId, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, lrn: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.gradeComponent.findMany({
      where: { subjectId: a.subjectId, termId: a.termId },
      include: {
        assessments: {
          // Section-subject scope: this class only sees assessments added
          // from its own section, plus legacy pre-scope rows (sectionId
          // NULL) which remain shared across sections.
          where: { OR: [{ sectionId: a.sectionId }, { sectionId: null }] },
          include: {
            studentGrades: { select: { studentId: true, rosterId: true, rawScore: true } },
          },
          orderBy: { dateGiven: "asc" },
        },
      },
      orderBy: { componentType: "asc" },
    }),
  ]);

  const studentIds = profiles.map((p) => p.userId);
  const registeredLrns = new Set(profiles.map((p) => p.lrn));
  const rosterOnly = rosterEntries.filter((r) => !registeredLrns.has(r.lrn));
  // Scores from legacy shared assessments may include other sections'
  // students — only this section's learners count here.
  const sectionStudentKeys = new Set<string>([
    ...profiles.map((p) => p.userId),
    ...rosterOnly.map((r) => `roster:${r.id}`),
  ]);
  const [profileFinals, rosterFinals] = await Promise.all([
    prisma.finalGrade.findMany({
      where: { subjectId: a.subjectId, termId: a.termId, studentId: { in: studentIds } },
      select: {
        id: true,
        studentId: true,
        computedAverage: true,
        transmutedGrade: true,
        remarks: true,
        lockStatus: true,
      },
    }),
    rosterOnly.length > 0
      ? prisma.finalGrade.findMany({
          where: {
            subjectId: a.subjectId,
            termId: a.termId,
            rosterId: { in: rosterOnly.map((r) => r.id) },
          },
          select: {
            id: true,
            rosterId: true,
            computedAverage: true,
            transmutedGrade: true,
            remarks: true,
            lockStatus: true,
          },
        })
      : Promise.resolve([]),
  ]);
  const finalByStudent = new Map(profileFinals.map((f) => [f.studentId as string, f]));
  const finalByRoster = new Map(rosterFinals.map((f) => [`roster:${f.rosterId}`, f]));

  // ADM visibility only — weights stay class-wide. A signed ADM case tells the
  // teacher that evidence comes from modules; it never changes the grading
  // rules for that learner (same components, same transmutation).
  const admByStudent = await admCaseSnapshot(a.termId, studentIds);

  return {
    assignment: {
      id: a.id,
      subjectId: a.subject.id,
      subjectCode: a.subject.code,
      subjectName: a.subject.name,
      subjectCategory: a.subject.category,
      sectionId: a.section.id,
      sectionName: a.section.name,
      gradeLevel: a.section.gradeLevel,
      termId: a.term.id,
      termNumber: a.term.termNumber,
      schoolYear: a.term.schoolYear.name,
    },

    students: [
      ...profiles.map((p) => ({
        id: p.userId,
        name: p.user.fullName,
        lrn: p.lrn,
        hasAccount: true as const,
        isAdm: admByStudent.get(p.userId)?.exempt ?? false,
        admStage: admByStudent.get(p.userId)?.stage ?? null,
        final: finalByStudent.get(p.userId) ?? null,
      })),
      ...rosterOnly.map((r) => ({
        id: `roster:${r.id}`,
        name: r.fullName,
        lrn: r.lrn,
        hasAccount: false as const,
        isAdm: false,
        admStage: null,
        final: finalByRoster.get(`roster:${r.id}`) ?? null,
      })),
    ].sort((x, y) => x.name.localeCompare(y.name)),
    components: components.map((c) => ({
      id: c.id,
      type: c.componentType,
      label: COMPONENT_LABELS[c.componentType] ?? c.componentType,
      weight: c.weightPercentage,
      assessments: c.assessments.map((as) => ({
        id: as.id,
        title: as.title,
        maxScore: as.maxScore,
        dateGiven: as.dateGiven.toISOString().slice(0, 10),
        createdAt: as.createdAt.toISOString().slice(0, 10),
        audience: as.audience,
        scores: Object.fromEntries(
          as.studentGrades
            .filter((g) => {
              const key = g.rosterId ? `roster:${g.rosterId}` : (g.studentId as string);
              return sectionStudentKeys.has(key);
            })
            .map((g) => [
              g.rosterId ? `roster:${g.rosterId}` : (g.studentId as string),
              g.rawScore,
            ]),
        ),
      })),
    })),
  };
}

type ClassAssignment = Awaited<ReturnType<typeof assertAssignment>>;

function classAssignmentView(a: ClassAssignment) {
  return {
    id: a.id,
    subjectId: a.subject.id,
    subjectCode: a.subject.code,
    subjectName: a.subject.name,
    subjectCategory: a.subject.category,
    sectionId: a.section.id,
    sectionName: a.section.name,
    gradeLevel: a.section.gradeLevel,
    termId: a.term.id,
    termNumber: a.term.termNumber,
    schoolYear: a.term.schoolYear.name,
  };
}

/** Shared gate for the light class reads: term grant + assignment scope. */
async function resolveClassScope(ctx: GradingContext, assignmentId: string) {
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  const termGrant = await findTeacherTermGrant(ctx.userId, termId);
  if (!termGrant) {
    throw new AppError(403, "TERM_NOT_VERIFIED", "Enter this term on the classes page first");
  }
  const a = await assertAssignment(ctx.userId, assignmentId, termId);
  const archivedLearners = await archivedAdvisoryLearnerIds();
  return { a, archivedLearners };
}

/**
 * Roster-only read for the class list: identity + ADM flag, no components,
 * assessments, scores or finals. Keeps that screen's 20s poll cheap.
 */
export async function getClassRoster(ctx: GradingContext, assignmentId: string) {
  const { a, archivedLearners } = await resolveClassScope(ctx, assignmentId);
  const [profiles, rosterEntries] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { sectionId: a.section.id, ...excludeArchivedProfiles(archivedLearners) },
      select: {
        userId: true,
        lrn: true,
        user: { select: { fullName: true } },
      },
      orderBy: { user: { fullName: "asc" } },
    }),
    prisma.studentRoster.findMany({
      where: { sectionId: a.section.id, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, lrn: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);
  const registeredLrns = new Set(profiles.map((p) => p.lrn));
  const rosterOnly = rosterEntries.filter((r) => !registeredLrns.has(r.lrn));
  const admByStudent = profiles.length
    ? await admCaseSnapshot(a.termId, profiles.map((p) => p.userId))
    : new Map<string, { exempt: boolean; stage: string }>();

  const students = [
    ...profiles.map((p) => ({
      id: p.userId,
      name: p.user.fullName,
      lrn: p.lrn,
      hasAccount: true as const,
      isAdm: admByStudent.get(p.userId)?.exempt ?? false,
      admStage: admByStudent.get(p.userId)?.stage ?? null,
      final: null,
    })),
    ...rosterOnly.map((r) => ({
      id: `roster:${r.id}`,
      name: r.fullName,
      lrn: r.lrn,
      hasAccount: false as const,
      isAdm: false,
      admStage: null,
      final: null,
    })),
  ].sort((x, y) => x.name.localeCompare(y.name));

  return { assignment: classAssignmentView(a), students };
}

/**
 * Assessment catalog only (no scores, no learner rows) for the Assessments
 * screen. Same `components` shape as the full workspace so the shared
 * `ClassRecord` parser stays unchanged.
 */
export async function getClassAssessments(ctx: GradingContext, assignmentId: string) {
  const { a } = await resolveClassScope(ctx, assignmentId);
  const components = await prisma.gradeComponent.findMany({
    where: { subjectId: a.subjectId, termId: a.termId },
    select: {
      id: true,
      componentType: true,
      weightPercentage: true,
      assessments: {
        where: { OR: [{ sectionId: a.section.id }, { sectionId: null }] },
        select: {
          id: true,
          title: true,
          maxScore: true,
          dateGiven: true,
          audience: true,
        },
        orderBy: { dateGiven: "asc" },
      },
    },
    orderBy: { componentType: "asc" },
  });

  return {
    assignment: classAssignmentView(a),
    students: [],
    components: components.map((c) => ({
      id: c.id,
      type: c.componentType,
      label: COMPONENT_LABELS[c.componentType] ?? c.componentType,
      weight: c.weightPercentage,
      assessments: c.assessments.map((as) => ({
        id: as.id,
        title: as.title,
        maxScore: as.maxScore,
        dateGiven: as.dateGiven.toISOString().slice(0, 10),
        audience: as.audience,
        scores: {},
      })),
    })),
  };
}

/**
 * One assessment + its scores only, for the score-entry screen (the full
 * workspace would ship every other assessment's scores too).
 */
export async function getClassAssessmentRoster(
  ctx: GradingContext,
  assignmentId: string,
  assessmentId: string,
) {
  const { a, archivedLearners } = await resolveClassScope(ctx, assignmentId);
  const [profiles, rosterEntries, assessment] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { sectionId: a.section.id, ...excludeArchivedProfiles(archivedLearners) },
      select: {
        userId: true,
        lrn: true,
        user: { select: { fullName: true } },
      },
      orderBy: { user: { fullName: "asc" } },
    }),
    prisma.studentRoster.findMany({
      where: { sectionId: a.section.id, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, lrn: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.assessment.findFirst({
      where: {
        id: assessmentId,
        gradeComponent: { subjectId: a.subjectId, termId: a.termId },
      },
      select: {
        id: true,
        title: true,
        maxScore: true,
        dateGiven: true,
        audience: true,
        sectionId: true,
        gradeComponent: {
          select: { id: true, componentType: true, weightPercentage: true },
        },
        studentGrades: {
          select: { studentId: true, rosterId: true, rawScore: true },
        },
      },
    }),
  ]);

  if (!assessment || (assessment.sectionId && assessment.sectionId !== a.section.id)) {
    throw new AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found");
  }

  const registeredLrns = new Set(profiles.map((p) => p.lrn));
  const rosterOnly = rosterEntries.filter((r) => !registeredLrns.has(r.lrn));
  const sectionStudentKeys = new Set<string>([
    ...profiles.map((p) => p.userId),
    ...rosterOnly.map((r) => `roster:${r.id}`),
  ]);
  const admByStudent = profiles.length
    ? await admCaseSnapshot(a.termId, profiles.map((p) => p.userId))
    : new Map<string, { exempt: boolean; stage: string }>();

  const students = [
    ...profiles.map((p) => ({
      id: p.userId,
      name: p.user.fullName,
      lrn: p.lrn,
      hasAccount: true as const,
      isAdm: admByStudent.get(p.userId)?.exempt ?? false,
      admStage: admByStudent.get(p.userId)?.stage ?? null,
      final: null,
    })),
    ...rosterOnly.map((r) => ({
      id: `roster:${r.id}`,
      name: r.fullName,
      lrn: r.lrn,
      hasAccount: false as const,
      isAdm: false,
      admStage: null,
      final: null,
    })),
  ].sort((x, y) => x.name.localeCompare(y.name));

  return {
    assignment: classAssignmentView(a),
    students,
    components: [
      {
        id: assessment.gradeComponent.id,
        type: assessment.gradeComponent.componentType,
        label:
          COMPONENT_LABELS[assessment.gradeComponent.componentType] ??
          assessment.gradeComponent.componentType,
        weight: assessment.gradeComponent.weightPercentage,
        assessments: [
          {
            id: assessment.id,
            title: assessment.title,
            maxScore: assessment.maxScore,
            dateGiven: assessment.dateGiven.toISOString().slice(0, 10),
            audience: assessment.audience,
            scores: Object.fromEntries(
              assessment.studentGrades
                .filter((g) => {
                  const key = g.rosterId ? `roster:${g.rosterId}` : (g.studentId as string);
                  return sectionStudentKeys.has(key);
                })
                .map((g) => [
                  g.rosterId ? `roster:${g.rosterId}` : (g.studentId as string),
                  g.rawScore,
                ]),
            ),
          },
        ],
      },
    ],
  };
}

export interface UpsertComponentInput {
  componentType: "WRITTEN_WORK" | "PERFORMANCE_TASK" | "EXAM";
  weightPercentage: number;
}

export async function upsertComponent(
  ctx: GradingContext,
  assignmentId: string,
  input: UpsertComponentInput,
) {
  const teacherId = ctx.userId;
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  const a = await assertAssignment(teacherId, assignmentId, termId);
  const { componentType, weightPercentage } = input;

  const component = await prisma.gradeComponent.upsert({
    where: {
      subjectId_termId_componentType: {
        subjectId: a.subjectId,
        termId: a.termId,
        componentType,
      },
    },
    create: {
      subjectId: a.subjectId,
      termId: a.termId,
      componentType,
      weightPercentage,
    },
    update: { weightPercentage },
  });

  await writeAudit({
    userId: teacherId,
    actionType: "update",
    sourceTable: "grade_components",
    sourceId: component.id,
    reason: `Set ${componentType} weight to ${weightPercentage}% for ${a.subject.name}`,
  });

  await refreshFinals(a.subjectId, a.termId);

  return {
    id: component.id,
    type: component.componentType,
    label: COMPONENT_LABELS[component.componentType] ?? component.componentType,
    weight: component.weightPercentage,
  };
}

export interface UpsertComponentsInput {
  weights: UpsertComponentInput[];
}

/**
 * Batch variant of `upsertComponent`: one transaction, one audit row, one
 * finals/risk refresh and one cache invalidation for all category weights.
 */
export async function upsertComponents(
  ctx: GradingContext,
  assignmentId: string,
  input: UpsertComponentsInput,
) {
  const teacherId = ctx.userId;
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  const a = await assertAssignment(teacherId, assignmentId, termId);

  const saved = await prisma.$transaction(
    input.weights.map(({ componentType, weightPercentage }) =>
      prisma.gradeComponent.upsert({
        where: {
          subjectId_termId_componentType: {
            subjectId: a.subjectId,
            termId: a.termId,
            componentType,
          },
        },
        create: {
          subjectId: a.subjectId,
          termId: a.termId,
          componentType,
          weightPercentage,
        },
        update: { weightPercentage },
      }),
    ),
  );

  const summary = saved
    .map((c) => `${COMPONENT_LABELS[c.componentType] ?? c.componentType} ${c.weightPercentage}`)
    .join(" · ");

  await writeAudit({
    userId: teacherId,
    actionType: "update",
    sourceTable: "grade_components",
    sourceId: a.subjectId,
    reason: `Set category weights ${summary} for ${a.subject.name}`,
  });

  await refreshFinals(a.subjectId, a.termId);

  return {
    components: saved.map((c) => ({
      id: c.id,
      type: c.componentType,
      label: COMPONENT_LABELS[c.componentType] ?? c.componentType,
      weight: c.weightPercentage,
    })),
  };
}

export async function applyPreset(
  ctx: GradingContext,
  assignmentId: string,
  preset: "SHS" | "JHS_LANG" | "JHS_MATH_SCI" | "JHS_MAPEH_TLE",
) {
  const teacherId = ctx.userId;
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  const a = await assertAssignment(teacherId, assignmentId, termId);
  const weights = weightsForPreset(preset);

  const saved = await prisma.$transaction(
    (Object.keys(weights) as (keyof DepEdWeights)[]).map((componentType) =>
      prisma.gradeComponent.upsert({
        where: {
          subjectId_termId_componentType: {
            subjectId: a.subjectId,
            termId: a.termId,
            componentType,
          },
        },
        create: {
          subjectId: a.subjectId,
          termId: a.termId,
          componentType,
          weightPercentage: weights[componentType],
        },
        update: { weightPercentage: weights[componentType] },
      }),
    ),
  );

  await writeAudit({
    userId: teacherId,
    actionType: "update",
    sourceTable: "grade_components",
    sourceId: a.id,
    reason: `Applied DepEd weight preset ${preset} to ${a.subject.name}`,
  });
  await refreshFinals(a.subjectId, a.termId);

  return {
    preset,
    components: saved.map((c) => ({
      id: c.id,
      type: c.componentType,
      label: COMPONENT_LABELS[c.componentType] ?? c.componentType,
      weight: c.weightPercentage,
    })),
  };
}

export interface CreateAssessmentInput {
  /** Client-minted id so an offline create can be retried idempotently. */
  id?: string;
  componentType: "WRITTEN_WORK" | "PERFORMANCE_TASK" | "EXAM";
  title: string;
  maxScore: number;
  dateGiven?: string;
  audience?: "regular" | "adm";
}

export async function createAssessment(
  ctx: GradingContext,
  assignmentId: string,
  input: CreateAssessmentInput,
) {
  const teacherId = ctx.userId;
  const termId = ctx.resolvedTermId;
  if (!termId) {
    throw new AppError(400, "NO_ACTIVE_TERM", "No active term selected");
  }
  const a = await assertAssignment(teacherId, assignmentId, termId);

  // Offline-first idempotency: the mobile client mints the assessment id so a
  // queued create can be replayed after a lost response. Return the existing
  // row when it already belongs to this exact class, and refuse an id that
  // belongs to another class rather than silently reusing it.
  if (input.id) {
    const existing = await prisma.assessment.findUnique({
      where: { id: input.id },
      include: { gradeComponent: true },
    });
    if (existing) {
      const sameClass =
        existing.sectionId === a.sectionId &&
        existing.gradeComponent.subjectId === a.subjectId &&
        existing.gradeComponent.termId === a.termId;
      if (!sameClass) {
        throw new AppError(
          409,
          "ASSESSMENT_ID_CONFLICT",
          "This assessment id already belongs to another class"
        );
      }
      return {
        id: existing.id,
        title: existing.title,
        maxScore: existing.maxScore,
        dateGiven: existing.dateGiven.toISOString().slice(0, 10),
        createdAt: existing.createdAt.toISOString().slice(0, 10),
        audience: existing.audience,
        scores: {},
      };
    }
  }

  let component = await prisma.gradeComponent.findUnique({
    where: {
      subjectId_termId_componentType: {
        subjectId: a.subjectId,
        termId: a.termId,
        componentType: input.componentType,
      },
    },
  });
  if (!component) {

    const isSHS = a.section.gradeLevel === "G11" || a.section.gradeLevel === "G12";
    component = await prisma.gradeComponent.create({
      data: {
        subjectId: a.subjectId,
        termId: a.termId,
        componentType: input.componentType,
        weightPercentage: isSHS ? DEPED_SHS_WEIGHTS[input.componentType] : 0,
      },
    });
  }

  const assessment = await prisma.assessment.create({
    data: {
      ...(input.id ? { id: input.id } : {}),
      gradeComponentId: component.id,
      // Section-subject scope: this quiz/activity/exam lives only in the
      // section-subject class it was added from, never across sections.
      sectionId: a.sectionId,
      title: input.title.trim(),
      maxScore: input.maxScore,
      audience: input.audience ?? "regular",
      dateGiven: input.dateGiven ? new Date(input.dateGiven) : new Date(),
      createdBy: teacherId,
    },
  });

  await writeAudit({
    userId: teacherId,
    actionType: "create",
    sourceTable: "assessments",
    sourceId: assessment.id,
    reason: `Added ${input.componentType} assessment "${assessment.title}" to ${a.subject.name}`,
  });

  return {
    id: assessment.id,
    title: assessment.title,
    maxScore: assessment.maxScore,
    dateGiven: assessment.dateGiven.toISOString().slice(0, 10),
    createdAt: assessment.createdAt.toISOString().slice(0, 10),
    audience: assessment.audience,
    scores: {},
  };
}

export interface PatchAssessmentInput {
  title?: string;
  maxScore?: number;
  dateGiven?: string;
  audience?: "regular" | "adm";
}

export async function patchAssessment(
  ctx: GradingContext,
  assessmentId: string,
  input: PatchAssessmentInput,
) {
  const teacherId = ctx.userId;
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { gradeComponent: { select: { subjectId: true, termId: true } } },
  });
  if (!assessment) throw new AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found");
  // Section-subject scope: a scoped assessment can only be edited from its
  // own section-subject class. Legacy NULL rows stay editable from any
  // section teaching the subject.
  if (assessment.sectionId) {
    await assertAssignment(
      teacherId,
      `${assessment.gradeComponent.subjectId}|${assessment.sectionId}`,
      assessment.gradeComponent.termId,
    );
  } else {
    await assertSubjectAccess(teacherId, assessment.gradeComponent.subjectId, assessment.gradeComponent.termId);
  }

  const maxChanged =
    input.maxScore !== undefined && input.maxScore !== assessment.maxScore;
  const audienceChanged =
    input.audience !== undefined && input.audience !== assessment.audience;
  const updated = await prisma.assessment.update({
    where: { id: assessment.id },
    data: {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.maxScore !== undefined ? { maxScore: input.maxScore } : {}),
      ...(input.dateGiven !== undefined ? { dateGiven: new Date(input.dateGiven) } : {}),
      ...(input.audience !== undefined ? { audience: input.audience } : {}),
    },
  });

  // Audience changes move the whole row between grade pools, so every learner
  // in the subject/term needs a fresh final — not just the scored ones.
  if (audienceChanged) {
    await refreshFinals(assessment.gradeComponent.subjectId, assessment.gradeComponent.termId);
  } else if (maxChanged) {
    const rows = await prisma.studentGrade.findMany({
      where: { assessmentId: assessment.id },
      select: { id: true, rawScore: true, studentId: true, rosterId: true },
    });
    await prisma.$transaction(
      rows.map((g) =>
        prisma.studentGrade.update({
          where: { id: g.id },
          data: { percentageScore: (g.rawScore / updated.maxScore) * 100 },
        }),
      ) as never[],
    );
    const keys = rows.map((g) =>
      g.studentId ? { studentId: g.studentId } : { rosterId: g.rosterId as string },
    );
    await refreshFinals(
      assessment.gradeComponent.subjectId,
      assessment.gradeComponent.termId,
      keys,
    );
  }

  await writeAudit({
    userId: teacherId,
    actionType: "update",
    sourceTable: "assessments",
    sourceId: updated.id,
    reason: `Updated assessment "${updated.title}"`,
  });

  return {
    id: updated.id,
    title: updated.title,
    maxScore: updated.maxScore,
    dateGiven: updated.dateGiven.toISOString().slice(0, 10),
    audience: updated.audience,
  };
}

export async function deleteAssessment(ctx: GradingContext, assessmentId: string) {
  const teacherId = ctx.userId;
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: { gradeComponent: { select: { subjectId: true, termId: true } } },
  });
  if (!assessment) throw new AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found");
  // Section-subject scope: a scoped assessment can only be deleted from its
  // own section-subject class. Legacy NULL rows stay deletable from any
  // section teaching the subject.
  if (assessment.sectionId) {
    await assertAssignment(
      teacherId,
      `${assessment.gradeComponent.subjectId}|${assessment.sectionId}`,
      assessment.gradeComponent.termId,
    );
  } else {
    await assertSubjectAccess(teacherId, assessment.gradeComponent.subjectId, assessment.gradeComponent.termId);
  }

  const scored = await prisma.studentGrade.findMany({
    where: { assessmentId: assessment.id },
    select: { studentId: true, rosterId: true },
  });
  // An assessment that already carries grade entries is part of the class
  // record — it can be re-scored but never deleted (same lock rule as the
  // admin catalog: linked records block deletion).
  if (scored.length > 0) {
    throw new AppError(
      409,
      "ASSESSMENT_HAS_SCORES",
      "This assessment already has encoded scores and cannot be deleted.",
    );
  }
  await prisma.assessment.delete({ where: { id: assessment.id } });
  await refreshFinals(
    assessment.gradeComponent.subjectId,
    assessment.gradeComponent.termId,
    scored.map((g) =>
      g.studentId ? { studentId: g.studentId } : { rosterId: g.rosterId as string },
    ),
  );

  await writeAudit({
    userId: teacherId,
    actionType: "delete",
    sourceTable: "assessments",
    sourceId: assessment.id,
    reason: `Deleted assessment "${assessment.title}"`,
  });

  return { id: assessment.id, deleted: true };
}
