import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { GRADE_BAND_7_10 } from "../../lib/roles.js";
import { fanoutToRole } from "../../lib/notify.js";
import {
  archivedAdvisoryLearnerIds,
  excludeArchivedProfiles,
  excludeArchivedRosters,
} from "../../lib/learnerVisibility.js";
import type { GradeLevel } from "../../generated/prisma/client.js";
import { normalizeSubjectName } from "../sf10/subject-aliases.js";
import { uploadFile, sf10ObjectPath, getSf10Bucket } from "../../lib/storage.js";
import { parseFullName } from "../sf10/learner-identity.service.js";
import {
  applyAutoFilledSubjects,
  createAutoPopulatedRecord,
  type OcrSubjectPayload,
} from "../sf10/records.service.js";
import {
  fillSf10Template,
  fillShsSf10Template,
  renderSf10Pdf,
  type Sf10TemplateSubjectRow,
} from "../sf10/template-file.service.js";
import type { Sf10Context } from "../sf10/sf10.types.js";

export interface GradeFact {
  subjectId: string;
  subjectName: string;
  termNumber: number;
  rating: number;
  /** Stored Core/Applied/Specialized tag, carried through to the SF10 form. */
  category?: string;
}

export interface AutofillSkip {
  subject: string;
  terms: number;
  reason: string;
}

export interface AutofillRow {
  subject: string;
  norm: string;
  rating: number;
  quarters: Array<number | null>;
  remarks: "PASSED" | "FAILED";
  category?: string;
}

export interface AutofillRowBuild {
  rows: AutofillRow[];
  skipped: AutofillSkip[];
}

function ratingsOf(facts: GradeFact[]): GradeFact[] {
  return facts.filter((f) => Number.isFinite(f.rating));
}

/**
 * Pure helper: one SF10 row per subject, filled term by term. Each locked term
 * lands in its own quarter (Q1–Q3 from terms 1–3; Q4 stays blank because
 * Zentra runs trimesters), so an adviser can run the auto-fill as soon as a
 * term is locked — an unlocked term just leaves its quarter blank. The subject
 * rating is the rounded mean of the quarters that are filled.
 */
export function buildAutofillRows(
  facts: GradeFact[],
  gradeLevel: string,
  requiredTermNumbers: number[],
): AutofillRowBuild {
  const clean = ratingsOf(facts);
  const bySubject = new Map<string, { name: string; category?: string; byTerm: Map<number, number> }>();
  for (const f of clean) {
    const entry = bySubject.get(f.subjectId) ?? {
      name: f.subjectName,
      category: f.category,
      byTerm: new Map(),
    };
    entry.byTerm.set(f.termNumber, f.rating);
    bySubject.set(f.subjectId, entry);
  }

  const rows: AutofillRow[] = [];
  for (const [, entry] of bySubject) {
    // SF10 always has four quarter columns; Zentra runs trimesters, so Q4 stays blank.
    const quarters: Array<number | null> = [null, null, null, null];
    const filled: number[] = [];
    for (const term of requiredTermNumbers.slice(0, 4)) {
      const rating = entry.byTerm.get(term);
      if (rating == null || !Number.isFinite(rating)) continue;
      const rounded = Math.round(rating);
      quarters[term - 1] = rounded;
      filled.push(rounded);
    }
    if (filled.length === 0) continue;
    const rating = Math.round(filled.reduce((sum, v) => sum + v, 0) / filled.length);
    rows.push({
      subject: entry.name,
      norm: normalizeSubjectName(entry.name),
      rating,
      quarters,
      remarks: rating >= 75 ? "PASSED" : "FAILED",
      category: entry.category,
    });
  }
  rows.sort((a, b) => a.subject.localeCompare(b.subject));
  return { rows, skipped: [] };
}

interface SectionLearner {
  lrn: string;
  name: string;
  mascot: string | null;
  gradeLevel: GradeLevel;
  profileId: string | null;
  /** Grade + section on the learner's SF10 owner profile (null when no account). */
  profileGradeLevel: GradeLevel | null;
  birthdate: Date | null;
  gender: string | null;
  rosterIds: string[];
}

interface Sf10RecordLite {
  id: string;
  desk: string;
  status: string;
  source: string;
  currentVersion: number;
  lrn: string;
  /** Grade the file classifies — a released form for an earlier grade can be carried forward. */
  gradeLevel: string | null;
  /** Set on a released form: it is the vault copy for that school year. */
  archivedAt: Date | null;
  updatedAt: Date;
}

