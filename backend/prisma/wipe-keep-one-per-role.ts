import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Wipe every row in the public schema **except** one account per role and the
 * school calendar spine.
 *
 *   npx tsx prisma/wipe-keep-one-per-role.ts           # dry run (prints plan)
 *   npx tsx prisma/wipe-keep-one-per-role.ts --apply   # actually wipe
 *
 * Survivors:
 *   - one `User` per `Role` (prefers `<role>@zentra.test`, else the oldest
 *     active account of that role), plus their profile row;
 *   - `SchoolYear` / `Term`, so every desk still resolves a term scope.
 *
 * Everything else — extra student/parent/teacher logins, section links,
 * sections, subjects, grades, attendance, anecdotal/referral/intervention/
 * ADM/SF10 tracks, notifications, audit log, refresh tokens, login events,
 * snapshots — is deleted.
 *
 * FK-safe: the kept `StudentProfile.sectionId` is cleared first, then every
 * other table is deleted child-first using retries (a DELETE that still has a
 * referencing row fails with 23503 and is retried after its children are gone),
 * and finally every non-surviving `User` is deleted (profiles cascade).
 *
 * Guarded: refuses production unless ALLOW_PROD_SEED=yes.
 */

const KEEP_TABLES = new Set([
  "_prisma_migrations",
  "User",
  "StaffProfile",
  "StudentProfile",
  "ParentProfile",
  "SchoolYear",
  "Term",
]);

// Learner and parent logins are removed completely — only staff desks survive.
const EXCLUDED_ROLES = new Set(["student", "parent"]);

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

async function pickSurvivors() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, role: true, status: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { email: "asc" }],
  });

  const byRole = new Map<string, typeof users>();
  for (const u of users) {
    const list = byRole.get(u.role) ?? [];
    list.push(u);
    byRole.set(u.role, list);
  }

  const survivors: typeof users = [];
  for (const [role, list] of [...byRole.entries()].sort()) {
    if (EXCLUDED_ROLES.has(role)) continue;
    const preferred = list.find((u) => u.email === `${role}@zentra.test`);
    const active = list.find((u) => u.status === "active");
    const chosen = preferred ?? active ?? list[0]!;
    survivors.push(chosen);
  }
  return { survivors, totalUsers: users.length };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (apply && nodeEnv === "production" && process.env.ALLOW_PROD_SEED !== "yes") {
    throw new Error("Refusing to wipe in production without ALLOW_PROD_SEED=yes");
  }

  const { survivors, totalUsers } = await pickSurvivors();
  console.log(`Accounts in DB: ${totalUsers} → keeping ${survivors.length} (one per role):`);
  for (const u of survivors) {
    console.log(`  ${u.role.padEnd(20)} ${u.email.padEnd(34)} ${u.status}`);
  }

  if (!apply) {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `;
    const targets = tables
      .map((t) => t.tablename)
      .filter((name) => !KEEP_TABLES.has(name));
    console.log(
      `\nDRY RUN — nothing deleted. Would truncate ${targets.length} table(s) and delete ${totalUsers - survivors.length} user account(s).`,
    );
    console.log("Re-run with --apply to execute.");
    return;
  }

  const keepIds = survivors.map((u) => u.id);

  const cleared = await prisma.$executeRawUnsafe(
    `UPDATE "StudentProfile" SET "sectionId" = NULL WHERE "sectionId" IS NOT NULL;`,
  );
  console.log(`\nCleared sectionId on ${cleared} student profile(s).`);

  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
  `;
  const remaining = new Set(
    tables.map((t) => t.tablename).filter((name) => !KEEP_TABLES.has(name)),
  );

  const deleted = new Map<string, number>();
  let passes = 0;
  while (remaining.size > 0) {
    passes += 1;
    let progressed = false;
    for (const table of [...remaining]) {
      try {
        const count = await prisma.$executeRawUnsafe(`DELETE FROM "${table}";`);
        deleted.set(table, count);
        remaining.delete(table);
        progressed = true;
      } catch (e) {
        // 23503 = foreign_key_violation: children not emptied yet, retry later.
        const text = `${(e as Error)?.message ?? ""} ${JSON.stringify(
          (e as { meta?: unknown })?.meta ?? {},
        )}`;
        if (/23503|foreign key constraint/i.test(text)) continue;
        throw e;
      }
    }
    if (!progressed) {
      throw new Error(`Wipe stalled with FK-blocked tables: ${[...remaining].join(", ")}`);
    }
  }

  const droppedUsers = await prisma.user.deleteMany({ where: { id: { notIn: keepIds } } });

  const total = [...deleted.values()].reduce((sum, n) => sum + n, 0);
  console.log(
    `Deleted ${total} row(s) across ${deleted.size} table(s) in ${passes} pass(es), and ${droppedUsers.count} user account(s) (profiles cascaded).`,
  );
  for (const [table, count] of [...deleted.entries()].sort()) {
    if (count > 0) console.log(`  ${table.padEnd(32)} ${count}`);
  }

  const left = await prisma.user.findMany({
    select: { role: true, email: true },
    orderBy: { role: "asc" },
  });
  console.log(`\nRemaining accounts: ${left.length}`);
  for (const u of left) console.log(`  ${u.role.padEnd(20)} ${u.email}`);
  console.log("Wipe complete: one account per role + SchoolYear/Term preserved.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
