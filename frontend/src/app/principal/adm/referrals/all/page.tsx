"use client";
import * as React from "react";
import { SearchField } from "@/components/ui/search-field";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import type {
  AdmReferralForm,
  AdmReferralRow,
} from "@/services/principal/adm.types";
import { OcForm01PreviewDialog } from "@/components/ocform01/OcForm01PreviewDialog";
import { GcForm03PreviewDialog } from "@/app/guidance/adm/components/GcForm03PreviewDialog";
import { SignReturnConfirmDialog } from "./SignReturnConfirmDialog";
import { ShieldCheck } from "lucide-react";
import { PageEmptyCallout } from "@/components/shared/page-empty-callout";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { Pagination } from "@/components/shared/pagination";
import { useDock } from "@/components/dock/dock-store";
import { useAdmReferralsList } from "./components/use-adm-referrals-list";
import { useGcForm03Opener } from "./components/use-gc-form-03-opener";
import {
  AdmReferralsTable,
  matchesLane,
  type AdmReferralLaneFilter,
} from "./components/adm-referrals-table";
import { AdmReferralsSkeleton } from "./components/adm-referrals-skeleton";
import { AdmCaseDrawer } from "./components/adm-case-drawer";
import { AdmPreviewModal, type AdmPreviewState } from "./components/adm-preview-modal";
import { PAGE_SIZE } from "@/components/shared/pagination";
import { useSearchParams } from "next/navigation";
import { stageLabel } from "../../adm";
import styles from "./all.module.css";

const LANE_TABS: {
  key: AdmReferralLaneFilter;
  label: string;
  tone: "neutral" | "amber" | "red" | "green";
}[] = [
  { key: "all", label: "All", tone: "neutral" },
  { key: "awaiting", label: "Awaiting signature", tone: "amber" },
  { key: "returned", label: "Returned for revision", tone: "red" },
  { key: "signed", label: "Signed", tone: "green" },
];

export default function PrincipalAdmReferralsAllPage() {
  return (
    <React.Suspense>
      <PrincipalAdmReferralsAllPageInner />
    </React.Suspense>
  );
}