interface SectionContext {
  section: { id: string; name: string; gradeLevel: GradeLevel; schoolYearId: string };
  schoolYear: { id: string; name: string };
  requiredTermNumbers: number[];
  learners: SectionLearner[];
  recordsByLrn: Map<string, Sf10RecordLite[]>;
  grants: Array<{ sectionId: string; status: string; approvedLrns: string[] }>;
  factsByLrn: Map<string, GradeFact[]>;
}

export interface AutofillCandidate {
  lrn: string;
  name: string;
  mascot: string | null;
  gradeLevel: string;
  section: string;
  recordId: string | null;
  recordStatus: string | null;
  /** `auto_populated` = the stored upload is an older render of our template. */
  recordSource: string | null;
  currentVersion: number | null;
  subjectsReady: number;
  subjectsSkipped: number;
  ready: boolean;
  /** SF10 access granted and approved grades exist — the JHS template can render. */
  templateReady: boolean;
  /**
   * The learner's form is already released (vault copy); this run opens a new
   * open record from it and fills this school year there.
   */
  carryForward: boolean;
  reason: string | null;
}

export interface AutofillPreviewStudent extends AutofillCandidate {
  rows: AutofillRow[];
  skipped: AutofillSkip[];
}

export interface AutofillPreview {
  sectionId: string;
  section: string;
  gradeLevel: string;
  schoolYear: { id: string; name: string };
  students: AutofillPreviewStudent[];
}

export interface AutofillResultRow {
  lrn: string;
  name: string;
  status: "updated" | "skipped" | "failed";
  recordId: string | null;
  version: number | null;
  added: number;
  replaced: number;
  message: string;
}

export interface AutofillResult {
  sectionId: string;
  section: string;
  updated: number;
  skipped: number;
  failed: number;
  results: AutofillResultRow[];
}

/**
 * Access is LRN-scoped: a per-student approval grants that learner even when
 * their profile has no section, and a whole-request approval covers every
 * advisee on the advisory section's roster. The SF10 record links to the
 * learner by LRN only — the profile's stored section/grade is never the gate.
 */
function hasGrant(
  grants: Array<{ sectionId: string; status: string; approvedLrns: string[] }>,
  lrn: string,
  sectionId: string,
): boolean {
  return grants.some(
    (g) => g.approvedLrns.includes(lrn) || (g.status === "approved" && g.sectionId === sectionId),
  );
}

/**
 * Grades whose advisory desk may auto-fill without a registry access grant.
 * Grade 7 enrolment opens the learner's SF10, and Grade 11 is the first SHS
 * year the adviser already fills from the section's locked grades. Every other
 * grade waits for the record keeper / registrar to approve the grant first.
 */
function fillsWithoutGrant(grade: string): boolean {
  return grade === "G7" || grade === "G11";
}

/**
 * Desk that owns the learner's SF10 record. The current grade comes from the
 * advisory section (the enrollment being filled), not the profile field — a
 * profile can lag behind the roster and would otherwise pick the wrong desk.
 *
 * A learner can now hold more than one record per desk: the released forms of
 * earlier school years (archived, in the vault) plus the open form of the year
 * being filled. Prefer the open one, then the newest archived one — the fill
 * carries the released copy forward on its own (`carryForwardReleasedRecord`).
 */
function recordFor(
  records: Sf10RecordLite[],
  currentGrade: string,
): Sf10RecordLite | null {
  const desk = (GRADE_BAND_7_10 as string[]).includes(currentGrade) ? "record_keeper" : "registrar";
  const ordered = [...records].sort((a, b) => {
    const aArchived = a.archivedAt ? 1 : 0;
    const bArchived = b.archivedAt ? 1 : 0;
    if (aArchived !== bArchived) return aArchived - bArchived;
    return b.updatedAt.getTime() - a.updatedAt.getTime();
  });
  return (
    ordered.find((r) => r.desk === desk) ??
    ordered[0] ??
    null
  );
}

