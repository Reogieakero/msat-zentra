"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";

/** One page version: id plus a version that changes whenever the page's data does. */
export interface PrincipalNavEntry {
  id: string;
  v: string;
}

export interface PrincipalNavQueues {
  overview: PrincipalNavEntry[];
  academics: PrincipalNavEntry[];
  assigning: PrincipalNavEntry[];
  timetable: PrincipalNavEntry[];
  riskBoard: PrincipalNavEntry[];
  riskStudents: PrincipalNavEntry[];
  attendanceHeatmap: PrincipalNavEntry[];
  academicHeatmap: PrincipalNavEntry[];
  recordsHeatmap: PrincipalNavEntry[];
  interventions: PrincipalNavEntry[];
  admReferrals: PrincipalNavEntry[];
  admReport: PrincipalNavEntry[];
  honorRoll: PrincipalNavEntry[];
}

/**
 * One boolean per principal sidebar page: true means the page has data that
 * changed since the principal last opened it. The rail renders a dot, not a
 * number — the exact size of the board is noise.
 */
export type PrincipalNavDots = Record<keyof PrincipalNavQueues, boolean>;

export const PRINCIPAL_NAV_COUNTS_KEY = ["principal", "nav-counts"] as const;

const STORAGE_PREFIX = "zentra.principal.nav.seen.";
const ROUTE_KEYS: Record<string, keyof PrincipalNavQueues> = {
  "/principal/overview": "overview",
  "/principal/academics": "academics",
  "/principal/academics/assign": "assigning",
  "/principal/academics/schedule": "timetable",
  "/principal/risk": "riskBoard",
  "/principal/risk/students": "riskStudents",
  "/principal/risk/heatmaps/attendance": "attendanceHeatmap",
  "/principal/risk/heatmaps/academics": "academicHeatmap",
  "/principal/risk/heatmaps/records": "recordsHeatmap",
  "/principal/risk/interventions": "interventions",
  "/principal/adm/referrals/all": "admReferrals",
  "/principal/adm": "admReport",
  "/principal/honor-roll": "honorRoll",
};

/**
 * Query keys each badged page renders. When a page's version moves, that
 * page's data is invalidated *before* the dot is visible, so opening it never
 * shows the pre-update board behind a fresh badge.
 */
export const NAV_QUEUE_QUERY_KEYS: Record<
  keyof PrincipalNavQueues,
  readonly (readonly string[])[]
> = {
  overview: [["overview"], ["principal-notifications"]],
  academics: [["academics"]],
  assigning: [["principal-assign"]],
  timetable: [["principal-schedule-sections"], ["principal-schedule-config"]],
  riskBoard: [["risk-board"], ["risk-trend"]],
  riskStudents: [["risk-students-all"], ["risk-heatmap"]],
  attendanceHeatmap: [
    ["attendance-section-averages"],
    ["attendance-needs-attention"],
    ["attendance-section-subject-heatmap"],
  ],
  academicHeatmap: [["academic-insights"], ["academic-subject-catalog"]],
  recordsHeatmap: [["records-heatmap"]],
  interventions: [["interventions-list"]],
  admReferrals: [["adm-referrals-cohort"], ["adm-dashboard"]],
  admReport: [["adm-dashboard"], ["risk-board", "adm"]],
  honorRoll: [["academic-insights", "honor-roll-live"]],
};

export async function fetchPrincipalNavQueues(
  signal?: AbortSignal,
): Promise<PrincipalNavQueues> {
  const { data } = await apiClient.get<PrincipalNavQueues>(
    "/api/principal/nav-counts",
    { signal },
  );
  return data;
}

/** page key → version seen when the principal last looked at that page. */
type SeenMap = Record<string, string>;

function readSeen(key: string): SeenMap {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const map: SeenMap = {};
    for (const [id, version] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof version === "string") map[id] = version;
    }
    return map;
  } catch {
    return {};
  }
}

function writeSeen(key: string, entries: PrincipalNavEntry[]) {
  try {
    const map: SeenMap = {};
    for (const entry of entries) map[entry.id] = entry.v;
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(map));
  } catch {
    // Private mode / quota: the dot falls back to "everything is new".
  }
}

