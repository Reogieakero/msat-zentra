"use client";

import * as React from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MessageOverlay } from "@/components/ui/message-overlay";
import { Pill } from "@/components/ui/pill";
import { Textarea } from "@/components/ui/textarea";
import { SearchField, searchEmptyMessage } from "@/components/ui/search-field";
import { SidePanel } from "@/components/ui/side-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { InsightCallout } from "@/components/ui/insight-callout";
import { useDock } from "@/components/dock/dock-store";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/shared/pagination";
import { useUrlPager } from "@/components/shared/pagination/useUrlPager";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { formatGrade, formatSection } from "@/lib/utils";
import { formatManilaDateLong, formatManilaTime } from "@/lib/labels/datetime";
import cascade from "@/components/shared/desk-cascade.module.css";
import {
  approveSf10Submission,
  fetchSf10SubmissionPreview,
  fetchSf10Submissions,
  rejectSf10Submission,
  type Sf10Submission,
} from "@/services/registry/sf10.service";
import { Sf10VaultKanbanGrid } from "./sf10-folders";
import styles from "./sf10-submissions-board.module.css";
import sf10Styles from "./sf10.module.css";

const PAGE_SIZE = 15;
const COLUMNS = 9;

function statusPill(status: Sf10Submission["status"]) {
  if (status === "approved") return <Pill tone="green">Approved</Pill>;
  if (status === "rejected") return <Pill tone="red">Returned</Pill>;
  return <Pill tone="amber">Pending</Pill>;
}

/* The adviser's auto-fill render is a PDF (images are accepted for legacy
   uploads), so the drawer can show it inline instead of sending the clerk to a
   download. Unknown types fall back to an open-in-a-new-tab link. */
function renderKind(url: string): "pdf" | "image" | "other" {
  const ext = (url.split("?")[0].split(".").pop() ?? "").toLowerCase();
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image";
  return "other";
}

function renderName(url: string): string {
  const base = url.split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(base) || "SF10 render";
  } catch {
    return base || "SF10 render";
  }
}


