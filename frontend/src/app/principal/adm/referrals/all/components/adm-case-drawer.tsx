"use client";

import * as React from "react";
import { ArrowLeftRight, Check, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { SidePanel } from "@/components/ui/side-panel";
import { Spinner } from "@/components/ui/spinner";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import {
  ANECDOTAL_CATEGORY_COLORS,
  ANECDOTAL_CATEGORY_TONES,
  AnecdotalRecordKanbanCard,
} from "@/components/anecdotal/anecdotal-record-kanban-card";
import { eligibilityLabel, formStatusLabel, formStatusTone } from "@/lib/labels/status-tone";
import { formatManilaDateLong, formatManilaTime } from "@/lib/labels/datetime";
import type { AdmReferralForm, AdmReferralRow } from "@/services/principal/adm.types";
import { canReturn, isAwaitingSignature, stageLabel, type AdmCase } from "../../../adm";
import styles from "../all.module.css";

const FORM_TYPE_LABELS: Record<string, string> = {
  REFERRAL_FORM: "Referral",
  ANECDOTAL_REPORT: "Anecdotal",
  CERTIFICATION: "Certification",
  MINUTES_OF_MEETING: "Minutes",
  HV_FORM: "Home Visit",
  PRINCIPAL_SIGNAGE: "Principal signage",
};

/** Every linked form keeps the amber ADM folder, except the anecdotal report —
 *  that one keeps its record's own category colour. */
const FORM_FOLDER_COLOR = "#f59e0b";

function asCase(r: AdmReferralRow): AdmCase {
  return {
    id: r.id,
    student: r.student,
    lrn: r.lrn,
    grade: r.grade,
    section: r.section ?? "",
    stage: r.stage,
    eligibilityStatus: r.eligibilityStatus,
    meetingAttended: false,
    modulesSubmitted: 0,
    modulesTotal: 0,
    deviceIssued: false,
    preparedBy: r.preparedBy,
    datePrepared: r.datePrepared,
    approvedBy: r.approvedBy,
    approvalDate: r.approvalDate,
    forms: r.forms,
  };
}

/**
 * Endorsed-case detail drawer opened from a board row: identity, pipeline
 * facts, every linked form, and the sign/return actions.
 */
export function AdmCaseDrawer({
  row,
  onClose,
  actionId,
  onRequestSign,
  onRequestReturn,
  onOpenForm,
}: {
  row: AdmReferralRow | null;
  onClose: () => void;
  actionId: string | null;
  onRequestSign: (id: string) => void;
  onRequestReturn: (id: string) => void;
  onOpenForm: (f: AdmReferralForm, r: AdmReferralRow) => void;
}) {
  const awaiting = row ? isAwaitingSignature(asCase(row)) : false;
  const returned = row?.returnedAt !== null && row?.returnedAt !== undefined;
  const signed = row?.approvedBy != null;
  const busy = row !== null && actionId === row.id;
  const locked = actionId !== null;
  const forms = row?.forms ?? [];

  return (
    <SidePanel
      open={row !== null}
      onClose={onClose}
      label={row ? `${row.student} — ADM case` : "ADM case"}
      width="3xl"
      showCloseButton
    >
      {row ? (
        <div className="flex h-full min-h-0 flex-col">
          <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-4 py-3">
            <StudentMascot name={row.student} seed={row.lrn} size={36} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm leading-tight font-semibold text-foreground">
                {row.student}
              </h2>
              <p className="m-0 truncate font-mono text-[12px] tabular-nums text-muted-foreground">
                LRN {row.lrn}
                {row.section ? ` · ${row.section}` : ""} · Grade {row.grade}
              </p>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone="amber" label="Stage">
                {stageLabel(row.stage)}
              </Pill>
              <Pill label="Eligibility">
                {eligibilityLabel(row.eligibilityStatus)}
              </Pill>
              {returned ? (
                <Pill tone="red" label="Approval state">
                  Returned for revision
                </Pill>
              ) : signed ? (
                <Pill tone="green" label="Approval state">
                  Signed
                </Pill>
              ) : (
                <Pill tone="amber" label="Approval state">
                  Awaiting signature
                </Pill>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-2">
              <div className="flex min-w-0 flex-col gap-0.5 rounded-md border border-border bg-muted/30 px-3 py-2">
                <dt className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Prepared by
                </dt>
                <dd className="m-0 text-[13px] text-foreground">
                  {row.preparedBy || "—"}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 rounded-md border border-border bg-muted/30 px-3 py-2">
                <dt className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Date prepared
                </dt>
                <dd className="m-0 text-[13px] tabular-nums text-foreground">
                  {row.datePrepared || "—"}
                </dd>
              </div>
              {row.approvalDate || row.approvedAt ? (
                <div className="flex min-w-0 flex-col gap-0.5 rounded-md border border-border bg-muted/30 px-3 py-2">
                  <dt className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                    Signed on
                  </dt>
                  <dd className="m-0 text-[13px] tabular-nums text-foreground">
                    {row.approvedAt
                      ? `${formatManilaDateLong(row.approvedAt)} · ${formatManilaTime(row.approvedAt)}`
                      : row.approvalDate}
                  </dd>
                </div>
              ) : null}
              {returned ? (
                <div className="col-span-2 flex min-w-0 flex-col gap-0.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2">
                  <dt className="text-[12px] font-semibold tracking-[0.06em] text-destructive uppercase">
                    Returned {row.returnedAt}
                  </dt>
                  <dd className="m-0 text-[13px] text-foreground">
                    {row.returnReason ?? "No reason recorded."}
                  </dd>
                </div>
              ) : null}
            </dl>

            <section className="flex min-w-0 flex-col gap-2" aria-label="Linked forms">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                  <FileText size={14} aria-hidden />
                  Files
                </h3>
                <span className="text-[12px] text-muted-foreground">
                  {forms.length} form{forms.length === 1 ? "" : "s"}
                </span>
              </div>
              {forms.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {forms.map((f) => {
                    const isAnecdotal = f.formType === "ANECDOTAL_REPORT";
                    const category = row.anecdotalCategory ?? "behavioral";
                    const color = isAnecdotal
                      ? (ANECDOTAL_CATEGORY_COLORS[category] ?? FORM_FOLDER_COLOR)
                      : FORM_FOLDER_COLOR;
                    return (
                      <AnecdotalRecordKanbanCard
                        key={f.id}
                        category={category}
                        headerTitle={FORM_TYPE_LABELS[f.formType] ?? f.formType}
                        studentName={row.student}
                        mascotSeed={row.lrn}
                        lrn={row.lrn}
                        metaText={row.section || "—"}
                        metaTitle={`${row.lrn}${row.section ? ` · ${row.section}` : ""}`}
                        metaLabel="Section"
                        fileName={f.uploadedAt ? f.uploadedAt.slice(0, 10) : f.title}
                        fileTag={formStatusLabel(f.status)}
                        headerRight={
                          <Pill tone={formStatusTone(f.status)} label="Form status">
                            {formStatusLabel(f.status)}
                          </Pill>
                        }
                        categoryColor={color}
                        folderColor={color}
                        tone={isAnecdotal ? (ANECDOTAL_CATEGORY_TONES[category] ?? 1) : 1}
                        layout="horizontal"
                        openLabel={`Open ${f.title} report`}
                        onOpen={() => onOpenForm(f, row)}
                      />
                    );
                  })}
                </div>
              ) : (
                <p className={styles.previewEmpty}>
                  No forms linked to this endorsement.
                </p>
              )}
            </section>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3">
            {canReturn(asCase(row)) && !returned ? (
              <Button
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[12px] [&_svg]:size-3"
                disabled={locked}
                onClick={() => onRequestReturn(row.id)}
              >
                <ArrowLeftRight aria-hidden />
                Return for revision
              </Button>
            ) : null}
            {awaiting ? (
              <Button
                size="sm"
                className="h-6 px-2 text-[12px] [&_svg]:size-3"
                disabled={locked}
                aria-busy={busy || undefined}
                onClick={() => onRequestSign(row.id)}
              >
                {busy ? <Spinner aria-hidden /> : <Check aria-hidden />}
                Sign &amp; approve
              </Button>
            ) : null}
          </footer>
        </div>
      ) : null}
    </SidePanel>
  );
}
