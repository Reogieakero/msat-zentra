import "dotenv/config";
import { PrismaClient, type ReferralTarget } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed 3 referrals filed by the G7 Ilang-Ilang adviser from the 5 anecdotal
 * records in `seed-g7-ilang-anecdotal-5.ts`, all sitting on the guidance desk
 * for the current term:
 *
 *   - Student 3 (anec-g7ilang-03, attendance): one ADM case referral
 *     (`referredToRole: adm_coordinator`, `consultReviewer: guidance_counselor`)
 *     so guidance reviews it in the ADM queue.
 *   - Student 2 (anec-g7ilang-02, academic) and Student 5 (anec-g7ilang-05,
 *     bullying): two counseling referrals (`referredToRole: guidance_counselor`).
 *
 * Idempotent: fixed referral ids (`ref-g7ilang-*`) — an existing row is left
 * untouched; the audit trail is written only when the referral is created.
 *
 *   npx tsx prisma/seed-g7-ilang-referrals-3.ts           # dry run
 *   npx tsx prisma/seed-g7-ilang-referrals-3.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

interface SeedReferral {
  id: string;
  anecdoteId: string;
  lrn: string;
  learnerName: string;
  referredToRole: ReferralTarget;
  consultReviewer?: "guidance_counselor";
  reason: string;
  auditReason: string;
}

const REFERRALS: SeedReferral[] = [
  {
    id: "ref-g7ilang-adm-03",
    anecdoteId: "anec-g7ilang-03",
    lrn: "107202600003",
    learnerName: "Jose C. Santos",
    referredToRole: "adm_coordinator",
    consultReviewer: "guidance_counselor",
    reason: "repeated morning tardiness and missed lessons",
    auditReason: "Referred to adm_coordinator (consult reviewer: guidance_counselor)",
  },
  {
    id: "ref-g7ilang-counsel-02",
    anecdoteId: "anec-g7ilang-02",
    lrn: "107202600002",
    learnerName: "Maria B. Santos",
    referredToRole: "guidance_counselor",
    reason: "incomplete seatwork and low quiz score",
    auditReason: "Referred to guidance_counselor",
  },
  {
    id: "ref-g7ilang-counsel-05",
    anecdoteId: "anec-g7ilang-05",
    lrn: "107202600005",
    learnerName: "Jose E. Santos",
    referredToRole: "guidance_counselor",
    reason: "teasing a classmate during recess",
    auditReason: "Referred to guidance_counselor",
  },
];

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term =
    (await prisma.term.findFirst({ where: { schoolYearId: year.id, termNumber: 2 } })) ??
    (await prisma.term.findFirst({ where: { schoolYearId: year.id }, orderBy: { termNumber: "asc" } }));
  if (!term) throw new Error(`School year ${year.name} has no terms.`);

  const section = await prisma.section.findFirst({
    where: { schoolYearId: year.id, gradeLevel: "G7", name: "Ilang-Ilang" },
    select: { id: true, name: true, adviserId: true },
  });
  if (!section || !section.adviserId) throw new Error("G7 Ilang-Ilang (with an adviser) not found.");

  console.log(`Scope: ${year.name} · term ${term.termNumber} · G7 ${section.name} · adviser ${section.adviserId}`);

  for (const def of REFERRALS) {
    const anecdote = await prisma.anecdotalRecord.findUnique({
      where: { id: def.anecdoteId },
      select: {
        id: true,
        rosterId: true,
        observerId: true,
        sectionId: true,
        termId: true,
        descriptionOfIncident: true,
        roster: { select: { lrn: true, fullName: true, sectionId: true } },
      },
    });
    if (!anecdote || !anecdote.rosterId || !anecdote.roster) {
      throw new Error(`Anecdote ${def.anecdoteId} not found or not roster-linked — run seed-g7-ilang-anecdotal-5 first.`);
    }
    if (anecdote.roster.lrn !== def.lrn) {
      throw new Error(`Anecdote ${def.anecdoteId} belongs to ${anecdote.roster.lrn} (${anecdote.roster.fullName}), expected ${def.lrn} (${def.learnerName}).`);
    }
    if (anecdote.sectionId !== section.id) {
      throw new Error(`Anecdote ${def.anecdoteId} is not in G7 ${section.name}.`);
    }

    const existing = await prisma.referral.findUnique({
      where: { id: def.id },
      select: { id: true, status: true, referredToRole: true },
    });

    console.log(
      `  ${DRY ? "[dry]" : "[apply]"} ${def.id} · ${anecdote.roster.fullName} (${anecdote.roster.lrn}) · ${def.referredToRole}${def.consultReviewer ? ` (consult: ${def.consultReviewer})` : ""} · from ${def.anecdoteId}${existing ? ` · EXISTS (${existing.status}) — skip` : ""}`,
    );
    if (DRY || existing) continue;

    const referral = await prisma.referral.create({
      data: {
        id: def.id,
        anecdotalRecordId: anecdote.id,
        referredToRole: def.referredToRole,
        referredBy: section.adviserId,
        reason: def.reason,
        consultReviewer: def.consultReviewer ?? null,
        status: "pending",
        rosterId: anecdote.rosterId,
        studentId: null,
        termId: term.id,
      },
      select: { id: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: section.adviserId,
        actionType: "referral_status_change",
        sourceTable: "referrals",
        sourceId: referral.id,
        reason: def.auditReason,
      },
    });
  }

  console.log(DRY ? "DRY RUN — nothing written. Re-run with --apply." : `Seeded ${REFERRALS.length} referrals (existing rows skipped).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
