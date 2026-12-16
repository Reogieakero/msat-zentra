import type { OverviewData } from "@/services/principal/overview.types";
import type { AdmDashboard } from "@/services/principal/adm.types";
import type {
  AttentionItem,
  BackendAcademicSummary,
} from "../risk/heatmaps/academics/components/types";
import {
  fig,
  joinList,
  plural,
  type NarrativeArticle,
  type NarrativeParagraph,
  type NarrativePiece,
  type NarrativeSection,
  type NarrativeTone,
} from "@/components/report-interpretation/narrative";

export interface AttendanceSectionStat {
  sectionId: string;
  section: string;
  gradeLevel: string;
  enrolled: number;
  rate: number;
}

export interface AttendanceTrendPoint {
  date: string;
  rate: number;
}

export interface PrincipalAttendanceInput {
  sections: AttendanceSectionStat[];
  trend: AttendanceTrendPoint[];
  schoolDays: number;
  totalEnrolled: number;
  atRiskStudents: number;
}

export interface PrincipalAcademicsInput {
  summary: BackendAcademicSummary;
  below: number;
  gradedTotal: number;
  ungraded: number;
  riskySections: number;
  sharedTotal: number;
  attention: AttentionItem[];
}

function generatedAt(now: Date): string {
  return now.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function rateTone(rate: number): NarrativeTone {
  if (rate < 80) return "bad";
  if (rate < 90) return "warn";
  return "good";
}

function build(
  partial: Omit<NarrativeArticle, "generatedAt">,
  now: Date,
): NarrativeArticle {
  return { ...partial, generatedAt: generatedAt(now) };
}

/* ----------------------------------------------------------------- overview */
export function buildPrincipalOverviewArticle(
  data: OverviewData,
  now = new Date(),
): NarrativeArticle {
  const { kpis, atRisk, riskByLevel, sharedEnrollment, riskByGrade, admPending, attendanceWatch, honorRoll } =
    data;

  const shared = sharedEnrollment ?? kpis.enrollment;
  const atRiskShare = shared > 0 ? atRisk.students / shared : null;
  const flaggedRate =
    atRiskShare === null ? null : Math.round(atRiskShare * 100);

  const factors = [
    { label: "attendance", count: atRisk.attendance },
    { label: "academics", count: atRisk.grades },
    { label: "behavior", count: atRisk.behavior },
  ].sort((a, b) => b.count - a.count);

  const gradeRows = [...riskByGrade].sort((a, b) => b.count - a.count);
  const topGrades = gradeRows.filter((row) => row.count > 0).slice(0, 3);

  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "The school is carrying ",
      fig(plural(kpis.enrollment, "learner")),
      " across ",
      fig(plural(kpis.activeSections, "active section")),
      " this term. ",
      atRisk.students > 0
        ? `The risk engine currently flags ${fig(plural(atRisk.students, "learner"), "bad")}${
            flaggedRate === null ? "" : ` — about ${fig(`${flaggedRate}%`, "warn")} of adviser-shared learners`
          }.`
        : "No learner is flagged at risk on the adviser-shared board right now.",
    ],
  };

  const sections: NarrativeSection[] = [
    {
      id: "school",
      heading: "The school at a glance",
      paragraphs: [
        {
          id: "school-1",
          pieces: [
            "There are ",
            fig(plural(kpis.activeSections, "section")),
            " with ",
            fig(plural(kpis.teachers, "teacher")),
            " on assignment, and staff have filed ",
            fig(plural(kpis.anecdotals, "anecdotal record")),
            " this term. ",
            "Of the enrolled learners, ",
            fig(plural(shared, "learner")),
            " sit in sections whose adviser shares data with the principal desk, which is the population behind every risk figure on this page.",
          ],
        },
      ],
    },
    {
      id: "risk",
      heading: "The risk picture",
      paragraphs: [
        {
          id: "risk-1",
          pieces: [
            "By level, ",
            fig(plural(riskByLevel.high, "learner"), riskByLevel.high > 0 ? "bad" : "good"),
            " are High, ",
            fig(plural(riskByLevel.moderate, "learner"), "warn"),
            " are Moderate and ",
            fig(plural(riskByLevel.low, "learner"), "good"),
            " are Low. ",
            factors[0].count > 0
              ? `The leading trigger is ${fig(factors[0].label)} (${fig(plural(factors[0].count, "flagged learner"))}), then ${fig(factors[1].label)} and ${fig(factors[2].label)}.`
              : "No risk factor is currently contributing flags.",
          ],
        },
      ],
    },
  ];

  if (topGrades.length > 0) {
    const gradeParagraph: NarrativePiece[] = [
      "The flagged learners cluster in ",
      fig(joinList(topGrades.map((row) => `${row.grade} (${row.count})`))),
      ".",
    ];
    sections.push({
      id: "grades",
      heading: "Where the flags sit",
      paragraphs: [{ id: "grades-1", pieces: gradeParagraph }],
    });
  }

  sections.push({
    id: "queues",
    heading: "Work waiting on the principal desk",
    paragraphs: [
      {
        id: "queues-1",
        pieces: [
          fig(plural(admPending, "ADM case"), admPending > 0 ? "warn" : "good"),
          admPending === 1 ? " is" : " are",
          " waiting for a signature, ",
          fig(plural(attendanceWatch, "section"), attendanceWatch > 0 ? "bad" : "good"),
          " sit below 80% attendance, and ",
          fig(plural(honorRoll, "learner")),
          " qualify for the honor roll. ",
          data.accountApprovals > 0
            ? `There are also ${fig(plural(data.accountApprovals, "account approval"))} in the queue.`
            : "The account-approval queue is clear.",
        ],
      },
    ],
  });

  const takeaways: NarrativeParagraph[] = [];
  if (admPending > 0) {
    takeaways.push({
      id: "takeaway-adm",
      pieces: [
        "Sign the ",
        fig(plural(admPending, "ADM case")),
        " at the certification stage so endorsed learners are not delayed.",
      ],
    });
  }
  if (riskByLevel.high > 0) {
    takeaways.push({
      id: "takeaway-risk",
      pieces: [
        "Keep the ",
        fig(plural(riskByLevel.high, "High-risk learner")),
        " paired with an active intervention and a booked session.",
      ],
    });
  }
  if (attendanceWatch > 0) {
    takeaways.push({
      id: "takeaway-attendance",
      pieces: [
        "Ask the ",
        fig(plural(attendanceWatch, "section")),
        " below 80% attendance for a recovery plan before the term closes.",
      ],
    });
  }
  if (takeaways.length === 0) {
    takeaways.push({
      id: "takeaway-clear",
      pieces: ["No queue is pressing. Keep the risk board and attendance watch under review."],
    });
  }

  return build(
    {
      title: "School health this term",
      deck: "A plain-language reading of enrollment, risk signals and the queues on the principal desk.",
      byline: "Prepared for the principal desk",
      meta: [],
      lede,
      sections,
      takeaways,
    },
    now,
  );
}

