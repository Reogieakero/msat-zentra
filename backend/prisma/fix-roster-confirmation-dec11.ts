import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Backdate the demo "teacher did it on Dec 11" trail from the live click/seed
 * time to **Dec 11, 2026 · 11:05 AM local**:
 *
 *   1. every `TermRosterConfirmation.acknowledgedAt` + its
 *      `term_roster_confirmation` audit row (the adviser roster confirmation)
 *   2. every locked `FinalGrade.lockedAt` / `finalizedAt` + its `grade_lock`
 *      audit row (the subject teacher's "Lock grades" action)
 *
 *   npx tsx prisma/fix-roster-confirmation-dec11.ts           # dry run
 *   npx tsx prisma/fix-roster-confirmation-dec11.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const INVALIDATE_TAGS = [
  "teacher",
  "roster",
  "registrar",
  "registrar-finals",
  "record-keeper",
  "record-keeper-finals",
  "academics",
  "overview",
  "principal",
  "risk",
];

async function main() {
  const when = new Date(2026, 11, 11, 11, 5, 0); // Dec 11, 2026 · 11:05 local
  console.log(`target ${when.toLocaleString()} · DRY=${DRY}`);

  // ── 1. Roster confirmations ───────────────────────────────────────────────
  const confirmations = await prisma.termRosterConfirmation.findMany({
    select: { id: true, userId: true, termId: true, kind: true, acknowledgedAt: true, user: { select: { email: true } } },
  });
  console.log(`\nroster confirmations=${confirmations.length}`);
  for (const c of confirmations) {
    console.log(`  ${c.user.email} ${c.kind} term=${c.termId.slice(0, 8)} was ${c.acknowledgedAt.toLocaleString()}`);
    if (DRY) continue;
    await prisma.termRosterConfirmation.update({ where: { id: c.id }, data: { acknowledgedAt: when } });
    const sourceId = `${c.userId}:${c.termId}:${c.kind}`;
    const audits = await prisma.auditLog.findMany({
      where: { sourceTable: "term_roster_confirmation", sourceId },
      select: { id: true },
    });
    for (const a of audits) {
      await prisma.auditLog.update({ where: { id: a.id }, data: { createdAt: when } });
    }
    console.log(`  updated ${audits.length} audit row(s) for ${sourceId}`);
  }

  // ── 2. Locked finals (teacher "Lock grades") ──────────────────────────────
  const locks = await prisma.finalGrade.groupBy({
    by: ["termId", "subjectId", "lockedBy"],
    where: { lockStatus: { in: ["locked", "adviser_approved"] } },
    _count: { _all: true },
    _max: { lockedAt: true, finalizedAt: true },
  });
  console.log(`\nlocked grade groups=${locks.length}`);
  for (const g of locks) {
    console.log(
      `  term=${g.termId.slice(0, 8)} subject=${g.subjectId.slice(0, 8)} by=${g.lockedBy?.slice(0, 8) ?? "-"} rows=${g._count._all} was ${g._max.lockedAt?.toLocaleString() ?? "-"}`,
    );
    if (DRY) continue;
    await prisma.finalGrade.updateMany({
      where: {
        termId: g.termId,
        subjectId: g.subjectId,
        lockedBy: g.lockedBy ?? null,
        lockStatus: { in: ["locked", "adviser_approved"] },
      },
      data: { lockedAt: when, finalizedAt: when },
    });
  }

  // One `grade_lock` audit row per subject assignment (sourceId = assignment id).
  const lockAudits = await prisma.auditLog.findMany({
    where: { sourceTable: "final_grades", actionType: "grade_lock" },
    select: { id: true, sourceId: true, createdAt: true, reason: true },
  });
  console.log(`\ngrade_lock audit rows=${lockAudits.length}`);
  for (const a of lockAudits) {
    console.log(`  ${a.sourceId?.slice(0, 8) ?? "-"} was ${a.createdAt.toLocaleString()} · ${a.reason ?? ""}`);
    if (DRY) continue;
    await prisma.auditLog.update({ where: { id: a.id }, data: { createdAt: when } });
  }

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
