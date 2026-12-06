import { apiClient } from "@/lib/api/client";
import type {
  AnecdotalOptions,
  AnecdotalPayload,
  CreatedAnecdotalRecord,
} from "./anecdotal.types";

export async function fetchAnecdotalOptions(): Promise<AnecdotalOptions> {
  // `scope=advisory`: GCForm-01 filing is adviser-only, so the picker lists
  // just this teacher's advisees (never sections they only teach a subject in).
  const { data } = await apiClient.get<AnecdotalOptions>(
    "/api/teacher/grade-flags/options?scope=advisory"
  );
  return data;
}

export async function createAnecdotalRecord(
  payload: AnecdotalPayload
): Promise<CreatedAnecdotalRecord> {
  const { data } = await apiClient.post<CreatedAnecdotalRecord>(
    "/api/anecdotal",
    payload
  );
  return data;
}
