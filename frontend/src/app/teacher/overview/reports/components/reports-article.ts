import type {
  TeacherReportClassRow,
  TeacherReportsPayload,
} from "@/services/teacher/reports.types";
import type {
  TeacherOverviewCritical,
  TeacherOverviewInsights,
} from "@/services/teacher/overview.types";
import {
  fig,
  plural,
  type NarrativeArticle,
  type NarrativeParagraph,
  type NarrativePiece,
  type NarrativeSection,
  type NarrativeTone,
} from "@/components/report-interpretation/narrative";
import {
  REFERRAL_STATUS_LABELS,
  formatDate,
  formatGrade,
  formatPercent,
  formatRange,
} from "./reports-format";

export type {
  NarrativeArticle,
  NarrativeParagraph,
  NarrativePiece,
  NarrativeSection,
  NarrativeTone,
  NarrativeValue,
} from "@/components/report-interpretation/narrative";

type ScoredClass = TeacherReportClassRow & { transmutedAverage: number };

export interface BuildArticleInput {
  report: TeacherReportsPayload;
  overview?: TeacherOverviewCritical | null;
  insights?: TeacherOverviewInsights | null;
  /** Injectable clock so tests/renders are deterministic. */
  now?: Date;
}

function gradeTone(value: number | null | undefined): NarrativeTone | undefined {
  if (value == null) return undefined;
  if (value < 75) return "bad";
  if (value < 80) return "warn";
  if (value >= 90) return "good";
  return undefined;
}

function rateTone(value: number | null | undefined): NarrativeTone | undefined {
  if (value == null) return undefined;
  if (value < 0.8) return "bad";
  if (value < 0.9) return "warn";
  return "good";
}

function gradeNumber(level: string): number {
  return Number(level.replace("G", "")) || 0;
}

/**
 * Builds a friendly, article-shaped interpretation of the teacher reports desk
 * plus the overview desk's figures. Pure and side-effect free: the UI stores
 * the returned snapshot so live refetches cannot rewrite an article mid-read.
 */
