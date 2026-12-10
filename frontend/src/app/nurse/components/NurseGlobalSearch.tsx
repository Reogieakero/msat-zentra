"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/nurse-sidebar";

/**
 * Nurse global search: the shared topbar trigger + page palette, grouped by
 * workspace exactly like the sidebar.
 */
export function NurseGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="nurse" />;
}
