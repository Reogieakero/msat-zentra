"use client";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";
import { friendlyActionType, latestActionFallback } from "@/services/coordinator/labels";

/** A case whose referral was cancelled (dismissed) or resolved is closed. */
export function isClosedReferralStatus(
  status: string | null | undefined,
): boolean {
  return status === "dismissed" || status === "resolved";
}

export function isClosedCase(r: Pick<AdmCaseRow, "referralStatus">): boolean {
  return isClosedReferralStatus(r.referralStatus);
}

export function isBookableRow(r: AdmCaseRow): boolean {
  if (isClosedCase(r)) return false;
  if (r.id.startsWith("referral:")) return true;
  return r.stage === "meeting_parents";
}
/** The latest audit action on a case, falling back to its milestone dates. */
export function latestUpdateFor(r: AdmCaseRow): { label: string; at: string | null } {
  if (r.approvedBy) {
    return {
      label: "Approved by Principal",
      at: r.approvedAt ?? r.approvalDate ?? r.lastActionAt ?? null,
    };
  }
  if (r.lastActionType) {
    const reason = r.lastActionReason ?? "";
    if (/endorsed to principal/i.test(reason)) {
      return { label: "Endorsed to Principal", at: r.lastActionAt ?? null };
    }
    return {
      label: friendlyActionType(r.lastActionType),
      at: r.lastActionAt ?? null,
    };
  }
  const fb = latestActionFallback(r);
  return fb ? { label: fb.label, at: fb.at } : { label: "—", at: null };
}
export function buildInterpretation(rows: AdmCaseRow[]): string {
  const atMeeting = rows.filter((r) => r.stage === "meeting_parents").length;
  const unbooked = rows.filter((r) => !r.meeting && isBookableRow(r)).length;
  return (
    `${rows.length} case${rows.length === 1 ? "" : "s"} on this page` +
    ` · ${atMeeting} at parent meeting` +
    ` · ${unbooked} bookable without a meeting booked.`
  );
}