function activeKey(pathname: string): keyof PrincipalNavQueues | null {
  return ROUTE_KEYS[pathname.replace(/\/+$/, "")] ?? null;
}

const QUEUE_KEYS: (keyof PrincipalNavQueues)[] = [
  "overview",
  "academics",
  "assigning",
  "timetable",
  "riskBoard",
  "riskStudents",
  "attendanceHeatmap",
  "academicHeatmap",
  "recordsHeatmap",
  "interventions",
  "admReferrals",
  "admReport",
  "honorRoll",
];

const ZERO_DOTS = Object.fromEntries(
  QUEUE_KEYS.map((key) => [key, false]),
) as PrincipalNavDots;

const noopSubscribe = () => () => {};

/**
 * Sidebar dots mean "new or updated since you last opened this page", like the
 * bell's unread dot: opening a page clears its dot, and data that arrives or
 * changes afterwards brings it back.
 *
 * Realtime invalidates the query the moment a published principal table changes
 * (notifications, referrals, ADM cases, sections, interventions, sessions, risk
 * snapshots), and a visible-tab poll covers the tables Realtime does not
 * publish (attendance, gradebook rows, anecdotal records) plus a socket that is
 * down.
 */
export function usePrincipalNavDots(): PrincipalNavDots {
  const pathname = usePathname();
  const { data } = useQuery({
    queryKey: [...PRINCIPAL_NAV_COUNTS_KEY],
    queryFn: ({ signal }) => fetchPrincipalNavQueues(signal),
    // 60s visible-tab poll: realtime is the fast path, and a hidden tab shows no
    // dots. Each poll is a Postgres round trip billed as Supabase egress.
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  // LocalStorage is a client-only external store; keep the first hydration
  // render consistent without a mount-state effect.
  const isClient = React.useSyncExternalStore(noopSubscribe, () => true, () => false);
  const openPage = isClient ? activeKey(pathname) : null;

  // Entering a page marks what was already there as seen. Deliberately not
  // re-written on every refetch: data that lands while the principal is still on
  // that page must raise the dot.
  const seenForPageRef = React.useRef<keyof PrincipalNavQueues | null>(null);
  const [seenTick, bumpSeen] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!isClient) return;
    if (!openPage) {
      seenForPageRef.current = null;
      return;
    }
    if (!data || seenForPageRef.current === openPage) return;
    seenForPageRef.current = openPage;
    writeSeen(openPage, data[openPage]);
    bumpSeen();
  }, [isClient, data, openPage]);

  return React.useMemo(() => {
    if (!isClient) return ZERO_DOTS;
    // Re-read localStorage whenever the "seen" snapshot changes, even if the
    // queue payload is the same object.
    void seenTick;
    const queue = data;
    if (!queue) return ZERO_DOTS;
    const has = (key: keyof PrincipalNavQueues) => {
      const seen = readSeen(key);
      return queue[key].some((entry) => seen[entry.id] !== entry.v);
    };
    return Object.fromEntries(QUEUE_KEYS.map((k) => [k, has(k)])) as PrincipalNavDots;
  }, [data, seenTick, isClient]);
}

/**
 * When a dot turns on, refresh that page's data first so opening the page never
 * shows the pre-update board behind a fresh badge. Writes that emit no realtime
 * frame are only discovered by the nav poll, so this keeps the dot and its page
 * in the same tick.
 */
export function usePrincipalNavDotInvalidation(dots: PrincipalNavDots) {
  const queryClient = useQueryClient();
  const previous = React.useRef<PrincipalNavDots>(ZERO_DOTS);
  React.useEffect(() => {
    for (const key of QUEUE_KEYS) {
      if (!dots[key] || previous.current[key]) continue;
      for (const queryKey of NAV_QUEUE_QUERY_KEYS[key]) {
        void queryClient.invalidateQueries({ queryKey: [...queryKey] });
      }
    }
    previous.current = dots;
  }, [dots, queryClient]);
}
