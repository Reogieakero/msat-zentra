"use client";

import * as React from "react";
import { format } from "date-fns";
import { ChevronRight, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pill } from "@/components/ui/pill";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  COMPONENT_LABELS,
  COMPONENT_NAMES,
} from "@/services/teacher/grading.compute";
import type {
  ClassAssessment,
  ClassComponent,
  ClassStudent,
  ComponentType,
} from "@/services/teacher/grading.types";
import { useDeleteAssessmentSave } from "@/app/teacher/grading/[assignmentId]/components/delete-assessment-save-context";

type Audience = "regular" | "adm";

const ORDER: ComponentType[] = [
  "WRITTEN_WORK",
  "PERFORMANCE_TASK",
  "EXAM",
];

const DOT: Record<ComponentType, string> = {
  WRITTEN_WORK: "bg-blue-500",
  PERFORMANCE_TASK: "bg-amber-500",
  EXAM: "bg-red-500",
};

type Row = { assessment: ClassAssessment; type: ComponentType };

function dateLabel(value: string): string {
  const day = new Date(value);
  return Number.isNaN(day.getTime()) ? value : format(day, "MM/dd/yyyy");
}

/**
 * Compact data-table view of a class's assessments for the record page
 * drawer — encoding progress, a jump-to-column action, and cleanup for
 * assessments that have no scores yet.
 */
