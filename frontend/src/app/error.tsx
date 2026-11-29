"use client";

import * as React from "react";
import { StatusPage } from "@/components/errors/StatusPage";

/**
 * Root error boundary. A crash while rendering a page lands here — the same
 * friendly status material the overlay uses, with a real retry that re-renders
 * the segment instead of reloading the whole app.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    // Keep the console trail for developers; users only ever see the card.
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      code="500"
      onRetry={reset}
    />
  );
}
