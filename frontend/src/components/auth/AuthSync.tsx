"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { ACCESS_KEY } from "@/lib/api/client";
import { decodeTokenIdentity } from "@/lib/auth/roles";
import { toast } from "@/components/ui/sonner";

/**
 * Keeps the other open tabs in step with this browser's session.
 *
 * The access token lives in localStorage, so signing out of one tab removes the
 * key and every other tab receives a native `storage` event. Without this, those
 * tabs keep rendering the signed-in desk with data already in the query cache
 * until their next API call fails. Only a removal counts as a sign-out: a token
 * rotation (a refresh in another tab) writes a new value and must be ignored.
 */
export function AuthSync() {
  const router = useRouter();
  const queryClient = useQueryClient();

  React.useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== ACCESS_KEY || event.newValue) return;
      const role = decodeTokenIdentity(event.oldValue)?.role;
      queryClient.clear();
      toast.info({
        title: "Signed out",
        description: "This account was signed out in another tab.",
      });
      router.replace(role === "admin" ? "/login/admin" : "/login");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [queryClient, router]);

  return null;
}
