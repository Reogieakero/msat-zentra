import "dotenv/config";
import { PrismaClient, type AnecdotalCategory, type Confidentiality } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

/**
 * Seed 5 realistic anecdotal records (OCForm-01) for advisees of G7
 * Ilang-Ilang (the adviser-owned G7 section). Each record is filed by the
 * section adviser in the current term, with a distinct scenario covering the
 * behavioral / academic / attendance / health categories.
 *
 * Idempotent: fixed ids (`anec-g7ilang-01` .. `-05`) upserted in place.
 *
 *   npx tsx prisma/seed-g7-ilang-anecdotal-5.ts           # dry run
 *   npx tsx prisma/seed-g7-ilang-anecdotal-5.ts --apply   # write
 */
const prisma = new PrismaClient({ adapter: createPrismaAdapter() });
const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

interface SeedAnecdote {
  id: string;
  category: AnecdotalCategory;
  confidentialityLevel: Confidentiality;
  observationDatetime: string;
  descriptionOfIncident: string;
  descriptionOfLocation: string;
  notesRecommendationsActions: string;
  classPerformance: string;
  attendanceSummary: string;
}

const ANECDOTES: SeedAnecdote[] = [
  {
    id: "anec-g7ilang-01",
    category: "behavioral",
    confidentialityLevel: "restricted",
    observationDatetime: "2026-12-07T09:20:00.000Z",
    descriptionOfIncident:
      "During English class, the learner repeatedly talked over classmates during group discussion and refused to return a borrowed module to its owner when asked. After being reminded of classroom rules, the learner apologized and returned the module before the period ended.",
    descriptionOfLocation: "Classroom — English",
    notesRecommendationsActions:
      "Adviser held a brief one-on-one talk after class and reminded the learner of the classroom agreement. Guardian informed through the parent messaging group. Continue daily check-in on behavior for two weeks.",
    classPerformance: "Participates actively but needs prompting to stay on task",
    attendanceSummary: "Present in all recorded school days this term",
  },
  {
    id: "anec-g7ilang-02",
    category: "academic",
    confidentialityLevel: "restricted",
    observationDatetime: "2026-12-09T13:10:00.000Z",
    descriptionOfIncident:
      "The learner submitted incomplete Mathematics seatwork and scored low on the recent written quiz. The learner shared that they have difficulty following fraction operations and often study without anyone at home to guide them.",
    descriptionOfLocation: "Classroom — Mathematics",
    notesRecommendationsActions:
      "Referred to the Mathematics teacher for after-class review sessions every Tuesday and Thursday. Provided practice worksheets with worked examples. Reassess after two weeks.",
    classPerformance: "Below passing in Mathematics; improving in other subjects",
    attendanceSummary: "Present 9 of 10 school days recorded this term",
  },
  {
    id: "anec-g7ilang-03",
    category: "attendance",
    confidentialityLevel: "confidential",
    observationDatetime: "2026-12-11T08:05:00.000Z",
    descriptionOfIncident:
      "The learner arrived at school almost an hour late for the third time this week and missed the first period. On checking with a classmate, the learner stays up late helping with a younger sibling and sometimes misses the first trip to school.",
    descriptionOfLocation: "School gate / Homeroom",
    notesRecommendationsActions:
      "Adviser called the guardian to discuss a morning routine and punctuality. Arranged that missed activities be completed during break. Monitor tardiness daily and document for two weeks.",
    classPerformance: "Needs support catching up on missed first-period lessons",
    attendanceSummary: "Late 3 times this week; otherwise present",
  },
  {
    id: "anec-g7ilang-04",
    category: "health",
    confidentialityLevel: "confidential",
    observationDatetime: "2026-12-14T10:40:00.000Z",
    descriptionOfIncident:
      "The learner complained of a headache and dizziness during Science class and was brought to the clinic. The nurse checked the learner's temperature and noted the learner had not eaten breakfast that morning.",
    descriptionOfLocation: "Science Laboratory / School Clinic",
    notesRecommendationsActions:
      "Nurse provided a light snack and rest until the headache eased. Guardian informed and advised to ensure the learner eats breakfast. Referred to the clinic if symptoms recur; teacher to allow water breaks when needed.",
    classPerformance: "Usually attentive; missed part of the Science period due to illness",
    attendanceSummary: "Present except for the clinic visit during the Science period",
  },
  {
    id: "anec-g7ilang-05",
    category: "bullying",
    confidentialityLevel: "restricted",
    observationDatetime: "2026-12-16T14:30:00.000Z",
    descriptionOfIncident:
      "A classmate reported that the learner and two others teased another classmate about their school bag during recess, calling it old and poor. The learner admitted to joining in the teasing and said it was meant as a joke.",
    descriptionOfLocation: "School canteen / recess area",
    notesRecommendationsActions:
      "Adviser facilitated a short mediation between the learners involved. Both sides apologized; classroom discussion on respect and kindness scheduled this week. Guidance office informed. Guardian of the learner was notified.",
    classPerformance: "Good academic standing; needs guidance on peer interactions",
    attendanceSummary: "Present in all recorded school days this term",
  },
];

