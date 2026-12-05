import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { clampPage, paginated } from "../../lib/pagination.js";
import { adviserSectionsOr404 } from "../../modules/teacher/advisory.repository.js";
import { sectionLearners } from "./modules.service.js";
import { reflectionRow } from "../student/selfReflections.service.js";
import type { AdvisoryContext } from "./advisory.types.js";

export type ReflectionLearnerStatus = "submitted" | "unsubmitted";

interface Query {
  page: number;
  pageSize: number;
  sectionId?: string;
  status?: ReflectionLearnerStatus;
}

/**
 * The adviser's self-reflection board: every advisee in the selected section,
 * with all reflection entries they wrote for the selected term. Roster-only
 * learners stay on the board as "not submitted" — they cannot sign in yet.
 */
export async function listAdviserSelfReflections(
  ctx: AdvisoryContext,
  query: Query,
) {
  if (!ctx.termId) {
    throw new AppError(
      409,
      "NO_TERM",
      "Select a school year and term first",
    );
  }

  const sections = await adviserSectionsOr404(ctx.userId, ctx.schoolYearId);
  const section = query.sectionId
    ? sections.find((s) => s.id === query.sectionId)
    : sections[0];
  if (!section) {
    throw new AppError(404, "SECTION_NOT_FOUND", "Section is not in your advisory");
  }

  const learners = await sectionLearners(section.id);
  const studentIds = learners
    .map((learner) => learner.studentId)
    .filter((id): id is string => Boolean(id));

  const entries =
    studentIds.length > 0
      ? await prisma.selfReflection.findMany({
          where: { termId: ctx.termId, studentId: { in: studentIds } },
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        })
      : [];

  const byStudent = new Map<string, typeof entries>();
  for (const entry of entries) {
    const list = byStudent.get(entry.studentId);
    if (list) list.push(entry);
    else byStudent.set(entry.studentId, [entry]);
  }

  const rows = learners.map((learner) => {
    const reflections = learner.studentId
      ? byStudent.get(learner.studentId) ?? []
      : [];
    return {
      key: learner.key,
      studentId: learner.studentId,
      rosterId: learner.rosterId,
      name: learner.name,
      lrn: learner.lrn,
      mascot: learner.mascot,
      hasAccount: Boolean(learner.studentId),
      submitted: reflections.length > 0,
      count: reflections.length,
      latestSubmittedAt: reflections[0]?.submittedAt.toISOString() ?? null,
      reflections: reflections.map(reflectionRow),
    };
  });

  const counts = {
    learners: rows.length,
    submitted: rows.filter((row) => row.submitted).length,
    unsubmitted: rows.filter((row) => !row.submitted).length,
  };

  const filtered = query.status
    ? rows.filter((row) =>
        query.status === "submitted" ? row.submitted : !row.submitted,
      )
    : rows;
  const safePage = clampPage(query.page, filtered.length, query.pageSize);
  const start = (safePage - 1) * query.pageSize;

  return {
    sections,
    section,
    counts,
    ...paginated(
      filtered.slice(start, start + query.pageSize),
      filtered.length,
      safePage,
      query.pageSize,
    ),
  };
}
