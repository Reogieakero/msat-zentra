"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarPlus,
  History,
  Loader2,
  Share2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDock } from "@/components/dock/dock-store";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { Pill, type PillTone } from "@/components/ui/pill";
import { SidePanel } from "@/components/ui/side-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { PrivacyNoticeDialog } from "@/components/privacy-notice-dialog";
import { AnecdotalRecordKanbanCard } from "@/components/anecdotal/anecdotal-record-kanban-card";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { OcForm01PreviewDialog } from "@/components/ocform01/OcForm01PreviewDialog";
import { fetchOcForm01Detail } from "@/components/ocform01/ocform01";
import type { OcForm01Detail } from "@/components/ocform01/ocform01";
import { GcForm03PreviewDialog } from "@/app/guidance/adm/components/GcForm03PreviewDialog";
import { buildGcForm03Data } from "@/services/guidance/gcform03.service";
import { apiClient } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/errors";
import { toast } from "@/components/ui/sonner";
import {
  admCaseStatusVariant,
  deriveAdmCaseStatus,
  endorsementRecommendation,
  friendlyWords,
} from "@/services/coordinator/labels";
import { fetchCoordinatorCaseDetail } from "@/services/coordinator/cases.service";
import type {
  AdmCaseRow,
  AdmFormRef,
} from "@/services/coordinator/coordinator.types";
import type { HistoryTarget } from "../../components/CaseHistoryDialog";
import { historyTargetFor } from "../../components/CaseHistoryDialog";
import { isBookableRow, isClosedCase } from "./coordinator-referrals-interpretation";
import { CoordinatorReferralsCreateDialog } from "./coordinator-referrals-create-dialog";
import { CertificationSheet } from "../case-view/certification-sheet";
import type { CertSheetContext } from "../case-view/certification-sheet";
import { EvidenceDetailsDialog } from "../case-view/evidence-details-dialog";
import { EvidencePanel } from "../case-view/components/evidence-panel";
import { MeetingsPanel } from "../case-view/components/meetings-panel";
import { CertifyPanel } from "../case-view/components/certify-panel";
import { CoordinatorCaseAcademicsPanel } from "./coordinator-case-academics";
import {
  EligibilityChecklistCard,
  deriveChecklist,
} from "../case-view/eligibility-checklist-card";
import styles from "./coordinator-referral-detail-overlay.module.css";

const STATUS_TONE: Record<ReturnType<typeof admCaseStatusVariant>, PillTone> = {
  amber: "amber",
  success: "green",
  default: "blue",
  destructive: "red",
  secondary: "violet",
  outline: "neutral",
  red: "red",
};

/** Maps the case-status variant onto the header accent rail. */
const ACCENT: Record<ReturnType<typeof admCaseStatusVariant>, string> = {
  amber: "amber",
  success: "green",
  default: "blue",
  destructive: "red",
  secondary: "violet",
  outline: "neutral",
  red: "red",
};

type DetailTab = "forms" | "academics" | "meetings" | "evidence" | "certify";

type TabTone = "amber" | "blue" | "green" | "neutral";

const DETAIL_TABS: { value: DetailTab; label: string; tone: TabTone }[] = [
  { value: "forms", label: "Forms", tone: "amber" },
  { value: "academics", label: "Academics", tone: "blue" },
  { value: "meetings", label: "Parent meeting", tone: "neutral" },
  { value: "evidence", label: "Evidence", tone: "neutral" },
  { value: "certify", label: "Certification", tone: "green" },
];

interface CoordinatorReferralDetailOverlayProps {
  row: AdmCaseRow | null;
  now: number;
  bookPendingId: string | null;
  onClose: () => void;
  onHistory: (target: HistoryTarget) => void;
  onBook: (row: AdmCaseRow) => void;
}

/**
 * Full-record ADM referral drawer. Opens from a table row and keeps the whole
 * case in one panel — learner identity, case status, and a glass-tag filter
 * for the case documents: GCForm-01, GCForm-03, parent meetings, the evidence
 * chain and certification, with the row's own actions in the footer.
 */
