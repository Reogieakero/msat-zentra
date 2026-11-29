"use client";

import * as React from "react";
import {
  BookOpen,
  Check,
  Clock,
  Layers,
  Lock,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { SearchField } from "@/components/ui/search-field";
import { StatDeck } from "@/components/ui/stat-deck";
import { AdvisoryCodeBadge } from "@/components/shared/advisory-code-badge";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import type { GradeLevel, Section } from "@/services/principal/assign.types";
import cardStyles from "./sections-kanban.module.css";
import styles from "@/components/schedule/section-overview.module.css";

export const GRADES: GradeLevel[] = [7, 8, 9, 10, 11, 12];

type StatusKey = "all" | "claimed" | "awaiting" | "unassigned";

const CLAIMED_AT_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatClaimedAt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : CLAIMED_AT_FORMAT.format(date);
}

function statusOf(section: Section): Exclude<StatusKey, "all"> {
  if (section.adviserId) return "claimed";
  if (section.adviserName) return "awaiting";
  return "unassigned";
}

/**
 * Read-only advisory overview for the principal: the same section cards the
 * admin schedule desk renders, minus every action (the administrator owns
 * sections and the timetable). Stat tiles double as status filters, grade tags
 * narrow the grid, and the search matches section, adviser or advisory code.
 */
