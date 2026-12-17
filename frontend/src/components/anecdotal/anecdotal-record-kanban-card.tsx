"use client";

import * as React from "react";
import { FileText } from "lucide-react";
import { FolderCard } from "@/components/ui/FolderCard";
import { Pill, type PillTone } from "@/components/ui/pill";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { cn } from "@/lib/utils";
import glassStyles from "./anecdotal-record-kanban-card.module.css";

export const ANECDOTAL_CATEGORY_COLORS: Record<string, string> = {
  behavioral: "#f59e0b",
  bullying: "#ef4444",
  academic: "#3b82f6",
  attendance: "#22c55e",
  health: "#8b5cf6",
};

export const ANECDOTAL_CATEGORY_TONES: Record<string, 1 | 2 | 3 | 4 | 5> = {
  behavioral: 1,
  bullying: 2,
  academic: 3,
  attendance: 4,
  health: 5,
};

export function humanizeCategory(value: string): string {
  if (value.trim().toLowerCase() === "behavioral") return "Other";
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export interface AnecdotalRecordKanbanCardProps {
  /** Category key (e.g. "behavioral") — drives default label, color, tone. */
  category: string;
  /** Header title override — defaults to the humanized category. */
  headerTitle?: string;
  studentName: string;
  /** Second pill text — section on overview, LRN in folders. */
  metaText?: string;
  /** Second pill tooltip. Defaults to metaText. */
  metaTitle?: string;
  /** Second pill field name shown on hover (e.g. "LRN", "Section"). */
  metaLabel?: string;
  /** Extra classes for the second pill (e.g. to match a desk's pill height). */
  metaClassName?: string;
  /** Second pill tone. Defaults to neutral. */
  metaTone?: PillTone;
  /** Optional LRN pill rendered before the meta pill. */
  lrn?: string;
  /**
   * Plain "Label: value" facts under the student name (LRN, grade level,
   * section) — same treatment as the guidance intervention cards. Replaces the
   * `lrn`/`meta*` pills when provided.
   */
  facts?: { label: string; value: string }[];
  /** Render the student name as 14px text instead of an amber pill. */
  plainName?: boolean;
  /** Stack the meta pill(s) under the student name instead of inline. */
  stackIdentity?: boolean;
  /** Render the meta value as plain text instead of a bordered pill. */
  plainMeta?: boolean;
  /** Seed for the student's mascot; renders the mascot when provided. */
  mascotSeed?: string;
  /** Mascot sprite assigned to the student in their profile (takes precedence). */
  mascotCharacter?: string;
  fileName: string;
  fileTag: string;
  /** Right side of the card title — e.g. the green Signed pill. */
  headerRight?: React.ReactNode;
  /** Category icon color override. Defaults to the category map. */
  categoryColor?: string;
  /** Folder color override. Defaults to the category map. */
  folderColor?: string;
  /** Folder alignment inside the card. Defaults to centered. */
  folderAlign?: "center" | "start";
  /** Identity + folder side by side instead of stacked. Defaults to vertical. */
  layout?: "vertical" | "horizontal" | "folder-left";
  /** Mascot sprite size in px. Defaults to 28 (44 in the folder-left layout). */
  mascotSize?: number;
  /** File tone override. Defaults to the category map. */
  tone?: 1 | 2 | 3 | 4 | 5;
  /** Accessible label for the open button. */
  openLabel: string;
  onOpen: () => void;
  /** Bottom-right action row (e.g. Edit / Delete). Rendered outside the card's open button. */
  actions?: React.ReactNode;
  /** `glass` swaps the muted kanban shell for the amber-edged glass surface. */
  variant?: "default" | "glass";
}

/**
 * Shareable anecdotal record kanban card — the per-record folder card used
 * by the teacher anecdotal board (`/teacher/anecdotal`) and the teacher
 * overview board. Same muted column shell, title row, pills, and folder;
 * callers only differ in pill content and the optional title-right node.
 */
export function AnecdotalRecordKanbanCard({
  category,
  headerTitle,
  studentName,
  metaText,
  metaTitle,
  metaLabel,
  metaClassName,
  metaTone,
  lrn,
  facts,
  plainName = false,
  stackIdentity = false,
  plainMeta = false,
  mascotSeed,
  mascotCharacter,
  fileName,
  fileTag,
  headerRight,
  categoryColor,
  folderColor,
  folderAlign = "center",
  layout = "vertical",
  mascotSize,
  tone,
  openLabel,
  onOpen,
  actions,
  variant = "default",
}: AnecdotalRecordKanbanCardProps) {
  const horizontal = layout === "horizontal";
  const folderLeft = layout === "folder-left";
  const iconColor =
    categoryColor ?? ANECDOTAL_CATEGORY_COLORS[category] ?? "var(--muted-foreground)";
  const spriteSize = mascotSize ?? (folderLeft ? 44 : 28);
  const bodyFill = variant === "glass" ? glassStyles.glassBody : "bg-white dark:bg-card";
  const identityColumnClass =
    mascotSeed || stackIdentity || facts
      ? `flex min-w-0 flex-col items-start gap-1${
          folderLeft ? " flex-1" : " max-w-full"
        }`
      : "flex min-w-0 flex-wrap items-center gap-1.5";
  const folderNode = (
    <span
      className={
        folderLeft
          ? "w-[112px] shrink-0"
          : horizontal
            ? "w-[120px]"
            : "w-full max-w-[220px]"
      }
    >
      <FolderCard
        label=""
        folderColor={folderColor ?? ANECDOTAL_CATEGORY_COLORS[category]}
        files={[
          {
            name: fileName,
            tag: fileTag,
            tone: tone ?? ANECDOTAL_CATEGORY_TONES[category] ?? 1,
            icon: "doc",
          },
        ]}
      />
    </span>
  );
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-2 overflow-hidden rounded-xl p-2.5 text-left [font-family:var(--font-inter)]",
        variant === "glass"
          ? glassStyles.glass
          : "border border-border bg-muted/60 transition-colors hover:border-primary/60 hover:shadow dark:bg-muted/20",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel}
        className="flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
      <span className="-mx-2.5 flex min-w-0 items-center justify-between gap-1.5 border-b border-border px-3.5 pb-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
          <FileText size={14} aria-hidden style={{ color: iconColor }} />
          <span className="truncate">{headerTitle ?? humanizeCategory(category)}</span>
        </span>
        {headerRight ?? null}
      </span>
      <span
        className={
          folderLeft
            ? `flex min-w-0 flex-row items-center gap-3 rounded-lg border p-3 shadow-sm ${bodyFill}`
            : horizontal
              ? `flex min-w-0 flex-row items-center gap-3 rounded-lg border p-3 shadow-sm ${bodyFill}`
              : `flex min-w-0 flex-col gap-2 rounded-lg border p-3 shadow-sm ${bodyFill}`
        }
      >
        {folderLeft ? folderNode : null}
        <span
          className={
            horizontal || folderLeft
              ? "flex min-w-0 flex-1 items-center gap-1.5"
              : "flex min-w-0 items-center gap-1.5"
          }
        >
          {mascotSeed ? (
            <StudentMascot
              name={studentName}
              seed={mascotSeed}
              character={mascotCharacter}
              size={spriteSize}
            />
          ) : null}
          <span
            className={identityColumnClass}
          >
            {plainName ? (
              <span className="min-w-0 max-w-full truncate text-[14px] font-semibold leading-tight">
                {studentName}
              </span>
            ) : (
              <span className="min-w-0 max-w-full truncate text-[13px] font-semibold text-foreground">
                {studentName}
              </span>
            )}
            {facts ? (
              <dl className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-3 gap-y-1">
                {facts.map((fact) => (
                  <div
                    key={fact.label}
                    className="flex min-w-0 items-baseline gap-1"
                  >
                    <dt className="whitespace-nowrap text-[12px] text-muted-foreground after:content-[':']">
                      {fact.label}
                    </dt>
                    <dd className="m-0 min-w-0 truncate text-[12px] font-semibold tabular-nums">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
            <span
              className={
                mascotSeed || stackIdentity
                  ? "flex min-w-0 max-w-full flex-wrap items-center gap-1"
                  : "contents"
              }
            >
              {lrn ? (
                <Pill label="LRN" className="tabular-nums">
                  {lrn}
                </Pill>
              ) : null}
              {plainMeta ? (
                <span
                  className={cn(
                    "min-w-0 max-w-full truncate text-[12px] leading-none text-muted-foreground tabular-nums",
                    metaClassName,
                  )}
                  title={metaTitle ?? metaText}
                >
                  {metaText}
                </span>
              ) : (
                <Pill
                  tone={metaTone}
                  label={metaLabel ?? metaTitle ?? metaText}
                  aria-label={metaTitle ?? metaText}
                  className={cn("min-w-0 max-w-full overflow-hidden", metaClassName)}
                >
                  <span className="truncate">{metaText}</span>
                </Pill>
              )}
            </span>
            )}
          </span>
        </span>
        {folderLeft ? null : (
          <span
            className={
              horizontal
                ? "flex shrink-0 justify-center"
                : `flex w-full ${folderAlign === "start" ? "justify-start" : "justify-center"}`
            }
          >
            {folderNode}
          </span>
        )}
      </span>
      </button>
      {actions ? (
        <span className="mt-auto flex w-full items-center justify-end gap-1.5 pt-0.5">
          {actions}
        </span>
      ) : null}
    </div>
  );
}
