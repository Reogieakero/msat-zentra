"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/coordinator-sidebar";

/**
 * ADM coordinator global search: the shared topbar trigger + page palette,
 * grouped by workspace exactly like the sidebar.
 */
export function CoordinatorGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="ADM coordinator" />;
}
