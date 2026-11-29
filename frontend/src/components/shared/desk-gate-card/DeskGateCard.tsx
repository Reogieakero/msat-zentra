"use client";

import type * as React from "react";
import Link from "next/link";
import { ChevronRight, Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/utils";
import cardStyles from "@/app/principal/academics/assign/components/sections-kanban.module.css";
import scheduleCardStyles from "@/components/schedule/section-overview.module.css";

export interface DeskGateCardProps {
  title: string;
  /** One line under the title naming what the page needs. */
  subtitle: string;
  /** Status chip text — "Not linked yet", "No devices", … */
  status: string;
  tone?: "amber" | "neutral" | "green";
  description: string;
  /** Optional "Active term" pill text; omit when the desk has no term scope. */
  termLabel?: string;
  /** Title of the term pill, defaults to "Active term". */
  termPillLabel?: string;
  /** Optional "how this works" lines shown in the muted info block. */
  facts?: string[];
  /** Muted hint on the left of the action row. */
  hint?: string;
  /** Custom action node rendered on the right of the action row. */
  action?: React.ReactNode;
  actionLabel?: string;
  href?: string;
  icon?: React.ComponentType<{ size?: number | string; "aria-hidden"?: boolean }>;
  /** Editor-facing label for the action, read by screen readers. */
  actionAriaLabel?: string;
  /** Skip the viewport-centred wrapper when the parent already centres. */
  fit?: boolean;
}

/**
 * The shared "nothing here yet" action card used by desk gates and page-level
 * empty states (teacher grading/lock-grades/attendance, coordinator devices).
 * One card shell: icon chip, status + term pills, description, optional
 * "how this works" block and an action row — never fork this markup per desk.
 */
export function DeskGateCard({
  title,
  subtitle,
  status,
  tone = "amber",
  description,
  termLabel,
  termPillLabel = "Active term",
  facts,
  hint,
  action,
  actionLabel,
  href,
  icon: Icon,
  actionAriaLabel,
  fit = false,
}: DeskGateCardProps) {
  return (
    <div
      className={cn(
        "flex w-full items-center justify-center",
        fit ? "" : "min-h-[calc(100dvh-11rem)] py-8",
      )}
    >
      <div className={cn(cardStyles.grid, "w-full max-w-md")}>
        <article className={scheduleCardStyles.card} aria-label={title}>
          <header className={cardStyles.cardHead}>
            {Icon ? (
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Icon size={16} aria-hidden />
              </span>
            ) : null}
            <div className={cardStyles.cardId}>
              <span className={cardStyles.sectionName}>{title}</span>
              <span className={cardStyles.teacher}>{subtitle}</span>
            </div>
          </header>

          <div className={cardStyles.metaRow}>
            <span className={scheduleCardStyles.statusText} data-tone={tone}>
              {status}
            </span>
            {termLabel ? (
              <span className={scheduleCardStyles.codeBadgeWrap}>
                <Pill tone="amber" label={termPillLabel}>
                  {termLabel}
                </Pill>
              </span>
            ) : null}
          </div>

          <p className={scheduleCardStyles.progressLine}>{description}</p>

          {facts && facts.length > 0 ? (
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                <Info size={12} aria-hidden className="shrink-0 text-muted-foreground" />
                How this works
              </p>
              <ul className="flex list-none flex-col gap-1 text-[12px] text-muted-foreground">
                {facts.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {hint || action || actionLabel ? (
            <div className={cardStyles.cardActions}>
              {hint ? (
                <span className={cn(cardStyles.lockedHint, "min-w-0")}>
                  <span className="truncate">{hint}</span>
                </span>
              ) : null}
              {action ??
                (actionLabel && href ? (
                  <Button
                    asChild
                    variant="outline"
                    className="h-6 shrink-0 gap-1 bg-card px-2 text-[12px] text-foreground"
                  >
                    <Link href={href} aria-label={actionAriaLabel ?? actionLabel}>
                      {actionLabel}
                      <ChevronRight size={12} aria-hidden />
                    </Link>
                  </Button>
                ) : null)}
            </div>
          ) : null}
        </article>
      </div>
    </div>
  );
}
