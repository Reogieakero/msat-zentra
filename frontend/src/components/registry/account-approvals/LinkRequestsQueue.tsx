"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Loader2, Link2, Unlink, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Textarea } from "@/components/ui/textarea";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { KanbanOverlay } from "@/components/ui/kanban-overlay";
import { InsightCallout } from "@/components/ui/insight-callout";
import { Pill } from "@/components/ui/pill";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import rowStyles from "@/components/ui/table-row-in.module.css";
import type { CSSProperties } from "react";
import { PAGE_SIZE, Pagination } from "@/components/shared/pagination";
import { toast } from "@/components/ui/sonner";
import { formatGrade, formatSection } from "@/lib/utils";
import {
  ACCOUNT_APPROVALS_KEY,
  LINK_REQUESTS_KEY,
  approveLinkRequest,
  fetchLinkRequests,
  messageOf,
  rejectLinkRequest,
  unlinkLinkRequest,
  type AdminLinkRequest,
  type LinkRequestStatus,
} from "./api";
import { formatRelativeTime } from "./types";

const HEAD_CLASS =
  "px-4 py-2.5 text-left text-[12px] font-medium tracking-[0.02em] whitespace-nowrap text-muted-foreground";

const STATUS_OPTIONS: { value: LinkRequestStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "linked", label: "Linked" },
];

type DialogMode = "decline" | "unlink";

/**
 * Guardian requests to be linked to a learner by LRN. A parent files one from
 * the parent workspace; approving stamps the link so the portal can read the
 * learner immediately, declining removes it and lets the parent ask again.
 * The "Linked" lane lists approved links so the administrator can unlink a
 * child from a guardian account (the guardian loses portal access at once).
 */
