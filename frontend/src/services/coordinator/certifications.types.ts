"use client";

import type { AdmEligibility } from "./coordinator.types";

export type CertStatus =
  | "prepared"
  | "awaiting"
  | "revision"
  | "approved";

export type CertStatusFilter = "all" | CertStatus;

export interface CertRecord {
  id: string;
  student: string;
  lrn: string;
  grade: string;
  /** Persisted sprite mascot, so the row matches every other learner surface. */
  mascot?: string | null;
  eligibilityStatus: AdmEligibility;
  status: CertStatus;
  datePrepared: string | null;
  approvalDate: string | null;
  approvedBy: string | null;
  formsCount: number;
}

export interface CertGradeCount {
  grade: string;
  count: number;
}

export interface CertSummary {
  total: number;
  prepared: number;
  awaiting: number;
  revision: number;
  approved: number;
  byGrade: CertGradeCount[];
}
