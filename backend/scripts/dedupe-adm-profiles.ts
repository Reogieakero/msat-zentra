import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { ADM_STAGES } from "../src/services/adm.js";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");

const rank = (stage: string) =>
  ADM_STAGES.indexOf(stage as (typeof ADM_STAGES)[number]);

/**
 * One-off repair for ADM cases that were duplicated by the old
 * `POST /api/adm/profiles` handler (it had no per-referral guard, so a slow
 * or double submit minted a second profile). Keeps the most advanced profile
 * per referral, moves its meetings/forms/modules/devices over, then removes
 * the duplicates. Dry-run by default.
 *
 *   npx tsx scripts/dedupe-adm-profiles.ts
 *   npx tsx scripts/dedupe-adm-profiles.ts --apply
 */
async function main() {
  const profiles = await prisma.admLearnerProfile.findMany({
    select: {
      id: true,
      referralId: true,
      stage: true,
      createdAt: true,
      student: { select: { user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });

  const byReferral = new Map<string, typeof profiles>();
  for (const p of profiles) {
    const list = byReferral.get(p.referralId) ?? [];
    list.push(p);
    byReferral.set(p.referralId, list);
  }

  let duplicates = 0;
  for (const [referralId, list] of byReferral) {
    if (list.length < 2) continue;
    const keeper = list.reduce((best, p) =>
      rank(p.stage) > rank(best.stage) ? p : best,
    );
    const extras = list.filter((p) => p.id !== keeper.id);
    console.log(
      `\nreferral ${referralId} — keep ${keeper.student.user.fullName} ${keeper.id} (${keeper.stage})`,
    );
    for (const extra of extras) {
      duplicates += 1;
      console.log(
        `  ${APPLY ? "removing" : "would remove"} ${extra.id} (${extra.stage}, created ${extra.createdAt.toISOString()})`,
      );
      if (!APPLY) continue;
      await prisma.$transaction(async (tx) => {
        await tx.admParentMeeting.updateMany({
          where: { admLearnerProfileId: extra.id },
          data: { admLearnerProfileId: keeper.id },
        });
        await tx.admForm.updateMany({
          where: { admLearnerProfileId: extra.id },
          data: { admLearnerProfileId: keeper.id },
        });
        await tx.admModule.updateMany({
          where: { admLearnerProfileId: extra.id },
          data: { admLearnerProfileId: keeper.id },
        });
        await tx.admDevice.updateMany({
          where: { admLearnerProfileId: extra.id },
          data: { admLearnerProfileId: keeper.id },
        });
        await tx.admLearnerProfile.delete({ where: { id: extra.id } });
      });
    }
  }

  console.log(
    `\n${duplicates} duplicate profile${duplicates === 1 ? "" : "s"} ${APPLY ? "removed" : "found"} across ${byReferral.size} referral(s).`,
  );
  if (duplicates > 0 && !APPLY) {
    console.log("Re-run with --apply to remove them.");
  }
}

main().finally(() => prisma.$disconnect());
