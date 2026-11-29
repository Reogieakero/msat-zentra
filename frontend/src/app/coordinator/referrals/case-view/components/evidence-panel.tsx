"use client";
import {
  ChevronRight,
  ClipboardList,
  FileText,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AnecdotalRecordKanbanCard } from "@/components/anecdotal/anecdotal-record-kanban-card";
import { Pill } from "@/components/ui/pill";
import {
  friendlyWords,
} from "@/services/coordinator/labels";
import type {
  AdmFormRef,
  CoordinatorCaseDetail,
} from "@/services/coordinator/coordinator.types";
import type { CaseStepId } from "../case-steps";
import { FORM_LABELS } from "../../components/coordinator-referrals-constants";
import styles from "../case-page.module.css";
export function EvidencePanel({
  d,
  activeTab,
  referral,
  anecdotal,
  anecdotalLocked,
  hasAttendedMeeting,
  onOpenGcForm,
  onOpenAnecdotal,
  onOpenEndorsedNotice,
  onSeeDetails,
}: {
  d: CoordinatorCaseDetail;
  activeTab: CaseStepId;
  referral: CoordinatorCaseDetail["referral"];
  anecdotal: CoordinatorCaseDetail["anecdotal"];
  anecdotalLocked: boolean;
  gcLoading: boolean;
  hasAttendedMeeting: boolean;
  onOpenGcForm: () => void;
  onOpenAnecdotal: (id: string) => void;
  onOpenEndorsedNotice: () => void;
  onSeeDetails: (f: AdmFormRef) => void;
}) {
  if (activeTab === "anecdotal") {
    return anecdotal ? (
      <AnecdotalRecordKanbanCard
        category={anecdotal.category}
        headerTitle="GCForm-01"
        studentName={d.student}
        metaText={d.lrn}
        metaTitle={`${d.lrn} · ${anecdotal.section}`}
        fileName={`OCForm-01_${anecdotal.observationDate}`}
        fileTag={friendlyWords(anecdotal.category)}
        folderAlign="start"
        headerRight={
          anecdotalLocked ? (
            <Badge variant="outline" className="shrink-0 rounded-md">
              Locked
            </Badge>
          ) : undefined
        }
        openLabel={
          anecdotalLocked
            ? `Anecdotal report for ${d.student} is locked awaiting the Principal's signature`
            : `Open ${d.student}'s anecdotal report file (GCForm-01)`
        }
        onOpen={() =>
          anecdotalLocked ? onOpenEndorsedNotice() : onOpenAnecdotal(anecdotal.id)
        }
      />
    ) : (
      <p className={styles.muted}>No anecdotal write-up on file.</p>
    );
  }
  if (activeTab === "referral") {
    return referral && anecdotal ? (
      <AnecdotalRecordKanbanCard
        category={anecdotal.category}
        headerTitle="GCForm-03"
        studentName={d.student}
        metaText={d.lrn}
        metaTitle={`${d.lrn} · ${anecdotal.section}`}
        fileName={`GCForm-03_${anecdotal.observationDate}`}
        fileTag={friendlyWords(anecdotal.category)}
        folderAlign="start"
        categoryColor="#f59e0b"
        folderColor="#f59e0b"
        tone={1}
        openLabel={`Open the GCForm-03 referral form file for ${d.student}`}
        onOpen={() => onOpenGcForm()}
      />
    ) : (
      <p className={styles.muted}>No referral form on file.</p>
    );
  }
  if (activeTab === "evidence") {
    const chain = [
      {
        key: "referral",
        label: "Referral form",
        hint: "GCForm-03 · reason for referral and endorsement",
        next: "File the endorsed referral form to start the evidence chain.",
        ok: referral !== null,
        icon: FileText,
      },
      {
        key: "anecdotal",
        label: "Anecdotal report",
        hint: "GCForm-01 · observation and incident write-up",
        next: "Attach the anecdotal report from the observing teacher.",
        ok: anecdotal !== null,
        icon: ClipboardList,
      },
      {
        key: "meeting",
        label: "Parent meeting",
        hint: "Attendance, minutes, logbook ref and documents",
        next: "Log the parent meeting outcome and attendance details.",
        ok: hasAttendedMeeting,
        icon: Users,
      },
    ];
    const hasForms = d.forms.length > 0;
    const showChain = !hasForms;
    const onFile = showChain
      ? chain.filter((c) => c.ok).length
      : d.forms.filter((f) => f.status === "verified").length;
    const total = showChain ? chain.length : d.forms.length;
    const complete = total > 0 && onFile === total;
    const percent = total > 0 ? Math.round((onFile / total) * 100) : 0;
    const emptyNote =
      d.kind === "referral"
        ? "No learner profile yet — create one to start collecting evidence."
        : "No forms recorded yet.";

    return (
      <div className={styles.panel}>
        <div className={styles.evidenceHead}>
          <div className={styles.evidenceHeadText}>
            <h2 className={styles.cardTitle}>Evidence chain</h2>
            <p className={styles.evidenceHeadHint}>
              Everything the case needs before it can be certified.
            </p>
          </div>
          {total > 0 ? (
            <Pill tone={complete ? "green" : "amber"} label="Evidence on file">
              {onFile}/{total} on file
            </Pill>
          ) : null}
        </div>

        {total > 0 ? (
          <div
            className={styles.evidenceProgress}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={onFile}
            aria-label="Evidence collection progress"
          >
            <div className={styles.evidenceProgressTrack}>
              <span
                className={styles.evidenceProgressFill}
                data-complete={complete ? "true" : "false"}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className={styles.evidenceProgressText}>
              {complete
                ? "All evidence collected — ready for certification."
                : `${total - onFile} document${total - onFile === 1 ? "" : "s"} still needed before certification.`}
            </p>
          </div>
        ) : null}

        {showChain ? (
          d.kind === "referral" && hasAttendedMeeting ? (
            <ul className={styles.evidenceChain}>
              {chain.map(({ key, label, hint, next, ok, icon: Icon }, index) => (
                <li key={key} className={styles.evidenceChainStep}>
                  <span className={styles.evidenceStepRail} aria-hidden>
                    <span
                      className={styles.evidenceChainIcon}
                      data-ok={ok ? "true" : "false"}
                    >
                      <Icon size={15} />
                    </span>
                    {index < chain.length - 1 ? (
                      <span className={styles.evidenceStepLine} />
                    ) : null}
                  </span>
                  <div className={styles.evidenceChainCard}>
                    <span className={styles.evidenceChainTop}>
                      <span className={styles.evidenceChainLabel}>{label}</span>
                      <Pill tone={ok ? "green" : "amber"}>
                        {ok ? "On file" : "Needed"}
                      </Pill>
                    </span>
                    <span className={styles.evidenceChainHint}>{hint}</span>
                    {!ok ? (
                      <span className={styles.evidenceChainNext}>{next}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.headerNote}>{emptyNote}</p>
          )
        ) : (
          <ul className={styles.evidenceChain}>
            {d.forms.map((f) => {
              const ok = f.status === "verified";
              const label =
                FORM_LABELS[f.formType] ?? friendlyWords(f.formType);
              const tone = ok
                ? "green"
                : f.status === "pending"
                  ? "neutral"
                  : "amber";
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    className={styles.evidenceChainRow}
                    onClick={() => onSeeDetails(f)}
                    aria-label={`See details for ${label}`}
                  >
                    <span
                      className={styles.evidenceChainIcon}
                      data-ok={ok ? "true" : "false"}
                      aria-hidden
                    >
                      <FileText size={15} />
                    </span>
                    <span className={styles.evidenceChainText}>
                      <span className={styles.evidenceChainLabel}>
                        {label}
                      </span>
                      <span className={styles.evidenceChainHint}>
                        Submitted form · open to review the full record
                      </span>
                    </span>
                    <Pill tone={tone} label="Form status">
                      {friendlyWords(f.status)}
                    </Pill>
                    <ChevronRight
                      size={15}
                      className={styles.evidenceChainChevron}
                      aria-hidden
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }
  return null;
}