function ExtractionTable({ subjects }: { subjects: Sf10Submission["subjects"] }) {
  if (subjects.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border px-4 py-8 text-center text-[12px] text-muted-foreground">
        No subjects were extracted from this render.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-card">
      <table className="w-full table-fixed border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="w-[38%] px-3 py-1.5 font-medium">Learning area</th>
            <th className="px-2 py-1.5 text-center font-medium">Q1</th>
            <th className="px-2 py-1.5 text-center font-medium">Q2</th>
            <th className="px-2 py-1.5 text-center font-medium">Q3</th>
            <th className="px-2 py-1.5 text-center font-medium">Q4</th>
            <th className="px-2 py-1.5 text-center font-medium">Rating</th>
            <th className="px-3 py-1.5 text-right font-medium">Remarks</th>
          </tr>
        </thead>
        <tbody>
          {subjects.map((s, i) => (
            <tr key={`${s.subject}-${i}`} className="border-b border-border/60 last:border-0">
              <td className="truncate px-3 py-1.5 text-foreground" title={s.subject}>
                {s.subject}
              </td>
              {s.quarters.map((q, qi) => (
                <td
                  key={qi}
                  className="px-2 py-1.5 text-center tabular-nums text-muted-foreground"
                >
                  {q ?? "—"}
                </td>
              ))}
              <td className="px-2 py-1.5 text-center font-semibold tabular-nums text-foreground">
                {s.rating ?? "—"}
              </td>
              <td className="px-3 py-1.5 text-right">
                {s.remarks ? (
                  <span
                    className={
                      s.remarks.toUpperCase() === "FAILED"
                        ? "font-medium text-red-600 dark:text-red-400"
                        : "font-medium text-emerald-600 dark:text-emerald-400"
                    }
                  >
                    {s.remarks}
                  </span>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The registry side of the adviser SF10 hand-off. `status="pending"` is the
 * review queue (sent by advisers, approve/return); `status="approved"` is the
 * vault of originals the desk accepted. A row opens the shared side drawer with
 * the sent render, its extracted grades and the decision buttons.
 */
export function Sf10SubmissionsBoard({
  desk,
  status,
}: {
  desk: "registrar" | "record-keeper";
  status: "pending" | "approved";
}) {
  const queryClient = useQueryClient();
  const dock = useDock();
  const [queryInput, setQueryInput] = React.useState("");
  // Submission shown in the drawer. Null = nothing opened yet.
  const [picked, setPicked] = React.useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  // Opening the render loads it as a PDF (XLSX renders are converted) and hands
  // it to a new browser tab, so the desk can read it without downloading it.
  const [renderLoading, setRenderLoading] = React.useState(false);
  const [renderError, setRenderError] = React.useState<string | null>(null);
  const [rejecting, setRejecting] = React.useState(false);
  const [note, setNote] = React.useState("");
  const q = useDebouncedValue(queryInput.trim(), 300);

  const pager = useUrlPager(0, {}, { searchParam: "q", extraParams: ["q"] });
  const { page, setPage, setFilters } = pager;

  // Sync the debounced search into the URL (page 1) — same pattern as the
  // finals workspace, so refresh/back keep the filtered board.
  const firstSearchSync = React.useRef(true);
  React.useEffect(() => {
    if (firstSearchSync.current) {
      firstSearchSync.current = false;
      return;
    }
    setFilters({ q: q || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const { data, isPending, isError } = useQuery({
    queryKey: [`${desk}-sf10`, "submissions", status, page, q],
    queryFn: ({ signal }) =>
      fetchSf10Submissions({
        page,
        pageSize: PAGE_SIZE,
        status,
        ...(q ? { q } : {}),
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 20_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: [`${desk}-sf10`] });
  };

  // Every decision reports through the shared dock: the confirm closes the
  // drawer and the dock shows the outcome, even if the page is left behind.
  const startDockTask = (title: string, description: string): string | null => {
    try {
      return dock.startTask({ kind: "sf10-upload", title, description });
    } catch {
      return null;
    }
  };

  const approve = useMutation({
    mutationFn: (s: Sf10Submission) => approveSf10Submission(s.id),
    onMutate: (s) => ({
      taskId: startDockTask(
        "Approving SF10",
        `${s.learnerName ?? s.lrn} · v${s.versionNumber}`,
      ),
    }),
    onSuccess: (_res, s, ctx) => {
      if (ctx?.taskId) {
        dock.completeTask(
          ctx.taskId,
          `${s.learnerName ?? s.lrn} v${s.versionNumber} now sits in the vault.`,
        );
      }
      setDrawerOpen(false);
      setRejecting(false);
      invalidate();
    },
    onError: (err, _s, ctx) => {
      const message = err instanceof Error ? err.message : "Try again in a moment.";
      if (ctx?.taskId) dock.failTask(ctx.taskId, message);
      toast.error({ title: "Could not approve this SF10", description: message });
    },
  });

  const reject = useMutation({
    mutationFn: ({ s, note }: { s: Sf10Submission; note: string }) =>
      rejectSf10Submission(s.id, note),
    onMutate: ({ s }) => ({
      taskId: startDockTask(
        "Returning SF10",
        `${s.learnerName ?? s.lrn} · v${s.versionNumber}`,
      ),
    }),
    onSuccess: (_res, { s }, ctx) => {
      if (ctx?.taskId) {
        dock.completeTask(
          ctx.taskId,
          `${s.learnerName ?? s.lrn} v${s.versionNumber} was sent back to the adviser.`,
        );
      }
      setDrawerOpen(false);
      setRejecting(false);
      setNote("");
      invalidate();
    },
    onError: (err, _vars, ctx) => {
      const message = err instanceof Error ? err.message : "Try again in a moment.";
      if (ctx?.taskId) dock.failTask(ctx.taskId, message);
      toast.error({ title: "Could not return this SF10", description: message });
    },
  });

  const rows = data?.submissions ?? [];
  const total = data?.total ?? rows.length;
  const isVault = status === "approved";
  const searching = queryInput.trim().length > 0;
  const busyId = approve.isPending
    ? approve.variables?.id
    : reject.isPending
      ? reject.variables?.s.id
      : undefined;

  // The drawer only renders while the picked submission is on the loaded page —
  // a search or page change that drops it closes the sheet instead of leaving a
  // stale one behind.
  const active = picked ? rows.find((s) => s.id === picked) ?? null : null;
  const drawerVisible = drawerOpen && active !== null;

  const openRender = React.useCallback(
    async (s: Sf10Submission) => {
      // A PDF or image is already browser-viewable — open the stored URL in a
      // new tab. A spreadsheet would download, so that one goes through the API
      // (it converts the render to PDF first).
      if (renderKind(s.fileUrl) !== "other") {
        window.open(s.fileUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (renderLoading) return;
      // Reserve the tab inside the click gesture — browsers block a popup
      // opened after the (async) conversion finishes.
      const target = window.open("about:blank", "_blank");
      setRenderLoading(true);
      setRenderError(null);
      try {
        const blob = await fetchSf10SubmissionPreview(s.id);
        const url = URL.createObjectURL(blob);
        if (target && !target.closed) {
          target.location.href = url;
        } else {
          window.open(url, "_blank");
        }
        // The tab owns the blob now; release it once the viewer has it.
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        target?.close();
        const message =
          err instanceof Error ? err.message : "Could not open the render preview.";
        setRenderError(message);
        toast.error({ title: "Could not open the render", description: message });
      } finally {
        setRenderLoading(false);
      }
    },
    [renderLoading],
  );

  const openSubmission = React.useCallback((s: Sf10Submission) => {
    setPicked(s.id);
    setRenderError(null);
    setRejecting(false);
    setNote("");
    setDrawerOpen(true);
  }, []);

  const closeDrawer = React.useCallback(() => {
    setDrawerOpen(false);
    setRenderError(null);
    setRejecting(false);
    setNote("");
  }, []);

  // The vault reads a render on its own page, opened in a new tab — clicking a
  // folder never covers the board with the review drawer.
  const openVaultEntry = React.useCallback(
    (s: Sf10Submission) => {
      window.open(`/${desk}/sf10/vault/${s.id}`, "_blank", "noopener,noreferrer");
    },
    [desk],
  );

  const activeName = active?.learnerName ?? "Unnamed learner";
  const activeRenderKind = active ? renderKind(active.fileUrl) : "other";

  return (
    <section aria-label={isVault ? "SF10 vault" : "SF10 submissions"} className={styles.board}>
      <div className={styles.body}>
        <div className={styles.toolbar}>
          <Pill tone="amber" className="tabular-nums">
            {total} {isVault ? "approved" : "pending"}
          </Pill>
          <SearchField
            className="ml-auto w-56 shrink-0 sm:w-64"
            placeholder="Search name, LRN, or section…"
            value={queryInput}
            onChange={setQueryInput}
            loading={isPending}
            aria-label="Search SF10 submissions"
          />
        </div>

        {isVault ? (
          isPending ? (
            <div className={sf10Styles.folderKanbanGrid} aria-hidden="true">
              {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                <Skeleton key={i} className={sf10Styles.folderKanbanSkel} />
              ))}
            </div>
          ) : isError ? (
            <div className="flex w-full justify-center py-10">
              <InsightCallout role="status" className="w-full max-w-xl text-left">
                Could not load the vault. Try again in a moment.
              </InsightCallout>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex w-full justify-center py-10">
              <InsightCallout role="status" className="w-full max-w-xl text-left">
                {searching
                  ? searchEmptyMessage(queryInput, "SF10 vault")
                  : "No approved SF10 originals yet. Approve one from the review desk and it lands here."}
              </InsightCallout>
            </div>
          ) : (
            <div className={`${cascade.boardIn} min-w-0`}>
              <Sf10VaultKanbanGrid submissions={rows} onOpen={openVaultEntry} />
            </div>
          )
        ) : (
        <div className={`${styles.tableWrap} ${cascade.boardIn}`}>
          <Table className={`${cascade.table} w-full min-w-[900px] table-fixed`}>
            <TableHeader>
              <TableRow className="bg-muted/50 [&>th]:border-t-0">
                <TableHead className="h-10 w-[27%]">Learner</TableHead>
                <TableHead className="h-10 w-[9%]">Grade</TableHead>
                <TableHead className="h-10 w-[10%]">Section</TableHead>
                <TableHead className="h-10 w-[6%]">Ver.</TableHead>
                <TableHead className="h-10 w-[7%] text-right">Subjects</TableHead>
                <TableHead className="h-10 w-[14%]">Sent by</TableHead>
                <TableHead className="h-10 w-[11%]">Sent</TableHead>
                <TableHead className="h-10 w-[12%]">Status</TableHead>
                <TableHead className="h-10 w-[4%]" aria-hidden />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending ? (
                Array.from({ length: PAGE_SIZE }).map((_, i) => (
                  <TableRow key={i} aria-hidden>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Skeleton className={styles.skelAvatar} />
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <Skeleton className="h-3 w-40 max-w-full" />
                          <Skeleton className="h-2.5 w-24" />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-12" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-20" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-8" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="ml-auto h-3 w-6" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-28" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-3 w-20" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </TableCell>
                    <TableCell />
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMNS} className="h-40 whitespace-normal">
                    <div className="flex w-full justify-center">
                      <InsightCallout role="status" className="w-full max-w-xl text-left">
                        Could not load adviser submissions. Try again in a moment.
                      </InsightCallout>
                    </div>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={COLUMNS} className="h-40 whitespace-normal">
                    <div className="flex w-full justify-center">
                      <InsightCallout role="status" className="w-full max-w-xl text-left">
                        {searching
                          ? searchEmptyMessage(queryInput, "SF10 submissions")
                          : isVault
                            ? "No approved SF10 originals yet. Approve one from the review desk and it lands here."
                            : "Nothing is waiting for review. Adviser auto-fill renders appear here when they send one."}
                      </InsightCallout>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((s, index) => {
                  const name = s.learnerName ?? "Unnamed learner";
                  const isSelected = active?.id === s.id;
                  return (
                    <TableRow
                      key={s.id}
                      style={{ animationDelay: `${450 + Math.min(index, 11) * 140}ms` }}
                      onClick={() => openSubmission(s)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openSubmission(s);
                        }
                      }}
                      tabIndex={0}
                      aria-selected={isSelected}
                      aria-label={`${name} — open the sent SF10 and its review`}
                      className={`${styles.row} ${isSelected ? styles.selected : ""}`}
                    >
                      <TableCell className="truncate">
                        <div className="flex min-w-0 items-center gap-2">
                          <StudentMascot name={name} seed={s.lrn} size={32} />
                          <div className="min-w-0 flex-1">
                            <span
                              className="block truncate text-[13px] font-semibold text-primary"
                              title={name}
                            >
                              {name}
                            </span>
                            <span
                              className="mt-0.5 block max-w-full truncate font-mono text-[12px] tabular-nums text-muted-foreground"
                              title={`LRN ${s.lrn}`}
                            >
                              {s.lrn}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="truncate">
                        <span className="whitespace-nowrap text-[12px] font-medium">
                          {s.gradeLevel ? formatGrade(s.gradeLevel) : "—"}
                        </span>
                      </TableCell>
                      <TableCell className="truncate">
                        {s.sectionName ? (
                          <span className="text-[12px] text-foreground" title={s.sectionName}>
                            {formatSection(s.sectionName)}
                          </span>
                        ) : (
                          <span className="text-[12px] text-muted-foreground">Not assigned</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Pill tone="blue">v{s.versionNumber}</Pill>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="text-[12px] tabular-nums text-muted-foreground">
                          {s.subjects.length}
                        </span>
                      </TableCell>
                      <TableCell className="truncate">
                        <span className="text-[12px] text-foreground" title={s.adviserName}>
                          {s.adviserName}
                        </span>
                      </TableCell>
                      <TableCell className="truncate">
                        <span className="whitespace-nowrap text-[12px] tabular-nums text-muted-foreground">
                          {formatManilaDateLong(s.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell>{statusPill(s.status)}</TableCell>
                      <TableCell className="px-2">
                        <div
                          className="flex items-center justify-end whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Open ${name}'s SF10 review`}
                            title="Open review"
                            onClick={() => openSubmission(s)}
                          >
                            <Eye size={13} aria-hidden />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        )}

        <footer className={styles.tableFoot}>
          <Pagination currentPage={page} totalItems={total} onPageChange={setPage} />
        </footer>
      </div>

      <SidePanel
        open={drawerVisible}
        onClose={closeDrawer}
        label={active ? `${activeName} — SF10 review` : "SF10 review"}
        width="3xl"
        showCloseButton
      >
        <div className="flex h-full min-h-0 flex-col p-4">
          {active ? (
            <>
              <header className="flex shrink-0 items-start gap-3">
                <StudentMascot name={activeName} seed={active.lrn} size={44} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base font-semibold text-foreground" title={activeName}>
                    {activeName}
                  </h2>
                  <p className="mt-0.5 font-mono text-[12px] tabular-nums text-muted-foreground">
                    LRN {active.lrn}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
                    <span>
                      Section:{" "}
                      <span className="font-medium text-foreground">
                        {active.sectionName ? formatSection(active.sectionName) : "Not assigned"}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      Grade level:{" "}
                      <span className="font-medium text-foreground">
                        {active.gradeLevel ? formatGrade(active.gradeLevel) : "—"}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      Term:{" "}
                      <span className="font-medium text-foreground">
                        {active.termNumber ? `Term ${active.termNumber}` : "—"}
                      </span>
                    </span>
                    <span aria-hidden className="text-border">
                      |
                    </span>
                    <span>
                      School year:{" "}
                      <span className="font-medium text-foreground">
                        {active.schoolYearName ?? "—"}
                      </span>
                    </span>
                  </p>
                </div>
              </header>

              <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-border bg-muted/30 px-3 py-2 text-[12px] text-muted-foreground">
                <span>
                  Sent by{" "}
                  <span className="font-medium text-foreground">{active.adviserName}</span>{" "}
                  <span className="tabular-nums">
                    {formatManilaDateLong(active.createdAt)} {formatManilaTime(active.createdAt)}
                  </span>
                </span>
                {active.reviewedAt ? (
                  <span>
                    Reviewed{" "}
                    <span className="tabular-nums text-foreground">
                      {formatManilaDateLong(active.reviewedAt)}{" "}
                      {formatManilaTime(active.reviewedAt)}
                    </span>
                    {active.reviewerName ? ` by ${active.reviewerName}` : ""}
                  </span>
                ) : null}
              </div>

              {active.note ? (
                <p className="rounded-md border border-red-500/30 bg-red-500/5 px-2.5 py-1.5 text-[12px] text-red-700 dark:text-red-300">
                  Return note: {active.note}
                </p>
              ) : null}

              <section className="flex min-w-0 flex-col gap-2" aria-label="SF10 render">
                <h3 className="text-[12px] font-medium text-muted-foreground">Render</h3>
                <div className="overflow-hidden rounded-lg border border-border bg-gradient-to-br from-muted/50 via-card to-card">
                  <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center">
                    <span
                      className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      aria-hidden
                    >
                      {activeRenderKind === "pdf" ? (
                        <FileText size={20} />
                      ) : activeRenderKind === "image" ? (
                        <ImageIcon size={20} />
                      ) : (
                        <FileSpreadsheet size={20} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill tone="blue">v{active.versionNumber}</Pill>
                        <Pill tone="neutral">
                          {activeRenderKind === "pdf"
                            ? "PDF"
                            : activeRenderKind === "image"
                              ? "Image"
                              : "Spreadsheet"}
                        </Pill>
                        {active.subjects.length > 0 ? (
                          <Pill tone="teal">
                            {active.subjects.length} subject
                            {active.subjects.length === 1 ? "" : "s"}
                          </Pill>
                        ) : null}
                      </div>
                      <p
                        className="mt-1.5 text-[13px] leading-snug font-semibold break-all text-foreground"
                        title={renderName(active.fileUrl)}
                      >
                        {renderName(active.fileUrl)}
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">
                        {activeRenderKind === "other"
                          ? "Converted to PDF, then opened in a new tab."
                          : "Opens in a new tab."}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 w-full shrink-0 gap-1.5 px-3 text-[12px] sm:w-auto"
                      onClick={() => void openRender(active)}
                      disabled={renderLoading}
                      aria-busy={renderLoading || undefined}
                    >
                      {renderLoading ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden />
                      ) : (
                        <ExternalLink size={13} aria-hidden />
                      )}
                      {renderLoading ? "Preparing…" : "Open render"}
                    </Button>
                  </div>
                  {renderError ? (
                    <div className="flex flex-col items-center gap-2 border-t border-border bg-muted/20 px-3 py-4 text-center">
                      <p className="text-[12px] text-muted-foreground">{renderError}</p>
                      <Button asChild variant="outline" size="sm" className="h-7 gap-1 px-2.5 text-[12px]">
                        <a href={active.fileUrl} target="_blank" rel="noreferrer">
                          <ExternalLink size={12} aria-hidden />
                          Open original file
                        </a>
                      </Button>
                    </div>
                  ) : null}
                </div>
              </section>

              {active.subjects.length > 0 ? (
                <section className="flex min-w-0 flex-col gap-2" aria-label="Extracted grades">
                  <h3 className="text-[12px] font-medium text-muted-foreground">
                    Extracted grades · {active.subjects.length} subject
                    {active.subjects.length === 1 ? "" : "s"}
                  </h3>
                  <ExtractionTable subjects={active.subjects} />
                </section>
              ) : null}
              </div>

              {!isVault ? (
                <>
                <footer className="mt-3 flex shrink-0 flex-col gap-2 border-t border-border pt-3">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-[12px]"
                      disabled={busyId === active.id}
                      onClick={() => {
                        setRejecting(true);
                        setNote("");
                      }}
                    >
                      Return to adviser
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-2.5 text-[12px]"
                      disabled={busyId === active.id}
                      onClick={() => approve.mutate(active)}
                    >
                      {approve.isPending && busyId === active.id ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden />
                      ) : null}
                      Approve into vault
                    </Button>
                  </div>
                </footer>

                {/* A real Radix dialog nested in the review drawer: the drawer
                    is a modal, so a body-portaled overlay would sit outside its
                    focus scope and the trap would reclaim the caret from the
                    note field on every keystroke. */}
                {rejecting ? (
                  <Dialog
                    open
                    onOpenChange={(next) => {
                      if (!next && !reject.isPending) {
                        setRejecting(false);
                        setNote("");
                      }
                    }}
                  >
                    <DialogContent
                      showOverlay={false}
                      showCloseButton={false}
                      className="fixed inset-0 top-0 left-0 z-[60] block max-w-none translate-x-0 translate-y-0 gap-0 rounded-none border-0 bg-transparent p-0 shadow-none sm:max-w-none"
                      aria-busy={reject.isPending || undefined}
                      onEscapeKeyDown={(event) => {
                        if (reject.isPending) event.preventDefault();
                      }}
                    >
                      <DialogTitle className="sr-only">Return this SF10</DialogTitle>
                      <DialogDescription className="sr-only">
                        Send this render back to the adviser with an optional note.
                      </DialogDescription>
                      <MessageOverlay
                        portal={false}
                        role="alertdialog"
                        tone="danger"
                        icon={<X size={16} aria-hidden />}
                        title="Return this SF10 to the adviser?"
                        description={
                          <>
                            <span className="font-semibold text-foreground">{activeName}</span> · v
                            {active.versionNumber} goes back to{" "}
                            <span className="font-semibold text-foreground">
                              {active.adviserName}
                            </span>{" "}
                            for fixes.
                          </>
                        }
                        dismissable={!reject.isPending}
                        onDismiss={() => {
                          setRejecting(false);
                          setNote("");
                        }}
                        footerHint="Esc to close"
                        actions={
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="h-8 gap-1.5 px-3 text-[12px]"
                            disabled={reject.isPending}
                            aria-busy={reject.isPending || undefined}
                            onClick={() => reject.mutate({ s: active, note: note.trim() })}
                          >
                            {reject.isPending ? (
                              <Loader2 size={14} className="animate-spin" aria-hidden />
                            ) : null}
                            Send back
                          </Button>
                        }
                      >
                        <div className="flex min-w-0 flex-col gap-1.5">
                          <Label htmlFor={`note-${active.id}`}>
                            What should the adviser fix? (optional)
                          </Label>
                          <Textarea
                            id={`note-${active.id}`}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={3}
                            maxLength={500}
                            placeholder="e.g. Q2 rating does not match the locked grade"
                          />
                        </div>
                      </MessageOverlay>
                    </DialogContent>
                  </Dialog>
                ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </div>
      </SidePanel>
    </section>
  );
}