/* ---------------------------------------------------------------------- ADM */
export function buildPrincipalAdmArticle(
  data: AdmDashboard,
  now = new Date(),
): NarrativeArticle {
  const stages = [...data.stageBreakdown]
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
  const sectionLeaders = [...data.sectionBreakdown]
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const trend = data.trend.slice(-4);
  const recent = trend.reduce((sum, week) => sum + week.count, 0);
  const latest = data.latestReferred.slice(0, 3);

  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "The ADM track holds ",
      fig(plural(data.totalReferred, "learner")),
      " on file school-wide, with ",
      fig(plural(data.kpis.active, "active case")),
      " still moving through the pipeline. ",
      data.kpis.pendingSignature > 0
        ? `${fig(plural(data.kpis.pendingSignature, "case"), "warn")} ${data.kpis.pendingSignature === 1 ? "is" : "are"} waiting for your signature.`
        : "Nothing is waiting for your signature right now.",
    ],
  };

  const sections: NarrativeSection[] = [];

  if (stages.length > 0) {
    sections.push({
      id: "stages",
      heading: "Where the cases are",
      paragraphs: [
        {
          id: "stages-1",
          pieces: [
            "The pipeline is heaviest at ",
            fig(stages[0].short || stages[0].stage),
            " (",
            fig(plural(stages[0].count, "case")),
            ")",
            stages[1]
              ? `, then ${fig(stages[1].short || stages[1].stage)} with ${fig(plural(stages[1].count, "case"))}`
              : "",
            stages[2]
              ? ` and ${fig(stages[2].short || stages[2].stage)} with ${fig(plural(stages[2].count, "case"))}`
              : "",
            ". ",
            `${fig(plural(data.kpis.signed, "case"))} ${data.kpis.signed === 1 ? "has" : "have"} been signed and released this term.`,
          ],
        },
      ],
    });
  }

  if (sectionLeaders.length > 0) {
    sections.push({
      id: "sections",
      heading: "Which sections carry the caseload",
      paragraphs: [
        {
          id: "sections-1",
          pieces: [
            "Cases cluster in ",
            fig(joinList(sectionLeaders.map((row) => `${row.section} (${row.count})`))),
            ". ",
            recent > 0
              ? `Over the last four recorded weeks ${fig(plural(recent, "new referral"))} reached the ADM track.`
              : "No new ADM referral arrived in the last four recorded weeks.",
          ],
        },
      ],
    });
  }

  if (data.needsRevision > 0 || data.deviceSummary.issued > 0) {
    const device = data.deviceSummary;
    sections.push({
      id: "attention",
      heading: "Documents and devices",
      paragraphs: [
        {
          id: "attention-1",
          pieces: [
            data.needsRevision > 0
              ? `${fig(plural(data.needsRevision, "case"), "bad")} ${data.needsRevision === 1 ? "was" : "were"} returned for revision. `
              : "No case is currently returned for revision. ",
            device.issued > 0
              ? `${fig(plural(device.issued, "device"))} ${device.issued === 1 ? "has" : "have"} been issued to learners, with ${fig(plural(device.returned, "returned"))} back.`
              : "No device has been issued yet.",
          ],
        },
      ],
    });
  }

  if (latest.length > 0) {
    sections.push({
      id: "latest",
      heading: "Newest cases on the track",
      paragraphs: [
        {
          id: "latest-1",
          pieces: [
            "The most recent referrals are ",
            fig(joinList(latest.map((row) => `${row.student} (${row.grade || "—"})`))),
            ", now at ",
            fig(joinList(latest.map((row) => row.stage.replace(/_/g, " ")))),
            ".",
          ],
        },
      ],
    });
  }

  const takeaways: NarrativeParagraph[] = [];
  if (data.kpis.pendingSignature > 0) {
    takeaways.push({
      id: "takeaway-sign",
      pieces: [
        "Sign the ",
        fig(plural(data.kpis.pendingSignature, "certified case")),
        " so learners can move to enrollment monitoring.",
      ],
    });
  }
  if (data.needsRevision > 0) {
    takeaways.push({
      id: "takeaway-revision",
      pieces: [
        "Chase the ",
        fig(plural(data.needsRevision, "returned case")),
        " so the documents come back complete.",
      ],
    });
  }
  if (data.kpis.active > 0) {
    takeaways.push({
      id: "takeaway-active",
      pieces: [
        "Keep ",
        fig(plural(data.kpis.active, "active case")),
        " moving — every stage needs a saved note before the next hand-off.",
      ],
    });
  }
  if (takeaways.length === 0) {
    takeaways.push({
      id: "takeaway-clear",
      pieces: ["The ADM pipeline is clear. New referrals will appear here once filed."],
    });
  }

  return build(
    {
      title: "The ADM track this term",
      deck: "A plain-language reading of the school-wide ADM pipeline, its stages and the cases waiting on the principal desk.",
      byline: "Prepared for the principal desk",
      meta: [],
      lede,
      sections,
      takeaways,
    },
    now,
  );
}