async function loadContext(
  userId: string,
  sectionId: string,
  onlyLrns?: Set<string>,
): Promise<SectionContext> {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: {
      id: true,
      name: true,
      gradeLevel: true,
      adviserId: true,
      schoolYearId: true,
      schoolYear: { select: { id: true, name: true } },
    },
  });
  if (!section) throw new AppError(404, "NOT_FOUND", "Section not found");
  if (section.adviserId !== userId) {
    throw new AppError(403, "FORBIDDEN", "You can only auto-fill your own advisory section");
  }

  const archivedLearners = await archivedAdvisoryLearnerIds();
  const [profiles, roster, terms, grants] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { sectionId, ...excludeArchivedProfiles(archivedLearners) },
      select: {
        userId: true,
        lrn: true,
        mascot: true,
        gradeLevel: true,
        birthdate: true,
        gender: true,
        user: { select: { fullName: true } },
      },
      orderBy: { lrn: "asc" },
    }),
    prisma.studentRoster.findMany({
      where: { sectionId, ...excludeArchivedRosters(archivedLearners) },
      select: { id: true, lrn: true, fullName: true, mascot: true, gradeLevel: true },
      orderBy: { lrn: "asc" },
    }),
    prisma.term.findMany({
      where: { schoolYearId: section.schoolYearId },
      orderBy: { termNumber: "asc" },
      select: { termNumber: true },
    }),
    // Every grant the adviser holds: per-LRN approvals can come from a request
    // filed for another section, and whole-request approvals are section-scoped.
    prisma.adviserSf10AccessRequest.findMany({
      where: { adviserId: userId },
      select: { sectionId: true, status: true, approvedLrns: true },
    }),
  ]);

  const requiredTermNumbers = terms
    .map((t) => t.termNumber)
    .filter((n) => n >= 1 && n <= 4)
    .slice(0, 4);
  if (requiredTermNumbers.length === 0) {
    throw new AppError(409, "NO_TERMS", "This school year has no terms to fill from.");
  }

  const learnersByLrn = new Map<string, SectionLearner>();
  for (const p of profiles) {
    learnersByLrn.set(p.lrn, {
      lrn: p.lrn,
      name: p.user.fullName,
      mascot: p.mascot ?? null,
      gradeLevel: p.gradeLevel,
      profileId: p.userId,
      profileGradeLevel: p.gradeLevel,
      birthdate: p.birthdate ?? null,
      gender: p.gender ?? null,
      rosterIds: [],
    });
  }
  for (const r of roster) {
    const existing = learnersByLrn.get(r.lrn);
    if (existing) {
      existing.rosterIds.push(r.id);
      continue;
    }
    learnersByLrn.set(r.lrn, {
      lrn: r.lrn,
      name: r.fullName,
      mascot: r.mascot ?? null,
      gradeLevel: r.gradeLevel,
      profileId: null,
      profileGradeLevel: null,
      birthdate: null,
      gender: null,
      rosterIds: [r.id],
    });
  }

  // Roster rows are the section enlistment; the learner's account may not point
  // back at this section (moved, or enrolled by LRN only). Resolve it by LRN so
  // the flow never depends on the account's section being in sync.
  const unresolvedLrns = [...learnersByLrn.values()]
    .filter((l) => !l.profileId && (!onlyLrns || onlyLrns.size === 0 || onlyLrns.has(l.lrn)))
    .map((l) => l.lrn);
  if (unresolvedLrns.length > 0) {
    const byLrn = await prisma.studentProfile.findMany({
      where: { lrn: { in: unresolvedLrns } },
      select: {
        userId: true,
        lrn: true,
        mascot: true,
        gradeLevel: true,
        birthdate: true,
        gender: true,
        user: { select: { fullName: true } },
      },
    });
    for (const p of byLrn) {
      const learner = learnersByLrn.get(p.lrn);
      if (!learner) continue;
      learner.profileId = p.userId;
      learner.profileGradeLevel = p.gradeLevel;
      learner.name = p.user.fullName;
      learner.mascot = p.mascot ?? learner.mascot;
      learner.birthdate = p.birthdate ?? learner.birthdate;
      learner.gender = p.gender ?? learner.gender;
    }
  }

  let learners = [...learnersByLrn.values()];
  if (onlyLrns && onlyLrns.size > 0) learners = learners.filter((l) => onlyLrns.has(l.lrn));

  const profileIds = learners.map((l) => l.profileId).filter((id): id is string => id != null);
  const rosterIds = learners.flatMap((l) => l.rosterIds);

  const [records, finals] = await Promise.all([
    learners.length > 0
      ? prisma.sf10Record.findMany({
          where: { lrn: { in: learners.map((l) => l.lrn) } },
          select: {
            id: true,
            desk: true,
            status: true,
            source: true,
            currentVersion: true,
            lrn: true,
            gradeLevel: true,
            archivedAt: true,
            updatedAt: true,
          },
        })
      : Promise.resolve([] as Sf10RecordLite[]),
    prisma.finalGrade.findMany({
      where: {
        lockStatus: { in: ["locked", "adviser_approved"] },
        term: { schoolYearId: section.schoolYearId },
        OR: [
          ...(profileIds.length > 0 ? [{ studentId: { in: profileIds } }] : []),
          ...(rosterIds.length > 0 ? [{ rosterId: { in: rosterIds } }] : []),
        ],
      },
      select: {
        studentId: true,
        rosterId: true,
        subjectId: true,
        transmutedGrade: true,
        computedAverage: true,
        term: { select: { termNumber: true } },
        subject: { select: { name: true, category: true } },
      },
    }),
  ]);

  const recordsByLrn = new Map<string, Sf10RecordLite[]>();
  for (const r of records) {
    const list = recordsByLrn.get(r.lrn) ?? [];
    list.push(r);
    recordsByLrn.set(r.lrn, list);
  }

  const lrnByProfile = new Map(learners.filter((l) => l.profileId).map((l) => [l.profileId as string, l.lrn]));
  const lrnByRoster = new Map<string, string>();
  for (const l of learners) for (const id of l.rosterIds) lrnByRoster.set(id, l.lrn);

  const factsByLrn = new Map<string, GradeFact[]>();
  for (const f of finals) {
    const rating = f.transmutedGrade ?? f.computedAverage;
    if (rating == null || !Number.isFinite(rating)) continue;
    const lrn = (f.studentId ? lrnByProfile.get(f.studentId) : undefined) ?? (f.rosterId ? lrnByRoster.get(f.rosterId) : undefined);
    if (!lrn) continue;
    const list = factsByLrn.get(lrn) ?? [];
    list.push({
      subjectId: f.subjectId,
      subjectName: f.subject.name,
      termNumber: f.term.termNumber,
      rating,
      category: f.subject.category,
    });
    factsByLrn.set(lrn, list);
  }

  return {
    section: {
      id: section.id,
      name: section.name,
      gradeLevel: section.gradeLevel,
      schoolYearId: section.schoolYearId,
    },
    schoolYear: section.schoolYear,
    requiredTermNumbers,
    learners,
    recordsByLrn,
    grants,
    factsByLrn,
  };
}

