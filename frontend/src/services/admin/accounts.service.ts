"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";

export type CreateAccountRole =
  | "subject_teacher"
  | "adviser"
  | "nurse"
  | "adm_coordinator"
  | "guidance_counselor"
  | "record_keeper"
  | "registrar"
  | "principal"
  | "student"
  | "parent";

export interface AccountSectionOption {
  id: string;
  name: string;
  gradeLevel: string;
}

export interface AccountFormOptions {
  schoolYearId: string | null;
  sections: AccountSectionOption[];
}

export interface CreateAccountPayload {
  role: CreateAccountRole;
  email: string;
  password: string;
  fullName: string;
  suffix?: string;
  contactNumber?: string;
  employeeId?: string;
  department?: string;
  isAdviser?: boolean;
  handledGradeLevels?: string[];
  lrn?: string;
  gradeLevel?: string;
  sectionId?: string;
  birthdate?: string;
  gender?: string;
  address?: string;
  occupation?: string;
  childLrns?: string[];
}

export interface CreatedAccount {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
}

export async function fetchAccountFormOptions(): Promise<AccountFormOptions> {
  const { data } = await apiClient.get<AccountFormOptions>("/api/admin/accounts/options");
  return data;
}

export function useAccountFormOptions() {
  return useQuery({
    queryKey: ["admin", "accounts", "options"],
    queryFn: fetchAccountFormOptions,
    staleTime: 5 * 60_000,
  });
}

export async function createAdminAccount(payload: CreateAccountPayload): Promise<CreatedAccount> {
  const { data } = await apiClient.post<CreatedAccount>("/api/admin/accounts", payload);
  return data;
}

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAdminAccount,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "nav-counts"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "accounts", "options"] });
    },
  });
}
