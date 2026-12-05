// Learner-facing referral wording.
//
// The portal never receives the referral's reason/notes — only the desk that
// currently handles the case, its type, the filing time and a booked session.
// Kept pure so the student home service and tests share one mapping.

export type PortalReferralType = "adm" | "clinic" | "guidance" | "principal";

export interface PortalReferralMetaInput {
  status: string;
  referredToRole: string;
  escalatedTo: string | null;
  consultReviewer: string | null;
  consultReviewedAt: Date | null;
  admStage: string | null;
}

export interface PortalReferralMeta {
  type: PortalReferralType;
  typeLabel: string;
  currentDesk: string;
}

const DESK_LABELS: Record<string, string> = {
  nurse: "School Nurse",
  guidance_counselor: "Guidance Counselor",
  adm_coordinator: "ADM Coordinator",
  principal: "Principal",
  lrpc: "LRPC",
};

const CATEGORY_LABELS: Record<string, string> = {
  behavioral: "Behavioral concern",
  bullying: "Bullying",
  academic: "Academic concern",
  attendance: "Attendance concern",
  health: "Health concern",
};

const TYPE_LABELS: Record<PortalReferralType, string> = {
  adm: "ADM case",
  clinic: "Clinic referral",
  guidance: "Guidance referral",
  principal: "Principal referral",
};

function typeOf(input: PortalReferralMetaInput): PortalReferralType {
  // Only a live escalation that lands on the ADM desk turns another desk's
  // referral into an ADM case. A stale escalatedTo value must not relabel a
  // case that is back with its original desk.
  if (
    input.referredToRole === "adm_coordinator" ||
    (input.status === "escalated" && input.escalatedTo === "adm_coordinator")
  ) {
    return "adm";
  }
  if (input.referredToRole === "nurse") return "clinic";
  if (input.referredToRole === "principal") return "principal";
  return "guidance";
}

/**
 * The desk currently holding the case. For ADM cases the stage decides:
 * consultation review sits with the picked reviewer, the principal approves,
 * a home visitation belongs to guidance, and every other stage is the
 * coordinator's. A live escalation overrides the original target.
 */
export function portalReferralMeta(
  input: PortalReferralMetaInput,
): PortalReferralMeta {
  const type = typeOf(input);
  let deskRole = input.referredToRole;

  if (input.status === "escalated" && input.escalatedTo) {
    deskRole = input.escalatedTo;
  } else if (type === "adm") {
    if (input.admStage === "principal_approval") {
      deskRole = "principal";
    } else if (input.admStage === "home_visitation") {
      deskRole = "guidance_counselor";
    } else if (
      // Before the coordinator starts the meeting/certification work, an
      // unreviewed ADM consultation still sits with the picked reviewer —
      // including the window before the ADM profile has a stage.
      (input.admStage == null || input.admStage === "consultation") &&
      input.consultReviewer &&
      !input.consultReviewedAt
    ) {
      deskRole = input.consultReviewer;
    } else {
      deskRole = "adm_coordinator";
    }
  }

  return {
    type,
    typeLabel: TYPE_LABELS[type],
    currentDesk: DESK_LABELS[deskRole] ?? "Receiving desk",
  };
}

export function portalCategoryLabel(
  category: string | null | undefined,
): string | null {
  const value = (category ?? "").trim();
  if (!value) return null;
  return (
    CATEGORY_LABELS[value] ??
    value
      .replaceAll("_", " ")
      .replace(/^\w/, (letter) => letter.toUpperCase())
  );
}

/** ADM meetings store "school" | "home"; counseling venues are free text. */
export function portalVenueLabel(
  venue: string | null | undefined,
): string | null {
  const value = (venue ?? "").trim();
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized === "school") return "At school";
  if (normalized === "home") return "Home visit";
  return value;
}