export function SectionsKanban({ sections }: { sections: Section[] }) {
  const [grade, setGrade] = React.useState<GradeLevel | null>(null);
  const [status, setStatus] = React.useState<StatusKey>("all");
  const [query, setQuery] = React.useState("");
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((current) => (current === code ? null : current));
      }, 1600);
    } catch {
      // Clipboard blocked (insecure context / permissions): leave the icon as is.
    }
  };

  const ordered = React.useMemo(
    () =>
      [...sections].sort(
        (a, b) => a.gradeLevel - b.gradeLevel || a.name.localeCompare(b.name),
      ),
    [sections],
  );

  const counts = React.useMemo(() => {
    const claimed = ordered.filter((s) => statusOf(s) === "claimed").length;
    const awaiting = ordered.filter((s) => statusOf(s) === "awaiting").length;
    const unassigned = ordered.filter((s) => statusOf(s) === "unassigned").length;
    return { all: ordered.length, claimed, awaiting, unassigned };
  }, [ordered]);

  const needle = query.trim().toLowerCase();
  const visible = ordered.filter((section) => {
    if (grade != null && section.gradeLevel !== grade) return false;
    if (status !== "all" && statusOf(section) !== status) return false;
    if (!needle) return true;
    return (
      section.name.toLowerCase().includes(needle) ||
      (section.adviserName ?? "").toLowerCase().includes(needle) ||
      (section.adviserCode ?? "").toLowerCase().includes(needle)
    );
  });

  const tiles: Array<{
    key: StatusKey;
    label: string;
    unit: string;
    hint: string;
    value: number;
    icon: LucideIcon;
    tone?: "amber";
  }> = [
    {
      key: "all",
      label: "Sections",
      unit: "sections",
      hint: "Every grade level",
      value: counts.all,
      icon: Layers,
    },
    {
      key: "claimed",
      label: "Claimed",
      unit: "seated",
      hint: "Adviser on record",
      value: counts.claimed,
      icon: Check,
    },
    {
      key: "awaiting",
      label: "Awaiting claim",
      unit: "codes",
      hint: "Code not used yet",
      value: counts.awaiting,
      icon: Clock,
      tone: "amber",
    },
    {
      key: "unassigned",
      label: "Unassigned",
      unit: "sections",
      hint: "No adviser named",
      value: counts.unassigned,
      icon: UserRound,
    },
  ];

  return (
    <section className={cardStyles.board} aria-label="Advisory assignments">
      <StatDeck
        ariaLabel="Advisory assignments at a glance"
        items={tiles.map((tile) => ({
          key: tile.key,
          icon: tile.icon,
          label: tile.label,
          unit: tile.unit,
          value: tile.value,
          hint: tile.hint,
          tone: tile.tone,
          active: status === tile.key,
          onClick: () => setStatus(tile.key),
          indicator: "none",
          ariaLabel: `${tile.label}: ${tile.value} ${tile.unit} — filter the sections`,
        }))}
      />

      <div className={cardStyles.toolbar}>
        <FilterTabs
          label="Filter by grade level"
          variant="tags"
          options={[
            { value: "all", label: "All grades", tone: "neutral" },
            ...GRADES.map((g) => ({
              value: String(g),
              label: `Grade ${g}`,
              tone: "neutral" as const,
            })),
          ]}
          value={grade == null ? "all" : String(grade)}
          onChange={(next) =>
            setGrade(next === "all" ? null : (Number(next) as GradeLevel))
          }
        />
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Find a section, adviser, or code…"
          aria-label="Find a section"
        />
      </div>

      {visible.length === 0 ? (
        <PageEmptyCallout>
          {ordered.length === 0 ? (
            <>No sections yet for this school year.</>
          ) : (
            <>
              <strong>No sections match these filters.</strong> Try another grade,
              status, or search.
            </>
          )}
        </PageEmptyCallout>
      ) : (
        <div className={cardStyles.grid} aria-label="Sections">
          {visible.map((section, index) => {
            const sectionStatus = statusOf(section);
            const claimed = sectionStatus === "claimed";
            const adviserName = section.adviserName ?? "";
            const claimedAt = claimed ? formatClaimedAt(section.adviserClaimedAt) : null;
            const learnerCount = section.studentCount ?? 0;
            const recordCount = section.recordCount ?? 0;
            const subjectCount = section.assignments?.length ?? 0;

            return (
              <article
                key={section.id}
                className={`${styles.card} ${claimed ? styles.cardPublished : ""}`}
                aria-label={`${section.name} advisory assignment`}
                style={{ animationDelay: `${Math.min(index, 11) * 35}ms` }}
              >
                <header className={cardStyles.cardHead}>
                  <StudentMascot
                    name={adviserName || section.name}
                    seed={section.adviserId || section.id}
                    size={36}
                  />
                  <div className={cardStyles.cardId}>
                    <span className={cardStyles.sectionName} title={section.name}>
                      {section.name}
                    </span>
                    <span className={cardStyles.teacher} title={adviserName || undefined}>
                      {adviserName || (
                        <span className={cardStyles.teacherNone}>No adviser named</span>
                      )}
                    </span>
                  </div>
                  <span className={styles.gradeText}>Grade {section.gradeLevel}</span>
                </header>

                <div className={cardStyles.metaRow}>
                  {claimed ? (
                    <span className={styles.statusText} data-tone="green">
                      <Check size={12} aria-hidden />
                      Claimed
                    </span>
                  ) : sectionStatus === "awaiting" ? (
                    <span className={styles.statusText} data-tone="amber">
                      Awaiting claim
                    </span>
                  ) : (
                    <span className={styles.statusText} data-tone="neutral">
                      Unassigned
                    </span>
                  )}
                  {section.adviserCode ? (
                    <span className={styles.codeBadgeWrap}>
                      <AdvisoryCodeBadge
                        code={section.adviserCode}
                        copied={copiedCode === section.adviserCode}
                        ariaLabel={`Copy advisory code for ${section.name}`}
                        onCopy={() => void copyCode(section.adviserCode)}
                      />
                    </span>
                  ) : null}
                </div>

                <div className={cardStyles.linksRow}>
                  <span className={cardStyles.linkStat}>
                    <Users size={11} aria-hidden />
                    {learnerCount} learner{learnerCount === 1 ? "" : "s"}
                  </span>
                  <span className={cardStyles.linkStat}>
                    <BookOpen size={11} aria-hidden />
                    {subjectCount} subject{subjectCount === 1 ? "" : "s"}
                  </span>
                  <span className={cardStyles.linkStat}>
                    <Lock size={11} aria-hidden />
                    {recordCount} linked record{recordCount === 1 ? "" : "s"}
                  </span>
                </div>

                <div className={cardStyles.cardActions}>
                  <span className={cardStyles.lockedHint}>
                    {claimed ? (
                      <>
                        <Check size={11} aria-hidden />
                        <span>
                          Claimed{claimedAt ? ` on ${claimedAt}` : ""}
                        </span>
                      </>
                    ) : sectionStatus === "awaiting" ? (
                      <>
                        <Clock size={11} aria-hidden />
                        <span>Waiting for the adviser to claim their code</span>
                      </>
                    ) : (
                      <>
                        <UserRound size={11} aria-hidden />
                        <span>No adviser named for this section</span>
                      </>
                    )}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
