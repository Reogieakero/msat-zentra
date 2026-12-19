import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Backdate the Term 2 risk detections (RiskSnapshot + Intervention) for the
 * active school year to Dec 11, 2026 — each learner's detection time is set
 * just after their latest evidence log (attendance submit, anecdotal record,
 * grade lock, or roster enlistment, whichever is newest).
 *
 *   npx tsx prisma/fix-detections-dec11.ts           # dry run
 *   npx tsx prisma/fix-detections-dec11.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const GAP_MS = 2 * 60_000; // detection lands 2 minutes after the newest evidence
const INVALIDATE_TAGS = ["risk", "guidance", "teacher", "overview", "principal", "nurse"];

function addMinutes(d: Date, mins: number): Date {
  return new Date(d.getTime() + mins * 60_000);
}

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term = await prisma.term.findFirstOrThrow({
    where: { schoolYearId: year.id, termNumber: 2 },
    select: { id: true, termNumber: true },
  });

  console.log(`Scope: ${year.name} · term ${term.termNumber} · DRY=${DRY}`);

  // Section ids whose advisers logged attendance on Dec 11 (audit sourceId
  // starts with `sectionId|subjectId|recordDay|slotN`).
  const attAudits = await prisma.auditLog.findMany({
    where: {
      actionType: "attendance_submit",
      createdAt: { gte: new Date(2026, 11, 11), lt: new Date(2026, 11, 12) },
    },
    select: { sourceId: true, createdAt: true },
  });
  const attendanceLoggedAt = new Map<string, Date>();
  for (const a of attAudits) {
    const sectionId = a.sourceId?.split("|")[0];
    if (!sectionId) continue;
    const prev = attendanceLoggedAt.get(sectionId);
    if (!prev || a.createdAt > prev) attendanceLoggedAt.set(sectionId, a.createdAt);
  }

  const gradeAudit = await prisma.auditLog.findFirst({
    where: { actionType: "grade_lock" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  const rosters = await prisma.studentRoster.findMany({
    where: { section: { schoolYearId: year.id } },
    select: { id: true, fullName: true, sectionId: true, createdAt: true, section: { select: { gradeLevel: true, name: true } } },
  });
  const anecdotes = await prisma.anecdotalRecord.findMany({
    where: { deletedAt: null, termId: term.id },
    select: { rosterId: true, observationDatetime: true },
  });
  const anecdoteByRoster = new Map<string, Date>();
  for (const a of anecdotes) {
    if (!a.rosterId) continue;
    const prev = anecdoteByRoster.get(a.rosterId);
    if (!prev || a.observationDatetime > prev) anecdoteByRoster.set(a.rosterId, a.observationDatetime);
  }

  // Existing snapshot / intervention timestamps, grouped by learner.
  // Every term's rows (the desk's date-picked term can resolve to Term 1 or
  // Term 2) are stamped so the alerts board never shows a Dec 18/19 date.
  const snaps = await prisma.riskSnapshot.findMany({
    select: { id: true, rosterId: true, studentId: true, termId: true },
  });
  const interventions = await prisma.intervention.findMany({
    select: { id: true, rosterId: true, studentId: true, termId: true },
  });

  const snapByRoster = new Map<string, string[]>();
  for (const s of snaps) {
    if (!s.rosterId) continue;
    const list = snapByRoster.get(s.rosterId) ?? [];
    list.push(s.id);
    snapByRoster.set(s.rosterId, list);
  }
  const intByRoster = new Map<string, string[]>();
  for (const i of interventions) {
    if (!i.rosterId) continue;
    const list = intByRoster.get(i.rosterId) ?? [];
    list.push(i.id);
    intByRoster.set(i.rosterId, list);
  }

  let updatedSnaps = 0;
  let updatedInts = 0;

  for (const r of rosters) {
    const ids = snapByRoster.get(r.id);
    if (!ids || ids.length === 0) continue;

    const attLog = attendanceLoggedAt.get(r.sectionId);
    const anec = anecdoteByRoster.get(r.id);
    const evidence: Date[] = [r.createdAt];
    if (attLog) evidence.push(attLog);
    if (anec) evidence.push(anec);
    if (gradeAudit) evidence.push(gradeAudit.createdAt);
    const latest = new Date(Math.max(...evidence.map((d) => d.getTime())));
    const detectedAt = addMinutes(latest, 2);
    const assignedAt = addMinutes(detectedAt, 1);

    console.log(
      `${r.section.gradeLevel} ${r.section.name}`.padEnd(16),
      r.fullName.padEnd(28),
      "roster", r.createdAt.toISOString().slice(11, 16),
      "| attLog", attLog ? attLog.toISOString().slice(11, 16) : "-",
      "| anec", anec ? anec.toISOString().slice(11, 16) : "-",
      "→ detected", detectedAt.toISOString().slice(11, 16),
    );
    if (DRY) continue;

    await prisma.riskSnapshot.updateMany({ where: { id: { in: ids } }, data: { snapshotDate: detectedAt } });
    updatedSnaps += ids.length;
    const intIds = intByRoster.get(r.id) ?? [];
    if (intIds.length > 0) {
      await prisma.intervention.updateMany({ where: { id: { in: intIds } }, data: { assignedAt } });
      updatedInts += intIds.length;
    }
  }

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log(`\nDone. updated ${updatedSnaps} snapshots, ${updatedInts} interventions.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
