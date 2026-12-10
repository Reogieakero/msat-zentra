import "dotenv/config";
import { PrismaClient, Role } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Wipe every row in the public schema **except** the staff-desk accounts and
 * the school calendar spine.
 *
 *   npx tsx prisma/wipe-keep-desk-roles.ts           # dry run (prints plan)
 *   npx tsx prisma/wipe-keep-desk-roles.ts --apply   # actually wipe
 *
 * Survivors:
 *   - every `User` whose role is admin, principal, adm_coordinator,
 *     record_keeper, registrar, nurse or guidance_counselor (and their profiles);
 *   - the single `SchoolYear` named by `--year=<name>` (default `SY 2026-2027`)
 *     and its three `Term` rows; every other school year + its terms is deleted
 *     and the kept year is marked active, so every desk still resolves a term scope.
 *
 * `--year=all` keeps every school year (old behaviour).
 *
 * Everything else — student/parent/teacher/adviser logins, section links,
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

const KEEP_ROLES: Role[] = [
  "admin",
  "principal",
  "adm_coordinator",
  "record_keeper",
  "registrar",
  "nurse",
  "guidance_counselor",
];

const KEEP_TABLES = new Set([
  "_prisma_migrations",
  "User",
  "StaffProfile",
  "StudentProfile",
  "ParentProfile",
  "SchoolYear",
  "Term",
]);

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const DEFAULT_KEEP_YEAR = "SY 2026-2027";

function parseKeepYear(): string {
  const arg = process.argv.find((a) => a.startsWith("--year="));
  return arg ? arg.slice("--year=".length) : DEFAULT_KEEP_YEAR;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (apply && nodeEnv === "production" && process.env.ALLOW_PROD_SEED !== "yes") {
    throw new Error("Refusing to wipe in production without ALLOW_PROD_SEED=yes");
  }

  const keepYearName = parseKeepYear();
  const keepAllYears = keepYearName.toLowerCase() === "all";
  const keepYear = keepAllYears
    ? null
    : await prisma.schoolYear.findFirst({
        where: { name: { equals: keepYearName, mode: "insensitive" } },
        select: { id: true, name: true, isActive: true },
      });
  if (!keepAllYears && !keepYear) {
    throw new Error(`No school year named "${keepYearName}" — pass --year=<exact name> or --year=all`);
  }
  const otherYears = keepYear
    ? await prisma.schoolYear.findMany({
        where: { id: { not: keepYear.id } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];

  const survivors = await prisma.user.findMany({
    where: { role: { in: KEEP_ROLES } },
    select: { id: true, email: true, role: true, status: true },
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });
  const totalUsers = await prisma.user.count();

  console.log(`Accounts in DB: ${totalUsers} → keeping ${survivors.length} desk account(s):`);
  for (const u of survivors) {
    console.log(`  ${u.role.padEnd(20)} ${u.email.padEnd(34)} ${u.status}`);
  }
  console.log(
    keepYear
      ? `School year kept: ${keepYear.name}${keepYear.isActive ? " (active)" : " → will be marked active"}`
      : "School years kept: all",
  );
  if (otherYears.length > 0) {
    console.log(`School years to drop (${otherYears.length}): ${otherYears.map((y) => y.name).join(", ")}`);
  }

  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
  `;
  const targets = tables
    .map((t) => t.tablename)
    .filter((name) => !KEEP_TABLES.has(name));

  if (!apply) {
    console.log(
      `\nDRY RUN — nothing deleted. Would wipe ${targets.length} table(s), delete ${totalUsers - survivors.length} user account(s)` +
        (keepYear ? ` and drop ${otherYears.length} school year(s).` : "."),
    );
    console.log("Re-run with --apply to execute.");
    return;
  }

  const keepIds = survivors.map((u) => u.id);

  const cleared = await prisma.$executeRawUnsafe(
    `UPDATE "StudentProfile" SET "sectionId" = NULL WHERE "sectionId" IS NOT NULL;`,
  );
  console.log(`\nCleared sectionId on ${cleared} student profile(s).`);

  const remaining = new Set(targets);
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

  if (keepYear) {
    const terms = await prisma.term.deleteMany({
      where: { schoolYearId: { not: keepYear.id } },
    });
    const years = await prisma.schoolYear.deleteMany({
      where: { id: { not: keepYear.id } },
    });
    if (!keepYear.isActive) {
      await prisma.schoolYear.update({ where: { id: keepYear.id }, data: { isActive: true } });
    }
    console.log(
      `\nDropped ${years.count} school year(s) and ${terms.count} term(s); kept ${keepYear.name} (active).`,
    );
  }

  const left = await prisma.user.findMany({
    select: { role: true, email: true, status: true },
    orderBy: [{ role: "asc" }, { email: "asc" }],
  });
  console.log(`\nRemaining accounts: ${left.length}`);
  for (const u of left) console.log(`  ${u.role.padEnd(20)} ${u.email}`);
  console.log(
    `Wipe complete: staff-desk accounts + ${keepYear ? keepYear.name : "every school year"} preserved.`,
  );

}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