function buildStudent(
  learner: SectionLearner,
  ctx: SectionContext,
): AutofillPreviewStudent {
  // The section is the current enrollment: it decides which grade block the
  // locked finals are filed under. `profile.gradeLevel` can be stale
  // (e.g. registered as G8 but sitting in a G7 section), so never use it here.
  const grade: GradeLevel = ctx.section.gradeLevel;
  // The store is LRN-keyed: a roster-only advisee can still have a filed SF10.
  const record = recordFor(ctx.recordsByLrn.get(learner.lrn) ?? [], grade);
  // Access is granted per learner by LRN: a per-student approval follows the
  // LRN wherever the SF10 record is filed, and a whole-request approval covers
  // the advisory section. The profile's section/grade never gates the fill.
  const grant = hasGrant(ctx.grants, learner.lrn, ctx.section.id);
  const { rows, skipped } = buildAutofillRows(
    ctx.factsByLrn.get(learner.lrn) ?? [],
    grade,
    ctx.requiredTermNumbers,
  );

  // Grade 7 enrolment opens the learner's SF10 and Grade 11 anchors the SHS
  // form, so the advisory desk fills both without a registry access request;
  // every other grade waits for the record keeper / registrar to approve the
  // grant first. Once access is approved the fill also opens the record when
  // the registry desk has not uploaded a form yet — Grades 7–10 use the
  // school's own JHS template and 11–12 the SHS book, so a missing record is
  // not a reason to refuse. A learner with no recorded grades still waits —
  // there is nothing to write.
  const isFirstSf10 = fillsWithoutGrant(grade);
  const accessOk = grant || isFirstSf10;
  // A released form for an EARLIER grade is carried forward into a new open
  // record for this school year; a released form that already carries this
  // grade is this year's closed form, so the fill stays blocked.
  const carryForward =
    record?.status === "released" &&
    !(record.gradeLevel && record.gradeLevel === grade);
  let reason: string | null = null;
  if (!accessOk) reason = "SF10 access not approved";
  else if (record?.status === "released" && !carryForward) reason = "SF10 already released";
  else if (rows.length === 0) {
    reason = "No locked grades yet";
  }

  return {
    lrn: learner.lrn,
    name: learner.name,
    mascot: learner.mascot,
    gradeLevel: grade,
    section: ctx.section.name,
    recordId: record?.id ?? null,
    recordStatus: record?.status ?? null,
    recordSource: record?.source ?? null,
    currentVersion: record?.currentVersion ?? null,
    subjectsReady: rows.length,
    subjectsSkipped: skipped.length,
    ready: reason === null && rows.length > 0,
    templateReady: accessOk && rows.length > 0,
    carryForward,
    reason,
    rows,
    skipped,
  };
}

