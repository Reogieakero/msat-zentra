import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

/** One page version: id plus a version that changes whenever the page's data does. */
export interface PrincipalNavEntry {
  id: string;
  /**
   * `count:max(xmin)` of the rows behind the page — Postgres bumps a row's
   * `xmin` on every UPDATE without needing a schema column, so the sidebar dot
   * can tell "this changed" from "nothing happened" without depending on a
   * notification being fanned out.
   */
  v: string;
}

/**
 * One list per principal sidebar page. Kept in sync with `ROUTE_KEYS` in
 * `frontend/src/services/principal/navCounts.service.ts`.
 *
 * The principal is a whole-school, read-only oversight desk, so every page is
 * an aggregate over the rows it renders rather than a desk queue.
 */
export interface PrincipalNavQueues {
  /** Dashboard: unread notifications plus the term's referral and risk feed. */
  overview: PrincipalNavEntry[];
  /** Academics board: the term's gradebook rows and locked finals. */
  academics: PrincipalNavEntry[];
  /** Assigning desk: sections (school year) and their subject assignments. */
  assigning: PrincipalNavEntry[];
  /** Published timetables for the selected term. */
  timetable: PrincipalNavEntry[];
  /** Risk board: the term's risk snapshots. */
  riskBoard: PrincipalNavEntry[];
  /** Students page: the same live snapshots behind the roster metrics. */
  riskStudents: PrincipalNavEntry[];
  /** Attendance heatmap: the term's attendance records. */
  attendanceHeatmap: PrincipalNavEntry[];
  /** Academic heatmap: the term's gradebook rows. */
  academicHeatmap: PrincipalNavEntry[];
  /** Anecdotal heatmap: the term's (non-deleted) anecdotal records. */
  recordsHeatmap: PrincipalNavEntry[];
  /** Interventions page: the term's interventions and their counseling sessions. */
  interventions: PrincipalNavEntry[];
  /** ADM referrals: ADM cases filed this school year. */
  admReferrals: PrincipalNavEntry[];
  /** ADM report: ADM profiles plus the referrals behind them. */
  admReport: PrincipalNavEntry[];
  /** Honor roll: the term's final grades. */
  honorRoll: PrincipalNavEntry[];
}

export interface PrincipalNavContext {
  userId: string;
  termId: string | null;
  schoolYearId: string | null;
}

function mergeEntries(...groups: PrincipalNavEntry[][]): PrincipalNavEntry[] {
  const seen = new Set<string>();
  const merged: PrincipalNavEntry[] = [];
  for (const group of groups) {
    for (const entry of group) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      merged.push(entry);
    }
  }
  return merged;
}

/**
 * Compact per-page versions for the principal sidebar dots. One roundtrip on
 * purpose: the rail polls this while the desk is visible and every extra query
 * is a full pooler round trip. Each branch aggregates to a single row
 * (`COUNT:MAX(xmin)`) instead of one entry per record — the principal only
 * needs "this page's data moved", not the exact queue size.
 *
 * Scope mirrors the pages: term-scoped tables follow the desk's selected term,
 * while the two structural desks (Assigning, ADM cases) follow the school year
 * like the boards they open.
 */
