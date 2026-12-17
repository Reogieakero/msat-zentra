"use client";

import * as React from "react";
import { ClipboardList, Plus, Scale, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/side-panel";
import {
  AudienceTabs,
  type AssessmentAudience,
} from "@/app/teacher/grading/[assignmentId]/components/AudienceTabs";
import { AddAssessmentForm } from "@/app/teacher/grading/[assignmentId]/components/AddAssessmentForm";
import { AssessmentList } from "@/app/teacher/grading/[assignmentId]/components/AssessmentList";
import { WeightsEditor } from "@/app/teacher/grading/[assignmentId]/components/WeightsEditor";
import type { ClassDetail } from "@/services/teacher/grading.types";

export type RecordToolPanel = "weights" | "add" | "assessments" | null;

type Props = {
  detail: ClassDetail;
  panel: RecordToolPanel;
  onPanelChange: (panel: RecordToolPanel) => void;
  /** Jumps focus to the first score cell of an assessment column. */
  onEncodeAssessment: (assessmentId: string) => void;
};

/**
 * Grading-workspace tools embedded on the class record page itself, so a
 * teacher never has to leave the sheet to manage weights, add an assessment,
 * or review/remove the class's assessments. Reuses the workspace forms and
 * their shared save providers (mounted around the record page).
 */
export function RecordTools({
  detail,
  panel,
  onPanelChange,
  onEncodeAssessment,
}: Props) {
  const [audience, setAudience] = React.useState<AssessmentAudience>("regular");
  const { assignment, components, students } = detail;
  const close = () => onPanelChange(null);

  const audienceCounts = React.useMemo(() => {
    let regular = 0;
    let adm = 0;
    for (const component of components) {
      for (const assessment of component.assessments) {
        if (assessment.audience === "adm") adm += 1;
        else regular += 1;
      }
    }
    return { regular, adm };
  }, [components]);

  return (
    <>
      <span className="flex items-center gap-2 print:hidden">
        <Button
          type="button"
          variant="outline"
          className="h-6 gap-1.5 px-3 text-xs"
          onClick={() => onPanelChange("weights")}
        >
          <Scale size={13} aria-hidden />
          Weights
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-6 gap-1.5 px-3 text-xs"
          onClick={() => onPanelChange("add")}
        >
          <Plus size={13} aria-hidden />
          Add assessment
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-6 gap-1.5 px-3 text-xs"
          onClick={() => onPanelChange("assessments")}
        >
          <ClipboardList size={13} aria-hidden />
          Assessments
        </Button>
      </span>

      <SidePanel
        open={panel === "weights"}
        onClose={close}
        label="Subject weights"
        width="md"
        className="print:hidden"
      >
        <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <header className="flex shrink-0 items-start gap-2.5 border-b border-border px-4 py-3">
            <span
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/10 text-amber-500"
              aria-hidden
            >
              <Scale size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm leading-tight font-semibold text-foreground">
                Subject weights
              </h2>
              <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                Written Work / Performance Task / Exam shares of the final grade
                — must total 100%.
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close subject weights"
              className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
              <X size={15} aria-hidden />
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">
            <WeightsEditor detail={detail} onSaved={close} />
          </div>
        </div>
      </SidePanel>

      <SidePanel
        open={panel === "add"}
        onClose={close}
        label="Add assessment"
        width="md"
        className="print:hidden"
      >
        <AddAssessmentForm
          assignmentId={assignment.id}
          variant="drawer"
          sectionName={assignment.sectionName}
          gradeLevel={assignment.gradeLevel}
          onCancel={close}
          onSaved={close}
        />
      </SidePanel>

      <SidePanel
        open={panel === "assessments"}
        onClose={close}
        label="Assessments"
        width="xl"
        className="print:hidden"
      >
        <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <header className="flex shrink-0 items-start gap-2.5 border-b border-border px-4 py-3">
            <span
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/10 text-amber-500"
              aria-hidden
            >
              <ClipboardList size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm leading-tight font-semibold text-foreground">
                Assessments
              </h2>
              <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                Track encoding progress, jump to a score column, or remove an
                assessment that has no scores yet.
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close assessments"
              className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
              <X size={15} aria-hidden />
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <AudienceTabs
                value={audience}
                onChange={setAudience}
                counts={audienceCounts}
              />
              <Button
                type="button"
                size="sm"
                className="h-6 gap-1 rounded-lg bg-black px-3 text-xs text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                onClick={() => onPanelChange("add")}
              >
                <Plus size={14} aria-hidden />
                Add assessment
              </Button>
            </div>
            <AssessmentList
              students={students}
              components={components}
              query=""
              audience={audience}
              onAddAssessment={() => onPanelChange("add")}
              onSelect={(_category, assessmentId) => {
                close();
                onEncodeAssessment(assessmentId);
              }}
              onDeleted={() => {
                /* delete provider patches the shared class-detail cache */
              }}
            />
          </div>
        </div>
      </SidePanel>
    </>
  );
}
