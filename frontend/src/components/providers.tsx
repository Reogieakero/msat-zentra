"use client";

import * as React from "react";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { TermProvider } from "@/lib/term/TermContext";
import { TermSelectOverlay } from "@/components/term/TermSelectOverlay";
import { Sf10BulkUploadProvider } from "@/components/registry/sf10/sf10-bulk-upload-context";
import { AdviserAccessCheckProvider } from "@/components/shared/adviser-access/adviser-access-check-context";
import { TeacherSubmitDockProvider } from "@/components/shared/referral-submit/referral-submit-dock-context";
import { LockGradesDockProvider } from "@/components/shared/lock-grades/lock-grades-dock-context";
import { DockProvider } from "@/components/dock/dock-store";
import { SharedDock } from "@/components/dock/SharedDock";
import { AuthSync } from "@/components/auth/AuthSync";
import { StatusOverlayProvider } from "@/components/errors/StatusOverlayProvider";
import {
  emitStatus,
  mutationErrorShouldSurface,
  queryErrorShouldSurface,
  statusFromError,
} from "@/lib/errors/status";
import { getAccessToken } from "@/lib/api/client";

type Theme = "light" | "dark";

export type FontPref = "inter";

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: Theme;
  setTheme: (theme: Theme) => void;
};

const ThemeContext = React.createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = "theme";

const FontContext = React.createContext<{
  font: FontPref;
  setFont: (font: FontPref) => void;
} | null>(null);
const FONT_STORAGE_KEY = "zentra.font";

function getInitialFont(): FontPref {
  return "inter";
}

function applyFont() {
  const root = document.documentElement;
  root.style.setProperty("--font-sans", "var(--font-inter)");
}

export function FontProvider({ children }: { children: React.ReactNode }) {
  const [font, setFontState] = React.useState<FontPref>("inter");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const initial = getInitialFont();
    setFontState(initial);
    applyFont();
    setMounted(true);
  }, []);

  const setFont = React.useCallback((next: FontPref) => {
    setFontState(next);
    applyFont();
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    } catch {

    }
  }, []);

  const value = React.useMemo(
    () => ({ font: mounted ? font : "inter", setFont }),
    [font, mounted, setFont],
  );

  return <FontContext.Provider value={value}>{children}</FontContext.Provider>;
}

export function useFont(): { font: FontPref; setFont: (f: FontPref) => void } {
  const context = React.useContext(FontContext);
  if (!context) {
    return { font: "inter", setFont: () => {} };
  }
  return context;
}

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>("dark");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const initial = getInitialTheme();
    setThemeState(initial);
    applyTheme(initial);
    setMounted(true);
  }, []);

  const setTheme = React.useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {

    }
  }, []);

  const value = React.useMemo<ThemeContextValue>(
    () => ({ theme: mounted ? theme : "dark", resolvedTheme: theme, setTheme }),
    [theme, mounted, setTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = React.useContext(ThemeContext);
  if (!context) {
    return { theme: "dark" as Theme, resolvedTheme: "dark" as Theme, setTheme: () => {} };
  }
  return context;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        // Page-level failures surface through the unified status overlay, so a
        // desk never has to render a raw "Could not load…" line. A failed
        // background refetch keeps its last good data and stays silent; a desk
        // can opt out per query with `meta: { silentStatus: true }` (probes
        // that intentionally 404/403).
        queryCache: new QueryCache({
          onError: (error, query) => {
            const meta = query.meta as { silentStatus?: boolean } | undefined;
            if (meta?.silentStatus) return;
            if (query.state.data !== undefined) return;
            if (!getAccessToken()) return; // signed-out screens handle it in place
            if (!queryErrorShouldSurface(error)) return;
            emitStatus(statusFromError(error));
          },
        }),
        mutationCache: new MutationCache({
          onError: (error) => {
            if (!getAccessToken()) return;
            if (!mutationErrorShouldSurface(error)) return;
            emitStatus(statusFromError(error));
          },
        }),
        defaultOptions: {
        queries: {

          staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <ThemeProvider>
      <FontProvider>
        <QueryClientProvider client={queryClient}>
          <StatusOverlayProvider>
          <DockProvider>
          <Sf10BulkUploadProvider>
            <AdviserAccessCheckProvider>
              <TeacherSubmitDockProvider>
              <LockGradesDockProvider>
              <TermProvider>
                <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
                <AuthSync />
                <Toaster position="top-right" />
                <TermSelectOverlay />
                <SharedDock />
              </TermProvider>
              </LockGradesDockProvider>
              </TeacherSubmitDockProvider>
            </AdviserAccessCheckProvider>
          </Sf10BulkUploadProvider>
          </DockProvider>
          </StatusOverlayProvider>
        </QueryClientProvider>
      </FontProvider>
    </ThemeProvider>
  );
}
