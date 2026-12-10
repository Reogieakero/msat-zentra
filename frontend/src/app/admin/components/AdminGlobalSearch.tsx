"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/admin-sidebar";

/**
 * Administrator global search: the shared topbar trigger + page palette,
 * grouped by workspace exactly like the sidebar.
 */
export function AdminGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="admin" />;
}
