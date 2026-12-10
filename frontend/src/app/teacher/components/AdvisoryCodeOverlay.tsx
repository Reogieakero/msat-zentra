"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, KeyRound, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KanbanBoard } from "@/components/ui/kanban-board";
import sectionStyles from "@/app/teacher/settings/components/settings-section.module.css";

export interface AdvisoryCodeTarget {
  name: string;
  gradeNumber: number;
  adviserLabel?: string | null;
}

/**
 * The one advisory-code dialog: a floating kanban board over the section grid.
 * Shared by the Settings adviser card and the adviser claim gate so both claim
 * flows present the same card, copy and controls.
 */
export function AdvisoryCodeOverlay({
  target,
  code,
  codeRequired,
  saving,
  error,
  onCodeChange,
  onClose,
  onSave,
  zIndex = 60,
}: {
  target: AdvisoryCodeTarget;
  code: string;
  codeRequired: boolean;
  saving: boolean;
  error?: string | null;
  onCodeChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  /** Stacking layer: the claim gate renders at z-90, so it needs a higher one. */
  zIndex?: number;
}) {
  const inputId = React.useId();
  return createPortal(
    <div
      className={sectionStyles.codeOverlay}
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-label={`Enter advisory code for ${target.name}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className={sectionStyles.codeOverlayCard}>
        <KanbanBoard
          title={`Code for ${target.name}`}
          icon={<KeyRound size={14} aria-hidden="true" className="text-amber-500" />}
          description={`Ask your administrator or principal for the code for ${target.name} (Grade ${target.gradeNumber}) - it proves you are the listed adviser.`}
          ariaLabel={`Advisory code for ${target.name}`}
          actions={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-6"
              aria-label="Close"
              onClick={onClose}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          }
          footer={
            <div className="flex items-center justify-end gap-2 px-1 pb-1">
              <Button
                type="button"
                onClick={onSave}
                disabled={(codeRequired && !code.trim()) || saving}
                aria-busy={saving || undefined}
                className={sectionStyles.btn}
              >
                {saving ? (
                  <>
                    <Loader2 size={12} className="animate-spin" aria-hidden />
                    <span aria-live="polite">Saving…</span>
                  </>
                ) : (
                  <>
                    <Check size={12} aria-hidden="true" />
                    Save advisory section
                  </>
                )}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-1.5 px-1">
            <Label htmlFor={inputId}>Advisory code</Label>
            <Input
              id={inputId}
              value={code}
              onChange={(e) => onCodeChange(e.target.value.toUpperCase())}
              placeholder="ADV-XXXXX"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              maxLength={16}
              style={{ textTransform: "uppercase", fontFamily: "ui-monospace, monospace" }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!saving && (!codeRequired || code.trim())) onSave();
                }
              }}
            />
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </KanbanBoard>
      </div>
    </div>,
    document.body,
  );
}