export async function listCandidates(userId: string, sectionId: string): Promise<{ candidates: AutofillCandidate[] }> {
  const ctx = await loadContext(userId, sectionId);
  const candidates = ctx.learners
    .map((l) => buildStudent(l, ctx))
    .map(({ rows: _rows, skipped: _skipped, ...rest }) => rest);
  return { candidates };
}

async function buildPreview(
  userId: string,
  sectionId: string,
  studentLrns: string[],
): Promise<{ ctx: SectionContext; students: AutofillPreviewStudent[] }> {
  const picked = new Set(studentLrns.map((l) => l.trim()).filter(Boolean));
  if (picked.size === 0) throw new AppError(400, "BAD_REQUEST", "Pick at least one student");
  if (picked.size > 200) throw new AppError(400, "BAD_REQUEST", "Select at most 200 students");

  const ctx = await loadContext(userId, sectionId, picked);
  if (ctx.learners.length !== picked.size) {
    throw new AppError(400, "BAD_REQUEST", "Selected students must belong to your advisory section");
  }
  return { ctx, students: ctx.learners.map((l) => buildStudent(l, ctx)) };
}

export async function getPreview(
  userId: string,
  sectionId: string,
  studentLrns: string[],
): Promise<AutofillPreview> {
  const { ctx, students } = await buildPreview(userId, sectionId, studentLrns);
  return {
    sectionId: ctx.section.id,
    section: ctx.section.name,
    gradeLevel: ctx.section.gradeLevel,
    schoolYear: ctx.schoolYear,
    students,
  };
}

/**
 * Fill the school's SF10 template with the learner's auto-fill rows. The JHS
 * book covers Grades 7–10, the Strengthened SHS book Grades 11–12.
 */
/** Current-grade auto-fill rows mapped to the template's row shape. */
function currentTemplateRows(
  rows: AutofillRow[],
  grade: string,
): Sf10TemplateSubjectRow[] {
  return rows.map((r) => ({
    subject: r.subject,
    quarters: r.quarters,
    rating: r.rating,
    remarks: r.remarks,
    category: r.category,
    gradeLevel: grade,
  }));
}

/**
 * Everything the rendered form must print: the previous grades already on the
 * record plus this run's current-grade rows. Mirrors the merge in
 * `applyAutoFilledSubjects` — prior rows of the same grade are replaced by the
 * current locked grades (by normalized subject name), every other row is kept —
 * so the printed SF10 matches the stored subject payload instead of replacing
 * earlier years with a blank template block.
 */
async function mergedTemplateRows(
  recordId: string | null,
  grade: string,
  rows: AutofillRow[],
): Promise<Sf10TemplateSubjectRow[]> {
  const current = currentTemplateRows(rows, grade);
  if (!recordId) return current;
  const record = await prisma.sf10Record.findUnique({
    where: { id: recordId },
    select: { ocrExtractedData: true },
  });
  const payload = record?.ocrExtractedData as unknown as { subjects?: OcrSubjectPayload[] } | null;
  const prior = Array.isArray(payload?.subjects) ? payload.subjects : [];
  const currentNorms = new Set(rows.map((r) => r.norm));
  const kept: Sf10TemplateSubjectRow[] = [];
  for (const s of prior) {
    const sameGrade = (s.gradeLevel ?? null) === grade;
    if (sameGrade && currentNorms.has(s.norm)) continue;
    const rating = s.rating ?? s.grade ?? null;
    if (rating == null || !Number.isFinite(rating)) continue;
    const quarters =
      Array.isArray(s.quarters) && s.quarters.length > 0
        ? ([0, 1, 2, 3].map((i) => s.quarters?.[i] ?? null) as Array<number | null>)
        : ([rating, null, null, null] as Array<number | null>);
    kept.push({
      subject: s.rawName || s.norm,
      quarters,
      rating: Math.round(rating),
      remarks: s.remarks === "FAILED" || rating < 75 ? "FAILED" : "PASSED",
      gradeLevel: s.gradeLevel ?? grade,
    });
  }
  return [...kept, ...current];
}

async function renderTemplateWorkbook(
  learner: SectionLearner,
  ctx: SectionContext,
  grade: string,
  rows: Sf10TemplateSubjectRow[],
  adviserName: string | null,
): Promise<Buffer> {
  const fill = (GRADE_BAND_7_10 as string[]).includes(grade)
    ? fillSf10Template
    : fillShsSf10Template;
  return fill({
    learner: {
      ...parseFullName(learner.name),
      lrn: learner.lrn,
      birthdate: learner.birthdate ? mmDdYyyy(learner.birthdate) : null,
      sex: learner.gender,
      gradeLevel: grade,
      section: ctx.section.name,
      schoolYear: ctx.schoolYear.name,
      adviserName,
    },
    rows: rows.map((r) => ({
      subject: r.subject,
      quarters: r.quarters,
      rating: r.rating,
      remarks: r.remarks,
      category: r.category,
      gradeLevel: r.gradeLevel ?? grade,
    })),
  });
}