export function CoordinatorReferralDetailOverlay(
  props: CoordinatorReferralDetailOverlayProps,
) {
  const { row } = props;
  if (!row) return null;
  return <CoordinatorReferralDetailDrawer {...props} row={row} />;
}

function CoordinatorReferralDetailDrawer({
  row,
  now,
  bookPendingId,
  onClose,
  onHistory,
  onBook,
}: CoordinatorReferralDetailOverlayProps & { row: AdmCaseRow }) {
  const queryClient = useQueryClient();
  const dock = useDock();
  const detailQuery = useQuery({
    // Same key the case page uses, so the drawer and the page share a cache.
    queryKey: ["coordinator-case", row.id],
    queryFn: ({ signal }) => fetchCoordinatorCaseDetail(row.id, signal),
    staleTime: 30_000,
  });
  const detail = detailQuery.data ?? null;
  const [tab, setTab] = React.useState<DetailTab>("forms");
  const [meetingIdx, setMeetingIdx] = React.useState<number | null>(null);
  const [anecdotalPreviewId, setAnecdotalPreviewId] = React.useState<
    string | null
  >(null);
  const [gcOpen, setGcOpen] = React.useState(false);
  const [gcLoading, setGcLoading] = React.useState(false);
  const [gcData, setGcData] = React.useState<ReturnType<
    typeof buildGcForm03Data
  > | null>(null);
  const [evidenceTarget, setEvidenceTarget] = React.useState<AdmFormRef | null>(
    null,
  );
  const [certSheetOpen, setCertSheetOpen] = React.useState(false);
  const [createTarget, setCreateTarget] = React.useState<AdmCaseRow | null>(
    null,
  );
  // A closed (cancelled/rejected) case keeps its anecdotal + referral records
  // private; clicking either one explains that instead of opening the file.
  const [privateNoticeOpen, setPrivateNoticeOpen] = React.useState(false);

  const caseStatus = deriveAdmCaseStatus(
    row.stage,
    row.eligibilityStatus,
    row.approvedBy,
    row.referralStatus,
  );
  const variant = admCaseStatusVariant(caseStatus.key);
  const meeting = row.meeting ?? null;
  const openMeeting =
    meeting && !meeting.attended && !meeting.parentConfirmedAt ? meeting : null;
  const bookingThis = bookPendingId === row.id;
  const caseClosed = isClosedCase(row);
  const bookable = isBookableRow(row);

  const openPrivateNotice = () => setPrivateNoticeOpen(true);
  const bookCase = () => {
    if (caseClosed) return;
    onBook(row);
  };

  const anecdotal = detail?.anecdotal ?? null;
  const referral = detail?.referral ?? null;
  const orderedMeetings = React.useMemo(
    () =>
      [...(detail?.meetings ?? [])].sort((a, b) =>
        b.meetingDatetime.localeCompare(a.meetingDatetime),
      ),
    [detail?.meetings],
  );
  const latestMeetingId = React.useMemo(() => {
    let latestId: string | null = null;
    let latestAt = -Infinity;
    for (const mtg of detail?.meetings ?? []) {
      const t = new Date(mtg.meetingDatetime).getTime();
      if (Number.isFinite(t) && t >= latestAt) {
        latestAt = t;
        latestId = mtg.id;
      }
    }
    return latestId;
  }, [detail?.meetings]);

  const hasAttendedMeeting = (detail?.meetings ?? []).some((m) => m.attended);
  const anecdotalLocked =
    !!detail &&
    detail.stage === "principal_approval" &&
    !detail.approvedBy &&
    detail.eligibilityStatus === "eligible";
  const hasCertification = (detail?.forms ?? []).some(
    (f) => f.formType === "CERTIFICATION" && f.status === "verified",
  );
  const profileCertifiable =
    (detail?.kind === "profile" &&
      [
        "anecdotal",
        "consultation",
        "meeting_parents",
        "home_visitation",
        "certification",
      ].includes(detail.stage)) ||
    false;
  const certContext: CertSheetContext | null =
    detail?.kind === "profile" && detail.profileId
      ? {
          profileId: detail.profileId,
          student: detail.student,
          lrn: detail.lrn,
          grade: detail.grade,
          hasReferral: detail.referral !== null,
          hasAnecdotal: detail.anecdotal !== null,
          meetingAttended: hasAttendedMeeting,
        }
      : null;
  const checklist = deriveChecklist({
    hasReferral: referral !== null,
    hasAnecdotal: anecdotal !== null,
    meetingAttended: hasAttendedMeeting,
    hasMinutes: (detail?.forms ?? []).some(
      (f) => f.formType === "MINUTES_OF_MEETING",
    ),
    hasHomeVisit: (detail?.forms ?? []).some((f) => f.formType === "HV_FORM"),
    hasCertification,
  });

  const createProfile = useMutation({
    mutationFn: async ({
      referralId,
    }: {
      referralId: string;
      taskId: string | null;
    }) => {
      await apiClient.post("/api/adm/profiles", { referralId });
    },
    onSuccess: (_data, vars) => {
      setCreateTarget(null);
      if (vars.taskId) dock.completeTask(vars.taskId);
      toast.success({
        title: "Learner profile created",
        description: "The certification can now be filed against the profile.",
      });
      void detailQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["coordinator-referrals"] });
      void queryClient.invalidateQueries({ queryKey: ["coordinator-dashboard"] });
    },
    onError: (err, vars) => {
      if (vars.taskId) dock.failTask(vars.taskId, apiErrorMessage(err));
      toast.error({
        title: "Could not create profile",
        description: apiErrorMessage(err),
      });
    },
  });

  const refetchCase = React.useCallback(() => {
    void detailQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: ["coordinator-referrals"] });
  }, [detailQuery, queryClient]);

  // A booking/reschedule made from the footer updates the list row first; when
  // its meeting summary changes, pull the case detail so the meetings tab and
  // the certification gate match without closing the drawer.
  const meetingKey = `${row.meeting?.id ?? ""}|${row.meeting?.datetime ?? ""}|${
    row.meeting?.attended ? "1" : "0"
  }|${row.meeting?.parentConfirmedAt ?? ""}`;
  const lastMeetingKey = React.useRef(meetingKey);
  React.useEffect(() => {
    if (lastMeetingKey.current === meetingKey) return;
    lastMeetingKey.current = meetingKey;
    void detailQuery.refetch();
  }, [meetingKey, detailQuery]);

  async function openGcForm() {
    if (gcLoading || !detail?.referral || !detail?.anecdotal) return;
    if (gcData) {
      setGcOpen(true);
      return;
    }
    setGcLoading(true);
    try {
      let report: OcForm01Detail | null = null;
      try {
        report = await fetchOcForm01Detail(detail.anecdotal.id);
      } catch {
        report = null;
      }
      const data = buildGcForm03Data(
        {
          student: detail.student,
          grade: detail.grade,
          section: detail.anecdotal.section,
          category: detail.anecdotal.category,
          anecdotalExcerpt: detail.anecdotal.descriptionOfIncident,
          reason: detail.referral.reason,
          recommendations: detail.anecdotal.recommendations ?? undefined,
          referredBy: detail.referral.referredBy,
          date: detail.anecdotal.observationDate,
        },
        report,
        endorsementRecommendation(detail.referral.notes) ?? "",
      );
      if (detail.datePrepared) {
        data.receivedDate = detail.datePrepared;
        data.counselorDate = detail.datePrepared;
      }
      setGcData(data);
      setGcOpen(true);
    } finally {
      setGcLoading(false);
    }
  }

  function seeEvidenceDetails(form: AdmFormRef) {
    // The referral form (GCForm-03) stays readable after a case is closed — only
    // the anecdotal report (GCForm-01) is kept private.
    if (form.formType === "REFERRAL_FORM" && referral && anecdotal) {
      void openGcForm();
      return;
    }
    if (caseClosed) {
      openPrivateNotice();
      return;
    }
    if (form.formType === "ANECDOTAL_REPORT" && anecdotal) {
      if (anecdotalLocked) {
        toast.info({
          title: "Anecdotal report locked",
          description:
            "The report can be opened once the Principal signs or returns the case.",
        });
      } else {
        setAnecdotalPreviewId(anecdotal.id);
      }
      return;
    }
    setEvidenceTarget(form);
  }

  const pending = detailQuery.isPending;
  const failed = detailQuery.isError && !detail;

  const renderEvidence = (
    activeTab: "referral" | "anecdotal" | "evidence",
  ) => (
    <EvidencePanel
      d={detail as NonNullable<typeof detail>}
      activeTab={activeTab}
      referral={referral}
      anecdotal={anecdotal}
      anecdotalLocked={anecdotalLocked}
      gcLoading={gcLoading}
      hasAttendedMeeting={hasAttendedMeeting}
      onOpenGcForm={() => void openGcForm()}
      onOpenAnecdotal={(id) =>
        caseClosed ? openPrivateNotice() : setAnecdotalPreviewId(id)
      }
      onOpenEndorsedNotice={() =>
        toast.info({
          title: "Case endorsed",
          description:
            "The anecdotal report can't be opened until the Principal signs or returns the case.",
        })
      }
      onSeeDetails={seeEvidenceDetails}
    />
  );

  const tabBody = (() => {
    if (pending) {
      // Mirror the Forms tab's two folder cards so the drawer settles into its
      // real shape instead of a generic stack of bars.
      return (
        <ShimmerGroup>
          <div className={styles.formsGrid} aria-hidden="true">
            {[0, 1].map((i) => (
              <div key={i} className={styles.formCardSkel}>
                <div className={styles.formHeadSkel}>
                  <Skeleton className={styles.formHeadTitle} />
                  <Skeleton className={styles.formHeadBadge} />
                </div>
                <div className={styles.formBodySkel}>
                  <div className={styles.formIdentitySkel}>
                    <Skeleton className={styles.formMascotSkel} />
                    <div className={styles.formIdentityCopy}>
                      <Skeleton className={styles.formNameSkel} />
                      <Skeleton className={styles.formMetaSkel} />
                    </div>
                  </div>
                  <Skeleton className={styles.formFolderSkel} />
                </div>
              </div>
            ))}
          </div>
        </ShimmerGroup>
      );
    }

    if (failed || !detail) {
      return (
        <div className={styles.tabError} role="alert">
          <p>We couldn&apos;t load the case file for this drawer.</p>
          <Button
            size="sm"
            variant="outline"
            disabled={detailQuery.isRefetching}
            onClick={() => void detailQuery.refetch()}
          >
            {detailQuery.isRefetching ? "Loading…" : "Try again"}
          </Button>
        </div>
      );
    }

    if (tab === "forms") {
      return (
        <div className={styles.formsGrid}>
          {anecdotal ? (
            <AnecdotalRecordKanbanCard
              category={anecdotal.category}
              headerTitle="GCForm-01"
              studentName={detail.student}
              mascotSeed={row.lrn}
              mascotCharacter={row.mascot ?? undefined}
              fileName={`OCForm-01_${anecdotal.observationDate}`}
              fileTag={friendlyWords(anecdotal.category)}
              folderAlign="start"
              headerRight={
                caseClosed || anecdotalLocked ? (
                  <Badge variant="outline" className="shrink-0 rounded-md">
                    Locked
                  </Badge>
                ) : undefined
              }
              openLabel={
                caseClosed
                  ? `Anecdotal report for ${detail.student} is kept private because the case is finished`
                  : anecdotalLocked
                    ? `Anecdotal report for ${detail.student} is locked awaiting the Principal's signature`
                    : `Open ${detail.student}'s anecdotal report file (GCForm-01)`
              }
              onOpen={() => {
                if (caseClosed) {
                  openPrivateNotice();
                } else if (anecdotalLocked) {
                  toast.info({
                    title: "Case endorsed",
                    description:
                      "The anecdotal report can't be opened until the Principal signs or returns the case.",
                  });
                } else {
                  setAnecdotalPreviewId(anecdotal.id);
                }
              }}
            />
          ) : (
            <p className={styles.formEmpty}>No anecdotal write-up on file.</p>
          )}
          {referral && anecdotal ? (
            <AnecdotalRecordKanbanCard
              category={anecdotal.category}
              headerTitle="GCForm-03"
              studentName={detail.student}
              mascotSeed={row.lrn}
              mascotCharacter={row.mascot ?? undefined}
              fileName={`GCForm-03_${anecdotal.observationDate}`}
              fileTag={friendlyWords(anecdotal.category)}
              folderAlign="start"
              categoryColor="#f59e0b"
              folderColor="#f59e0b"
              tone={1}
              openLabel={`Open the GCForm-03 referral form file for ${detail.student}`}
              onOpen={() => void openGcForm()}
            />
          ) : (
            <p className={styles.formEmpty}>No referral form on file.</p>
          )}
        </div>
      );
    }

    if (tab === "academics") {
      return (
        <CoordinatorCaseAcademicsPanel
          academics={detail.academics ?? null}
          student={detail.student}
          lrn={detail.lrn}
          section={detail.section}
          grade={detail.grade}
        />
      );
    }

    if (tab === "evidence") {
      return renderEvidence("evidence");
    }

    if (tab === "meetings") {
      return (
        <MeetingsPanel
          orderedMeetings={orderedMeetings}
          latestMeetingId={latestMeetingId}
          now={now}
          meetingIdx={meetingIdx}
          onMeetingIdx={(idx) => setMeetingIdx(idx)}
          onChanged={refetchCase}
          onAttendedConfirmed={() => {
            refetchCase();
            setTab("certify");
          }}
          onBook={bookCase}
          allowBook={!caseClosed}
        />
      );
    }

    return (
      <>
        <CertifyPanel
          d={detail}
          hasCertification={hasCertification}
          hasAttendedMeeting={hasAttendedMeeting}
          profileCertifiable={profileCertifiable}
          createPending={createProfile.isPending}
          preparingProfile={false}
          caseClosed={caseClosed}
          onCreateProfile={(d) => {
            if (caseClosed || !d.referralId || createProfile.isPending) return;
            const attended =
              d.meetings.find((m) => m.attended) ?? d.meetings[0] ?? null;
            setCreateTarget({
              id: `referral:${d.referralId}`,
              lrn: d.lrn,
              student: d.student,
              grade: d.grade,
              stage: d.stage,
              eligibilityStatus: d.eligibilityStatus,
              preparedBy: d.preparedBy,
              datePrepared: d.datePrepared,
              approvedBy: d.approvedBy,
              approvalDate: d.approvalDate,
              forms: d.forms,
              meeting: attended
                ? {
                    id: attended.id,
                    datetime: attended.meetingDatetime,
                    venue: attended.venue,
                    attended: attended.attended,
                  }
                : null,
            });
          }}
          onOpenCert={() => setCertSheetOpen(true)}
        />
        <div className={styles.checklistWrap}>
          <div className="flex items-center justify-between gap-2">
            <p className={styles.tabSectionTitle}>Eligibility checklist</p>
            <Pill
              tone={
                checklist.filter((c) => c.ok).length === checklist.length
                  ? "green"
                  : "amber"
              }
              label="Checklist progress"
            >
              {checklist.filter((c) => c.ok).length}/{checklist.length} complete
            </Pill>
          </div>
          <EligibilityChecklistCard checklist={checklist} />
        </div>
      </>
    );
  })();

  return (
    <SidePanel
      open
      onClose={onClose}
      label={`ADM case — ${row.student}`}
      width="2xl"
    >
      <div className={styles.drawer}>
        {/* Header band — status-tinted accent rail. */}
        <div className={styles.head} data-accent={ACCENT[variant]}>
          <span className={styles.headGlyph} aria-hidden="true">
            <Share2 />
          </span>
          <div className={styles.headText}>
            <p className={styles.eyebrow}>ADM referral</p>
            <p className={styles.headTitle}>{caseStatus.label}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 w-6 shrink-0 px-0"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={14} aria-hidden />
          </Button>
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
            </div>
            <Pill
              tone={STATUS_TONE[variant]}
              label="Case status"
              className="shrink-0"
            >
              {caseStatus.label}
            </Pill>
          </div>

          {/* Meta strip: LRN, section, grade, term and school year. */}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
            <span>
              LRN:{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {row.lrn || "—"}
              </span>
            </span>
            <span aria-hidden className="text-border">
              |
            </span>
            <span>
              Section:{" "}
              <span className="font-semibold text-foreground">
                {row.section || "—"}
              </span>
            </span>
            <span aria-hidden className="text-border">
              |
            </span>
            <span>
              Grade level:{" "}
              <span className="font-semibold text-foreground">
                {row.grade || "—"}
              </span>
            </span>
          </p>

          <FilterTabs
            label="Case documents"
            variant="tags"
            options={DETAIL_TABS}
            value={tab}
            onChange={setTab}
            className={styles.tabs}
          />

          <div className={styles.tabBody}>{tabBody}</div>
        </div>

        {/* Footer actions — the same verbs as the table row. */}
        <div className={styles.actions}>
          <Button
            variant="outline"
            className="gap-1.5 bg-card text-xs"
            onClick={() => onHistory(historyTargetFor(row))}
          >
            <History size={14} aria-hidden />
            Track case
          </Button>
          {caseClosed ? null : (
            <Button
              variant="outline"
              className="gap-1.5 bg-card text-xs"
              disabled={bookingThis || !bookable}
              title={
                bookable
                  ? openMeeting
                    ? "Move the booked parent meeting"
                    : "Book a parent meeting for this case"
                  : "Meetings can only be booked before certification"
              }
              onClick={bookCase}
            >
              {bookingThis ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : openMeeting ? (
                <CalendarClock size={14} aria-hidden />
              ) : (
                <CalendarPlus size={14} aria-hidden />
              )}
              {bookingThis
                ? "Saving…"
                : openMeeting
                  ? "Reschedule"
                  : "Book meeting"}
            </Button>
          )}
        </div>
      </div>

      {privateNoticeOpen ? (
        <PrivacyNoticeDialog
          open
          onClose={() => setPrivateNoticeOpen(false)}
          studentName={row.student}
        />
      ) : null}

      <OcForm01PreviewDialog
        recordId={anecdotalPreviewId}
        onClose={() => setAnecdotalPreviewId(null)}
      />
      {gcOpen && gcData ? (
        <GcForm03PreviewDialog
          open
          data={gcData}
          confirming={false}
          onClose={() => setGcOpen(false)}
          onConfirm={() => {}}
          viewOnly
        />
      ) : null}
      <EvidenceDetailsDialog
        target={evidenceTarget}
        meetings={orderedMeetings}
        certificationDetails={detail?.certificationDetails}
        onClose={() => setEvidenceTarget(null)}
      />
      <CertificationSheet
        open={certSheetOpen}
        context={certContext}
        onClose={() => setCertSheetOpen(false)}
        onCertified={refetchCase}
      />
      <CoordinatorReferralsCreateDialog
        target={createTarget}
        scopeLabel="the current term"
        onClose={() => setCreateTarget(null)}
        onConfirm={() => {
          const target = createTarget;
          if (!target || createProfile.isPending) return;
          const referralId = target.id.replace(/^referral:/, "");
          setCreateTarget(null);
          // The shared Dock reports the request until it settles.
          let taskId: string | null = null;
          try {
            taskId = dock.startTask({
              kind: "generic",
              title: "Creating learner profile",
              description: `${target.student} → profile`,
            });
          } catch {
            taskId = null;
          }
          createProfile.mutate({ referralId, taskId });
        }}
      />
    </SidePanel>
  );
}
