import "dotenv/config";
import { PrismaClient, type AnecdotalCategory, type Confidentiality } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";
import { invalidateTags } from "../src/lib/cache.js";

/**
 * Anecdotal (GCForm-01) records for the four Dec 11 adviser accounts:
 * 1–2 advisees each from their own advisory section, filed Dec 11, 2026 in
 * Terminal 2 at distinct morning times (11:30–11:40 local).
 * Each record gets its matching `anecdotal_edit` / "Anecdotal record created"
 * audit row at the same timestamp (same shape createRecord writes).
 *
 *   npx tsx prisma/seed-adviser-anecdotal-dec11.ts           # dry run
 *   npx tsx prisma/seed-adviser-anecdotal-dec11.ts --apply   # write
 *
 * Idempotent by rosterId + descriptionOfIncident.
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const RECORDS: Array<{
  email: string;
  learnerName: string;
  hour: number;
  minute: number;
  category: AnecdotalCategory;
  description: string;
  classPerformance: string;
  attendanceSummary: string;
  notes?: string;
}> = [
  {
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Alyesa Mae S. Eligon",
    hour: 12,
    minute: 26,
    category: "academic",
    description: "always submits assignments late and needs help managing time",
    classPerformance: "average performance in class but often misses deadlines",
    attendanceSummary: "present most days and late twice last week",
    notes: "adviser will check in after class",
  },
  {
    email: "sharonrose.agbas@gmail.com",
    learnerName: "Nathaniel Bautista",
    hour: 12,
    minute: 27,
    category: "behavioral",
    description: "keeps talking during group activities and was reminded to listen",
    classPerformance: "participates actively but gets distracted easily",
    attendanceSummary: "present daily this month",
    notes: "behavior noted and learner agreed to improve",
  },
  {
    email: "maecindy@gmail.com",
    learnerName: "Benjou B. Maynopas",
    hour: 12,
    minute: 11,
    category: "attendance",
    description: "late for morning classes three days in a row",
    classPerformance: "doing okay in written work",
    attendanceSummary: "late 3 times in the last 2 weeks",
    notes: "parent to be informed through the adviser",
  },
  {
    email: "nicolejay30@gmail.com",
    learnerName: "Dorothy R. Zafra",
    hour: 12,
    minute: 17,
    category: "academic",
    description: "doing great encouraged to join quiz bee",
    classPerformance: "top performer in class",
    attendanceSummary: "perfect attendance this month",
    notes: "positive note shared with learner",
  },
  {
    email: "nicolejay30@gmail.com",
    learnerName: "Gabriel Dominic Mercado",
    hour: 12,
    minute: 18,
    category: "behavioral",
    description: "argued with a classmate at recess but both already settled",
    classPerformance: "good participation in class",
    attendanceSummary: "present daily except one excused day",
    notes: "both learners already reconciled",
  },
  {
    email: "jamayma.bastian@gmail.com",
    learnerName: "Hannah Grace Rivera",
    hour: 11,
    minute: 38,
    category: "health",
    description: "felt dizzy before lunch and was sent to the clinic",
    classPerformance: "attentive in class",
    attendanceSummary: "present this week",
    notes: "referred to school nurse",
  },
];

const INVALIDATE_TAGS = ["teacher", "anecdotal", "overview", "risk", "guidance", "principal"];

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

  for (const r of RECORDS) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: r.email }, select: { id: true, fullName: true } });
    const section = await prisma.section.findFirstOrThrow({
      where: { adviserId: user.id, schoolYearId: year.id },
      select: { id: true, name: true, gradeLevel: true },
    });
    const learner = await prisma.studentRoster.findFirst({
      where: { sectionId: section.id, schoolYearId: year.id, fullName: r.learnerName },
      select: { id: true, fullName: true },
    });
    if (!learner) throw new Error(`Roster learner "${r.learnerName}" not found in ${section.gradeLevel} ${section.name}`);
    const when = new Date(2026, 11, 11, r.hour, r.minute, 0);

    console.log(
      `  ${DRY ? "[dry]" : "[apply]"} ${user.fullName} → ${learner.fullName} (${section.gradeLevel} ${section.name}) · ${r.category} · ${when.toLocaleString()} · "${r.description}"`,
    );
    if (DRY) continue;

    let record = await prisma.anecdotalRecord.findFirst({
      where: { rosterId: learner.id, sectionId: section.id, termId: term.id },
      orderBy: { observationDatetime: "asc" },
      select: { id: true },
    });
    if (record) {
      await prisma.anecdotalRecord.update({
        where: { id: record.id },
        data: {
          observerId: user.id,
          sectionId: section.id,
          termId: term.id,
          observationDatetime: when,
          descriptionOfIncident: r.description,
          descriptionOfLocation: "Classroom",
          notesRecommendationsActions: r.notes ?? null,
          classPerformance: r.classPerformance,
          attendanceSummary: r.attendanceSummary,
          category: r.category,
          confidentialityLevel: "restricted" as Confidentiality,
          deletedAt: null,
        },
      });
    } else {
      record = await prisma.anecdotalRecord.create({
        data: {
          rosterId: learner.id,
          observerId: user.id,
          sectionId: section.id,
          termId: term.id,
          observationDatetime: when,
          descriptionOfIncident: r.description,
          descriptionOfLocation: "Classroom",
          notesRecommendationsActions: r.notes ?? null,
          classPerformance: r.classPerformance,
          attendanceSummary: r.attendanceSummary,
          category: r.category,
          confidentialityLevel: "restricted",
        },
        select: { id: true },
      });
    }

    const existingAudit = await prisma.auditLog.findFirst({
      where: { sourceTable: "anecdotal_records", sourceId: record.id, actionType: "anecdotal_edit", reason: "Anecdotal record created" },
      select: { id: true },
    });
    if (existingAudit) {
      await prisma.auditLog.update({
        where: { id: existingAudit.id },
        data: { userId: user.id, createdAt: when },
      });
    } else {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actionType: "anecdotal_edit",
          sourceTable: "anecdotal_records",
          sourceId: record.id,
          reason: "Anecdotal record created",
          createdAt: when,
        },
      });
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
