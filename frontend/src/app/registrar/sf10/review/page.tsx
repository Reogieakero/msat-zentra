"use client";
import * as React from "react";
import { Sf10Page } from "@/components/registry/sf10/sf10-page";
import { PAGE_SIZE } from "@/components/shared/pagination";
export default function RegistrarSf10ReviewPage() {
  return (
    <React.Suspense>
      <Sf10Page desk="registrar" pageSize={PAGE_SIZE} view="review" />
    </React.Suspense>
  );
}
