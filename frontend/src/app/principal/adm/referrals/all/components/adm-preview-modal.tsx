"use client";
import { ArrowUpRight, FileText, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KanbanOverlay } from "@/components/ui/kanban-overlay";
import { formatDate } from "@/lib/labels/datetime";
import type { AdmReferralForm } from "@/services/principal/adm.types";
import styles from "../all.module.css";

const FORM_TYPE_LABELS: Record<string, string> = {
  REFERRAL_FORM: "Referral",
  ANECDOTAL_REPORT: "Anecdotal",
  CERTIFICATION: "Certification",
  MINUTES_OF_MEETING: "Minutes",
  HV_FORM: "Home Visit",
  PRINCIPAL_SIGNAGE: "Principal signage",
};

function fileHref(fileUrl: string): string {
  if (/^(https?:|data:)/i.test(fileUrl)) return fileUrl;
  const base = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");
  return `${base}/${fileUrl.replace(/^\//, "")}`;
}
const isImageFile = (url: string) =>
  /^data:image\//i.test(url) || /\.(png|jpe?g|gif|webp|svg)(\?|#|$)/i.test(url);
const isPdfFile = (url: string) => /\.pdf(\?|#|$)/i.test(url);

export interface AdmPreviewState {
  form: AdmReferralForm;
  student: string;
  lrn: string;
  anecdotalRecordId: string | null;
}

/**
 * Linked-form preview: one quiet sheet with the document type, upload date,
 * notes and the attached file. The case identity stays on the drawer behind it,
 * so this overlay carries no repeated student header.
 */
export function AdmPreviewModal({
  preview,
  onClose,
  onOpenOfficial,
}: {
  preview: AdmPreviewState | null;
  onClose: () => void;
  onOpenOfficial: (anecdotalRecordId: string) => void;
}) {
  const form = preview?.form;
  const typeLabel = form
    ? (FORM_TYPE_LABELS[form.formType] ?? form.title)
    : "";

  return (
    <KanbanOverlay
      open={preview !== null}
      onClose={onClose}
      title={form?.title ?? "Report"}
      icon={
        <span
          className="flex h-6 w-6 items-center justify-center rounded-md border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          aria-hidden
        >
          <FileText size={13} />
        </span>
      }
      width="lg"
      footer={
        preview ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 pb-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Paperclip className="size-3.5" aria-hidden />
              {preview.form.fileUrl ? "Attachment on file" : "No file attached"}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {preview.anecdotalRecordId ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    preview.anecdotalRecordId &&
                    onOpenOfficial(preview.anecdotalRecordId)
                  }
                >
                  Open official anecdotal form
                  <ArrowUpRight aria-hidden />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null
      }
    >
      {preview ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
            <span className="font-medium text-foreground">{typeLabel}</span>
            <span aria-hidden>·</span>
            <span className="tabular-nums">
              Uploaded{" "}
              {preview.form.uploadedAt
                ? formatDate(preview.form.uploadedAt.slice(0, 10))
                : "—"}
            </span>
          </div>

          {preview.form.notes?.trim() ? (
            <p className="m-0 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground">
              {preview.form.notes.trim()}
            </p>
          ) : null}

          <div className="flex flex-col gap-2">
            <span className={styles.previewLabel}>Preview</span>
            {preview.form.fileUrl ? (
              isImageFile(preview.form.fileUrl) ? (
                <figure className={styles.previewCanvas}>
                  <img
                    src={fileHref(preview.form.fileUrl)}
                    alt={`${preview.form.title} attachment`}
                    className={styles.previewImg}
                  />
                </figure>
              ) : isPdfFile(preview.form.fileUrl) ? (
                <iframe
                  src={fileHref(preview.form.fileUrl)}
                  title={`${preview.form.title} attachment`}
                  className={styles.previewDoc}
                />
              ) : (
                <a
                  href={fileHref(preview.form.fileUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.previewLink}
                >
                  <FileText className="size-3.5" aria-hidden />
                  Open attached file
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </a>
              )
            ) : (
              <div className="flex min-h-24 items-center justify-center rounded-md border border-dashed border-border bg-muted/20 px-4 py-6 text-center">
                <p className="m-0 text-[12px] text-muted-foreground">
                  No file attached to this report.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </KanbanOverlay>
  );
}
