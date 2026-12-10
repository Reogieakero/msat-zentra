"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, AUTH_CHANGED_EVENT, getAccessToken } from "@/lib/api/client";
import { decodeTokenIdentity, canSteerTermRole, isTeacherRole } from "@/lib/auth/roles";
import {
  fetchTeacherScopeYears,
  hasTeacherAssignment,
  teacherScopeYearsKey,
  type TeacherScopeYear,
} from "@/services/teacher/scopeYears.service";
import {
  clearStoredTerm,
  purgeLegacyTermStorage,
  readStoredTerm,
  readTermPrompt,
  writeStoredTerm,
  writeTermPrompt,
  type StoredTerm,
} from "@/lib/term/termStorage";

export interface TermOption {
  id: string;
  termNumber: number;
  startDate: string | null;
  endDate: string | null;
}

export interface SchoolYearOption {
  id: string;
  name: string;
  isActive: boolean;
  isCurrent: boolean;
  startDate: string;
  endDate: string;
  terms: TermOption[];
}

/** The term a term-steering role selected (teachers and staff desks). */
export type ActiveTerm = StoredTerm;

/** Server-marked active school year (from `/api/academics/school-years`). */
export interface ActiveSchoolYear {
  id: string;
  name: string;
}

async function fetchSchoolYears(): Promise<SchoolYearOption[]> {
  const { data } = await apiClient.get<{ schoolYears: SchoolYearOption[] }>(
    "/api/academics/school-years",
  );
  return data.schoolYears ?? [];
}

export function resolveDefaultTerm(years: SchoolYearOption[]): ActiveTerm | null {
  if (years.length === 0) return null;
  const now = Date.now();
  for (const y of years) {
    for (const t of y.terms) {
      if (!t.startDate || !t.endDate) continue;
      const s = new Date(t.startDate).getTime();
      const e = new Date(t.endDate).getTime();
      if (s <= now && now <= e) {
        return { schoolYearId: y.id, schoolYearName: y.name, termId: t.id, termNumber: t.termNumber };
      }
    }
  }
  const active = years.find((y) => y.isActive) ?? years[0];
  const first = [...active.terms].sort((a, b) => a.termNumber - b.termNumber)[0];
  if (!first) return null;
  return { schoolYearId: active.id, schoolYearName: active.name, termId: first.id, termNumber: first.termNumber };
}

interface TermContextValue {
  schoolYears: SchoolYearOption[];
  isLoading: boolean;
  isError: boolean;
  activeTerm: ActiveTerm | null;
  activeSchoolYear: ActiveSchoolYear | null;
  termReady: boolean;
  /**
   * Store a new term for this desk. Reloads the page by default because many
   * pages keep page-local state on the old term; pass `{ reload: false }` for
   * desks whose queries are fully keyed by the term (they refetch in place).
   */
  setActiveTerm: (term: ActiveTerm, options?: { reload?: boolean }) => void;
  /** Drop the stored pick so pages follow the server's active scope again. */
  clearActiveTerm: () => void;
  promptRequired: boolean;
  setPromptRequired: (required: boolean) => void;
  /**
   * Teacher desks only: the school years this login advises/teaches in. The
   * settings scope card uses it to label years and to default to one the desk
   * can actually load instead of the school's (possibly empty) active year.
   */
  teacherScopeYears: TeacherScopeYear[] | null;
}

const TermContext = React.createContext<TermContextValue | null>(null);

