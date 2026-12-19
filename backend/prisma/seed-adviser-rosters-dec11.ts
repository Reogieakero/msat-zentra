import "dotenv/config";
import { PrismaClient, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed the advisory roster for the four Dec 11 adviser accounts:
 *  - 4–7 roster-only learners (StudentRoster rows, no login/StudentProfile)
 *    scattered into each adviser's section;
 *  - one `student_roster` create audit row per learner, actor = that section's
 *    adviser, stamped Dec 11, 2026 at the teacher's log time:
 *    Sharon 11:04 · Cindy 11:05 · Nicole 11:11 · Jamayma 11:13 local.
 *
 *   npx tsx prisma/seed-adviser-rosters-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-rosters-dec11.ts --apply   # write
 *
 * Idempotent by LRN + school year (roster) and sourceId + reason (audit).
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const LINKS: Array<{
  email: string;
  fullName: string;
  grade: GradeLevel;
  sectionName: string;
  hour: number;
  minute: number;
  students: string[];
}> = [
  {
    email: "sharonrose.agbas@gmail.com",
    fullName: "Sharon Rose Agbas",
    grade: "G7",
    sectionName: "Ilang-Ilang",
    hour: 11,
    minute: 4,
    students: [
      "Maria Eusent D. Igad",
      "Alyesa Mae S. Eligon",
      "Princess Alyna Tan",
      "Bea Marie Villanueva",
      "Nathaniel Bautista",
      "Clarisse Joy Ocampo",
    ],
  },
  {
    email: "maecindy@gmail.com",
    fullName: "Cindy Mae G. Napilili",
    grade: "G8",
    sectionName: "Molave",
    hour: 11,
    minute: 5,
    students: [
      "Mark Christian L.",
      "Sander A. Paradero",
      "Benjou B. Maynopas",
      "Danica Rose Flores",
      "Mark Joseph Ramos",
    ],
  },
  {
    email: "nicolejay30@gmail.com",
    fullName: "Nicole Jay L.",
    grade: "G9",
    sectionName: "Acacia",
    hour: 11,
    minute: 11,
    students: [
      "Tyrese Yumi R. Romero",
      "Dorothy R. Zafra",
      "Car Jairo B. Pineda",
      "Gabriel Dominic Mercado",
      "Nicole Andrea Pascual",
      "Lorenzo Miguel Padilla",
      "Erica Jane Rosales",
    ],
  },
  {
    email: "jamayma.bastian@gmail.com",
    fullName: "Jamayma F. Bastian",
    grade: "G10",
    sectionName: "Dao",
    hour: 11,
    minute: 13,
    students: [
      "Jerome Christopher Velasco",
      "Hannah Grace Rivera",
      "Emmanuel Joseph Morales",
      "Precious Angel Legaspi",
    ],
  },
];

function lrnCode(grade: GradeLevel, seq: number): string {
  const g = String(Number(grade.slice(1))).padStart(2, "0");
  return `1${g}${String(seq).padStart(9, "0")}`;
}

async function main() {
  const year =
    (await prisma.schoolYear.findFirst({ where: { isActive: true }, orderBy: { startDate: "desc" } })) ??
    (await prisma.schoolYear.findFirst({ orderBy: { startDate: "desc" } }));
  if (!year) throw new Error("No SchoolYear found — seed the school calendar first.");
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });
  const enlistTerm = terms.find((t) => t.termNumber === 2) ?? terms[0] ?? null;

  const total = LINKS.reduce((sum, l) => sum + l.students.length, 0);
  console.log(`Scope: ${year.name} · ${total} roster learners · DRY=${DRY}`);

  for (let li = 0; li < LINKS.length; li += 1) {
    const link = LINKS[li]!;
    const when = new Date(2026, 11, 11, link.hour, link.minute, 0);
    const user = await prisma.user.findUnique({ where: { email: link.email } });
    if (!user) throw new Error(`Missing adviser account ${link.email}`);
    const section = await prisma.section.findFirst({
      where: { schoolYearId: year.id, gradeLevel: link.grade, name: link.sectionName },
      select: { id: true, name: true, adviserId: true, adviserCode: true },
    });
    if (!section) throw new Error(`Missing section ${link.grade} ${link.sectionName}`);
    if (section.adviserId !== user.id) {
      console.warn(`  warning: ${section.name} adviserId is not ${link.email}`);
    }

    const learners: Array<{ fullName: string; lrn: string; linkCode: string }> = [];
    for (let i = 0; i < link.students.length; i += 1) {
      const fullName = link.students[i]!;
      const seq = 202600000 + li * 100 + i + 1;
      const lrn = lrnCode(link.grade, seq);
      const linkCode = `LNK-${(li + 1).toString(36).toUpperCase()}${(i + 1).toString(36).toUpperCase()}${(seq % 46656).toString(36).toUpperCase().padStart(3, "0")}`.slice(0, 9);
      learners.push({ fullName, lrn, linkCode });
    }

    console.log(
      `\n${link.fullName} <${link.email}> · ${link.grade} ${section.name} (${section.adviserCode}) · ${learners.length} learners · logged ${when.toLocaleString()}`,
    );
    for (const l of learners) console.log(`   - ${l.fullName} (${l.lrn})`);

    if (DRY) continue;

    for (const l of learners) {
      const existing = await prisma.studentRoster.findUnique({
        where: { lrn_schoolYearId: { lrn: l.lrn, schoolYearId: year.id } },
        select: { id: true },
      });

      let rosterId: string;
      if (existing) {
        await prisma.studentRoster.update({
          where: { id: existing.id },
          data: {
            fullName: l.fullName,
            gradeLevel: link.grade,
            sectionId: section.id,
            enlistedTermId: enlistTerm?.id ?? null,
            learnerType: "regular",
            createdAt: when,
            linkCode: l.linkCode,
            linkCodeIssuedAt: when,
            linkCodeRevokedAt: null,
          },
        });
        rosterId = existing.id;
      } else {
        const created = await prisma.studentRoster.create({
          data: {
            lrn: l.lrn,
            fullName: l.fullName,
            gradeLevel: link.grade,
            sectionId: section.id,
            schoolYearId: year.id,
            learnerType: "regular",
            enlistedTermId: enlistTerm?.id ?? null,
            createdAt: when,
            linkCode: l.linkCode,
            linkCodeIssuedAt: when,
          },
        });
        rosterId = created.id;
      }

      const reason = `Enlisted ${l.fullName} (${l.lrn}) to ${section.name}`;
      await prisma.auditLog.deleteMany({
        where: {
          sourceTable: "student_roster",
          sourceId: rosterId,
          actionType: "create",
          reason: { startsWith: "Enlisted ", not: reason },
        },
      });
      const audit = await prisma.auditLog.findFirst({
        where: { sourceTable: "student_roster", sourceId: rosterId, actionType: "create", reason },
        select: { id: true },
      });
      if (audit) {
        await prisma.auditLog.update({
          where: { id: audit.id },
          data: { userId: user.id, createdAt: when },
        });
      } else {
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            actionType: "create",
            sourceTable: "student_roster",
            sourceId: rosterId,
            reason,
            newValue: {
              studentName: l.fullName,
              lrn: l.lrn,
              sectionId: section.id,
              sectionName: section.name,
              sectionCode: section.adviserCode,
            },
            createdAt: when,
          },
        });
      }
    }
  }

  if (DRY) console.log("\nDRY RUN — nothing written. Re-run with --apply.");
  else console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
