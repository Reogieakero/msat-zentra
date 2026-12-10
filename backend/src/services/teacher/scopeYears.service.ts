import { prisma } from "../../lib/prisma.js";

/**
 * How a teacher is attached to each school year. The settings term-scope card
 * keys off this so a desk opens on a year the login actually works in: the
 * school's *active* year can be an empty future year (the administrator just
 * rolled it over) while the teacher only advises/teaches in the previous one,
 * and every advisory endpoint then answers `404 NOT_ADVISER`.
 */
export interface TeacherScopeYear {
  schoolYearId: string;
  /** The login is the section adviser in this year. */
  isAdviser: boolean;
  advisorySectionCount: number;
  /** Distinct subject/section pairs from assignments + published timetable. */
  classCount: number;
}

const VISIBLE_STATUSES = ["APPROVED", "SUBMITTED"] as const;

export async function listTeacherScopeYears(
  teacherId: string,
): Promise<{ years: TeacherScopeYear[] }> {
  const [advisory, assigned, timetabled] = await Promise.all([
    prisma.section.findMany({
      where: { adviserId: teacherId },
      select: { schoolYearId: true },
    }),
    prisma.teacherSubjectAssignment.findMany({
      where: { teacherId },
      select: {
        subjectId: true,
        sectionId: true,
        term: { select: { schoolYearId: true } },
      },
    }),
    prisma.sectionTimetableEntry.findMany({
      where: {
        status: { in: [...VISIBLE_STATUSES] },
        teacherName: { userId: teacherId },
      },
      select: {
        subjectId: true,
        sectionId: true,
        // The section's year is the same as the entry's term year; reading it
        // off the section keeps this to one relation even for legacy rows.
        section: { select: { schoolYearId: true } },
      },
    }),
  ]);

  const byYear = new Map<string, TeacherScopeYear & { pairs: Set<string> }>();
  const entry = (yearId: string) => {
    const found = byYear.get(yearId);
    if (found) return found;
    const created = {
      schoolYearId: yearId,
      isAdviser: false,
      advisorySectionCount: 0,
      classCount: 0,
      pairs: new Set<string>(),
    };
    byYear.set(yearId, created);
    return created;
  };

  for (const row of advisory) {
    const year = entry(row.schoolYearId);
    year.isAdviser = true;
    year.advisorySectionCount += 1;
  }
  for (const row of assigned) {
    entry(row.term.schoolYearId).pairs.add(`${row.subjectId}|${row.sectionId}`);
  }
  for (const row of timetabled) {
    entry(row.section.schoolYearId).pairs.add(`${row.subjectId}|${row.sectionId}`);
  }

  return {
    years: [...byYear.values()].map(({ pairs, ...year }) => ({
      ...year,
      classCount: pairs.size,
    })),
  };
}
