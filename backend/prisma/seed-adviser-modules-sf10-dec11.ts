import "dotenv/config";
import { PrismaClient, type AdvisoryModuleKind, type GradeLevel } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Continues the Dec 11 adviser activity chain for the four adviser accounts:
 * after the advisory roster and referrals, each adviser releases 1 general +
 * 2 ADM advisory modules (YouTube link) first, then files an SF10 access
 * request — all on Dec 11, 2026 in the afternoon, strictly in that order.
 *
 *   npx tsx prisma/seed-adviser-modules-sf10-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-modules-sf10-dec11.ts --apply   # write
 *
 * Idempotent by moduleName + sectionId, and by adviserId + reason. Any module
 * in these sections not in the list below (e.g. an older seed run) is removed
 * together with its audit row.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const ADVISERS: Array<{
  email: string;
  fullName: string;
  modules: Array<{
    kind: AdvisoryModuleKind;
    hour: number;
    minute: number;
    name: string;
    url: string;
    description: string;
    dueDate?: string;
  }>;
  sf10: { hour: number; minute: number; reason: string };
}> = [
  {
    email: "sharonrose.agbas@gmail.com",
    fullName: "Sharon Rose Agbas",
    modules: [
      {
        kind: "general",
        hour: 12,
        minute: 35,
        name: "Reading Comprehension Strategies",
        url: "https://www.youtube.com/watch?v=H14bBuluwB8",
        description: "Short video lesson on reading comprehension strategies for the week",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 36,
        name: "ADM Module 1: Self-Learning at Home",
        url: "https://www.youtube.com/watch?v=iOjx_B9m1s4",
        description: "ADM module on setting up a study routine at home",
        dueDate: "2026-12-14",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 37,
        name: "ADM Module 2: Managing Time and Tasks",
        url: "https://www.youtube.com/watch?v=arj7oStGLkU",
        description: "ADM module on planning tasks and managing time independently",
      },
    ],
    sf10: { hour: 12, minute: 40, reason: "Need to review advisees' SF10 records for report cards" },
  },
  {
    email: "maecindy@gmail.com",
    fullName: "Cindy Mae G. Napilili",
    modules: [
      {
        kind: "general",
        hour: 12,
        minute: 16,
        name: "Pagsulat ng Sanaysay",
        url: "https://www.youtube.com/watch?v=9No-FiEInLA",
        description: "Video lesson on essay writing for Filipino 10",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 17,
        name: "ADM Module 1: Pagbasa sa Tahanan",
        url: "https://www.youtube.com/watch?v=D0hBqw4sN0s",
        description: "ADM module on reading Filipino texts at home",
        dueDate: "2026-12-14",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 18,
        name: "ADM Module 2: Pagsulat ng Maikling Tala",
        url: "https://www.youtube.com/watch?v=8S0FDjFBj8o",
        description: "ADM module on writing short journal entries",
      },
    ],
    sf10: { hour: 12, minute: 20, reason: "Checking SF10 records of advisees for the term" },
  },
  {
    email: "nicolejay30@gmail.com",
    fullName: "Nicole Jay L.",
    modules: [
      {
        kind: "general",
        hour: 12,
        minute: 25,
        name: "Komunikasyon sa Wika",
        url: "https://www.youtube.com/watch?v=4e4R0u4J0mE",
        description: "Video lesson on communication in Filipino 11",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 26,
        name: "ADM Module 1: Wika sa Pang-araw-araw na Pamumuhay",
        url: "https://www.youtube.com/watch?v=tH0q2b7gR9A",
        description: "ADM module on using language in daily life",
        dueDate: "2026-12-14",
      },
      {
        kind: "adm",
        hour: 12,
        minute: 28,
        name: "ADM Module 2: Pagsulat ng Talumpati",
        url: "https://www.youtube.com/watch?v=5MgBikgcWnY",
        description: "ADM module on writing and delivering a short speech",
      },
    ],
    sf10: { hour: 12, minute: 30, reason: "Requesting SF10 access for advisees' academic records" },
  },
  {
    email: "jamayma.bastian@gmail.com",
    fullName: "Jamayma F. Bastian",
    modules: [
      {
        kind: "general",
        hour: 11,
        minute: 55,
        name: "Physical Fitness Routine",
        url: "https://www.youtube.com/watch?v=ml6cT4AZdqI",
        description: "Home workout video for MAPEH 7 physical fitness",
      },
      {
        kind: "adm",
        hour: 11,
        minute: 56,
        name: "ADM Module 1: Basic Home Exercise",
        url: "https://www.youtube.com/watch?v=UItWltVZZmE",
        description: "ADM module on simple exercises learners can do at home",
        dueDate: "2026-12-14",
      },
      {
        kind: "adm",
        hour: 11,
        minute: 57,
        name: "ADM Module 2: Music Rhythm Basics",
        url: "https://www.youtube.com/watch?v=r1Q8H3m1h9k",
        description: "ADM module on basic rhythm and beats",
      },
    ],
    sf10: { hour: 12, minute: 0, reason: "Reviewing SF10 records of advisees for the term" },
  },
];