const SF10_XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Build the DepEd form itself — the spreadsheet plus its printed PDF — for one
 * learner. Every auto-fill version files both, so the drawer's Preview shows
 * the real form even when the adviser never pressed Build.
 */
async function renderTemplateFiles(
  learner: SectionLearner,
  ctx: SectionContext,
  grade: string,
  rows: Sf10TemplateSubjectRow[],
  adviserName: string | null,
): Promise<{ pdf: Buffer; xlsx: Buffer }> {
  const workbook = await renderTemplateWorkbook(learner, ctx, grade, rows, adviserName);
  return { pdf: await renderSf10Pdf(workbook), xlsx: workbook };
}

/**
 * Create the SF10 record a learner does not have yet (Grades 7–10: no prior
 * form has ever been filed) so auto-fill can fill it in the same run.
 * The generated template becomes the record's first upload, exactly like the
 * template download path, so the registry desk opens the same document.
 */
async function createRecordForLearner(
  writeCtx: Sf10Context,
  learner: SectionLearner,
  ctx: SectionContext,
  student: AutofillPreviewStudent,
  adviserName: string | null,
): Promise<{ recordId: string; fileUrl: string; xlsxUrl: string }> {
  const grade = String(student.gradeLevel);
  // Auto-fill files the printed form, so the record's opening upload is the
  // real template render (LibreOffice print, hand-drawn SF10 layout as the
  // fallback), with the spreadsheet kept beside it for the same version.
  const files = await renderTemplateFiles(
    learner,
    ctx,
    grade,
    currentTemplateRows(student.rows, grade),
    adviserName,
  );
  const [fileUrl, xlsxUrl] = await Promise.all([
    uploadFile(files.pdf, sf10ObjectPath(learner.lrn, "pdf"), "application/pdf", getSf10Bucket()),
    uploadFile(files.xlsx, sf10ObjectPath(learner.lrn, "xlsx"), SF10_XLSX_MIME, getSf10Bucket()),
  ]);
  const created = await createAutoPopulatedRecord(writeCtx, {
    lrn: learner.lrn,
    learnerName: learner.name,
    gradeLevel: grade,
    desk: (GRADE_BAND_7_10 as string[]).includes(grade) ? "record_keeper" : "registrar",
    fileUrl,
  });
  return { recordId: created.id, fileUrl, xlsxUrl };
}

