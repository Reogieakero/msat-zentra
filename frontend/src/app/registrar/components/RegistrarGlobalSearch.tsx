"use client";

import { DeskGlobalSearch } from "@/components/nav/desk-global-search";
import { NAV } from "@/components/registrar-sidebar";

/**
 * Registrar global search: the shared topbar trigger + page palette, grouped
 * by workspace exactly like the sidebar.
 */
export function RegistrarGlobalSearch() {
  return <DeskGlobalSearch nav={NAV} desk="registrar" />;
}