function PrincipalAdmReferralsAllPageInner() {
  const queryClient = useQueryClient();
  const dock = useDock();
  const searchParams = useSearchParams();
  const [actionId, setActionId] = React.useState<string | null>(null);
  const [laneFilter, setLaneFilter] =
    React.useState<AdmReferralLaneFilter>("all");
  const [searchInput, setSearchInput] = React.useState(searchParams.get("q") ?? "");
  const search = searchInput.trim();
  const [page, setPage] = React.useState(() => {
    const raw = Number(searchParams.get("page") ?? "1");
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  });
  const { rows, setRows, loading, isFetching, error, refetch } =
    useAdmReferralsList();

  // Whole cohort cached once: search + lane filter run in memory, so a
  // keystroke never fires a request and never shows a stale result set.
  const filteredRows = React.useMemo(() => {
    const needle = search.toLowerCase();
    return rows.filter((row) => {
      if (laneFilter !== "all" && !matchesLane(row, laneFilter)) return false;
      if (!needle) return true;
      return `${row.student} ${row.lrn} ${row.id}`
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, search, laneFilter]);

  const total = filteredRows.length;
  const laneCounts = React.useMemo(() => {
    const counts: Record<AdmReferralLaneFilter, number> = {
      all: rows.length,
      awaiting: 0,
      returned: 0,
      signed: 0,
    };
    for (const row of rows) {
      if (matchesLane(row, "awaiting")) counts.awaiting += 1;
      if (matchesLane(row, "returned")) counts.returned += 1;
      if (matchesLane(row, "signed")) counts.signed += 1;
    }
    return counts;
  }, [rows]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageRows = React.useMemo(
    () => filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredRows, safePage],
  );

  // A new search/filter always starts at page 1.
  // A new search/filter always starts at page 1.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets pagination when the filter identity changes
    setPage(1);
  }, [search, laneFilter]);
  const { gcOpen, setGcOpen, gcData, openGcForm03 } = useGcForm03Opener();
  const [pendingAction, setPendingAction] = React.useState<{
    id: string;
    type: "sign" | "return";
  } | null>(null);
  const [preview, setPreview] = React.useState<AdmPreviewState | null>(null);
  const [officialFormId, setOfficialFormId] = React.useState<string | null>(null);
  /** The case whose detail drawer is open. */
  const [drawerId, setDrawerId] = React.useState<string | null>(null);
  const drawerRow = React.useMemo(
    () => rows.find((r) => r.id === drawerId) ?? null,
    [rows, drawerId],
  );
  const openForm = React.useCallback(
    (f: AdmReferralForm, r: AdmReferralRow) => {
      // The preview opens on top of the linked-forms sheet, which stays open
      // behind it until the user closes it themselves.
      if (f.formType === "ANECDOTAL_REPORT" && r.anecdotalRecordId) {
        setOfficialFormId(r.anecdotalRecordId);
        return;
      }
      if (f.formType === "REFERRAL_FORM" && r.anecdotalRecordId) {
        void openGcForm03(r);
        return;
      }
      setPreview({
        form: f,
        student: r.student,
        lrn: r.lrn,
        anecdotalRecordId: r.anecdotalRecordId ?? null,
      });
    },
    [openGcForm03],
  );

  // Every decision runs through the shared Dock — it reports progress and the
  // outcome, so the page never needs its own toast for sign/return.
  const handleSign = (id: string) => {
    if (actionId) return;
    const row = rows.find((r) => r.id === id);
    setActionId(id);
    const snapshot = rows;
    const dockId = dock.startTask({
      kind: "generic",
      title: "Signing ADM case",
      description: `${row?.student ?? "Endorsed case"} · ${row ? stageLabel(row.stage) : "Principal approval"}`,
    });
    return apiClient
      .post(`/api/adm/${id}/principal-approve`)
      .then(() => {
        setRows((prev) =>
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  approvedBy: "Principal",
                  approvalDate: new Date().toISOString().slice(0, 10),
                  approvedAt: new Date().toISOString(),
                }
              : r,
          ),
        );
        void queryClient.invalidateQueries({ queryKey: ["adm-dashboard"] });
        dock.completeTask(
          dockId,
          `Signed — ${row?.student ?? "case"} moved to monitoring`,
        );
        return refetch();
      })
      .catch((err: unknown) => {
        console.error("[/api/adm principal-approve] failed:", err);
        setRows(() => snapshot);
        dock.failTask(
          dockId,
          "Could not approve this case. Changes were rolled back.",
        );
      })
      .finally(() => setActionId(null));
  };
  const handleReturn = (id: string, reason: string) => {
    if (actionId) return;
    const row = rows.find((r) => r.id === id);
    setActionId(id);
    const dockId = dock.startTask({
      kind: "generic",
      title: "Returning ADM case",
      description: `${row?.student ?? "Endorsed case"} · back to the ADM Coordinator`,
    });
    return apiClient
      .post(`/api/adm/${id}/principal-return`, { reason })
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: ["adm-dashboard"] });
        dock.completeTask(
          dockId,
          `Returned — ${row?.student ?? "case"} sent back for revision`,
        );
        return refetch();
      })
      .catch((err: unknown) => {
        console.error("[/api/adm principal-return] failed:", err);
        dock.failTask(dockId, "Could not return this case. Please try again.");
      })
      .finally(() => setActionId(null));
  };
  const pendingRow =
    pendingAction && rows.find((r) => r.id === pendingAction.id);
  const isEmpty = !loading && !error && rows.length === 0 && search === "";
  return (
    <section
      aria-label="ADM cases"
      className={styles.page}
      aria-busy={loading || undefined}
    >
      {loading ? (
        <AdmReferralsSkeleton />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                aria-hidden
              >
                <ShieldCheck size={14} />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="m-0 text-[13px] leading-tight font-semibold">
                  Endorsed ADM Cases
                </p>
                <p className="m-0 text-[12px] leading-tight text-muted-foreground">
                  {isEmpty
                    ? "No ADM referrals on record."
                    : `${total} case${total === 1 ? "" : "s"}`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FilterTabs
                label="Filter by approval state"
                variant="tags"
                options={LANE_TABS.map((tab) => ({
                  value: tab.key,
                  label: tab.label,
                  count: laneCounts[tab.key] ?? 0,
                  tone: tab.tone,
                }))}
                value={laneFilter}
                onChange={setLaneFilter}
              />
              <SearchField
                className="w-60"
                placeholder="Search name, LRN, or ID…"
                value={searchInput}
                onChange={(next) => setSearchInput(next)}
                aria-label="Search referrals"
              />
            </div>
          </div>

          {isEmpty ? (
            <PageEmptyCallout>
              No referrals found. Endorsed ADM cases will appear here once
              filed.
            </PageEmptyCallout>
          ) : (
            <>
              <AdmReferralsTable
                rows={pageRows}
                isFetching={isFetching}
                error={error}
                search={search}
                laneFilter={laneFilter}
                actionId={actionId}
                activeRowId={drawerId}
                onRequestSign={(id) => setPendingAction({ id, type: "sign" })}
                onRequestReturn={(id) =>
                  setPendingAction({ id, type: "return" })
                }
                onOpenRow={(r) => setDrawerId(r.id)}
                onRetry={() => void refetch()}
              />
              <Pagination
                currentPage={safePage}
                totalItems={total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </>
          )}
        </>
      )}
      <AdmPreviewModal
        preview={preview}
        onClose={() => setPreview(null)}
        onOpenOfficial={(id) => setOfficialFormId(id)}
      />
      <AdmCaseDrawer
        row={drawerRow}
        onClose={() => setDrawerId(null)}
        actionId={actionId}
        onRequestSign={(id) => setPendingAction({ id, type: "sign" })}
        onRequestReturn={(id) => setPendingAction({ id, type: "return" })}
        onOpenForm={openForm}
      />
      <OcForm01PreviewDialog
        recordId={officialFormId}
        onClose={() => setOfficialFormId(null)}
      />
      <GcForm03PreviewDialog
        open={gcOpen}
        data={gcData}
        confirming={false}
        onClose={() => {
          setGcOpen(false);
        }}
        onConfirm={() => setGcOpen(false)}
        viewOnly
      />
      <SignReturnConfirmDialog
        pendingAction={pendingAction}
        busyActionId={actionId}
        pendingRow={pendingRow}
        onClose={() => setPendingAction(null)}
        onConfirm={(target) => {
          setPendingAction(null);
          if (target.type === "sign") void handleSign(target.id);
          else void handleReturn(target.id, target.reason ?? "");
        }}
      />
    </section>
  );
}
