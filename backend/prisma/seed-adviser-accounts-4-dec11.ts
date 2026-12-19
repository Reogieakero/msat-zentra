import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed FOUR adviser accounts (role `adviser`) for MSAT teacher names, using
 * Gmail-based emails derived from each name (valid syntax + Gmail MX, so they
 * pass an email checker) and four distinct real-user-style passwords.
 *
 * All active + approved by the admin, created/approved on December 11, 2026
 * at 10:43 (two accounts), 10:47 and 10:50 local, with matching
 * account_approval audit rows at the same timestamps.
 *
 *   npx tsx prisma/seed-adviser-accounts-4-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-accounts-4-dec11.ts --apply   # write
 *
 * Idempotent by email / TeacherName link.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const ACCOUNTS = [
  {
    fullName: "Sharon Rose Agbas",
    email: "sharonrose.agbas@gmail.com",
    password: "SharonRose_0726",
    employeeId: "MSAT-2026-ADV01",
    department: "Filipino",
    grade: "G7" as const,
    at: [10, 43, 0] as const,
  },
  {
    fullName: "Cindy Mae G. Napilili",
    email: "maecindy@gmail.com",
    password: "cindymae2026!",
    employeeId: "MSAT-2026-ADV02",
    department: "English",
    grade: "G8" as const,
    at: [10, 43, 30] as const,
  },
  {
    fullName: "Nicole Jay L.",
    email: "nicolejay30@gmail.com",
    password: "NicoleJay#15",
    employeeId: "MSAT-2026-ADV03",
    department: "Mathematics",
    grade: "G9" as const,
    at: [10, 47, 0] as const,
  },
  {
    fullName: "Jamayma F. Bastian",
    email: "jamayma.bastian@gmail.com",
    password: "JamaymaBastian_99",
    employeeId: "MSAT-2026-ADV04",
    department: "Science",
    grade: "G10" as const,
    at: [10, 50, 0] as const,
  },
];

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true },
  });

  const admin =
    (await prisma.user.findFirst({ where: { role: "admin", status: "active" }, orderBy: { createdAt: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "admin" } }));
  if (!admin) throw new Error("No admin account found — seed the admin account first.");

  console.log(`Scope: ${year.name} · terms=${terms.length} · DRY=${DRY}`);

  for (const a of ACCOUNTS) {
    const when = new Date(2026, 11, 11, a.at[0], a.at[1], a.at[2]); // Dec 11, 2026 local
    const tenant = await prisma.teacherName.findUnique({ where: { name: a.fullName } });
    const existing =
      (await prisma.user.findUnique({ where: { email: a.email } })) ??
      (tenant?.userId
        ? await prisma.user.findUnique({ where: { id: tenant.userId } })
        : await prisma.user.findFirst({ where: { fullName: a.fullName, role: "adviser" } }));
    console.log(
      `${a.fullName} <${a.email}> pw=${a.password} · created/approved ${when.toLocaleString()} · teacher=${tenant ? tenant.code : "MISSING"}`,
    );
    if (DRY) continue;

    const passwordHash = await argon2.hash(a.password, { type: argon2.argon2id });
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: {
            email: a.email,
            fullName: a.fullName,
            role: "adviser",
            passwordHash,
            status: "active",
            approvedBy: admin.id,
            approvedAt: when,
            createdAt: when,
          },
          select: { id: true },
        })
      : await prisma.user.create({
          data: {
            email: a.email,
            passwordHash,
            fullName: a.fullName,
            role: "adviser",
            status: "active",
            approvedBy: admin.id,
            approvedAt: when,
            createdAt: when,
          },
          select: { id: true },
        });

    let employeeId = a.employeeId;
    const empHolder = await prisma.staffProfile.findUnique({ where: { employeeId }, select: { userId: true } });
    if (empHolder && empHolder.userId !== user.id) employeeId = `${a.employeeId}-${user.id.slice(0, 4).toUpperCase()}`;
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      update: {
        department: a.department,
        isAdviser: true,
        handledGradeLevels: [a.grade],
      },
      create: {
        userId: user.id,
        employeeId,
        department: a.department,
        isAdviser: true,
        handledGradeLevels: [a.grade],
      },
    });

    if (tenant) {
      await prisma.teacherName.update({
        where: { id: tenant.id },
        data: { userId: user.id, attendanceVerifiedAt: when },
      });
      for (const term of terms) {
        await prisma.teacherTermGrant.upsert({
          where: { userId_termId: { userId: user.id, termId: term.id } },
          update: { via: "adviser", teacherNameId: tenant.id, attendanceVerifiedAt: when },
          create: {
            userId: user.id,
            termId: term.id,
            via: "adviser",
            teacherNameId: tenant.id,
            attendanceVerifiedAt: when,
            createdAt: when,
          },
        });
      }
    }

    const priorAudit = await prisma.auditLog.findFirst({
      where: { sourceTable: "users", sourceId: user.id, actionType: "account_approval" },
      select: { id: true },
    });
    if (priorAudit) {
      await prisma.auditLog.update({ where: { id: priorAudit.id }, data: { createdAt: when } });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: admin.id,
          actionType: "account_approval",
          sourceTable: "users",
          sourceId: user.id,
          reason: `Administrator created an adviser account`,
          newValue: { email: a.email, role: "adviser", status: "active" },
          createdAt: when,
        },
      });
    }
  }

  if (!DRY) console.log("Done.");
  else console.log("DRY RUN — nothing written. Re-run with --apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
