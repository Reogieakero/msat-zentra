"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/principal-sidebar";

/**
 * Principal global search: the shared topbar trigger + page palette, grouped
 * by workspace exactly like the sidebar.
 */
export function PrincipalGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="principal" />;
}