export async function runAutofill(
  ctx: Sf10Context,
  sectionId: string,
  studentLrns: string[],
): Promise<AutofillResult> {
  const { ctx: section, students } = await buildPreview(ctx.userId, sectionId, studentLrns);
  const preview = {
    sectionId: section.section.id,
    section: section.section.name,
    gradeLevel: section.section.gradeLevel,
    schoolYear: section.schoolYear,
  };
  const results: AutofillResultRow[] = [];
  let adviserName: string | null | undefined;
  const resolveAdviserName = async () => {
    if (adviserName !== undefined) return adviserName;
    const adviser = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { fullName: true },
    });
    adviserName = adviser?.fullName ?? null;
    return adviserName;
  };

  for (const student of students) {
    if (!student.ready) {
      results.push({
        lrn: student.lrn,
        name: student.name,
        status: "skipped",
        recordId: student.recordId,
        version: null,
        added: 0,
        replaced: 0,
        message: student.reason ?? "Nothing to fill",
      });
      continue;
    }
    try {
      const payload: OcrSubjectPayload[] = student.rows.map((r) => ({
        rawName: r.subject,
        norm: r.norm,
        grade: r.rating,
        rating: r.rating,
        gradeLevel: student.gradeLevel,
        quarters: r.quarters,
        remarks: r.remarks,
      }));
      let recordId = student.recordId;
      let generatedFileUrl: string | undefined;
      let generatedXlsxUrl: string | undefined;
      let renderFiles: (() => Promise<{ pdf: Buffer; xlsx: Buffer }>) | undefined;
      const learner = section.learners.find((l) => l.lrn === student.lrn);
      if (!learner) {
        throw new AppError(404, "NOT_FOUND", "Learner is not on this advisory section");
      }
      if (!recordId) {
        const created = await createRecordForLearner(
          ctx,
          learner,
          section,
          student,
          await resolveAdviserName(),
        );
        recordId = created.recordId;
        generatedFileUrl = created.fileUrl;
        generatedXlsxUrl = created.xlsxUrl;
      } else {
        // Previous grades already on the record print beside this year's rows,
        // so an auto-fill keeps the learner's earlier SF10 years intact.
        const renderRows = await mergedTemplateRows(
          recordId,
          student.gradeLevel,
          student.rows,
        );
        // Every auto-fill version files the real DepEd form — PDF and
        // spreadsheet, built from the current template — so the drawer's
        // Preview shows the school's form even when the stored upload is a
        // scan or an old render and the adviser never pressed Build. Built
        // lazily: only when a new version is actually going to be written.
        renderFiles = async () =>
          renderTemplateFiles(
            learner,
            section,
            student.gradeLevel,
            renderRows,
            await resolveAdviserName(),
          );
      }
      const write = await applyAutoFilledSubjects(
        ctx,
        recordId,
        student.gradeLevel,
        payload,
        {
          ...(generatedFileUrl ? { generatedFileUrl } : {}),
          ...(generatedXlsxUrl ? { generatedXlsxUrl } : {}),
          ...(renderFiles ? { renderFiles } : {}),
          header: {
            sectionName: section.section.name,
            schoolYear: section.schoolYear.name,
            adviserName: await resolveAdviserName(),
          },
          // Grade 7 / Grade 11 skip the registry grant on their own sections.
          skipAdviserAccessCheck: fillsWithoutGrant(student.gradeLevel),
          // The caller already proved they advise this section; the record's
          // stored grade (G11 on the SHS form) is not the grade being filled.
          skipGradeBandCheck: true,
          // A form released into the vault last school year is carried forward
          // into a new open record instead of failing with SF10_RELEASED.
          carryForwardReleased: true,
        },
      );
      recordId = write.recordId;
      if (write.wasVerified) {
        const deskRole = (GRADE_BAND_7_10 as string[]).includes(student.gradeLevel)
          ? "record_keeper"
          : "registrar";
        await fanoutToRole(deskRole, {
          sourceTable: "sf10_records",
          action: "autofill",
          message: `SF10 auto-filled for ${student.name} (${preview.section}) — re-verification needed.`,
          sourceId: recordId,
          excludeUserId: ctx.userId,
        });
      }
      results.push({
        lrn: student.lrn,
        name: student.name,
        status: "updated",
        recordId,
        version: write.version,
        added: write.added,
        replaced: write.replaced,
        message: write.unchanged
          ? "Already up to date — grades match the last auto-fill"
          : `${student.rows.length} subject${student.rows.length === 1 ? "" : "s"} filled${generatedFileUrl ? " · SF10 created" : ""}${write.carriedForward ? " · carried forward from the released form" : ""}`,
      });
    } catch (e) {
      const message = e instanceof AppError ? e.message : "Could not fill this record";
      results.push({
        lrn: student.lrn,
        name: student.name,
        status: "failed",
        recordId: student.recordId,
        version: null,
        added: 0,
        replaced: 0,
        message,
      });
    }
  }

  return {
    sectionId: preview.sectionId,
    section: preview.section,
    updated: results.filter((r) => r.status === "updated").length,
    skipped: results.filter((r) => r.status === "skipped").length,
    failed: results.filter((r) => r.status === "failed").length,
    results,
  };
}

/* --------------------------- template generation --------------------------- */

const TEMPLATE_GRADES = new Set(["G7", "G8", "G9", "G10", "G11", "G12"]);

export type Sf10TemplateFormat = "xlsx" | "pdf";

export interface GeneratedTemplateFile {
  buffer: Buffer;
  ext: Sf10TemplateFormat;
  mimeType: string;
  filename: string;
  recordId: string | null;
  version: number | null;
}

