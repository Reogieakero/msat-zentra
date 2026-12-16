import type {
  GuidanceAdmInsightsData,
  GuidanceAdmReferralsData,
} from "@/services/guidance/adm.reports";
import type { GuidanceInterventionsData } from "@/services/guidance/interventions.types";
import type { GuidanceOverviewData } from "@/services/guidance/overview.types";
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

export interface GuidanceArticleInput {
  report?: GuidanceAdmReferralsData | null;
  insights?: GuidanceAdmInsightsData | null;
  overview?: GuidanceOverviewData | null;
  board?: GuidanceInterventionsData | null;
  /** Injectable clock so renders are deterministic. */
  now?: Date;
}

function formatDays(value: number | null | undefined, digits = 1): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return `${value.toFixed(digits)} ${Math.round(value) === 1 ? "day" : "days"}`;
}

function waitingTone(days: number | null | undefined): NarrativeTone | undefined {
  if (days === null || days === undefined) return undefined;
  if (days > 7) return "bad";
  if (days > 3) return "warn";
  return "good";
}

/** Guidance-specific narrative: the referral desk (reports) read together with
 *  the caseload board (overview) for the selected term. */
export function buildGuidanceArticle({
  report,
  insights,
  overview,
  board,
  now = new Date(),
}: GuidanceArticleInput): NarrativeArticle {
  const kpis = overview?.kpis ?? null;
  const summary = board?.summary ?? null;

  const total = insights?.total ?? report?.total ?? 0;
  const pending =
    report?.actions.find((a) => a.action === "needs_review")?.count ?? 0;
  const admitted =
    report?.actions.find((a) => a.action === "endorsed")?.count ?? 0;
  const booked =
    (report?.actions.find((a) => a.action === "booked")?.count ?? 0) +
    (report?.actions.find((a) => a.action === "done_session")?.count ?? 0);
  const done = report?.actions.find((a) => a.action === "done")?.count ?? 0;

  const termLabel = overview?.termLabel ?? null;
  const title = termLabel
    ? `Guidance caseload at a glance — ${termLabel}`
    : "Guidance caseload at a glance";

  const deck =
    total === 0
      ? "No referrals have reached the guidance desk this term yet, so this reading focuses on the risk board."
      : "A plain-language reading of the referrals on your desk and the risk signals on your overview board for this term.";

  const meta: string[] = [];
  if (termLabel) meta.push(termLabel);
  const highRisk = overview?.riskByLevel.high ?? kpis?.highRisk ?? 0;
  if (highRisk > 0) meta.push(`${plural(highRisk, "high-risk student")}`);
  if (kpis) meta.push(`${plural(kpis.openInterventions, "open intervention")}`);

  const lede: NarrativeParagraph = {
    id: "lede",
    pieces: [
      "This term the guidance desk is carrying ",
      fig(plural(total, "referral")),
      total === 0 ? "." : ", ",
      ...(total === 0
        ? []
        : [
            pending === 0
              ? "with every case already decided. "
              : `of which ${fig(plural(pending, "case"))} still ${pending === 1 ? "needs" : "need"} a decision. `,
          ]),
      highRisk > 0
        ? `The risk board shows ${fig(plural(highRisk, "high-risk student"))} who should stay at the front of the queue.`
        : "No learner is sitting at High risk on the board right now.",
    ],
  };

  const sections: NarrativeSection[] = [];

  /* ----------------------------------------------------- referral pipeline */
  const pipelinePieces: NarrativePiece[] = [];
  if (report && report.actions.length > 0) {
    const actionText = report.actions
      .slice(0, 4)
      .map((a) => `${a.label} ${a.count}`)
      .join(", ");
    pipelinePieces.push(
      "The pipeline currently reads ",
      fig(actionText),
      ". ",
    );
    if (done > 0) {
      pipelinePieces.push(
        fig(plural(done, "case")),
        done === 1 ? " is fully closed" : " are fully closed",
        ", while ",
        fig(plural(booked, "case")),
        booked === 1 ? " has" : " have",
        " a session booked or completed. ",
      );
    } else if (booked > 0) {
      pipelinePieces.push(
        fig(plural(booked, "case")),
        booked === 1 ? " has" : " have",
        " a session booked or completed. ",
      );
    }
    if (admitted > 0) {
      pipelinePieces.push(
        fig(plural(admitted, "ADM case")),
        admitted === 1 ? " has" : " have",
        " already been endorsed to the ADM track. ",
      );
    }
  } else {
    pipelinePieces.push("No referral has been filed to the guidance desk for this term yet.");
  }
  sections.push({
    id: "pipeline",
    heading: "The referral pipeline",
    paragraphs: [{ id: "pipeline-1", pieces: pipelinePieces }],
  });

  /* --------------------------------------------------- waiting + response */
  const waitingParagraphs: NarrativeParagraph[] = [];
  const waitingPieces: NarrativePiece[] = [];
  const response = insights?.response ?? null;
  if (response && response.avgDays !== null) {
    waitingPieces.push(
      "Cases are reaching a first decision in ",
      fig(formatDays(response.avgDays) ?? "—"),
      " on average, with the slowest at ",
      fig(formatDays(response.longestDays) ?? "—", "warn"),
      ". ",
      "That average is measured across ",
      fig(plural(response.measured, "handled case")),
      ".",
    );
  } else {
    waitingPieces.push("There is not enough handled caseload yet to measure a response time.");
  }
  if (waitingPieces.length > 0) {
    waitingParagraphs.push({ id: "waiting-1", pieces: waitingPieces });
  }

  const bottlenecks = insights?.bottlenecks ?? [];
  if (bottlenecks.length > 0) {
    const top = bottlenecks[0];
    const pieces: NarrativePiece[] = [
      "The longest-pending cases are ",
      fig(top.student || "an unnamed learner"),
      " at ",
      fig(plural(top.waitingDays, "day"), waitingTone(top.waitingDays)),
      top.section ? ` in ${top.section}` : "",
      top.kind ? ` (${top.kind})` : "",
    ];
    if (bottlenecks.length > 1) {
      pieces.push(
        ", followed by ",
        fig(
          joinList(
            bottlenecks.slice(1, 3).map((b) => `${b.student} (${b.waitingDays}d)`),
          ),
        ),
      );
    }
    pieces.push(".");
    waitingParagraphs.push({ id: "waiting-2", pieces });
  }
  if (waitingParagraphs.length > 0) {
    sections.push({
      id: "waiting",
      heading: "Waiting time and bottlenecks",
      paragraphs: waitingParagraphs,
    });
  }

  /* ------------------------------------------------------ risk + detection */
  const riskPieces: NarrativePiece[] = [];
  const riskLevels = overview?.riskByLevel ?? null;
  const factors = overview?.factorTotals ?? null;
  if (riskLevels) {
    riskPieces.push(
      "Across the school the risk board lists ",
      fig(plural(riskLevels.high, "student"), riskLevels.high > 0 ? "bad" : "good"),
      " at High, ",
      fig(plural(riskLevels.moderate, "student"), "warn"),
      " at Moderate and ",
      fig(plural(riskLevels.low, "student"), "good"),
      " at Low. ",
    );
  } else if (kpis) {
    riskPieces.push(
      "The overview counts ",
      fig(plural(kpis.highRisk, "high-risk student"), kpis.highRisk > 0 ? "bad" : "good"),
      ". ",
    );
  }
  if (factors) {
    const ordered = [
      { label: "attendance", count: factors.attendance },
      { label: "grades", count: factors.grades },
      { label: "behavior", count: factors.behavior },
    ].sort((a, b) => b.count - a.count);
    if (ordered[0].count > 0) {
      riskPieces.push(
        "The most common trigger is ",
        fig(ordered[0].label),
        " (",
        fig(plural(ordered[0].count, "student")),
        "), followed by ",
        fig(ordered[1].label),
        " and ",
        fig(ordered[2].label),
        ". ",
      );
    }
  }
  if (summary) {
    riskPieces.push(
      "On the detection board, ",
      fig(plural(summary.waitingReview, "case")),
      summary.waitingReview === 1 ? " is" : " are",
      " waiting for review and ",
      fig(plural(summary.ongoing, "case")),
      summary.ongoing === 1 ? " is" : " are",
      " in follow-up, with ",
      fig(plural(summary.resolved, "case")),
      " resolved so far.",
    );
  }
  const gradeAttention = overview?.gradeAttention ?? [];
  const topGrade = gradeAttention
    .slice()
    .sort((a, b) => b.atRisk - a.atRisk)
    .find((row) => row.atRisk > 0);
  if (topGrade) {
    const gradePieces: NarrativePiece[] = [
      "Grade ",
      fig(topGrade.grade),
      " carries the heaviest load with ",
      fig(plural(topGrade.atRisk, "at-risk student")),
      topGrade.topSection
        ? `, led by ${topGrade.topSection} (${topGrade.topCount}).`
        : ".",
    ];
    riskPieces.push(" ", ...gradePieces);
  }
  if (riskPieces.length > 0) {
    sections.push({
      id: "risk",
      heading: "Risk signals and detections",
      paragraphs: [{ id: "risk-1", pieces: riskPieces }],
    });
  }

  /* ------------------------------------------------------- referral mix */
  const mixPieces: NarrativePiece[] = [];
  const categories = insights?.categories ?? [];
  if (categories.length > 0) {
    mixPieces.push(
      "Reason categories are led by ",
      fig(categories[0].label),
      " (",
      fig(plural(categories[0].count, "case")),
      `, ${categories[0].share}% of the desk). `,
    );
    if (categories.length > 1) {
      mixPieces.push(
        "Next come ",
        fig(joinList(categories.slice(1, 3).map((c) => c.label))),
        ". ",
      );
    }
  }
  const byType = overview?.referralsByType ?? [];
  if (byType.length > 0) {
    const admission = byType.find((row) => row.type === "ADM");
    const counseling = byType.find((row) => row.type !== "ADM");
    if (admission || counseling) {
      mixPieces.push("By track, the desk is holding ");
      if (admission) {
        mixPieces.push(fig(plural(admission.count, "ADM case")));
      }
      if (admission && counseling) mixPieces.push(" and ");
      if (counseling) {
        mixPieces.push(fig(plural(counseling.count, "counseling case")));
      }
      mixPieces.push(". ");
    }
  }
  const trend = report?.trend ?? [];
  const recent = trend.slice(-4);
  const recentTotal = recent.reduce((sum, week) => sum + week.count, 0);
  if (recent.length > 0) {
    mixPieces.push(
      "In the last four recorded weeks ",
      fig(plural(recentTotal, "referral")),
      " arrived on the desk in those weeks.",
    );
  }
  if (mixPieces.length > 0) {
    sections.push({
      id: "mix",
      heading: "What the referrals are about",
      paragraphs: [{ id: "mix-1", pieces: mixPieces }],
    });
  }

  /* ------------------------------------------------------------ takeaways */
  const recommendations = (insights?.recommendations ?? []).slice(0, 4);
  const takeaways: NarrativeParagraph[] = recommendations.map((rec, index) => ({
    id: `takeaway-${index}`,
    pieces: [rec.title, " ", rec.detail],
  }));
  if (takeaways.length === 0) {
    if (pending > 0) {
      takeaways.push({
        id: "takeaway-pending",
        pieces: [
          "Work through ",
          fig(plural(pending, "pending case")),
          " first so the desk does not build a backlog.",
        ],
      });
    }
    if (highRisk > 0) {
      takeaways.push({
        id: "takeaway-risk",
        pieces: [
          "Keep the ",
          fig(plural(highRisk, "high-risk student")),
          " paired with an active intervention and a booked session.",
        ],
      });
    }
    if (takeaways.length === 0) {
      takeaways.push({
        id: "takeaway-clear",
        pieces: ["The desk is clear for this term. Keep watching the risk board for new detections."],
      });
    }
  }

  return {
    title,
    deck,
    byline: overview?.counselorName
      ? `Prepared for ${overview.counselorName}`
      : "Prepared for the guidance desk",
    meta,
    lede,
    sections,
    takeaways,
    generatedAt: now.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  };
}

export type { NarrativeArticle };
