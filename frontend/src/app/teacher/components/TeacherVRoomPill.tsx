"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Video } from "lucide-react";
import { useSession } from "@/lib/auth/useSession";
import { useTeacherOverview } from "@/services/teacher/overview.service";
import { useCachedAdviser } from "@/services/teacher/flagCache";
import { TONE_CLASSES } from "./TeacherBamaPill";
import styles from "../record-teacher.module.css";

// Adviser-only topbar pill: "V-Room" → /teacher/v-room in a new tab. Same
// material as the Bama pill (shared tone cycle), per the desk's request.
export function TeacherVRoomPill() {
  const pathname = usePathname();
  const session = useSession();
  const overview = useTeacherOverview();
  const cachedAdviser = useCachedAdviser(session?.sub);
  const [toneIndex, setToneIndex] = React.useState(0);
  // Same hydration guard as TeacherBamaPill: the adviser flag is only known in
  // the browser, so the server must never render this anchor.
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration guard; server never renders this pill
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setToneIndex((prev) => (prev + 1) % TONE_CLASSES.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  const isAdviser = overview.data?.isAdviser ?? cachedAdviser ?? false;

  if (!mounted || !isAdviser) return null;

  const active =
    pathname === "/teacher/v-room" ||
    pathname?.startsWith("/teacher/v-room/") === true;

  return (
    <Link
      href="/teacher/v-room?standalone=1"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="V-Room (opens in a new tab)"
      aria-current={active ? "page" : undefined}
      title="V-Room (opens in a new tab)"
      className={`${styles.bamaPill} ${TONE_CLASSES[toneIndex]} ${active ? styles.bamaPillActive : ""}`}
    >
      <span className={styles.bamaMascot} aria-hidden="true">
        <Video size={14} />
      </span>
      <span className={styles.bamaLabel}>V-Room</span>
    </Link>
  );
}