export function buildTeacherReportArticle({
  report,
  overview,
  insights,
  now = new Date(),
}: BuildArticleInput): NarrativeArticle {
  const { summary, teacher, classes, term } = report;
  const isAdviser = overview?.isAdviser ?? teacher.isAdviser;
  const advisorySection = overview?.advisorySection ?? teacher.advisorySection;

  const sectionCount = new Set(classes.map((row) => row.sectionId)).size;
  const subjectCount = new Set(classes.map((row) => row.subjectId)).size;
  const gradeLevels = [...new Set(classes.map((row) => row.gradeLevel))]
    .sort((a, b) => gradeNumber(a) - gradeNumber(b))
    .join(", ");

  const termLabel = term ? `Term ${term.termNumber}` : "This term";
  const schoolYear = term?.schoolYearName ?? null;

  const scored: ScoredClass[] = classes.filter(
    (row): row is ScoredClass => row.transmutedAverage != null,
  );
  const ranked = [...scored].sort((a, b) => b.transmutedAverage - a.transmutedAverage);
  const best = ranked[0] ?? null;
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const belowTarget = scored.filter((row) => row.transmutedAverage < 75).length;
  const belowAttendance = classes.filter(
    (row) => row.attendanceRate != null && row.attendanceRate < 0.8,
  ).length;
  const finalsRecorded = classes.filter((row) => row.lockStatus != null).length;
  const finalsLocked = classes.filter(
    (row) => row.lockStatus === "locked" || row.lockStatus === "adviser_approved",
  ).length;
  const pendingAssessments = Math.max(
    0,
    summary.assessments - summary.gradedAssessments,
  );
  const attendanceAbsent = Math.max(
    0,
    summary.attendanceTotal - summary.attendancePresent,
  );

  const distributionTotal = report.distribution.reduce(
    (total, band) => total + band.count,
    0,
  );
  const belowBand =
    report.distribution.find((band) => band.band === "below-75")?.count ?? 0;
  const largestBand = report.distribution.reduce<(typeof report.distribution)[number] | null>(
    (lead, band) => (lead == null || band.count > lead.count ? band : lead),
    null,
  );

  const highRisk = summary.highRisk;
  const flagged = overview?.atRiskStudents ?? summary.atRisk;

  const factors = overview
    ? overview.isAdviser
      ? overview.atRiskFactors
      : {
          academic: overview.classAtRiskFactors.academic,
          attendance: overview.classAtRiskFactors.attendance,
          behavioral: 0,
        }
    : null;
  const factorRows = [
    { label: "academic", count: factors?.academic ?? 0 },
    { label: "attendance", count: factors?.attendance ?? 0 },
    ...(isAdviser ? [{ label: "anecdotal", count: factors?.behavioral ?? 0 }] : []),
  ].sort((a, b) => b.count - a.count);
  const dominantFactor = factorRows[0]?.count ? factorRows[0] : null;

  const riskMix = insights?.riskMix ?? null;
  const insightsDays = insights?.series.length ?? 0;
  const insightsAttendance = insights?.totals.attendanceRate ?? null;

  const termMeta: string[] = [];
  if (term) termMeta.push(`${termLabel}${schoolYear ? ` · ${schoolYear}` : ""}`);
  if (term?.startDate || term?.endDate) {
    termMeta.push(formatRange(term.startDate, term.endDate));
  }

  /* ---------------------------------------------------------------- lede */
  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "Across ",
      fig(plural(summary.classes, "class", "classes")),
      " and ",
      fig(plural(sectionCount, "section")),
      ", you are teaching ",
      fig(plural(summary.learners, "unique learner")),
      ". The term's transmuted class average is ",
      fig(formatGrade(summary.transmutedAverage, 1), gradeTone(summary.transmutedAverage)),
      ", with ",
      fig(formatPercent(summary.passRate)),
      " of recorded finals passing and ",
      fig(formatPercent(summary.attendanceRate), rateTone(summary.attendanceRate)),
      " attendance.",
    ],
  };

  const sections: NarrativeSection[] = [];

  /* --------------------------------------------------------- teaching load */
  const loadPieces: NarrativePiece[] = [
    "You handle ",
    fig(plural(subjectCount, "subject")),
    " across ",
    fig(plural(sectionCount, "section")),
    gradeLevels ? ` (${gradeLevels})` : "",
    ", covering ",
    fig(plural(summary.learners, "learner")),
    ". ",
    isAdviser && advisorySection
      ? `As an adviser, you also shepherd ${advisorySection.name}${
          overview?.advisoryTotal
            ? ` and its ${plural(overview.advisoryTotal, "advisee")}`
            : ""
        }.`
      : "You are working as a subject teacher this term, without an advisory section.",
  ];
  sections.push({
    id: "load",
    heading: "Your teaching load",
    paragraphs: [{ id: "load-1", pieces: loadPieces }],
  });

  /* ------------------------------------------------------------- academics */
  const academicParagraphs: NarrativeParagraph[] = [];

  if (scored.length === 0) {
    academicParagraphs.push({
      id: "academics-empty",
      pieces: [
        "No class has a finalized average yet. The performance picture fills in as assessments are scored and finals are locked.",
      ],
    });
  } else {
    academicParagraphs.push({
      id: "academics-1",
      pieces: [
        "You have a recorded average for ",
        fig(`${scored.length} of ${summary.classes} classes`),
        ". ",
        fig(plural(summary.passing, "final grade")),
        summary.passing === 1 ? " is passing and " : " are passing and ",
        fig(plural(summary.failing, "final grade"), summary.failing > 0 ? "bad" : "good"),
        summary.failing === 1 ? " falls" : " fall",
        " below the passing line, a pass rate of ",
        fig(formatPercent(summary.passRate), summary.passRate != null && summary.passRate < 0.75 ? "warn" : undefined),
        ".",
      ],
    });

    if (distributionTotal > 0) {
      const bandPieces: NarrativePiece[] = [
        fig(plural(distributionTotal - belowBand, "final grade")),
        distributionTotal - belowBand === 1 ? " sits at or above 75; " : " sit at or above 75; ",
        fig(plural(belowBand, "final grade"), belowBand > 0 ? "bad" : "good"),
        belowBand === 1 ? " is" : " are",
        " below it",
      ];
      if (largestBand && largestBand.count > 0) {
        bandPieces.push(
          `. The largest band is ${largestBand.label}, holding `,
          fig(plural(largestBand.count, "grade")),
        );
      }
      bandPieces.push(".");
      academicParagraphs.push({ id: "academics-2", pieces: bandPieces });
    }

    if (best) {
      if (!worst) {
        academicParagraphs.push({
          id: "academics-3",
          pieces: [
            `Your only scored class, ${best.subject} (${best.section}), averages `,
            fig(formatGrade(best.transmutedAverage, 1), gradeTone(best.transmutedAverage)),
            ".",
          ],
        });
      } else {
        academicParagraphs.push({
          id: "academics-3",
          pieces: [
            `${best.subject} (${best.section}) leads with an average of `,
            fig(formatGrade(best.transmutedAverage, 1), gradeTone(best.transmutedAverage)),
            ", while ",
            `${worst.subject} (${worst.section}) trails at `,
            fig(formatGrade(worst.transmutedAverage, 1), gradeTone(worst.transmutedAverage)),
            ". ",
            belowTarget > 0
              ? `${plural(belowTarget, "scored class", "scored classes")} ${
                  belowTarget === 1 ? "sits" : "sit"
                } below the 75 target.`
              : "Every scored class is at or above the 75 target.",
          ],
        });
      }
    }
  }

  sections.push({
    id: "academics",
    heading: "How your learners are doing",
    paragraphs: academicParagraphs,
  });

  /* ------------------------------------------------------------- attendance */
  const attendanceParagraphs: NarrativeParagraph[] = [];
  if (summary.attendanceTotal === 0) {
    attendanceParagraphs.push({
      id: "attendance-empty",
      pieces: [
        "No attendance marks have been recorded for this term yet, so there is no attendance rate to read.",
      ],
    });
  } else {
    const attendancePieces: NarrativePiece[] = [
      "Term attendance is ",
      fig(formatPercent(summary.attendanceRate), rateTone(summary.attendanceRate)),
      ", built from ",
      fig(plural(summary.attendancePresent, "present mark")),
      " out of ",
      fig(plural(summary.attendanceTotal, "recorded mark")),
      ". ",
    ];
    if (belowAttendance > 0) {
      attendancePieces.push(
        fig(belowAttendance, "warn"),
        ` of your ${classes.length} classes sit under the 80% comfort line.`,
      );
    } else {
      attendancePieces.push("Every class is at or above the 80% comfort line.");
    }
    attendanceParagraphs.push({ id: "attendance-1", pieces: attendancePieces });

    if (insightsDays > 0 && insightsAttendance != null) {
      attendanceParagraphs.push({
        id: "attendance-2",
        pieces: [
          "Over the last ",
          fig(plural(insightsDays, "school day")),
          " shown on your overview board, the daily present rate averaged ",
          fig(`${insightsAttendance.toFixed(1)}%`, rateTone(insightsAttendance / 100)),
          ".",
        ],
      });
    }
  }
  sections.push({
    id: "attendance",
    heading: "Attendance",
    paragraphs: attendanceParagraphs,
  });

  /* ------------------------------------------------------------------ risk */
  const riskPieces: NarrativePiece[] = [
    fig(plural(highRisk, "learner"), highRisk > 0 ? "bad" : "good"),
    highRisk === 1 ? " is" : " are",
    " currently high risk",
  ];
  if (overview) {
    riskPieces.push(
      " and ",
      fig(plural(flagged, "learner"), flagged > 0 ? "warn" : "good"),
      flagged === 1 ? " has" : " have",
      " at least one active flag",
    );
  }
  riskPieces.push(". ");
  riskPieces.push(
    dominantFactor
      ? `The most common trigger is ${dominantFactor.label}, appearing on `
      : "No risk factor is active right now. ",
  );
  if (dominantFactor) {
    riskPieces.push(
      fig(plural(dominantFactor.count, "learner")),
      ". ",
    );
  }
  if (riskMix) {
    riskPieces.push(
      "Of the ",
      fig(plural(insights?.learnerCount ?? riskMix.high + riskMix.moderate + riskMix.low + riskMix.unassessed, "learner")),
      " tracked on your overview, ",
      fig(riskMix.high, riskMix.high > 0 ? "bad" : "good"),
      " are high, ",
      fig(riskMix.moderate, riskMix.moderate > 0 ? "warn" : "good"),
      " moderate",
    );
    if (riskMix.unassessed > 0) {
      riskPieces.push(" and ", fig(riskMix.unassessed), " not yet assessed");
    }
    riskPieces.push(". ");
  }
  if (isAdviser && (summary.highRiskAdvisees > 0 || summary.highRiskSubjectStudents > 0)) {
    riskPieces.push(
      "Of the high-risk group, ",
      fig(plural(summary.highRiskAdvisees, "advisee")),
      " sit in your advisory section",
    );
    if (summary.highRiskSubjectStudents > 0) {
      riskPieces.push(
        " and ",
        fig(plural(summary.highRiskSubjectStudents, "learner")),
        " in your subject classes",
      );
    }
    riskPieces.push(".");
  }

  sections.push({
    id: "risk",
    heading: "Risk and learner support",
    paragraphs: [{ id: "risk-1", pieces: riskPieces }],
  });

  /* ---------------------------------------------- assessments and records */
  const assessmentPieces: NarrativePiece[] = [
    "You have fully scored ",
    fig(`${summary.gradedAssessments} of ${summary.assessments}`),
    " assessments",
    pendingAssessments > 0
      ? `, leaving ${plural(pendingAssessments, "assessment")} still open`
      : " — every assessment is scored",
    ". ",
  ];
  if (finalsRecorded > 0) {
    assessmentPieces.push(
      fig(`${finalsLocked} of ${finalsRecorded}`, finalsLocked === finalsRecorded ? "good" : "warn"),
      " classes with recorded finals have their grades locked",
      finalsLocked === finalsRecorded ? "." : `; ${finalsRecorded - finalsLocked} still need locking.`,
    );
  } else {
    assessmentPieces.push("No final grades have been locked yet this term.");
  }

  const recordsPieces: NarrativePiece[] = [
    "You filed ",
    fig(plural(report.activity.anecdotal, "anecdotal record")),
    " and ",
    fig(plural(report.activity.referrals.total, "referral")),
    " this term",
  ];
  if (report.activity.referrals.byStatus.length > 0) {
    recordsPieces.push(" (");
    report.activity.referrals.byStatus.forEach((item, index) => {
      if (index > 0) recordsPieces.push(", ");
      recordsPieces.push(
        `${REFERRAL_STATUS_LABELS[item.status] ?? item.status} `,
        fig(item.count),
      );
    });
    recordsPieces.push(")");
  }
  recordsPieces.push(".");

  sections.push({
    id: "records",
    heading: "Assessments and records",
    paragraphs: [
      { id: "records-1", pieces: assessmentPieces },
      { id: "records-2", pieces: recordsPieces },
    ],
  });

  /* ------------------------------------------------------------ takeaways */
  const takeaways: NarrativeParagraph[] = [];

  if (pendingAssessments > 0) {
    takeaways.push({
      id: "takeaway-assessments",
      pieces: [
        "Close the scoring gap: ",
        fig(plural(pendingAssessments, "assessment")),
        pendingAssessments === 1 ? " is still open." : " are still open.",
        " Unscored work holds back the class averages.",
      ],
    });
  }

  if (belowTarget > 0) {
    takeaways.push({
      id: "takeaway-grades",
      pieces: [
        "Bring ",
        fig(plural(belowTarget, "scored class", "scored classes"), "bad"),
        " back above the 75 line",
        worst
          ? `, starting with ${worst.subject} (${worst.section}) at `
          : ", starting with your lowest average at ",
        fig(
          formatGrade(worst?.transmutedAverage ?? best?.transmutedAverage ?? null, 1),
          "bad",
        ),
        ".",
      ],
    });
  }

  if (summary.attendanceRate != null && summary.attendanceRate < 0.85) {
    takeaways.push({
      id: "takeaway-attendance",
      pieces: [
        "Attendance is ",
        fig(formatPercent(summary.attendanceRate), rateTone(summary.attendanceRate)),
        ". Follow up with the learners behind the ",
        fig(plural(attendanceAbsent, "absent mark"), "warn"),
        " before the term closes.",
      ],
    });
  }

  if (highRisk > 0) {
    takeaways.push({
      id: "takeaway-risk",
      pieces: [
        "Keep ",
        fig(plural(highRisk, "high-risk learner"), "bad"),
        " on your radar and coordinate with guidance when a case needs a support plan.",
      ],
    });
  } else if (
    scored.length > 0 &&
    belowTarget === 0 &&
    (summary.attendanceRate == null || summary.attendanceRate >= 0.8)
  ) {
    takeaways.push({
      id: "takeaway-positive",
      pieces: [
        "No urgent academic or attendance fires: every scored class is at or above 75 and no learner is currently high risk. Protect the gains by keeping records current and finals locked.",
      ],
    });
  }

  if (finalsRecorded > 0 && finalsLocked < finalsRecorded) {
    takeaways.push({
      id: "takeaway-finals",
      pieces: [
        "Lock the remaining ",
        fig(plural(finalsRecorded - finalsLocked, "class", "classes"), "warn"),
        " so every recorded final becomes official.",
      ],
    });
  }

  if (report.activity.anecdotal === 0 && report.activity.referrals.total === 0) {
    takeaways.push({
      id: "takeaway-records",
      pieces: [
        "No anecdotal records or referrals were filed this term. Document support interactions as they happen so each learner's file stays complete.",
      ],
    });
  }

  if (takeaways.length === 0) {
    takeaways.push({
      id: "takeaway-steady",
      pieces: [
        scored.length === 0
          ? "Once assessments are scored, this article will start showing class averages. For now, keep scores flowing in and finals locked as terms close."
          : "Steady term: nothing is flashing red on this report. Keep the current rhythm through the remaining weeks.",
      ],
    });
  }

  return {
    title: `Your ${termLabel} report, in plain language`,
    deck: `A quick reading of your teaching load, learner performance, attendance and support caseload${
      schoolYear ? ` for ${schoolYear}` : ""
    } — drawn from this page and your overview board.`,
    byline: `Prepared for ${teacher.name}${
      advisorySection ? ` · Adviser of ${advisorySection.name}` : ""
    }`,
    meta: termMeta,
    lede,
    sections,
    takeaways: takeaways.slice(0, 5),
    generatedAt: `${formatDate(now.toISOString())} · ${now.toLocaleTimeString("en-PH", {
      hour: "numeric",
      minute: "2-digit",
    })}`,
  };
}
