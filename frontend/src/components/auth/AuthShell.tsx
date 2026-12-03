"use client";

import {
  Briefcase,
  GraduationCap,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import styles from "./AuthShell.module.css";

type AuthRole = "student" | "staff" | "parent" | "admin";

const BROWSER_CONTENT: Record<
  AuthRole,
  { title: string; items: string[] }
> = {
  student: {
    title: "Your learner workspace",
    items: [
      "View grades and final transmuted marks per term.",
      "Track attendance and absence at a glance.",
      "See your risk level and learner records.",
    ],
  },
  parent: {
    title: "Stay close to your child",
    items: [
      "Follow your child's grades and attendance.",
      "Get updates from teachers and guidance.",
      "View learner records and intervention notes.",
    ],
  },
  staff: {
    title: "Your staff workspace",
    items: [
      "Encode grades and lock finals for registrar approval.",
      "Take AM/PM attendance and write anecdotal records.",
      "Track ADM learners and refer at-risk students.",
    ],
  },
  admin: {
    title: "System administration",
    items: [
      "Manage account access and staff provisioning.",
      "Monitor desks and system-wide activity.",
      "Keep the school's records and roles in order.",
    ],
  },
};

const ROLE_ICONS: Record<AuthRole, LucideIcon> = {
  student: GraduationCap,
  staff: Briefcase,
  parent: Users,
  admin: ShieldCheck,
};

interface AuthShellProps {
  role: AuthRole;
  children: React.ReactNode;
}

export function AuthShell({ role, children }: AuthShellProps) {
  const content = BROWSER_CONTENT[role];
  const Icon = ROLE_ICONS[role];

  return (
    <main className={styles.shell}>
      <div className={styles.stage}>
        <section className={styles.panel}>
          <div className={styles.formWrap}>{children}</div>
          <p className={styles.footer}>Mati School of Arts and Trades</p>
          <p className={styles.legal}>
            <a href="/terms" target="_blank" rel="noopener noreferrer">
              Terms of Use
            </a>
            <span aria-hidden="true">·</span>
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
          </p>
        </section>

        <aside className={styles.aside}>
          <div className={styles.browser}>
            <div className={styles.browserBar}>
              <span className={styles.dots} aria-hidden="true">
                <span className={styles.dot} />
                <span className={styles.dot} />
                <span className={styles.dot} />
              </span>
              <span className={styles.browserUrl}>msat.edu/zentra</span>
            </div>
            <div className={styles.browserBody}>
              <span className={styles.asideIcon}>
                <Icon size={20} />
              </span>
              <h2 className={styles.browserTitle}>{content.title}</h2>
              <ul className={styles.asideList}>
                {content.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