export function LinkRequestsQueue({ filterTabs }: { filterTabs?: React.ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = React.useState<LinkRequestStatus>("pending");
  const [page, setPage] = React.useState(1);
  const [queryInput, setQueryInput] = React.useState("");
  const [dialog, setDialog] = React.useState<{
    mode: DialogMode;
    row: AdminLinkRequest;
  } | null>(null);
  const [reason, setReason] = React.useState("");

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [...LINK_REQUESTS_KEY, status, page],
    queryFn: ({ signal }) => fetchLinkRequests(page, PAGE_SIZE, status, signal),
    // There is no realtime stream on the admin desk; poll while the tab is open.
    refetchInterval: 20_000,
  });

  const act = useMutation({
    mutationFn: ({
      mode,
      id,
      reason: why,
    }: {
      mode: DialogMode | "approve";
      id: string;
      reason?: string;
      name?: string;
    }) =>
      mode === "approve"
        ? approveLinkRequest(id)
        : mode === "decline"
          ? rejectLinkRequest(id, why)
          : unlinkLinkRequest(id, why),
    onSuccess: (_res, { mode, name }) => {
      toast.success(
        mode === "approve"
          ? {
              title: "Learner linked",
              description: `${name ?? "The learner"} is now visible in the parent workspace.`,
            }
          : mode === "decline"
            ? {
                title: "Request declined",
                description: `${name ?? "The learner"} was not linked.`,
              }
            : {
                title: "Learner unlinked",
                description: `${name ?? "The learner"} is no longer linked to this guardian.`,
              },
      );
      void qc.invalidateQueries({ queryKey: LINK_REQUESTS_KEY });
      void qc.invalidateQueries({ queryKey: ACCOUNT_APPROVALS_KEY });
      void qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    },
    onError: (err) => {
      toast.error({ title: "Action failed", description: messageOf(err) });
    },
    onSettled: () => {
      void refetch();
    },
  });

  const rows = React.useMemo(() => data?.data ?? [], [data]);
  const total = data?.total ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const actingId = act.isPending ? act.variables?.id : undefined;
  const linked = status === "linked";

  const visibleRows = React.useMemo(() => {
    const q = queryInput.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.parent.name} ${r.parent.email} ${r.student.name} ${r.student.lrn} ${r.student.sectionName ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [rows, queryInput]);

  return (
    <>
      <KanbanBoard
        title={linked ? "Linked learners" : "Learner link requests"}
        icon={<Link2 size={14} className="text-primary" aria-hidden />}
        bare
        description={
          linked
            ? "Guardian accounts currently linked to a learner. Unlink to revoke access."
            : "Parents asking to link a child to their account by LRN."
        }
        ariaLabel={
          linked ? "Approved guardian learner links" : "Pending guardian learner link requests"
        }
        headerToolbar={
          <>
            {filterTabs}
            <FilterTabs
              label="Link status"
              variant="tags"
              value={status}
              onChange={(next: LinkRequestStatus) => {
                setStatus(next);
                setPage(1);
                setQueryInput("");
              }}
              options={STATUS_OPTIONS}
            />
            <SearchField
              className="w-56"
              placeholder="Search parent, learner or LRN…"
              value={queryInput}
              onChange={setQueryInput}
              aria-label="Search learner link records"
            />
          </>
        }
        footer={
          total > PAGE_SIZE ? (
            <Pagination currentPage={safePage} totalItems={total} onPageChange={setPage} />
          ) : undefined
        }
      >
        {isPending ? (
          <p className="py-4 text-[13px] text-muted-foreground">
            {linked ? "Loading linked learners…" : "Loading link requests…"}
          </p>
        ) : isError ? (
          <p className="py-4 text-sm text-muted-foreground">
            Could not load learner links.{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Retry
            </button>
          </p>
        ) : visibleRows.length === 0 ? (
          <div className="flex w-full justify-center py-4">
            <InsightCallout role="status" className="w-full max-w-xl text-left">
              {queryInput.trim() ? (
                <>
                  <strong>No {linked ? "links" : "link requests"} match &ldquo;
                  {queryInput.trim()}&rdquo;.</strong> Clear the filter to see the whole queue.
                </>
              ) : linked ? (
                <>
                  <Link2 size={14} className="mr-1 inline" aria-hidden />
                  No guardian is linked to a learner yet.
                </>
              ) : (
                <>
                  <Clock size={14} className="mr-1 inline" aria-hidden />
                  No parents are waiting to link a learner.
                </>
              )}
            </InsightCallout>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card dark:bg-transparent">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={HEAD_CLASS}>
                    Guardian
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Learner
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Grade / Section
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Relationship
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {linked ? "Linked" : "Requested"}
                  </th>
                  <th scope="col" className={`${HEAD_CLASS} text-right`}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, index) => {
                  const busy = actingId === row.id;
                  return (
                    <tr
                      key={row.id}
                      style={{ "--row-delay": `${Math.min(index, 11) * 35}ms` } as CSSProperties}
                      className={`${rowStyles.row} border-b border-border/60 transition-colors duration-150 last:border-b-0 hover:bg-muted/60`}
                    >
                      <td className="px-4 py-2.5 align-middle">
                        <div className="flex items-center gap-2.5">
                          <StudentMascot name={row.parent.name} seed={row.parent.id} size={32} />
                          <div className="min-w-0">
                            <p className="m-0 truncate text-[13px] leading-tight font-semibold text-foreground">
                              {row.parent.name}
                            </p>
                            <p className="m-0 truncate text-[12px] leading-tight text-muted-foreground">
                              {row.parent.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 align-middle">
                        <p className="m-0 truncate text-[13px] leading-tight font-semibold text-foreground">
                          {row.student.name}
                        </p>
                        <p className="m-0 truncate text-[12px] leading-tight text-muted-foreground tabular-nums">
                          LRN {row.student.lrn}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 align-middle whitespace-nowrap text-[12px] text-muted-foreground">
                        {formatGrade(row.student.gradeLevel) || "—"}
                        {row.student.sectionName
                          ? ` · ${formatSection(row.student.sectionName)}`
                          : ""}
                      </td>
                      <td className="px-4 py-2.5 align-middle whitespace-nowrap">
                        <Pill tone="neutral" label="Relationship">
                          {row.relationship}
                        </Pill>
                      </td>
                      <td
                        className="px-4 py-2.5 align-middle whitespace-nowrap text-[12px] tabular-nums text-muted-foreground"
                        title={`Requested ${new Date(row.requestedAt).toLocaleString()}`}
                      >
                        {formatRelativeTime(row.requestedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right align-middle whitespace-nowrap">
                        {linked ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-6 gap-1 px-2 text-[12px] text-destructive hover:text-destructive"
                            disabled={act.isPending}
                            onClick={() => {
                              setReason("");
                              setDialog({ mode: "unlink", row });
                            }}
                            aria-label={`Unlink ${row.student.name} from ${row.parent.name}`}
                          >
                            {busy && act.variables?.mode === "unlink" ? (
                              <Loader2 size={12} className="animate-spin" aria-hidden />
                            ) : (
                              <Unlink size={12} aria-hidden />
                            )}
                            Unlink
                          </Button>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              className="h-6 gap-1 px-2 text-[12px]"
                              disabled={act.isPending}
                              onClick={() =>
                                act.mutate({
                                  mode: "approve",
                                  id: row.id,
                                  name: row.student.name,
                                })
                              }
                              aria-label={`Approve link to ${row.student.name}`}
                            >
                              {busy && act.variables?.mode === "approve" ? (
                                <Loader2 size={12} className="animate-spin" aria-hidden />
                              ) : (
                                <Check size={12} aria-hidden />
                              )}
                              Approve
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-6 gap-1 px-2 text-[12px] text-destructive hover:text-destructive"
                              disabled={act.isPending}
                              onClick={() => {
                                setReason("");
                                setDialog({ mode: "decline", row });
                              }}
                              aria-label={`Decline link to ${row.student.name}`}
                            >
                              <X size={12} aria-hidden />
                              Decline
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </KanbanBoard>

      <KanbanOverlay
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog?.mode === "unlink" ? "Unlink learner" : "Decline learner link request"}
        description={
          dialog
            ? dialog.mode === "unlink"
              ? `${dialog.row.parent.name} will lose access to ${dialog.row.student.name}'s records immediately.`
              : `${dialog.row.parent.name} will be told the link to ${dialog.row.student.name} was not approved.`
            : undefined
        }
        icon={<X size={14} className="text-red-500" aria-hidden />}
        busy={act.isPending}
        dismissable={!act.isPending}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={act.isPending}
              onClick={() => setDialog(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={act.isPending}
              onClick={() => {
                const target = dialog;
                if (!target) return;
                act.mutate(
                  {
                    mode: target.mode,
                    id: target.row.id,
                    reason: reason.trim() || undefined,
                    name: target.row.student.name,
                  },
                  { onSuccess: () => setDialog(null) },
                );
              }}
            >
              {act.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              {dialog?.mode === "unlink" ? "Unlink learner" : "Decline request"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="link-dialog-reason" className="text-sm font-medium">
            Reason <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea
            id="link-dialog-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              dialog?.mode === "unlink"
                ? "e.g. The guardian asked to be removed from this learner."
                : "e.g. The LRN does not match this guardian's records."
            }
            rows={3}
          />
        </div>
      </KanbanOverlay>
    </>
  );
}
