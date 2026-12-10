"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/record-keeper-sidebar";

/**
 * Record-keeper global search: the shared topbar trigger + page palette,
 * grouped by workspace exactly like the sidebar.
 */
export function RecordKeeperGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="record keeper" />;
}
