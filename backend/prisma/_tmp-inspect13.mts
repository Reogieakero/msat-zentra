import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
const p = new PrismaClient({ adapter: createPrismaAdapter() });
const existing = await p.anecdotalRecord.findMany({ select: { id: true, observerId: true, sectionId: true, rosterId: true, observationDatetime: true, descriptionOfIncident: true, category: true }, take: 20 });
console.log("existing anecdotes:", existing.length);
for (const e of existing) console.log(" ", e.observationDatetime.toISOString().slice(0,16), e.category, e.descriptionOfIncident.slice(0,50));
const audits = await p.auditLog.findMany({ where: { sourceTable: "anecdotal_records" }, select: { createdAt: true, userId: true, reason: true }, orderBy: { createdAt: "desc" }, take: 10 });
console.log("audits:", audits.length, audits.map(a => `${a.createdAt.toISOString()} ${a.reason}`));
const year = await p.schoolYear.findFirstOrThrow({ where: { isActive: true }, orderBy: { startDate: "desc" } });
for (const email of ["sharonrose.agbas@gmail.com","maecindy@gmail.com","nicolejay30@gmail.com","jamayma.bastian@gmail.com"]) {
  const u = await p.user.findUniqueOrThrow({ where: { email }, select: { id: true, fullName: true } });
  const sec = await p.section.findFirstOrThrow({ where: { adviserId: u.id, schoolYearId: year.id }, select: { id: true, name: true, gradeLevel: true } });
  const roster = await p.studentRoster.findMany({ where: { sectionId: sec.id, schoolYearId: year.id }, select: { id: true, fullName: true }, orderBy: { fullName: "asc" } });
  console.log(u.fullName, sec.gradeLevel, sec.name, "|", roster.map(r => `${r.fullName} (${r.id.slice(0,8)})`).join(", "));
}
await p.$disconnect();
