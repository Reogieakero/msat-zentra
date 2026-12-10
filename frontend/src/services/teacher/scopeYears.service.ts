"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { useSession } from "@/lib/auth/useSession";
import { isTeacherRole } from "@/lib/auth/roles";

/**
 * A teacher login's role per school year. The JWT role can be `subject_teacher`
 * while the same login advises a section, so the desk decides from the data:
 * advisory sections first, then any subject/section load.
 */
export interface TeacherScopeYear {
  schoolYearId: string;
  isAdviser: boolean;
  advisorySectionCount: number;
  classCount: number;
}

export async function fetchTeacherScopeYears(): Promise<{
  years: TeacherScopeYear[];
}> {
  const { data } = await apiClient.get<{ years: TeacherScopeYear[] }>(
    "/api/teacher/scope-years",
  );
  return data;
}

export function teacherScopeYearsKey(userId: string | null | undefined) {
  return ["teacher", "scope-years", userId ?? "anon"] as const;
}

export function hasTeacherAssignment(year: TeacherScopeYear | undefined): boolean {
  return !!year && (year.isAdviser || year.classCount > 0);
}

export function useTeacherScopeYears() {
  const session = useSession();
  const userId = session?.sub ?? null;
  return useQuery({
    queryKey: teacherScopeYearsKey(userId),
    queryFn: fetchTeacherScopeYears,
    enabled: !!userId && isTeacherRole(session?.role),
    staleTime: 5 * 60_000,
    retry: false,
    // The administrator assigns sections/advisers on another desk; a focus
    // refetch is what picks that up without a hard reload.
    refetchOnWindowFocus: true,
  });
}