export async function getPrincipalNavQueues(
  ctx: PrincipalNavContext,
): Promise<PrincipalNavQueues> {
  const termOnly = ctx.termId ? Prisma.sql`AND t."termId" = ${ctx.termId}` : Prisma.sql`AND FALSE`;
  const yearOnly = ctx.schoolYearId
    ? Prisma.sql`AND y."schoolYearId" = ${ctx.schoolYearId}`
    : Prisma.sql`AND FALSE`;
  // `Referral` / `AdmLearnerProfile` carry only `termId` (no `schoolYearId`),
  // so the school year is resolved through their term — quoting a missing
  // column here returned 500 on every poll.
  const yearTermOnly = ctx.schoolYearId
    ? Prisma.sql`AND t."termId" IN (SELECT id FROM "Term" WHERE "schoolYearId" = ${ctx.schoolYearId})`
    : Prisma.sql`AND FALSE`;

  const rows = await prisma.$queryRaw<{ q: string; id: string; v: string }[]>(
    Prisma.sql`
      WITH notifications AS (
        SELECT COALESCE(MAX(xmin::text::bigint)::text, '0') AS v
        FROM "Notification"
        WHERE "userId" = ${ctx.userId} AND "isRead" = false
      ),
      snapshots AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "RiskSnapshot" t
        WHERE TRUE ${termOnly}
      ),
      referrals AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "Referral" t
        WHERE TRUE ${termOnly}
      ),
      attendance AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "AttendanceRecord" t
        WHERE TRUE ${termOnly}
      ),
      anecdotes AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "AnecdotalRecord" t
        WHERE t."deletedAt" IS NULL ${termOnly}
      ),
      interventions AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "Intervention" t
        WHERE TRUE ${termOnly}
      ),
      sessions AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(s.xmin::text::bigint)::text, '0') AS v
        FROM "CounselingSession" s
        JOIN "Intervention" t ON t.id = s."interventionId"
        WHERE TRUE ${termOnly}
      ),
      grades AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(g.xmin::text::bigint)::text, '0') AS v
        FROM "StudentGrade" g
        JOIN "Assessment" a ON a.id = g."assessmentId"
        JOIN "GradeComponent" t ON t.id = a."gradeComponentId"
        WHERE TRUE ${termOnly}
      ),
      finals AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "FinalGrade" t
        WHERE TRUE ${termOnly}
      ),
      sections AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(y.xmin::text::bigint)::text, '0') AS v
        FROM "Section" y
        WHERE TRUE ${yearOnly}
      ),
      assignments AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "TeacherSubjectAssignment" t
        WHERE TRUE ${termOnly}
      ),
      timetable AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "SectionTimetableEntry" t
        WHERE t.status = 'APPROVED' ${termOnly}
      ),
      adm AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "AdmLearnerProfile" t
        WHERE TRUE ${yearTermOnly}
      ),
      adm_referrals AS (
        SELECT COUNT(*)::text || ':' ||
               COALESCE(MAX(t.xmin::text::bigint)::text, '0') AS v
        FROM "Referral" t
        WHERE t."referredToRole" = 'adm_coordinator' ${yearTermOnly}
      )
      SELECT 'overview'::text AS q, 'notifications'::text AS id, v FROM notifications
      UNION ALL SELECT 'overview', 'risk', v FROM snapshots
      UNION ALL SELECT 'overview', 'referrals', v FROM referrals
      UNION ALL SELECT 'academics', 'grades', v FROM grades
      UNION ALL SELECT 'academics', 'finals', v FROM finals
      UNION ALL SELECT 'assigning', 'sections', v FROM sections
      UNION ALL SELECT 'assigning', 'assignments', v FROM assignments
      UNION ALL SELECT 'timetable', 'timetable', v FROM timetable
      UNION ALL SELECT 'riskBoard', 'risk', v FROM snapshots
      UNION ALL SELECT 'riskStudents', 'risk', v FROM snapshots
      UNION ALL SELECT 'attendanceHeatmap', 'attendance', v FROM attendance
      UNION ALL SELECT 'academicHeatmap', 'grades', v FROM grades
      UNION ALL SELECT 'recordsHeatmap', 'anecdotes', v FROM anecdotes
      UNION ALL SELECT 'interventions', 'interventions', v FROM interventions
      UNION ALL SELECT 'interventions', 'sessions', v FROM sessions
      UNION ALL SELECT 'admReferrals', 'adm-referrals', v FROM adm_referrals
      UNION ALL SELECT 'admReport', 'adm', v FROM adm
      UNION ALL SELECT 'admReport', 'adm-referrals', v FROM adm_referrals
      UNION ALL SELECT 'honorRoll', 'finals', v FROM finals
    `,
  );

  const queues: PrincipalNavQueues = {
    overview: [],
    academics: [],
    assigning: [],
    timetable: [],
    riskBoard: [],
    riskStudents: [],
    attendanceHeatmap: [],
    academicHeatmap: [],
    recordsHeatmap: [],
    interventions: [],
    admReferrals: [],
    admReport: [],
    honorRoll: [],
  };
  for (const row of rows) {
    const key = row.q as keyof PrincipalNavQueues;
    if (!(key in queues)) continue;
    queues[key].push({ id: row.id, v: row.v });
  }

  return {
    ...queues,
    overview: mergeEntries(queues.overview),
    academics: mergeEntries(queues.academics),
    assigning: mergeEntries(queues.assigning),
    timetable: mergeEntries(queues.timetable),
    riskBoard: mergeEntries(queues.riskBoard),
    riskStudents: mergeEntries(queues.riskStudents),
    attendanceHeatmap: mergeEntries(queues.attendanceHeatmap),
    academicHeatmap: mergeEntries(queues.academicHeatmap),
    recordsHeatmap: mergeEntries(queues.recordsHeatmap),
    interventions: mergeEntries(queues.interventions),
    admReferrals: mergeEntries(queues.admReferrals),
    admReport: mergeEntries(queues.admReport),
    honorRoll: mergeEntries(queues.honorRoll),
  };
}
