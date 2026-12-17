import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const sec = await prisma.section.findFirst({ where: { name: "Osmena", gradeLevel: "G9" }, include: { adviser: { select: { id: true, fullName: true } } } });
  console.log("SEC", sec);
  const roster = await prisma.studentRoster.findMany({ where: { sectionId: sec!.id }, orderBy: { fullName: "asc" } });
  console.log("OSMENA ROSTER", roster.length);
  for (const r of roster) console.log(r.lrn, "|", r.fullName);
  const profiles = await prisma.studentProfile.findMany({ where: { gradeLevel: "G9" }, include: { user: { select: { fullName: true } } } });
  for (const p of profiles) console.log("PROFILE", p.lrn, "|", p.user.fullName, "| section", p.sectionId, "| in roster?", roster.some(r => r.lrn === p.lrn));
  const rk = await prisma.user.findFirst({ where: { role: "record_keeper" }, include: { staffProfile: true } });
  console.log("RK", rk?.id, rk?.email, rk?.fullName, rk?.status, JSON.stringify(rk?.staffProfile));
  console.log("ENV KEYS", Object.keys(process.env).filter(k => /SUPABASE|SF10|STORAGE/.test(k)));
  // test roster G9 final grades for one learner summary
  const first = roster[0];
  const fg = await prisma.finalGrade.findMany({ where: { rosterId: first.id }, include: { subject: true, term: true } });
  console.log("FIRST FG", first.fullName, fg.map(f => `${f.subject.name}:T${f.term.termNumber}:${f.transmutedGrade}:${f.lockStatus}`));
}
main().finally(() => prisma.$disconnect());
