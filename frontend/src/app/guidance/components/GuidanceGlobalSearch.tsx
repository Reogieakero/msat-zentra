"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/guidance-sidebar";

/**
 * Guidance global search: the shared topbar trigger + page palette, grouped by
 * workspace exactly like the sidebar.
 */
export function GuidanceGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="guidance" />;
}
