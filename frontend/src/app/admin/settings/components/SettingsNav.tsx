"use client";

import {
  CalendarDays,
  CalendarRange,
  KeyRound,
  Palette,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export interface SettingsSectionLink {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export function adminSettingsSections(): SettingsSectionLink[] {
  return [
    { id: "section-profile", label: "Profile", Icon: UserRound },
    { id: "section-term", label: "Term & school year", Icon: CalendarDays },
    { id: "section-schedule", label: "Class schedule", Icon: CalendarRange },
    { id: "section-appearance", label: "Appearance", Icon: Palette },
    { id: "section-password", label: "Password", Icon: KeyRound },
  ];
}

export function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const smooth =
    typeof window !== "undefined" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
}
