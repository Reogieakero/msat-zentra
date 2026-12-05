import { describe, expect, it } from "vitest";
import {
  portalCategoryLabel,
  portalReferralMeta,
  portalVenueLabel,
} from "../src/services/portal/referralAttention.js";

const base = {
  status: "pending",
  referredToRole: "guidance_counselor",
  escalatedTo: null,
  consultReviewer: null,
  consultReviewedAt: null,
  admStage: null,
};

describe("learner referral attention wording", () => {
  it("labels guidance and clinic referrals by their receiving desk", () => {
    expect(portalReferralMeta(base)).toEqual({
      type: "guidance",
      typeLabel: "Guidance referral",
      currentDesk: "Guidance Counselor",
    });
    expect(
      portalReferralMeta({ ...base, referredToRole: "nurse" }),
    ).toMatchObject({
      type: "clinic",
      typeLabel: "Clinic referral",
      currentDesk: "School Nurse",
    });
  });

  it("routes ADM consultation review to the picked reviewer", () => {
    expect(
      portalReferralMeta({
        ...base,
        status: "in_progress",
        referredToRole: "adm_coordinator",
        consultReviewer: "nurse",
        admStage: "consultation",
      }),
    ).toMatchObject({
      type: "adm",
      typeLabel: "ADM case",
      currentDesk: "School Nurse",
    });
    expect(
      portalReferralMeta({
        ...base,
        status: "in_progress",
        referredToRole: "adm_coordinator",
        consultReviewer: "nurse",
        consultReviewedAt: new Date("2026-12-01T00:00:00.000Z"),
        admStage: "consultation",
      }).currentDesk,
    ).toBe("ADM Coordinator");
  });

  it("keeps an unreviewed ADM consultation with guidance before a profile exists", () => {
    expect(
      portalReferralMeta({
        ...base,
        status: "pending",
        referredToRole: "adm_coordinator",
        consultReviewer: "guidance_counselor",
        admStage: null,
      }),
    ).toMatchObject({
      typeLabel: "ADM case",
      currentDesk: "Guidance Counselor",
    });
  });

  it("does not relabel a normal case from a stale escalation target", () => {
    expect(
      portalReferralMeta({
        ...base,
        status: "in_progress",
        escalatedTo: "adm_coordinator",
      }),
    ).toMatchObject({
      type: "guidance",
      currentDesk: "Guidance Counselor",
    });
  });

  it("follows the ADM stage and live escalation", () => {
    expect(
      portalReferralMeta({
        ...base,
        status: "in_progress",
        referredToRole: "adm_coordinator",
        admStage: "principal_approval",
      }).currentDesk,
    ).toBe("Principal");
    expect(
      portalReferralMeta({
        ...base,
        status: "in_progress",
        referredToRole: "adm_coordinator",
        admStage: "home_visitation",
      }).currentDesk,
    ).toBe("Guidance Counselor");
    expect(
      portalReferralMeta({
        ...base,
        status: "escalated",
        escalatedTo: "principal",
      }).currentDesk,
    ).toBe("Principal");
  });

  it("uses the same anecdote and venue wording as the portals", () => {
    expect(portalCategoryLabel("behavioral")).toBe("Behavioral concern");
    expect(portalCategoryLabel("attendance")).toBe("Attendance concern");
    expect(portalCategoryLabel(null)).toBeNull();
    expect(portalVenueLabel("school")).toBe("At school");
    expect(portalVenueLabel("home")).toBe("Home visit");
    expect(portalVenueLabel("Guidance Office")).toBe("Guidance Office");
  });
});
