"use client";

import * as React from "react";
import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  ExternalLink,
  FileText,
  Link2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/shared/pagination";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { toSlug } from "@/lib/slug";
import type {
  AdvisoryModuleStatus,
  AdvisorySubmissionKind,
  AdvisorySubmissionRow,
} from "@/services/teacher/advisoryModules.service";

const dateLabel = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const STATUS: Record<
  AdvisoryModuleStatus,
  { label: string; text: string; icon: typeof CheckCircle2 }
> = {
  submitted: {
    label: "Submitted",
    text: "text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  pending: {
    label: "Not yet submitted",
    text: "text-red-600 dark:text-red-400",
    icon: Clock3,
  },
  overdue: {
    label: "Overdue",
    text: "text-red-600 dark:text-red-400",
    icon: TriangleAlert,
  },
  posted: { label: "Posted", text: "text-blue-600 dark:text-blue-400", icon: CheckCircle2 },
};

const KIND: Record<AdvisorySubmissionKind, { label: string; icon: typeof Link2 }> = {
  link: { label: "Link", icon: Link2 },
  file: { label: "File", icon: FileText },
  physical: { label: "In person", icon: CheckCircle2 },
};

/** The learner's answer, as a link / file / plain note. */
function AnswerLink({ row }: { row: AdvisorySubmissionRow }) {
  if (row.submissionKind === "link" && row.submissionUrl) {
    return (
      <a
        href={row.submissionUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex min-w-0 max-w-full items-center gap-1 text-[12px] font-medium text-primary hover:underline"
        title={row.submissionUrl}
      >
        <ExternalLink size={12} className="shrink-0" aria-hidden />
        <span className="truncate">Open submitted link</span>
      </a>
    );
  }
  if (row.submissionKind === "file" && row.fileUrl) {
    return (
      <a
        href={row.fileUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex min-w-0 max-w-full items-center gap-1 text-[12px] font-medium text-primary hover:underline"
        title={row.fileUrl}
      >
        <FileText size={12} className="shrink-0" aria-hidden />
        <span className="truncate">{row.fileName ?? "Open file"}</span>
      </a>
    );
  }
  if (row.submitted && row.submissionKind === "physical") {
    return (
      <span className="inline-flex min-w-0 items-center gap-1 text-[12px] text-muted-foreground">
        Passed in person
        {row.fileUrl ? (
          <a
            href={row.fileUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="font-medium text-primary hover:underline"
          >
            · View proof
          </a>
        ) : null}
      </span>
    );
  }
  return <span className="text-[12px] text-muted-foreground">No answer yet</span>;
}

function SubmissionRow({ row }: { row: AdvisorySubmissionRow }) {
  const status = STATUS[row.status];
  const StatusIcon = status.icon;
  const kind = KIND[row.submissionKind];
  const KindIcon = kind.icon;
  const monitorHref = `/teacher/advisory/adm-cases/${toSlug(row.name)}`;

  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <div className="flex min-w-0 items-center gap-2">
          <StudentMascot
            name={row.name}
            seed={row.lrn}
            character={row.mascot ?? undefined}
            size={28}
          />
          <div className="flex min-w-0 flex-col">
            <span className="max-w-[14rem] truncate text-[13px] font-semibold text-foreground" title={row.name}>
              {row.name}
            </span>
            <span className="truncate text-[12px] tabular-nums text-muted-foreground">
              LRN {row.lrn}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <span
          className={`inline-flex items-center gap-1 text-[12px] font-medium ${status.text}`}
        >
          <StatusIcon size={12} aria-hidden /> {status.label}
        </span>
      </TableCell>
      <TableCell className="whitespace-normal">
        <div className="flex flex-col gap-0.5">
          <span className="text-[12px] tabular-nums text-foreground">
            {row.submittedAt ? dateLabel(row.submittedAt) : "Not yet"}
          </span>
          {row.submitted ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
              <KindIcon size={11} aria-hidden /> {kind.label}
            </span>
          ) : (
            <span className="text-[12px] text-muted-foreground">No submission</span>
          )}
        </div>
      </TableCell>
      <TableCell className="max-w-[16rem] whitespace-normal">
        <div className="flex min-w-0 flex-col gap-1">
          <AnswerLink row={row} />
          {row.remarks ? (
            <p
              className="m-0 line-clamp-2 text-[12px] text-muted-foreground"
              title={row.remarks}
            >
              {row.remarks}
            </p>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Button asChild variant="ghost" className="h-7 gap-1 px-2 text-[12px] text-muted-foreground">
          <a
            href={monitorHref}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`Monitor ${row.name} in a new tab`}
          >
            <ClipboardList size={12} aria-hidden /> Monitor
          </a>
        </Button>
      </TableCell>
    </TableRow>
  );
}

/**
 * One module's submissions as a data table. Sized for the right-hand drawer,
 * with horizontal overflow handled inside the table wrapper.
 */
export function SubmissionTable({
  rows,
  total,
  page,
  onPageChange,
}: {
  rows: AdvisorySubmissionRow[];
  total: number;
  page: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {rows.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <PageEmptyCallout fit>
            <strong>No submissions yet.</strong> Advisees in this section will appear here
            once enrolled.
          </PageEmptyCallout>
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border border-border/70 bg-background/60">
          <Table className="text-[12px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-[12px] text-muted-foreground">Learner</TableHead>
                <TableHead className="text-[12px] text-muted-foreground">Status</TableHead>
                <TableHead className="text-[12px] text-muted-foreground">Submitted</TableHead>
                <TableHead className="text-[12px] text-muted-foreground">Answer</TableHead>
                <TableHead className="text-right text-[12px] text-muted-foreground">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <SubmissionRow key={row.key} row={row} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {total > 0 ? (
        <div className="border-t border-border/70 pt-2">
          <Pagination currentPage={page} totalItems={total} onPageChange={onPageChange} />
        </div>
      ) : null}
    </div>
  );
}
