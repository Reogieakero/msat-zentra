import "dotenv/config";
import { randomInt } from "node:crypto";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Top up the admin schedule teacher catalog (/admin/academics/schedule/teachers)
 * from 9 to 20 teacher names, with audit entries stamped
 * December 10, 2026 · 09:39–09:49 local (continuing the 09:30–09:38 batch).
 *
 *   npx tsx prisma/seed-teacher-names-20.ts           # dry run
 *   npx tsx prisma/seed-teacher-names-20.ts --apply   # write
 *
 * Idempotent by name: existing names are skipped, and an audit row is only
 * written when that teacher name has none yet.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const MORE_NAMES = [
  "Maria Elena C. Santos",
  "Ana Marie D. Lopez",
  "Jomar T. Reyes",
  "Rowena P. Mendoza",
  "Ferdinand L. Cruz",
  "Liezel V. Ramos",
  "Mark Anthony G. Bautista",
  "Kristine Joy A. Fernandez",
  "Ricardo M. Dela Cruz",
  "Erika Mae S. Villanueva",
  "Jonathan B. Castillo",
];

function initialsOf(fullName: string): string {
  const parts = fullName.split(/\s+/).filter(Boolean);
  const raw = `${parts[0]?.[0] ?? "T"}${parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "")}`;
  return raw.toUpperCase().replace(/[^A-Z]/g, "") || "T";
}

async function mintCode(fullName: string): Promise<string> {
  const initials = initialsOf(fullName);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `${initials}-${100 + randomInt(900)}`;
    const clash = await prisma.teacherName.findUnique({ where: { code: candidate } });
    if (!clash) return candidate;
  }
  throw new Error(`Could not mint a unique code for ${fullName}`);
}

async function main() {
  console.log(`DRY=${DRY} · adding up to ${MORE_NAMES.length} teacher names`);

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  for (let i = 0; i < MORE_NAMES.length; i += 1) {
    const name = MORE_NAMES[i]!;
    const loggedAt = new Date(2026, 11, 10, 9, 39 + i, 0); // Dec 10, 2026 · 09:39–09:49 local
    const existing = await prisma.teacherName.findUnique({ where: { name } });
    const code = existing?.code ?? (DRY ? `${initialsOf(name)}-nnn` : await mintCode(name));

    if (existing) {
      console.log(`Exists: ${name} (${existing.code})`);
      if (DRY) continue;
      const hasLog = await prisma.auditLog.findFirst({
        where: { sourceTable: "teacher_names", sourceId: existing.id },
        select: { id: true },
      });
      if (hasLog) {
        console.log("  audit already present — skipped");
        continue;
      }
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          actionType: "create",
          sourceTable: "teacher_names",
          sourceId: existing.id,
          reason: `Administrator listed teacher name ${existing.name}`,
          createdAt: loggedAt,
        },
      });
      console.log(`  logged audit at ${loggedAt.toLocaleString()}`);
      continue;
    }

    if (DRY) {
      console.log(`Would create ${name} [${code}] + audit at ${loggedAt.toLocaleString()}`);
      continue;
    }

    const row = await prisma.teacherName.create({
      data: { name, code },
      select: { id: true, name: true, code: true },
    });
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        actionType: "create",
        sourceTable: "teacher_names",
        sourceId: row.id,
        reason: `Administrator listed teacher name ${row.name}`,
        createdAt: loggedAt,
      },
    });
    console.log(`Created ${row.name} (${row.code}) + audit at ${loggedAt.toLocaleString()}`);
  }

  if (!DRY) {
    const total = await prisma.teacherName.count();
    console.log(`Teacher names total: ${total}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
