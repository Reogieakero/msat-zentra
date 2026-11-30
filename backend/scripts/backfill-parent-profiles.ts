/**
 * One-off backfill: give every guardian account a `ParentProfile` row.
 *
 * `ParentStudentLink.parentId` points at `ParentProfile`, but guardians who
 * self-registered (password or Google) used to be created without one, so
 * filing a learner-link request failed with a raw FK violation
 * ("Referenced record does not exist."). Sign-up/approval now create the row;
 * this repairs accounts that already exist in a deployed database.
 *
 * Dry-run by default:
 *   npx tsx scripts/backfill-parent-profiles.ts
 * Write the missing rows:
 *   npx tsx scripts/backfill-parent-profiles.ts --apply
 *
 * Additive only: existing profiles are never updated, and no other table is
 * touched. Safe to re-run.
 */
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

const APPLY = process.argv.includes("--apply");
const BATCH = 500;

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

async function main() {
  const missing = await prisma.user.findMany({
    where: { role: "parent", parentProfile: null },
    select: { id: true, email: true, fullName: true, status: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  if (missing.length === 0) {
    console.log("Every guardian account already has a ParentProfile. Nothing to backfill.");
    return;
  }

  console.log(`${missing.length} guardian account(s) without a ParentProfile:\n`);
  for (const u of missing) {
    console.log(
      `  ${u.createdAt.toISOString().slice(0, 10)}  ${u.status.padEnd(9)}  ${u.email}  (${u.fullName})`,
    );
  }

  if (!APPLY) {
    console.log(
      `\nDry run. Re-run with --apply to create the ${missing.length} missing profile row(s).`,
    );
    return;
  }

  // skipDuplicates keeps this safe if a guardian files a link request (which
  // now also ensures the row) while the script runs.
  let created = 0;
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH);
    const result = await prisma.parentProfile.createMany({
      data: batch.map((u) => ({ userId: u.id })),
      skipDuplicates: true,
    });
    created += result.count;
  }

  console.log(`\nDone. Created ${created} ParentProfile row(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