export function TermProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [activeTerm, setActiveTermState] = React.useState<ActiveTerm | null>(null);
  const [promptRequired, setPromptRequiredState] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  // `getAccessToken()` is a localStorage read, so a client-side sign-in (the
  // login form only pushes a route) would otherwise leave this provider rendered
  // against the signed-out session forever: `hasToken` stayed false, the
  // school-year query never ran, and the School year panel read empty until a
  // hard refresh. The auth event forces a re-render with the new token.
  const [, setAuthVersion] = React.useState(0);

  React.useEffect(() => {
    const bump = () => setAuthVersion((v) => v + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, bump);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, bump);
  }, []);


  // Decoded fresh each render so login/logout/account switches are picked up
  // as soon as the provider re-renders (e.g. when LoginForm sets the prompt).
  const identity = decodeTokenIdentity(getAccessToken());
  const userSub = identity?.sub ?? null;
  const steersTerm = identity ? canSteerTermRole(identity.role) : false;

  const hasToken = ready && getAccessToken() != null;

  const query = useQuery({
    queryKey: ["term-picker", "school-years"],
    queryFn: fetchSchoolYears,
    enabled: hasToken,
    staleTime: 60_000,
    retry: 1,
    // The global default turns focus refetching off, but this list is the only
    // way a desk learns the admin created/activated a school year or term. It
    // is fetched once at app mount, so without this a tab opened before the
    // admin's write kept an empty/stale scope forever (only a hard reload
    // refreshed it).
    refetchOnWindowFocus: true,
  });

  const teacherScope = useQuery({
    queryKey: teacherScopeYearsKey(userSub),
    queryFn: fetchTeacherScopeYears,
    enabled: hasToken && isTeacherRole(identity?.role),
    staleTime: 5 * 60_000,
    retry: 0,
    refetchOnWindowFocus: true,
  });
  const teacherScopeYears = isTeacherRole(identity?.role)
    ? (teacherScope.data?.years ?? null)
    : null;
  // A teacher's desk must not fire term-scoped reads before their own year is
  // stored: with no pick the request goes out header-less and the server
  // resolves the school's active year, which may hold no advisory/load at all
  // (404 NOT_ADVISER on the advisory desk). Readiness is derived, not state:
  // it flips the moment the auto-scope effect below persists the pick.
  const assignedScopeIds = React.useMemo(
    () =>
      new Set(
        (teacherScopeYears ?? [])
          .filter(hasTeacherAssignment)
          .map((s) => s.schoolYearId),
      ),
    [teacherScopeYears],
  );
  const yearsLoaded = query.isSuccess || query.isError;
  // A year with no terms cannot be defaulted into; don't hold the desk forever
  // on a half-configured school year.
  const preferredYearHasTerms = React.useMemo(() => {
    if (!yearsLoaded) return true;
    const year = (query.data ?? []).find((y) => assignedScopeIds.has(y.id));
    return !year || year.terms.length > 0;
  }, [yearsLoaded, query.data, assignedScopeIds]);
  const scopeReady =
    !isTeacherRole(identity?.role) ||
    teacherScope.isError ||
    (teacherScope.isSuccess &&
      yearsLoaded &&
      (assignedScopeIds.size === 0 ||
        activeTerm !== null ||
        !preferredYearHasTerms));

  React.useEffect(() => {
    purgeLegacyTermStorage();
  }, []);

  // Latest loaded school years, readable from `setActiveTerm` (which stamps the
  // pick with the year that is active right now) without re-creating callbacks.
  const schoolYearsRef = React.useRef<SchoolYearOption[]>([]);
  React.useEffect(() => {
    schoolYearsRef.current = query.data ?? [];
  }, [query.data]);

  // Load the CURRENT user's stored term whenever the signed-in account
  // changes (mount, login, account switch) — never another account's value.
  React.useEffect(() => {
    setActiveTermState(readStoredTerm(userSub));
    setPromptRequiredState(readTermPrompt());
    setReady(true);
  }, [userSub]);

  // Cross-tab/focus sync: another tab can change the term or the prompt flag.
  React.useEffect(() => {
    const sync = () => {
      const nextSub = decodeTokenIdentity(getAccessToken())?.sub ?? null;
      const next = readStoredTerm(nextSub);
      setActiveTermState((prev) => {
        const unchanged =
          prev === next ||
          (prev !== null &&
            next !== null &&
            prev.termId === next.termId &&
            prev.schoolYearId === next.schoolYearId);
        if (unchanged) return prev;
        void queryClient.invalidateQueries({
          predicate: (q) =>
            q.queryKey[0] !== "term-picker" && q.queryKey[0] !== "school-years",
        });
        return next;
      });
      setPromptRequiredState(readTermPrompt());
    };
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, [queryClient]);

  const setActiveTerm = React.useCallback(
    (term: ActiveTerm, options?: { reload?: boolean }) => {
      const unchanged =
        activeTerm?.termId === term.termId &&
        activeTerm?.schoolYearId === term.schoolYearId;
      setActiveTermState((prev) => {
        if (prev?.termId !== term.termId || prev?.schoolYearId !== term.schoolYearId) {
          void queryClient.invalidateQueries({
            predicate: (q) =>
              q.queryKey[0] !== "term-picker" && q.queryKey[0] !== "school-years",
          });
        }
        return term;
      });
      const sub = decodeTokenIdentity(getAccessToken())?.sub ?? null;
      // Stamp which school year was active at pick time — the schedule desks
      // treat a pick from an older active year as stale once a new year lands.
      const activeYearId = schoolYearsRef.current.find((y) => y.isActive)?.id;
      writeStoredTerm(sub, activeYearId ? { ...term, activeYearId } : term);
      // Term changes touch every page's dataset, cache key and local state.
      // Reload once so the workspace rebuilds entirely against the new scope
      // (query invalidation alone leaves page-local state on the old term).
      // Desks whose queries are all keyed by the term opt out and refetch.
      if (!unchanged && options?.reload !== false && typeof window !== "undefined") {
        window.location.reload();
      }
    },
    [queryClient, activeTerm],
  );

  const clearActiveTerm = React.useCallback(() => {
    const sub = decodeTokenIdentity(getAccessToken())?.sub ?? null;
    clearStoredTerm(sub);
    setActiveTermState(null);
    void queryClient.invalidateQueries({
      predicate: (q) =>
        q.queryKey[0] !== "term-picker" && q.queryKey[0] !== "school-years",
    });
  }, [queryClient]);

  // The administrator steers the desk explicitly: any school year and term they
  // pick in Settings / the School year panel is what every page reads (that is
  // how a future year is prepared before it becomes active). Only repair a pick
  // that points at a year/term the admin has since deleted; never force the
  // active year, which made a future pick silently snap back.
  React.useEffect(() => {
    if (!steersTerm || identity?.role !== "admin") return;
    const years = query.data;
    if (!years || years.length === 0 || !activeTerm) return;
    const pickYear = years.find((y) => y.id === activeTerm.schoolYearId);
    if (pickYear && pickYear.terms.some((t) => t.id === activeTerm.termId)) return;
    const target =
      pickYear && pickYear.terms.length > 0
        ? pickYear
        : years.find((y) => y.isActive) ?? years[0];
    const fallback = resolveDefaultTerm([target]);
    if (!fallback) return;
    const activeYearId = years.find((y) => y.isActive)?.id;
    setActiveTerm(
      activeYearId ? { ...fallback, activeYearId } : fallback,
      { reload: false },
    );
  }, [steersTerm, identity?.role, query.data, activeTerm, setActiveTerm]);

  const setPromptRequired = React.useCallback((required: boolean) => {
    setPromptRequiredState(required);
    writeTermPrompt(required);
  }, []);

  // Teacher desks follow the login's own assignment, not the school's active
  // year. An administrator rolling over to a new school year leaves the old one
  // as the only place the teacher advises/teaches, so opening on the active
  // year made the advisory desk 404 ("No advisory section assigned"). Pick the
  // newest year the login has an advisory (or a load) in; a deliberately stored
  // pick inside such a year is left alone.
  React.useEffect(() => {
    if (!ready || !isTeacherRole(identity?.role)) return;
    if (teacherScope.isError) return;
    const scopes = teacherScope.data?.years;
    if (!scopes || scopes.length === 0) return;
    const years = query.data;
    if (!years || years.length === 0) return;
    // An explicit pick (including another school year the admin added) always
    // wins; this only seeds the first visit.
    if (activeTerm) return;
    const scopeById = new Map(scopes.map((s) => [s.schoolYearId, s]));
    const preferred = years.find((y) => hasTeacherAssignment(scopeById.get(y.id)));
    if (!preferred) return;
    const fallback = resolveDefaultTerm([preferred]);
    if (!fallback) return;
    setActiveTerm(fallback, { reload: false });
  }, [
    ready,
    identity?.role,
    teacherScope.data,
    teacherScope.isError,
    query.data,
    activeTerm,
    setActiveTerm,
  ]);

  const activeSchoolYear = React.useMemo<ActiveSchoolYear | null>(() => {
    const active = (query.data ?? []).find((y) => y.isActive);
    return active ? { id: active.id, name: active.name } : null;
  }, [query.data]);

  const value = React.useMemo<TermContextValue>(
    () => ({
      schoolYears: query.data ?? [],
      isLoading: query.isLoading,
      isError: query.isError,
      // Roles that cannot steer the term never see term state, even if a stale
      // value exists in storage.
      activeTerm: steersTerm ? activeTerm : null,
      activeSchoolYear,
      termReady: ready && scopeReady,
      setActiveTerm,
      clearActiveTerm,
      promptRequired,
      setPromptRequired,
      teacherScopeYears,
    }),
    [
      query.data,
      query.isLoading,
      query.isError,
      steersTerm,
      activeTerm,
      activeSchoolYear,
      ready,
      scopeReady,
      teacherScopeYears,
      setActiveTerm,
      clearActiveTerm,
      promptRequired,
      setPromptRequired,
    ],
  );

  return <TermContext.Provider value={value}>{children}</TermContext.Provider>;
}

export function useTerm(): TermContextValue {
  const ctx = React.useContext(TermContext);
  if (!ctx) throw new Error("useTerm must be used within TermProvider");
  return ctx;
}
