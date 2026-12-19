import "dotenv/config";
import { PrismaClient, type ReferralTarget } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Refer the 6 Dec 11 adviser anecdotal records (seed-adviser-anecdotal-dec11)
 * to guidance / nurse so they appear on the adviser's `/teacher/advisory/referrals`
 * board and the receiving desk queue.
 *
 * Each referral's `referral_status_change` audit row ("Referred to …") is
 * stamped Dec 11, 2026 between 11:41 and 11:50 local — right after the
 * anecdotal records were filed (11:30–11:38).
 *
 *   npx tsx prisma/seed-adviser-referrals-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-referrals-dec11.ts --apply   # write
 *
 * Idempotent by anecdotalRecordId + referredToRole.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const REFERRALS: Array<{
  email: string;
  learnerName: string;
  referredToRole: ReferralTarget;
  /** Guidance reviews ADM-consultation referrals before the coordinator. */
  consultReviewer?: "nurse" | "guidance_counselor" | "lrpc";
  hour: number;
  minute: number;
  reason: string;
}> = [
  {
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Alyesa Mae S. Eligon",
    referredToRole: "guidance_counselor",
    hour: 12,
    minute: 31,
    reason: "late assignments and poor time management",
  },
  {
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Nathaniel Bautista",
    referredToRole: "guidance_counselor",
    hour: 12,
    minute: 32,
    reason: "talking during group activities needs follow up",
  },
  {
    email: "maecindy@gmail.com",
    learnerName: "Benjou B. Maynopas",
    referredToRole: "guidance_counselor",
    hour: 12,
    minute: 15,
    reason: "late three mornings in a row",
  },
  {
    email: "nicolejay30@gmail.com",
    learnerName: "Dorothy R. Zafra",
    referredToRole: "guidance_counselor",
    hour: 12,
    minute: 22,
    reason: "doing well needs quiz bee support",
  },
  {
    email: "nicolejay30@gmail.com",
    learnerName: "Gabriel Dominic Mercado",
    referredToRole: "guidance_counselor",
    hour: 12,
    minute: 23,
    reason: "recess argument settled needs peer follow up",
  },
  {
    email: "jamayma.bastian@gmail.com",
    learnerName: "Hannah Grace Rivera",
    referredToRole: "nurse",
    hour: 11,
    minute: 49,
    reason: "dizzy before lunch needs clinic check",
  },
  // ADM case referrals — one per adviser, right after their counseling/nurse
  // referral, so the guidance ADM queue and the adviser's ADM cases desk both
  // carry Dec 11 logs.
  {
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Alyesa Mae S. Eligon",
    referredToRole: "adm_coordinator",
    consultReviewer: "guidance_counselor",
    hour: 12,
    minute: 34,
    reason: "frequent lateness and missed classes",
  },
  {
    email: "maecindy@gmail.com",
    learnerName: "Benjou B. Maynopas",
    referredToRole: "adm_coordinator",
    consultReviewer: "guidance_counselor",
    hour: 12,
    minute: 17,
    reason: "tardiness and missed school days",
  },
  {
    email: "nicolejay30@gmail.com",
    learnerName: "Dorothy R. Zafra",
    referredToRole: "adm_coordinator",
    consultReviewer: "guidance_counselor",
    hour: 12,
    minute: 25,
    reason: "misses several days needs flexible setup",
  },
  {
    email: "jamayma.bastian@gmail.com",
    learnerName: "Hannah Grace Rivera",
    referredToRole: "adm_coordinator",
    consultReviewer: "guidance_counselor",
    hour: 11,
    minute: 51,
    reason: "missed classes because of health reasons",
  },
];

const INVALIDATE_TAGS = ["teacher", "referrals", "guidance", "nurse", "overview", "risk", "principal"];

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

  for (const r of REFERRALS) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: r.email }, select: { id: true, fullName: true } });
    const section = await prisma.section.findFirstOrThrow({
      where: { adviserId: user.id, schoolYearId: year.id },
      select: { id: true, name: true, gradeLevel: true },
    });
    const learner = await prisma.studentRoster.findFirstOrThrow({
      where: { sectionId: section.id, schoolYearId: year.id, fullName: r.learnerName },
      select: { id: true, fullName: true },
    });
    const anecdote = await prisma.anecdotalRecord.findFirstOrThrow({
      where: { rosterId: learner.id, sectionId: section.id, termId: term.id, deletedAt: null },
      orderBy: { observationDatetime: "asc" },
      select: { id: true },
    });
    const when = new Date(2026, 11, 11, r.hour, r.minute, 0);
    const auditReason = `Referred to ${r.referredToRole}`;

    const existing = await prisma.referral.findFirst({
      where: { anecdotalRecordId: anecdote.id, referredToRole: r.referredToRole },
      select: { id: true, status: true },
    });

    console.log(
      `  ${DRY ? "[dry]" : "[apply]"} ${user.fullName} → ${learner.fullName} (${section.gradeLevel} ${section.name}) · ${r.referredToRole} · ${when.toLocaleString()}${existing ? ` · EXISTS (${existing.status})` : ""}`,
    );
    if (DRY) continue;

    const referral =
      existing ??
      (await prisma.referral.create({
        data: {
          anecdotalRecordId: anecdote.id,
          referredToRole: r.referredToRole,
          referredBy: user.id,
          reason: r.reason,
          status: "pending",
          consultReviewer: r.consultReviewer ?? null,
          studentId: null,
          rosterId: learner.id,
          termId: term.id,
        },
        select: { id: true },
      }));
    if (existing) {
      await prisma.referral.update({
        where: { id: referral.id },
        data: { referredBy: user.id, reason: r.reason, consultReviewer: r.consultReviewer ?? null },
      });
    }

    const audit = await prisma.auditLog.findFirst({
      where: { sourceTable: "referrals", sourceId: referral.id, actionType: "referral_status_change", reason: auditReason },
      select: { id: true },
    });
    if (audit) {
      await prisma.auditLog.update({ where: { id: audit.id }, data: { userId: user.id, reason: auditReason, createdAt: when } });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actionType: "referral_status_change",
          sourceTable: "referrals",
          sourceId: referral.id,
          reason: auditReason,
          createdAt: when,
        },
      });
    }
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