/* --------------------------------------------------------------- attendance */
export function buildPrincipalAttendanceArticle(
  input: PrincipalAttendanceInput,
  now = new Date(),
): NarrativeArticle {
  const { sections: rows, trend, schoolDays, totalEnrolled, atRiskStudents } = input;
  const enrolled = rows.reduce((sum, row) => sum + row.enrolled, 0) || totalEnrolled;
  const average =
    enrolled > 0
      ? rows.reduce((sum, row) => sum + row.rate * row.enrolled, 0) / enrolled
      : rows.length > 0
        ? rows.reduce((sum, row) => sum + row.rate, 0) / rows.length
        : 0;
  const below = rows.filter((row) => row.rate < 80).sort((a, b) => a.rate - b.rate);
  const best = [...rows].sort((a, b) => b.rate - a.rate).slice(0, 2);

  const rates = trend.map((point) => point.rate);
  const half = Math.floor(rates.length / 2);
  const firstHalf = half > 0 ? rates.slice(0, half).reduce((a, b) => a + b, 0) / half : null;
  const secondHalf =
    rates.length - half > 0
      ? rates.slice(half).reduce((a, b) => a + b, 0) / (rates.length - half)
      : null;
  const delta =
    firstHalf !== null && secondHalf !== null ? secondHalf - firstHalf : null;
  const direction =
    delta === null ? "steady" : delta > 2 ? "improving" : delta < -2 ? "slipping" : "steady";

  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "Across ",
      fig(plural(rows.length, "adviser-shared section")),
      " the school is holding ",
      fig(`${average.toFixed(1)}%`, rateTone(average)),
      " attendance, with ",
      fig(plural(below.length, "section"), below.length > 0 ? "bad" : "good"),
      " under the 80% target. ",
      atRiskStudents > 0
        ? `${fig(plural(atRiskStudents, "learner"), "bad")} ${atRiskStudents === 1 ? "is" : "are"} individually below 80%.`
        : "No learner is individually below 80% right now.",
    ],
  };

  const narrative: NarrativeSection[] = [
    {
      id: "overview",
      heading: "The school rate",
      paragraphs: [
        {
          id: "overview-1",
          pieces: [
            "The rate is headcount-weighted across ",
            fig(plural(enrolled, "enrolled learner")),
            ", measured over ",
            fig(plural(schoolDays, "school day")),
            " elapsed this term. ",
            delta === null
              ? "There is not enough recorded history yet to judge the direction."
              : `Comparing the two halves of the term, attendance is ${fig(direction)}, moving ${fig(
                  `${Math.abs(delta).toFixed(1)} points`,
                  direction === "improving" ? "good" : direction === "slipping" ? "bad" : "warn",
                )} ${direction === "improving" ? "up" : direction === "slipping" ? "down" : "sideways"}.`,
          ],
        },
      ],
    },
  ];

  if (below.length > 0) {
    narrative.push({
      id: "below",
      heading: "Sections below target",
      paragraphs: [
        {
          id: "below-1",
          pieces: [
            "The lowest rates belong to ",
            fig(
              joinList(below.slice(0, 4).map((row) => `${row.section} (${row.rate}%)`)),
              "bad",
            ),
            ". ",
            below.length > 4
              ? `${fig(plural(below.length - 4, "more section"))} also ${below.length - 4 === 1 ? "sits" : "sit"} under 80%.`
              : "That is the full list under the target.",
          ],
        },
      ],
    });
  }

  if (best.length > 0) {
    narrative.push({
      id: "best",
      heading: "What is working",
      paragraphs: [
        {
          id: "best-1",
          pieces: [
            "The strongest attendance sits in ",
            fig(joinList(best.map((row) => `${row.section} (${row.rate}%)`)), "good"),
            ".",
          ],
        },
      ],
    });
  }

  const takeaways: NarrativeParagraph[] = [];
  if (below.length > 0) {
    takeaways.push({
      id: "takeaway-below",
      pieces: [
        "Ask the ",
        fig(plural(below.length, "section")),
        " under 80% for a classroom-level recovery plan before the term closes.",
      ],
    });
  }
  if (atRiskStudents > 0) {
    takeaways.push({
      id: "takeaway-learners",
      pieces: [
        "Follow up the ",
        fig(plural(atRiskStudents, "learner")),
        " below 80% attendance with their adviser and guidance desk.",
      ],
    });
  }
  if (direction === "slipping") {
    takeaways.push({
      id: "takeaway-direction",
      pieces: ["Attendance is slipping in the second half of the term — watch the daily trend, not just the average."],
    });
  }
  if (takeaways.length === 0) {
    takeaways.push({
      id: "takeaway-clear",
      pieces: ["No section is under target. Keep the daily checks running so the rate holds."],
    });
  }

  return build(
    {
      title: "Attendance health this term",
      deck: "A plain-language reading of section attendance, the sections below target and the term's direction.",
      byline: "Prepared for the principal desk",
      meta: [],
      lede,
      sections: narrative,
      takeaways,
    },
    now,
  );
}

