"use client";

import type { KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import type { PillTone } from "@/components/ui/pill";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { formatSurnameFirst } from "@/lib/names";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";
import { LANES, laneFor, moduleProgress } from "./coordinator-enrolled-status";
import listStyles from "@/app/teacher/advisory/list/components/advisory-list.module.css";

/** The monitoring status reads as plain tinted text, like the adviser ADM row. */
const TONE_TEXT: Record<PillTone, string> = {
  neutral: "text-foreground",
  amber: "text-amber-700 dark:text-amber-300",
  red: "text-red-700 dark:text-red-300",
  green: "text-green-700 dark:text-green-300",
  blue: "text-blue-700 dark:text-blue-300",
  violet: "text-violet-700 dark:text-violet-300",
  teal: "text-teal-700 dark:text-teal-300",
  indigo: "text-indigo-700 dark:text-indigo-300",
  rose: "text-rose-700 dark:text-rose-300",
  sky: "text-sky-700 dark:text-sky-300",
};

/**
 * One enrolled learner in the monitoring desk's left table. Same row anatomy
 * as the adviser ADM desk — identity, status, module progress, chevron —
 * selecting it opens that learner's read-only monitoring workspace on the
 * right instead of navigating away.
 */
export function CoordinatorEnrolledRow({
  row,
  selected,
  onSelect,
  index = 0,
}: {
  row: AdmCaseRow;
  selected: boolean;
  onSelect: () => void;
  index?: number;
}) {
  const { submitted, total, percent } = moduleProgress(row);
  const lane = LANES[laneFor(row)];

  const handleKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  };

  return (
    <TableRow
      style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      aria-selected={selected}
      aria-label={`Open monitoring for ${row.student}, ${lane.title}`}
      className={`${listStyles.row} ${selected ? listStyles.selected : ""}`}
    >
      <TableCell>
        <div className="flex min-w-0 items-center gap-2">
          <StudentMascot
            name={row.student}
            seed={row.lrn}
            character={row.mascot ?? undefined}
            size={32}
          />
          <div className="min-w-0 flex-1">
            <span
              className="block truncate text-[13px] font-semibold text-primary"
              title={row.student}
            >
              {formatSurnameFirst(row.student)}
            </span>
            <span
              className="mt-0.5 block max-w-full truncate font-mono text-[12px] tabular-nums text-muted-foreground"
              title={`LRN ${row.lrn}`}
            >
              {row.lrn || "—"}
            </span>
          </div>
        </div>
      </TableCell>

      <TableCell>
        <span
          className={`block whitespace-normal text-[12px] font-semibold leading-snug ${TONE_TEXT[lane.tone]}`}
          title={lane.title}
        >
          {lane.title}
        </span>
      </TableCell>

      <TableCell>
        <span className="block text-[12px] font-semibold text-foreground tabular-nums">
          {total > 0 ? `${submitted}/${total} modules` : "No modules"}
        </span>
        <span
          className="mt-1 block h-1 w-full max-w-[7rem] overflow-hidden rounded-full bg-muted"
          aria-hidden
        >
          <span
            className="block h-full rounded-full bg-emerald-500 transition-[width] duration-200"
            style={{ width: `${percent}%` }}
          />
        </span>
      </TableCell>

      <TableCell>
        <div className="flex items-center justify-end">
          <ChevronRight
            size={15}
            aria-hidden
            className={`text-muted-foreground ${selected ? "text-amber-600 dark:text-amber-400" : ""}`}
          />
        </div>
      </TableCell>
    </TableRow>
  );
}