async function main() {
  const year = await prisma.schoolYear.findFirstOrThrow({ where: { isActive: true }, orderBy: { startDate: "desc" } });
  const term =
    (await prisma.term.findFirst({ where: { schoolYearId: year.id, termNumber: 2 } })) ??
    (await prisma.term.findFirst({ where: { schoolYearId: year.id }, orderBy: { termNumber: "asc" } }));
  if (!term) throw new Error(`School year ${year.name} has no terms.`);

  const section = await prisma.section.findFirst({
    where: { schoolYearId: year.id, gradeLevel: "G7", name: "Ilang-Ilang" },
    select: { id: true, name: true, adviserId: true },
  });
  if (!section || !section.adviserId) throw new Error("G7 Ilang-Ilang (with an adviser) not found.");

  const roster = await prisma.studentRoster.findMany({
    where: { sectionId: section.id },
    orderBy: [{ lrn: "asc" }],
    select: { id: true, lrn: true, fullName: true },
  });
  if (roster.length < ANECDOTES.length) {
    throw new Error(`Only ${roster.length} roster learners in G7 ${section.name}; need ${ANECDOTES.length}.`);
  }

  console.log(`Scope: ${year.name} · term ${term.termNumber} · G7 ${section.name} · adviser ${section.adviserId}`);
  console.log(`Roster: ${roster.length} learners · records to seed: ${ANECDOTES.length}`);

  for (let i = 0; i < ANECDOTES.length; i += 1) {
    const a = ANECDOTES[i]!;
    const learner = roster[i]!;
    const data = {
      rosterId: learner.id,
      observerId: section.adviserId,
      sectionId: section.id,
      observationDatetime: new Date(a.observationDatetime),
      descriptionOfIncident: a.descriptionOfIncident,
      descriptionOfLocation: a.descriptionOfLocation,
      notesRecommendationsActions: a.notesRecommendationsActions,
      classPerformance: a.classPerformance,
      attendanceSummary: a.attendanceSummary,
      termId: term.id,
      category: a.category,
      confidentialityLevel: a.confidentialityLevel,
    };
    console.log(
      `  ${DRY ? "[dry]" : "[apply]"} ${a.id} · ${a.category}/${a.confidentialityLevel} · ${learner.fullName} (${learner.lrn}) · ${a.observationDatetime.slice(0, 10)}`,
    );
    if (DRY) continue;
    await prisma.anecdotalRecord.upsert({
      where: { id: a.id },
      update: data,
      create: { id: a.id, ...data },
    });
  }

  console.log(DRY ? "DRY RUN — nothing written. Re-run with --apply." : `Seeded ${ANECDOTES.length} anecdotal records.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
