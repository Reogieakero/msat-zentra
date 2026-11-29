"use client";

import { FileText } from "lucide-react";
import { SidePanel } from "@/components/ui/side-panel";
import {
  Sf10DetailContent,
  Sf10MetaToggles,
} from "@/components/registry/sf10/Sf10DetailView";
import styles from "./sf10.module.css";

/**
 * SF10 record drawer — the record report slides in from the right at half the
 * viewport instead of taking over the screen (the /{desk}/sf10/{id} route
 * stays as the deep-link fallback). The header stays pinned with the trail /
 * version controls, the body owns the only scroll, and the report stacks into
 * one column so it reads top-to-bottom inside the narrower panel.
 */
export function Sf10RecordOverlay({
  desk,
  recordId,
  onClose,
}: {
  desk: "registrar" | "record-keeper";
  recordId: string | null;
  onClose: () => void;
}) {
  return (
    <SidePanel
      open={recordId !== null}
      onClose={onClose}
      label="SF10 record report"
      width="half"
      showCloseButton
    >
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3 pr-14">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <FileText size={15} aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">
              SF10 record report
            </h2>
            <p className="truncate text-[12px] text-muted-foreground">
              {desk === "registrar" ? "Grades 11–12" : "Grades 7–10"} · filed
              record, grade-by-grade check and actions
            </p>
          </div>
        </div>
        {recordId ? <Sf10MetaToggles desk={desk} id={recordId} /> : null}
      </header>

      <div
        className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 ${styles.overlayScroll}`}
      >
        {recordId ? (
          <Sf10DetailContent desk={desk} id={recordId} layout="stacked" />
        ) : null}
      </div>
    </SidePanel>
  );
}
