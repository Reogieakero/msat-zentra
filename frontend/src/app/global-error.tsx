"use client";

import * as React from "react";
import { StatusPage } from "@/components/errors/StatusPage";

/**
 * Last-resort boundary: a crash inside the root layout itself. It replaces the
 * layout, so it must render its own `<html>`/`<body>`.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <StatusPage code="500" onRetry={reset} />
      </body>
    </html>
  );
}
