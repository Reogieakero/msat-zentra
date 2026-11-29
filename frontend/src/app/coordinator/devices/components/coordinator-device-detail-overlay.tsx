"use client";

import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  Laptop,
  Monitor,
  Smartphone,
  Tablet,
  TabletSmartphone,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/side-panel";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { stageLabel } from "@/services/coordinator/labels";
import type { AdmDeviceRow } from "@/services/coordinator/coordinator.types";
import styles from "./coordinator-device-detail-overlay.module.css";

/** Device silhouette — mirrors the device card glyph. */
function DeviceGlyph({ type }: { type: string }) {
  const t = type.toLowerCase();
  if (t.includes("phone") || t.includes("mobile")) return <Smartphone />;
  if (t.includes("laptop") || t.includes("chromebook")) return <Laptop />;
  if (t.includes("desktop") || t.includes("monitor") || t.includes("pc"))
    return <Monitor />;
  if (t.includes("tablet") || t.includes("ipad")) return <Tablet />;
  return <TabletSmartphone />;
}

interface CoordinatorDeviceDetailOverlayProps {
  row: AdmDeviceRow | null;
  onClose: () => void;
  onRecordReturn: (row: AdmDeviceRow) => void;
}

/**
 * Full-record drawer for one device. Opens from a device card and lays the
 * whole record out as an information card — identity, status, device facts,
 * issue/return history and the notes — with the card's own actions in the
 * footer. Esc or the backdrop dismisses it.
 */
export function CoordinatorDeviceDetailOverlay({
  row,
  onClose,
  onRecordReturn,
}: CoordinatorDeviceDetailOverlayProps) {
  if (!row) return null;

  const issued = row.status === "issued";
  const overdue = issued && row.stage === "completion";

  return (
    <SidePanel
      open
      onClose={onClose}
      label={`Device record for ${row.student}`}
      width="md"
    >
      <div className={styles.card}>
        {/* Header band — status-coloured accent rail. */}
        <div
          className={styles.head}
          data-status={row.status}
          data-overdue={overdue || undefined}
        >
          <span className={styles.headGlyph} aria-hidden="true">
            <DeviceGlyph type={row.deviceType} />
          </span>
          <div className={styles.headText}>
            <p className={styles.eyebrow}>Device record</p>
            <p className={styles.headTitle}>{row.deviceType}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device record"
            className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
          >
            <X size={15} aria-hidden />
          </button>
        </div>

        <div className={styles.body}>
          {/* Learner identity + live status. */}
          <div className={styles.identity}>
            <StudentMascot
              name={row.student}
              seed={row.lrn}
              character={row.mascot ?? undefined}
              size={44}
            />
            <div className={styles.identityText}>
              <p className={styles.identityName} title={row.student}>
                {row.student}
              </p>
              <p className={styles.identityLrn}>{row.lrn || "No LRN on file"}</p>
            </div>
            <div className={styles.statusStack}>
              <span className={styles.statusText} data-status={row.status}>
                {issued ? "Issued" : "Returned"}
              </span>
              {overdue ? (
                <span className={styles.overdueTag}>
                  <TriangleAlert size={11} aria-hidden />
                  Overdue
                </span>
              ) : null}
            </div>
          </div>

          {/* Fact grid. */}
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Device</dt>
              <dd>{row.deviceType}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Serial number</dt>
              <dd className="tabular-nums">{row.deviceSerial || "—"}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Grade level</dt>
              <dd>{row.grade || "—"}</dd>
            </div>
            <div className={styles.fact}>
              <dt>ADM stage</dt>
              <dd title={stageLabel(row.stage)}>{stageLabel(row.stage)}</dd>
            </div>
            <div className={styles.fact}>
              <dt>
                <CalendarClock size={12} aria-hidden /> Issued
              </dt>
              <dd>
                {row.issuedDate}
                <span className={styles.factSub}>by {row.issuedBy}</span>
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>
                <CalendarClock size={12} aria-hidden /> Returned
              </dt>
              <dd>
                {row.returnedDate ?? "Not yet returned"}
                {issued ? (
                  <span className={styles.factSub}>Out with the learner</span>
                ) : null}
              </dd>
            </div>
          </dl>

          {/* Condition / remarks. */}
          <div className={styles.note}>
            <span className={styles.noteIcon} aria-hidden="true">
              <UserRound size={13} />
            </span>
            <div className={styles.noteBody}>
              <p className={styles.noteTitle}>Condition notes</p>
              <p className={styles.noteText}>
                {row.conditionNotes?.trim() || "No condition notes recorded."}
              </p>
            </div>
          </div>
        </div>

        {/* Footer actions — the same verbs as the device card. */}
        <div className={styles.actions}>
          {issued ? (
            <Button
              className="gap-1.5 text-xs"
              onClick={() => onRecordReturn(row)}
            >
              <ArrowRightLeft size={14} aria-hidden />
              Record return
            </Button>
          ) : (
            <Button className="gap-1.5 text-xs" onClick={onClose}>
              <CheckCircle2 size={14} aria-hidden />
              Done
            </Button>
          )}
        </div>
      </div>
    </SidePanel>
  );
}
