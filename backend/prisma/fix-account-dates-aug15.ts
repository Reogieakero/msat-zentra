import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Backdate the existing active accounts (admin + staff) so their account
 * creation lands on August 15, 2026 (8:43 PM local), and stamp their approval
 * date the same. No new users are created.
 *
 *   npx tsx prisma/fix-account-dates-aug15.ts           # dry run
 *   npx tsx prisma/fix-account-dates-aug15.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

async function main() {
  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "asc" }],
    select: { id: true, email: true, role: true, status: true, createdAt: true, approvedAt: true },
  });
  console.log(`Users: ${users.length} · DRY=${DRY}`);

  let i = 0;
  for (const u of users) {
    const when = new Date(2026, 7, 15, 20, 43, i % 60); // Aug 15, 2026 · 8:43 PM local
    console.log(`${u.role.padEnd(19)} ${u.email.padEnd(30)} ${u.createdAt.toISOString()} → ${when.toISOString()}`);
    if (!DRY) {
      await prisma.user.update({
        where: { id: u.id },
        data: {
          createdAt: when,
          ...(u.status === "active" ? { approvedAt: when } : {}),
        },
      });
    }
    i += 1;
  }

  // Account-creation audit rows: backdate existing ones and add a matching
  // account_approval row for every account that has none yet.
  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found.");

  const logs = await prisma.auditLog.findMany({
    where: { sourceTable: { in: ["users", "user", "accounts"] } },
    select: { id: true, sourceId: true, reason: true, createdAt: true },
  });
  console.log(`Account audit logs: ${logs.length}`);
  for (let j = 0; j < logs.length; j += 1) {
    const when = new Date(2026, 7, 15, 20, 43, (i + j) % 60);
    console.log(`  ${logs[j]!.reason} ${logs[j]!.createdAt.toISOString()} → ${when.toISOString()}`);
    if (!DRY) await prisma.auditLog.update({ where: { id: logs[j]!.id }, data: { createdAt: when } });
  }

  for (let k = 0; k < users.length; k += 1) {
    const u = users[k]!;
    const when = new Date(2026, 7, 15, 20, 43, k % 60);
    const existing = await prisma.auditLog.findFirst({
      where: { sourceTable: "users", sourceId: u.id, actionType: "account_approval" },
      select: { id: true },
    });
    if (existing) {
      console.log(`Audit exists: ${u.email}`);
      if (!DRY) {
        await prisma.auditLog.update({ where: { id: existing.id }, data: { createdAt: when } });
      }
      continue;
    }
    console.log(`Would log account creation: ${u.email} at ${when.toISOString()}`);
    if (DRY) continue;
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        actionType: "account_approval",
        sourceTable: "users",
        sourceId: u.id,
        reason: `Administrator created a ${u.role} account`,
        newValue: { email: u.email, role: u.role, status: u.status },
        createdAt: when,
      },
    });
  }

  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
