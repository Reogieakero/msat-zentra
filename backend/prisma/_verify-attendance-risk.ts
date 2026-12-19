import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { subjectAverageAttendance } from "../src/services/attendance.rate.service.js";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({ where: { isActive: true } });
  const terms = await prisma.term.findMany({
    where: { schoolYearId: year.id },
    orderBy: { termNumber: "asc" },
    select: { id: true, termNumber: true },
  });
  const sections = await prisma.section.findMany({ where: { schoolYearId: year.id }, select: { id: true } });
  const sectionIds = sections.map((s) => s.id);
  console.log("attendance total:", await prisma.attendanceRecord.count());
  console.log(
    "by term:",
    (await prisma.attendanceRecord.groupBy({ by: ["termId"], _count: { _all: true } })).map((g) => ({
      term: terms.find((t) => t.id === g.termId)?.termNumber,
      rows: g._count._all,
    })),
  );
  for (const term of terms) {
    const avg = await subjectAverageAttendance(sectionIds, term.id);
    let flagged = 0;
    let withData = 0;
    let min = 1;
    let max = 0;
    for (const [, v] of avg) {
      withData += 1;
      if (v.average < 0.8) flagged += 1;
      if (v.average < min) min = v.average;
      if (v.average > max) max = v.average;
    }
    console.log(
      `Term ${term.termNumber}: rated=${withData} flagged=${flagged} (${withData ? ((flagged / withData) * 100).toFixed(1) : "0.0"}%) range=${min.toFixed(3)}..${max.toFixed(3)}`,
    );
  }
  console.log(
    "roster flags:",
    await prisma.studentRoster.groupBy({
      by: ["attendanceFlag"],
      where: { schoolYearId: year.id },
      _count: { _all: true },
    }),
  );
  console.log("risk snapshots:", await prisma.riskSnapshot.count());
  const byLevel = await prisma.studentRoster.groupBy({
    by: ["riskLevel"],
    where: { schoolYearId: year.id },
    _count: { _all: true },
  });
  console.log("roster risk levels:", byLevel);
  console.log("interventions:", await prisma.intervention.count(), "notifications:", await prisma.notification.count());
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
