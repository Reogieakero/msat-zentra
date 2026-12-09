import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

async function main() {
  const years = await prisma.schoolYear.findMany({
    select: { id: true, name: true, isActive: true, startDate: true, endDate: true, scheduleSharedAcrossTerms: true },
    orderBy: { name: "asc" },
  });
  for (const y of years) {
    const terms = await prisma.term.findMany({ where: { schoolYearId: y.id }, orderBy: { termNumber: "asc" }, select: { id: true, termNumber: true, startDate: true, endDate: true } });
    console.log(`SY ${y.name} active=${y.isActive} shared=${y.scheduleSharedAcrossTerms} id=${y.id}`);
    for (const t of terms) console.log(`  T${t.termNumber} ${t.id} ${t.startDate?.toISOString().slice(0, 10) ?? "-"} → ${t.endDate?.toISOString().slice(0, 10) ?? "-"}`);
  }
  console.log("counts", {
    sections: await prisma.section.count(),
    subjects: await prisma.subject.count(),
    teacherNames: await prisma.teacherName.count(),
    entries: await prisma.sectionTimetableEntry.count(),
    scheduleConfigs: await prisma.scheduleConfig.count(),
  });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