/* ---------------------------------------------------------------- academics */
export function buildPrincipalAcademicsArticle(
  input: PrincipalAcademicsInput,
  now = new Date(),
): NarrativeArticle {
  const { summary, below, gradedTotal, ungraded, riskySections, sharedTotal, attention } = input;
  const sections = summary.sections;
  const belowShare = gradedTotal > 0 ? Math.round((below / gradedTotal) * 100) : null;
  const topAttention = attention.slice(0, 4);

  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "Of ",
      fig(plural(sharedTotal, "adviser-shared learner")),
      " in ",
      fig(plural(sections.length, "section")),
      ", ",
      fig(plural(gradedTotal, "learner")),
      " carry grades this term. ",
      below > 0
        ? `${fig(plural(below, "learner"), "bad")} ${below === 1 ? "is" : "are"} below 75${
            belowShare === null ? "" : ` (${fig(`${belowShare}%`, "warn")} of graded learners)`
          }.`
        : "No graded learner is below 75.",
    ],
  };

  const narrative: NarrativeSection[] = [
    {
      id: "status",
      heading: "Grades at a glance",
      paragraphs: [
        {
          id: "status-1",
          pieces: [
            `${fig(plural(riskySections, "section"), riskySections > 0 ? "warn" : "good")} ${riskySections === 1 ? "has" : "have"} at least one learner below 75. `,
            ungraded > 0
              ? `${fig(plural(ungraded, "learner"), "warn")} ${ungraded === 1 ? "has" : "have"} no grade record yet, so their averages are still missing from the picture.`
              : "Every shared learner has at least one graded subject.",
          ],
        },
      ],
    },
  ];

  if (topAttention.length > 0) {
    narrative.push({
      id: "attention",
      heading: "Where the averages dip",
      paragraphs: [
        {
          id: "attention-1",
          pieces: [
            "The weakest section-subject averages are ",
            fig(
              joinList(
                topAttention.map(
                  (item) => `${item.section} in ${item.subject} (${item.avg})`,
                ),
              ),
              "bad",
            ),
            ". ",
            "Each of these has graded learners under 75, so they are the first places to review.",
          ],
        },
      ],
    });
  }

  const takeaways: NarrativeParagraph[] = [];
  if (below > 0) {
    takeaways.push({
      id: "takeaway-below",
      pieces: [
        "Work with the teachers of the weakest subjects to lift the ",
        fig(plural(below, "learner")),
        " below 75 before finals lock.",
      ],
    });
  }
  if (ungraded > 0) {
    takeaways.push({
      id: "takeaway-ungraded",
      pieces: [
        "Chase the ",
        fig(plural(ungraded, "learner")),
        " with no grade record so the term picture is complete.",
      ],
    });
  }
  if (topAttention.length > 0) {
    takeaways.push({
      id: "takeaway-subjects",
      pieces: [
        "Start the subject review with ",
        fig(topAttention[0].subject),
        " in ",
        fig(topAttention[0].section),
        " (average ",
        fig(topAttention[0].avg, "bad"),
        ").",
      ],
    });
  }
  if (takeaways.length === 0) {
    takeaways.push({
      id: "takeaway-clear",
      pieces: ["No section is slipping. Keep monitoring the subject trends through the term."],
    });
  }

  return build(
    {
      title: "Academic health this term",
      deck: "A plain-language reading of section averages, learners below 75 and the subjects that need attention.",
      byline: "Prepared for the principal desk",
      meta: summary.termLabel ? [summary.termLabel] : [],
      lede,
      sections: narrative,
      takeaways,
    },
    now,
  );
}
