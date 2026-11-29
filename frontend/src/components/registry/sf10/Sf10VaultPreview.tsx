"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { InsightCallout } from "@/components/ui/insight-callout";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { formatGrade, formatSection } from "@/lib/utils";
import { formatManilaDateLong, formatManilaTime } from "@/lib/labels/datetime";
import {
  fetchSf10Submission,
  fetchSf10SubmissionPreview,
} from "@/services/registry/sf10.service";

/**
 * Full-page preview of one approved SF10 original (`/{desk}/sf10/vault/{id}`).
 * Clicking a vault folder lands here instead of opening the review drawer, so
 * the render gets the whole page. The API serves an XLSX render as a PDF; the
 * blob is shown in place because an iframe cannot carry the bearer token.
 */
export function Sf10VaultPreview({ desk }: { desk: "registrar" | "record-keeper" }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = React.useMemo(() => decodeURIComponent(params.id), [params.id]);

  const submission = useQuery({
    queryKey: [`${desk}-sf10`, "submission", id],
    queryFn: () => fetchSf10Submission(id),
    staleTime: 60_000,
  });

  const render = useQuery({
    queryKey: [`${desk}-sf10`, "submission-render", id],
    queryFn: ({ signal }) => fetchSf10SubmissionPreview(id, signal),
    staleTime: 5 * 60_000,
    retry: 0,
  });

  const fileUrl = React.useMemo(
    () => (render.data ? URL.createObjectURL(render.data) : null),
    [render.data],
  );
  React.useEffect(
    () => () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    },
    [fileUrl],
  );

  const row = submission.data;
  const name = row?.learnerName ?? "Unnamed learner";

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          SF10 Vault
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/${desk}/sf10/vault`)}
        >
          <ChevronLeft className="mr-1" aria-hidden />
          Back to vault
        </Button>
      </div>

      {submission.isPending ? (
        <Skeleton className="h-20 rounded-md" />
      ) : submission.isError || !row ? (
        <InsightCallout role="status" className="w-full max-w-xl text-left">
          This SF10 entry could not be loaded. Go back to the vault and try again.
        </InsightCallout>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card px-3 py-2.5">
          <StudentMascot name={name} seed={row.lrn} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h1
                className="truncate text-sm font-semibold leading-tight text-foreground"
                title={name}
              >
                {name}
              </h1>
              <Pill tone="green">Approved</Pill>
              <Pill tone="blue" className="tabular-nums">
                v{row.versionNumber}
              </Pill>
            </div>
            <p className="mt-0.5 truncate font-mono text-[12px] tabular-nums text-muted-foreground">
              LRN {row.lrn}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
              <span>
                Section:{" "}
                <span className="font-medium text-foreground">
                  {row.sectionName ? formatSection(row.sectionName) : "Not assigned"}
                </span>
              </span>
              <span aria-hidden className="text-border">
                |
              </span>
              <span>
                Grade level:{" "}
                <span className="font-medium text-foreground">
                  {row.gradeLevel ? formatGrade(row.gradeLevel) : "—"}
                </span>
              </span>
              <span aria-hidden className="text-border">
                |
              </span>
              <span>
                Term:{" "}
                <span className="font-medium text-foreground">
                  {row.termNumber ? `Term ${row.termNumber}` : "—"}
                </span>
              </span>
              <span aria-hidden className="text-border">
                |
              </span>
              <span>
                School year:{" "}
                <span className="font-medium text-foreground">
                  {row.schoolYearName ?? "—"}
                </span>
              </span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-[12px] text-muted-foreground">
            <span>
              Approved{" "}
              <span className="tabular-nums text-foreground">
                {row.reviewedAt ? formatManilaDateLong(row.reviewedAt) : "—"}
              </span>
            </span>
            <span className="truncate" title={row.adviserName}>
              Sent by {row.adviserName}
            </span>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-md border border-border bg-card">
        {render.isPending ? (
          <div className="flex h-[70vh] flex-col items-center justify-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 size={18} className="animate-spin" aria-hidden />
            Preparing the render…
          </div>
        ) : render.isError || !fileUrl ? (
          <div className="flex h-[40vh] flex-col items-center justify-center gap-2 px-4 text-center">
            <p className="text-[12px] text-muted-foreground">
              This render could not be shown. Open the stored file instead.
            </p>
            {row ? (
              <Button asChild variant="outline" size="sm" className="gap-1 px-2.5 text-[12px]">
                <a href={row.fileUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={12} aria-hidden />
                  Open original file
                </a>
              </Button>
            ) : null}
          </div>
        ) : (
          <iframe
            src={fileUrl}
            title={`${name} — SF10 render`}
            className="h-[calc(100vh-13.5rem)] min-h-[420px] w-full"
          />
        )}
      </div>

      {row ? (
        <p className="text-[12px] text-muted-foreground">
          Sent {formatManilaDateLong(row.createdAt)} {formatManilaTime(row.createdAt)} ·{" "}
          {row.subjects.length} extracted subject{row.subjects.length === 1 ? "" : "s"}
        </p>
      ) : null}
    </section>
  );
}
