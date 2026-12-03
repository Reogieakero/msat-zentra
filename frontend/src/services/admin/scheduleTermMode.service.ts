import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api/client";

export interface ScheduleTermModeTerm {
  id: string;
  termNumber: number;
  entryCount: number;
  approvedCount: number;
}

export interface ScheduleTermMode {
  schoolYearId: string;
  schoolYearName: string;
  /** True = all terms read one grid (Term 1 is the template). */
  shared: boolean;
  sourceTermId: string | null;
  sourceTermNumber: number | null;
  terms: ScheduleTermModeTerm[];
}

export interface ScheduleTermModeUpdate extends ScheduleTermMode {
  /** Slots copied into the other terms when sharing was turned on. */
  copied: number;
  /** Existing slots replaced in the other terms when sharing was turned on. */
  overwritten: number;
}

export const SCHEDULE_TERM_MODE_KEY = ["admin-schedule-term-mode"] as const;

export function useScheduleTermMode() {
  return useQuery({
    queryKey: SCHEDULE_TERM_MODE_KEY,
    queryFn: async (): Promise<ScheduleTermMode> => {
      const { data } = await apiClient.get<ScheduleTermMode>("/api/admin/schedule/term-mode");
      return data;
    },
    staleTime: 15_000,
  });
}

/**
 * Turn the school year's one-schedule-for-all-terms switch on or off. On:
 * the template term's grid is copied over every other term; off: each term
 * keeps (and edits) its own grid from then on.
 */
export function useSetScheduleTermMode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (shared: boolean): Promise<ScheduleTermModeUpdate> => {
      const { data } = await apiClient.patch<ScheduleTermModeUpdate>(
        "/api/admin/schedule/term-mode",
        { shared },
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SCHEDULE_TERM_MODE_KEY });
      // The timetable workspace and the term's summary both read slots.
      void queryClient.invalidateQueries({ queryKey: ["admin-schedule-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-schedule-section"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-schedule-conflicts"] });
    },
  });
}