export function RecordAssessmentsTable({
  students,
  components,
  audience,
  onSelect,
  onAddAssessment,
}: {
  students: ClassStudent[];
  components: ClassComponent[];
  audience: Audience;
  onSelect: (assessmentId: string) => void;
  onAddAssessment: () => void;
}) {
  const [pendingDelete, setPendingDelete] = React.useState<Row | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const { deleteAssessmentFlow } = useDeleteAssessmentSave();

  const rows = React.useMemo(() => {
    const out: Row[] = [];
    for (const type of ORDER) {
      const component = components.find((c) => c.type === type);
      if (!component) continue;
      const list = component.assessments
        .filter((a) => a.audience === audience)
        .sort((a, b) => +new Date(b.dateGiven) - +new Date(a.dateGiven));
      for (const assessment of list) out.push({ assessment, type });
    }
    return out;
  }, [components, audience]);

  const totalAssessments = components.reduce(
    (n, c) => n + c.assessments.length,
    0,
  );

  const poolOf = (a: ClassAssessment) =>
    a.audience === "adm"
      ? students.filter((s) => s.isAdm)
      : students.filter((s) => !s.isAdm);

  const handleDelete = async () => {
    if (!pendingDelete || deletingId) return;
    const { assessment, type } = pendingDelete;
    setPendingDelete(null);
    setDeletingId(assessment.id);
    const pills = [
      COMPONENT_LABELS[type],
      `${assessment.maxScore} max`,
      dateLabel(assessment.dateGiven),
    ];
    const result = await deleteAssessmentFlow(assessment.id, {
      title: assessment.title,
      pills,
    });
    setDeletingId(null);
    if (result.ok) {
      /* the delete provider patches the shared class-detail cache */
    }
  };

  if (totalAssessments === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center">
        <p className="m-0 text-[13px] font-semibold text-foreground">
          No assessments yet
        </p>
        <p className="m-0 max-w-sm text-[12px] leading-snug text-muted-foreground">
          Create the first quiz, activity, or exam for this class so its scores
          can be encoded.
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-1 h-6 gap-1 rounded-lg bg-black px-3 text-xs text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
          onClick={onAddAssessment}
        >
          <Plus size={14} aria-hidden />
          Add assessment
        </Button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center">
        <p className="m-0 text-[13px] font-semibold text-foreground">
          No {audience === "adm" ? "ADM" : "regular"} assessments yet
        </p>
        <p className="m-0 max-w-sm text-[12px] leading-snug text-muted-foreground">
          Switch the type above or add one for this class.
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-1 h-6 gap-1 rounded-lg bg-black px-3 text-xs text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
          onClick={onAddAssessment}
        >
          <Plus size={14} aria-hidden />
          Add assessment
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="h-8 px-3 text-[12px] text-muted-foreground">
                Assessment
              </TableHead>
              <TableHead className="h-8 px-3 text-[12px] text-muted-foreground">
                Category
              </TableHead>
              <TableHead className="h-8 px-3 text-[12px] text-muted-foreground">
                Type
              </TableHead>
              <TableHead className="h-8 px-3 text-right text-[12px] text-muted-foreground">
                Max score
              </TableHead>
              <TableHead className="h-8 px-3 text-[12px] text-muted-foreground">
                Date given
              </TableHead>
              <TableHead className="h-8 px-3 text-[12px] text-muted-foreground">
                Encoding
              </TableHead>
              <TableHead className="h-8 px-3 text-right text-[12px] text-muted-foreground">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ assessment: a, type }) => {
              const poolSize = poolOf(a).length;
              const scored = poolOf(a).filter(
                (s) => a.scores[s.id] != null,
              ).length;
              const pct =
                poolSize > 0 ? Math.round((scored / poolSize) * 100) : 0;
              const complete = poolSize > 0 && scored >= poolSize;
              const busy = deletingId === a.id;
              return (
                <TableRow key={a.id}>
                  <TableCell className="px-3 py-2 align-middle text-[12px] font-medium whitespace-normal text-foreground">
                    {a.title}
                  </TableCell>
                  <TableCell className="px-3 py-2 align-middle text-[12px]">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${DOT[type]}`}
                        aria-hidden
                      />
                      {COMPONENT_NAMES[type]}
                    </span>
                  </TableCell>
                  <TableCell className="px-3 py-2 align-middle">
                    <Pill
                      tone={a.audience === "adm" ? "blue" : "neutral"}
                      className="py-0 text-[12px]"
                    >
                      {a.audience === "adm" ? "ADM" : "Regular"}
                    </Pill>
                  </TableCell>
                  <TableCell className="px-3 py-2 text-right align-middle text-[12px] tabular-nums">
                    {a.maxScore}
                  </TableCell>
                  <TableCell className="px-3 py-2 align-middle text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                    {dateLabel(a.dateGiven)}
                  </TableCell>
                  <TableCell className="px-3 py-2 align-middle text-[12px]">
                    <div className="flex min-w-32 flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={pct}
                          aria-label={`${scored} of ${poolSize} scored`}
                        >
                          <span
                            className={`block h-full rounded-full ${
                              complete ? "bg-emerald-500" : "bg-amber-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                        <span
                          className={`whitespace-nowrap ${
                            complete
                              ? "text-emerald-600 dark:text-emerald-400"
                              : scored > 0
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-muted-foreground"
                          }`}
                        >
                          {complete
                            ? "Complete"
                            : scored > 0
                              ? "In progress"
                              : "Not started"}
                        </span>
                      </div>
                      <span className="text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                        {scored} of {poolSize} scored
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="px-3 py-2 text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      {scored === 0 ? (
                        <button
                          type="button"
                          onClick={() => setPendingDelete({ assessment: a, type })}
                          disabled={busy}
                          aria-label={`Delete ${a.title}`}
                          title="Delete assessment"
                          className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-red-500 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2
                              size={14}
                              className="animate-spin"
                              aria-hidden
                            />
                          ) : (
                            <Trash2 size={14} aria-hidden />
                          )}
                        </button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        className="h-6 gap-1 bg-card px-2 text-[12px] text-foreground"
                        onClick={() => onSelect(a.id)}
                        aria-label={`Encode scores for ${a.title}`}
                      >
                        Encode scores
                        <ChevronRight size={12} aria-hidden />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {pendingDelete ? (
        <ConfirmDialog
          tone="danger"
          title="Delete assessment?"
          description={`"${pendingDelete.assessment.title}" will be permanently removed from this class.`}
          confirmLabel="Delete"
          pendingLabel="Deleting…"
          pending={deletingId === pendingDelete.assessment.id}
          onCancel={() => {
            if (!deletingId) setPendingDelete(null);
          }}
          onConfirm={() => void handleDelete()}
        />
      ) : null}
    </>
  );
}
