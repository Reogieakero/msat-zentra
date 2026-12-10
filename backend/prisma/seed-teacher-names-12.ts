import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed 12 teacher display names into the administrator's "Add Teachers"
 * catalog (the list shown on /admin/academics/schedule/teachers).
 *
 * These are TeacherName rows only — NO User accounts, emails or passwords.
 * Idempotent: a name that is already listed is skipped.
 *
 *   npx tsx prisma/seed-teacher-names-12.ts           # dry run
 *   npx tsx prisma/seed-teacher-names-12.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const TEACHERS = [
  "Maria Elena Santos",
  "Jose Miguel Reyes",
  "Ana Marie Cruz",
  "Pedro Bautista",
  "Sofia Garcia",
  "Rafael Mendoza",
  "Carmen Flores",
  "Antonio Villanueva",
  "Lucia Ramos",
  "Miguel Ocampo",
  "Teresa Navarro",
  "Daniel Aquino",
];

function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return (
    `${parts[0]?.[0] ?? "T"}${parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "")}`
      .toUpperCase()
      .replace(/[^A-Z]/g, "") || "T"
  );
}

async function main() {
  let added = 0;
  let skipped = 0;

  for (let i = 0; i < TEACHERS.length; i += 1) {
    const name = TEACHERS[i]!;
    const existing = await prisma.teacherName.findUnique({ where: { name }, select: { id: true } });
    if (existing) {
      skipped += 1;
      continue;
    }
    if (DRY) {
      added += 1;
      continue;
    }

    const initials = initialsOf(name);
    let code = "";
    for (let n = 101 + i; n < 200; n += 1) {
      const candidate = `${initials}-${n}`;
      const clash = await prisma.teacherName.findUnique({ where: { code: candidate }, select: { id: true } });
      if (!clash) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error(`Could not mint a code for ${name}`);

    await prisma.teacherName.create({ data: { name, code } });
    added += 1;
  }

  console.log(`Teacher catalog: ${TEACHERS.length} names (${added} new, ${skipped} existing).`);
  if (DRY) console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