function mmDdYyyy(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${m}/${d}/${date.getFullYear()}`;
}

/**
 * Build a downloadable SF10 from the school's own template for one advisee:
 * locked finals of every subject are written into the grade's rows (the JHS
 * book for Grades 7–10, the Strengthened SHS book for Grades 11–12), then the
 * file is filed on the learner's SF10 record (creating one when the registry
 * desk has not uploaded a form yet) and handed back for download.
 */
export async function generateTemplateFile(
  ctx: { userId: string; role: string },
  sectionId: string,
  lrn: string,
  format: Sf10TemplateFormat,
  options?: {
    /**
     * Preview renders the same document but never files it: no upload, no new
     * SF10 record, no version snapshot. Used by the drawer's pre-download
     * preview so looking is free and does not churn the learner's history.
     */
    persist?: boolean;
  },
): Promise<GeneratedTemplateFile> {
  const wanted = lrn.trim();
  if (!wanted) throw new AppError(400, "BAD_REQUEST", "A learner LRN is required");

  const section = await loadContext(ctx.userId, sectionId, new Set([wanted]));
  const learner = section.learners[0];
  if (!learner) throw new AppError(404, "NOT_FOUND", "Learner is not on this advisory section");

  // Grades 7–10 use the SF10-JHS form, Grades 11–12 the SF10-SHS (v2026) form.
  const grade = String(section.section.gradeLevel);
  if (!TEMPLATE_GRADES.has(grade)) {
    throw new AppError(
      409,
      "NOT_SUPPORTED",
      "The SF10 template can only be generated for Grades 7-12.",
    );
  }
  // Grade 7 opens the learner's SF10 and Grade 11 anchors the SHS form, so the
  // advisory desk may generate and fill them without first filing a registry
  // access request; later/unrelated grades need the approved grant.
  if (!fillsWithoutGrant(grade) && !hasGrant(section.grants, wanted, sectionId)) {
    throw new AppError(403, "FORBIDDEN", "SF10 access for this learner is not approved");
  }

  const student = buildStudent(learner, section);
  if (student.rows.length === 0) {
    throw new AppError(
      409,
      "NO_APPROVED_GRADES",
      student.reason ?? "No locked grades to fill yet",
    );
  }

  const adviser = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: { fullName: true },
  });

  const renderRows = await mergedTemplateRows(student.recordId, grade, student.rows);
  const filledWorkbook = await renderTemplateWorkbook(
    learner,
    section,
    grade,
    renderRows,
    adviser?.fullName ?? null,
  );

  // Build both formats once: the requested one is what the adviser downloads,
  // and the version filed on the record carries both so it can be previewed as
  // the real PDF or the Excel form from the drawer.
  const pdf = await renderSf10Pdf(filledWorkbook);
  const buffer = format === "pdf" ? pdf : filledWorkbook;
  const mimeType = format === "pdf" ? "application/pdf" : SF10_XLSX_MIME;
  const safeName = learner.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const filename = `SF10-${safeName || learner.lrn}.${format}`;

  // Preview: hand the rendered document back without filing it. Looking at the
  // form must not append a version or rewrite a verified record.
  if (options?.persist === false) {
    return {
      buffer,
      ext: format,
      mimeType,
      filename,
      recordId: student.recordId,
      version: null,
    };
  }

  const [fileUrl, xlsxUrl] = await Promise.all([
    uploadFile(pdf, sf10ObjectPath(learner.lrn, "pdf"), "application/pdf", getSf10Bucket()),
    uploadFile(filledWorkbook, sf10ObjectPath(learner.lrn, "xlsx"), SF10_XLSX_MIME, getSf10Bucket()),
  ]);

  const writeCtx: Sf10Context = { userId: ctx.userId, role: ctx.role };
  let recordId = student.recordId;
  if (!recordId) {
    // No form filed yet: the generated template becomes the record's file so
    // the record keeper opens the same document the adviser downloaded.
    const created = await createAutoPopulatedRecord(writeCtx, {
      lrn: learner.lrn,
      learnerName: learner.name,
      gradeLevel: grade,
      desk: (GRADE_BAND_7_10 as string[]).includes(grade) ? "record_keeper" : "registrar",
      fileUrl,
    });
    recordId = created.id;
  }

  const write = await applyAutoFilledSubjects(
    writeCtx,
    recordId,
    grade,
    student.rows.map((r) => ({
      rawName: r.subject,
      norm: r.norm,
      grade: r.rating,
      rating: r.rating,
      gradeLevel: grade,
      quarters: r.quarters,
      remarks: r.remarks,
    })),
    {
      generatedFileUrl: fileUrl,
      generatedXlsxUrl: xlsxUrl,
      skipAdviserAccessCheck: fillsWithoutGrant(grade),
      skipGradeBandCheck: true,
      // Released last school year: open this year's form from the vault copy.
      carryForwardReleased: true,
    },
  );
  recordId = write.recordId;

  if (write.wasVerified) {
    const deskRole = (GRADE_BAND_7_10 as string[]).includes(grade)
      ? "record_keeper"
      : "registrar";
    await fanoutToRole(deskRole, {
      sourceTable: "sf10_records",
      action: "autofill",
      message: `SF10 auto-filled for ${learner.name} (${section.section.name}) — re-verification needed.`,
      sourceId: recordId,
      excludeUserId: ctx.userId,
    });
  }

  return {
    buffer,
    ext: format,
    mimeType,
    filename,
    recordId,
    version: write.version,
  };
}
