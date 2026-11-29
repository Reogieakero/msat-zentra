"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Megaphone,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { StatDeck } from "@/components/ui/stat-deck";
import { apiClient } from "@/lib/api/client";
import type { RegistryDesk } from "@/services/registry/overview.service";
import type {
  AdviserAccessRequest,
} from "@/components/shared/adviser-access/adviser-access-types";
import {
  getStudentListStats,
  mergeConfirmedMarks,
} from "@/components/shared/adviser-access/adviser-access-types";
import { ZentraEmptyCard } from "@/components/shared/zentra-empty-card/ZentraEmptyCard";
import { AccessWorkbench, type StatusFilter } from "./AccessWorkbench";
import {
  AdviserAccessDeckSkeleton,
  AdviserAccessWorkbenchSkeleton,
} from "./AccessWorkbenchSkeleton";
import styles from "./adviser-access.module.css";

type RequestsResponse = { requests: AdviserAccessRequest[] };

/** Banded desk endpoint — the registrar reads G11–12, the record keeper G7–10. */
const ENDPOINT: Record<RegistryDesk, string> = {
  registrar: "/api/registrar/adviser-access-requests",
  "record-keeper": "/api/record-keeper/adviser-access-requests",
};

/** Realtime channels invalidate these keys, so each desk keeps its own cache. */
const QUERY_KEY: Record<RegistryDesk, string> = {
  registrar: "registrar-adviser-access",
  "record-keeper": "record-keeper-adviser-access",
};

/** Grade band each desk owns — only the copy changes between the two. */
const BAND: Record<RegistryDesk, { range: string; title: string }> = {
  registrar: { range: "11–12", title: "Grades 11–12" },
  "record-keeper": { range: "7–10", title: "Grades 7–10" },
};

interface StatItem {
  key: "pendingChecking" | "approved" | "reportedMissing" | "totalRequested";
  icon: LucideIcon;
  label: string;
  unit: string;
  hint: string;
  count: number;
  tone?: "amber" | "red" | "green";
}

export function AdviserAccessWorkspace({ desk }: { desk: RegistryDesk }) {
  const { data, isPending, isError, isFetching } = useQuery({
    queryKey: [QUERY_KEY[desk]],
    queryFn: () =>
      apiClient
        .get<RequestsResponse>(ENDPOINT[desk])
        .then((res) => mergeConfirmedMarks(res.data.requests)),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");

  const requests = React.useMemo(() => data ?? [], [data]);
  const pendingRequests = React.useMemo(
    () => requests.filter((r) => r.status === "pending"),
    [requests],
  );

  const stats = React.useMemo(() => getStudentListStats(pendingRequests), [pendingRequests]);

  const kpis: StatItem[] = [
    {
      key: "pendingChecking",
      icon: Clock,
      label: "Unchecked learners",
      unit: "to check",
      hint: "Awaiting the SF10 check",
      count: stats.pendingChecking,
      tone: "amber",
    },
    {
      key: "approved",
      icon: CheckCircle2,
      label: "Approved",
      unit: "granted",
      hint: "Access granted per learner",
      count: stats.approved,
      tone: "green",
    },
    {
      key: "reportedMissing",
      icon: Megaphone,
      label: "Reported missing",
      unit: "reported",
      hint: "No record — adviser notified",
      count: stats.reportedMissing,
      tone: "red",
    },
    {
      key: "totalRequested",
      icon: Users,
      label: "Total requested",
      unit: "learners",
      hint: "Learners across pending requests",
      count: stats.totalRequested,
    },
  ];

  const shareBase = Math.max(1, stats.totalRequested);
  const kpiActive = (key: StatItem["key"]) =>
    (key === "totalRequested" && statusFilter === "all") ||
    (key === "pendingChecking" && statusFilter === "pendingChecking") ||
    (key === "approved" && statusFilter === "approved") ||
    (key === "reportedMissing" && statusFilter === "reported");

  const onKpiClick = (key: StatItem["key"]) => {
    const next: StatusFilter =
      key === "totalRequested"
        ? "all"
        : key === "pendingChecking"
          ? "pendingChecking"
          : key === "approved"
            ? "approved"
            : "reported";
    setStatusFilter(next);
  };

  if (isError) {
    return (
      <section className={styles.page}>
        <div className={styles.errorCard} role="alert">
          Failed to load access requests. Refresh to try again.
        </div>
      </section>
    );
  }

  if (isPending || (isFetching && requests.length === 0)) {
    return (
      <section className={styles.page}>
        <AdviserAccessDeckSkeleton />
        <AdviserAccessWorkbenchSkeleton />
      </section>
    );
  }

  if (pendingRequests.length === 0 && !isFetching) {
    // Nothing to work: the empty message is the whole page — no header banner
    // and no request rail until a request actually arrives.
    return (
      <section className={styles.page}>
        <ZentraEmptyCard
          icon={ShieldCheck}
          title="No adviser access requests"
          hint={`No pending adviser access requests for grades ${BAND[desk].range}. New requests appear here in real time.`}
          label="No access requests"
          centered
        />
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <StatDeck
        ariaLabel="Access request stats"
        items={kpis.map((item) => ({
          key: item.key,
          icon: item.icon,
          label: item.label,
          unit: item.unit,
          hint: item.hint,
          value: item.count,
          tone: item.tone,
          meter: Math.round((item.count / shareBase) * 100),
          onClick: () => onKpiClick(item.key),
          active: kpiActive(item.key),
          ariaLabel: `${item.label}: ${item.count} ${item.unit} — filter the workbench`,
        }))}
      />

      <AccessWorkbench
        desk={desk}
        requests={pendingRequests}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        isFetching={isFetching}
      />
    </section>
  );
}
