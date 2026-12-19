import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { getOverview } from "../src/services/teacher/overview.service.js";
const p = new PrismaClient({ adapter: createPrismaAdapter() });
const year = await p.schoolYear.findFirst({ where: { isActive: true } });
const terms = await p.term.findMany({ where: { schoolYearId: year!.id }, orderBy: { termNumber: "asc" } });
const u = await p.user.findFirst({ where: { email: "sharonrose.agbas@gmail.com" }, select: { id: true, role: true } });
for (const t of terms) {
  const r: any = await getOverview({ userId: u!.id, role: u!.role, termId: t.id, schoolYearId: year!.id }, "gradebook");
  console.log(`T${t.termNumber}: classes=${r.classes.length} assessments=${r.assessments.length} first=${JSON.stringify(r.assessments[0]?.title)}`);
}
