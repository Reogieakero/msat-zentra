"use client";

import * as React from "react";
import { useSession } from "./useSession";
import { emitStatus } from "@/lib/errors/status";

/**
 * Keeps a desk's content gated without navigating away. The page stays put and
 * the unified status overlay explains, in plain language, what happened — the
 * person can sign in again or return to their own workspace from there.
 */
export function useRoleGuard(allowedRoles: readonly string[]) {
  const session = useSession();

  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setMounted(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const allowed =
    mounted && session !== null && allowedRoles.includes(session.role);

  React.useEffect(() => {
    if (!mounted) return;
    if (session === null) {
      emitStatus({ code: "401" });
    } else if (!allowedRoles.includes(session.role)) {
      emitStatus({ code: "403" });
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, session, allowedRoles.join(",")]);

  return { session, allowed };
}