const INVALIDATE_TAGS = ["teacher", "advisory", "sf10", "overview", "registry", "principal"];

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({
    where: { isActive: true },
    orderBy: { startDate: "desc" },
  });
  const term = await prisma.term.findFirstOrThrow({
    where: { schoolYearId: year.id, termNumber: 2 },
    select: { id: true, termNumber: true },
  });

  console.log(`Scope: ${year.name} · term ${term.termNumber} · DRY=${DRY}`);

  for (const a of ADVISERS) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: a.email }, select: { id: true, fullName: true } });
    const section = await prisma.section.findFirstOrThrow({
      where: { adviserId: user.id, schoolYearId: year.id },
      select: { id: true, name: true, gradeLevel: true },
    });

    console.log(`\n${user.fullName} · ${section.gradeLevel} ${section.name}`);

    // Remove any module in this section that isn't part of the target list.
    const wantedNames = new Set(a.modules.map((m) => m.name));
    const stale = await prisma.advisoryModule.findMany({
      where: { sectionId: section.id, moduleName: { notIn: [...wantedNames] } },
      select: { id: true, moduleName: true },
    });
    for (const s of stale) {
      console.log(`  ${DRY ? "[dry]" : "[apply]"} remove stale module · ${s.moduleName}`);
      if (DRY) continue;
      await prisma.auditLog.deleteMany({ where: { sourceTable: "advisory_modules", sourceId: s.id } });
      await prisma.advisoryModule.delete({ where: { id: s.id } });
    }

    for (const m of a.modules) {
      const when = new Date(2026, 11, 11, m.hour, m.minute, 0);
      const existing = await prisma.advisoryModule.findFirst({
        where: { sectionId: section.id, moduleName: m.name },
        select: { id: true },
      });
      console.log(`  ${DRY ? "[dry]" : "[apply]"} ${m.kind} module · ${when.toLocaleString()} · ${m.name} · ${m.url}`);
      if (DRY) continue;

      let moduleId: string;
      if (existing) {
        await prisma.advisoryModule.update({
          where: { id: existing.id },
          data: {
            termId: term.id,
            kind: m.kind,
            moduleUrl: m.url,
            description: m.description,
            releaseDate: when,
            dueDate: m.dueDate ? new Date(m.dueDate + "T23:59:00") : null,
            createdBy: user.id,
            createdAt: when,
          },
        });
        moduleId = existing.id;
      } else {
        const created = await prisma.advisoryModule.create({
          data: {
            sectionId: section.id,
            termId: term.id,
            kind: m.kind,
            moduleName: m.name,
            moduleUrl: m.url,
            description: m.description,
            releaseDate: when,
            dueDate: m.dueDate ? new Date(m.dueDate + "T23:59:00") : null,
            createdBy: user.id,
            createdAt: when,
          },
          select: { id: true },
        });
        moduleId = created.id;
      }

      const audit = await prisma.auditLog.findFirst({
        where: { sourceTable: "advisory_modules", sourceId: moduleId, actionType: "create" },
        select: { id: true },
      });
      const auditData = {
        userId: user.id,
        actionType: "create",
        sourceTable: "advisory_modules",
        sourceId: moduleId,
        reason: `Module released to ${section.name}: ${m.name}`,
        newValue: {
          kind: m.kind,
          moduleName: m.name,
          subjectId: null,
          moduleUrl: m.url,
          dueDate: m.dueDate ? new Date(m.dueDate + "T23:59:00").toISOString() : null,
        },
        createdAt: when,
      };
      if (audit) {
        await prisma.auditLog.update({ where: { id: audit.id }, data: auditData });
      } else {
        await prisma.auditLog.create({ data: auditData });
      }
    }

    const sfWhen = new Date(2026, 11, 11, a.sf10.hour, a.sf10.minute, 0);
    const reason = `SF10 access requested for ${section.name} (whole section)`;
    console.log(`  ${DRY ? "[dry]" : "[apply]"} SF10 access request · ${sfWhen.toLocaleString()} · ${a.sf10.reason}`);
    if (DRY) continue;

    const existingReq = await prisma.adviserSf10AccessRequest.findFirst({
      where: { adviserId: user.id, sectionId: section.id, reason: a.sf10.reason },
      select: { id: true },
    });
    let requestId: string;
    if (existingReq) {
      await prisma.adviserSf10AccessRequest.update({
        where: { id: existingReq.id },
        data: {
          status: "pending",
          requestedLrns: [],
          requestedAt: sfWhen,
          createdAt: sfWhen,
          decidedAt: null,
          decidedBy: null,
          decisionReason: null,
        },
      });
      requestId = existingReq.id;
    } else {
      const created = await prisma.adviserSf10AccessRequest.create({
        data: {
          adviserId: user.id,
          sectionId: section.id,
          gradeLevel: section.gradeLevel as GradeLevel,
          reason: a.sf10.reason,
          requestedLrns: [],
          status: "pending",
          requestedAt: sfWhen,
          createdAt: sfWhen,
        },
        select: { id: true },
      });
      requestId = created.id;
    }

    const sfAudit = await prisma.auditLog.findFirst({
      where: { sourceTable: "adviser_sf10_access_requests", sourceId: requestId, actionType: "create" },
      select: { id: true },
    });
    const sfAuditData = {
      userId: user.id,
      actionType: "create",
      sourceTable: "adviser_sf10_access_requests",
      sourceId: requestId,
      reason,
      createdAt: sfWhen,
    };
    if (sfAudit) {
      await prisma.auditLog.update({ where: { id: sfAudit.id }, data: sfAuditData });
    } else {
      await prisma.auditLog.create({ data: sfAuditData });
    }
  }

  if (DRY) {
    console.log("\nDRY RUN — nothing written. Re-run with --apply.");
    return;
  }
  await invalidateTags(INVALIDATE_TAGS);
  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
