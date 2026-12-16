import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

async function main() {
  const year = await prisma.schoolYear.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });
  console.log("YEAR", year);
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year?.id },
    select: { id: true, termNumber: true, startDate: true, endDate: true },
    orderBy: { termNumber: "asc" },
  });
  console.log("TERMS", terms);
  const staff = await prisma.user.findMany({
    where: { role: { in: ["principal", "adm_coordinator", "guidance_counselor", "nurse", "adviser", "subject_teacher"] } },
    select: { id: true, email: true, fullName: true, role: true },
  });
  console.log("STAFF", staff);
  const section = await prisma.section.findFirst({
    where: { name: "Ilang-Ilang" },
    select: { id: true, name: true, gradeLevel: true, schoolYearId: true, adviserId: true },
  });
  console.log("SECTION", section);
  const cases = await prisma.admLearnerProfile.count();
  console.log("ADM CASES", cases);
  const roster = await prisma.studentRoster.count({ where: { sectionId: section?.id } });
  console.log("ILANG ROSTER", roster);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
