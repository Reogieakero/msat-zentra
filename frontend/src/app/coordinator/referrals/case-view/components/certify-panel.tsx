"use client";
import type { ReactNode } from "react";
import {
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  Lock,
  PenLine,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CoordinatorCaseDetail } from "@/services/coordinator/coordinator.types";
import styles from "../case-page.module.css";

function CertifyStateCard({
  icon,
  title,
  description,
  tone = "neutral",
  action,
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  tone?: "neutral" | "amber" | "green";
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-7 text-center">
      <span
        className={cn(
          "flex size-10 items-center justify-center rounded-full border bg-card text-muted-foreground",
          tone === "green" && "border-emerald-500/40 text-emerald-600",
          tone === "amber" && "border-amber-500/40 text-amber-600",
        )}
        aria-hidden
      >
        {icon}
      </span>
      <div className="flex max-w-[26rem] flex-col gap-1">
        <p className="m-0 text-[13px] font-semibold text-foreground">
          {title}
        </p>
        <p className="m-0 text-[12px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function CertifyPanel({
  d,
  hasCertification,
  hasAttendedMeeting,
  profileCertifiable,
  createPending,
  preparingProfile,
  caseClosed = false,
  onCreateProfile,
  onOpenCert,
}: {
  d: CoordinatorCaseDetail;
  hasCertification: boolean;
  hasAttendedMeeting: boolean;
  profileCertifiable: boolean;
  createPending: boolean;
  preparingProfile: boolean;
  /** Cancelled/rejected referral — a learner profile can no longer be created. */
  caseClosed?: boolean;
  onCreateProfile: (d: CoordinatorCaseDetail) => void;
  onOpenCert: () => void;
}) {
  const earlyReferral = d.kind === "referral";
  const waitingForMeeting =
    !hasCertification && !earlyReferral && !hasAttendedMeeting;
  const alreadyCertified =
    !hasCertification && !earlyReferral && !profileCertifiable;

  let card: ReactNode;
  if (caseClosed) {
    card = (
      <CertifyStateCard
        icon={<Lock size={18} />}
        title="Learner profile can't be created"
        description="This referral was cancelled or rejected, so the case is closed and a learner profile can no longer be created from it."
      />
    );
  } else if (hasCertification) {
    card = (
      <CertifyStateCard
        icon={<CircleCheck size={18} />}
        tone="green"
        title="Certification verified"
        description="The recommendation is recorded on this case. Endorsing passes it to the Principal for signature."
      />
    );
  } else if (earlyReferral) {
    card = (
      <CertifyStateCard
        icon={<UserPlus size={18} />}
        tone="amber"
        title="No learner profile yet"
        description="Create the learner profile first so the certification can be filed against it."
        action={
          <Button
            size="sm"
            className="gap-1.5"
            disabled={createPending || preparingProfile}
            aria-busy={createPending || preparingProfile || undefined}
            onClick={() => void onCreateProfile(d)}
          >
            <UserPlus size={14} aria-hidden />
            {createPending
              ? "Creating…"
              : preparingProfile
                ? "Preparing…"
                : "Create learner profile"}
          </Button>
        }
      />
    );
  } else if (waitingForMeeting) {
    card = (
      <CertifyStateCard
        icon={<CalendarClock size={18} />}
        tone="amber"
        title="Parent meeting needed"
        description="Log an attended parent meeting on step 3 first — the certification fill-up opens once attendance is confirmed."
      />
    );
  } else if (alreadyCertified) {
    card = (
      <CertifyStateCard
        icon={<BadgeCheck size={18} />}
        tone="green"
        title="Certification on file"
        description="This case already carries a certification — no further fill-up is needed here."
      />
    );
  } else {
    card = (
      <CertifyStateCard
        icon={<PenLine size={18} />}
        title="Ready to certify"
        description="Everything is gathered — write the ADM recommendation to certify the case."
        action={
          <Button size="sm" className="gap-1.5" onClick={onOpenCert}>
            <PenLine size={14} aria-hidden />
            Continue to certification
          </Button>
        }
      />
    );
  }

  return <div className={styles.panel}>{card}</div>;
}
