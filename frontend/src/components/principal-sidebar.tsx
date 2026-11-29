"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";

import { GlassDock } from "./nav/GlassDock";
import { NAV_ICONS } from "./nav/sidebar-icons";
import {
  usePrincipalNavDots,
  usePrincipalNavDotInvalidation,
  type PrincipalNavDots,
} from "@/services/principal/navCounts.service";

type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  /** Red "new or updated since you last looked" dot. */
  dot?: boolean;
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { title: "Overview", href: "/principal/overview", icon: NAV_ICONS.overview },
    ],
  },
  {
    label: "Academics",
    items: [
      { title: "Academics", href: "/principal/academics", icon: NAV_ICONS.academics },
      {
        title: "Assigning",
        href: "/principal/academics/assign",
        icon: NAV_ICONS.assigning,
      },
      {
        title: "Timetable",
        href: "/principal/academics/schedule",
        icon: NAV_ICONS.scheduleApproval,
      },
    ],
  },
  {
    label: "Risk",
    items: [
      { title: "Risk Board", href: "/principal/risk", icon: NAV_ICONS.riskBoard },
      { title: "Students", href: "/principal/risk/students", icon: NAV_ICONS.students },
      {
        title: "Attendance Heatmap",
        href: "/principal/risk/heatmaps/attendance",
        icon: NAV_ICONS.attendance,
      },
      {
        title: "Academic Heatmap",
        href: "/principal/risk/heatmaps/academics",
        icon: NAV_ICONS.academicHeatmap,
      },
      {
        title: "Anecdotal Records",
        href: "/principal/risk/heatmaps/records",
        icon: NAV_ICONS.behavioralRecords,
      },
      {
        title: "Interventions",
        href: "/principal/risk/interventions",
        icon: NAV_ICONS.interventions,
      },
    ],
  },
  {
    label: "ADM Cases",
    items: [
      {
        title: "Referrals",
        href: "/principal/adm/referrals/all",
        icon: NAV_ICONS.referrals,
      },
    ],
  },
  {
    label: "Insights",
    items: [
      { title: "ADM Report", href: "/principal/adm", icon: NAV_ICONS.admReport },
      { title: "Honor Roll", href: "/principal/honor-roll", icon: NAV_ICONS.honorRoll },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        title: "General Settings",
        href: "/principal/settings",
        icon: NAV_ICONS.settings,
      },
    ],
  },
];

/* Which live board each nav entry watches. The dot comes from
   `/api/principal/nav-counts`; a page with nothing unseen shows no dot. */
const QUEUE_FOR_HREF: Record<string, keyof PrincipalNavDots> = {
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

function withDots(groups: NavGroup[], dots: PrincipalNavDots): NavGroup[] {
  return groups.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      dot: Boolean(QUEUE_FOR_HREF[item.href] && dots[QUEUE_FOR_HREF[item.href]]),
    })),
  }));
}

/**
 * Principal desk navigation host: the shared floating glass dock, fed by the
 * principal nav with the live "new or updated" dots.
 */
export function PrincipalSidebar() {
  const pathname = usePathname();
  const dots = usePrincipalNavDots();
  usePrincipalNavDotInvalidation(dots);
  const nav = React.useMemo(() => withDots(NAV, dots), [dots]);

  return (
    <GlassDock
      groups={nav}
      pathname={pathname ?? ""}
      ariaLabel="Principal sections"
    />
  );
}
