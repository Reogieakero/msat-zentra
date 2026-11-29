"use client";

import { FolderOpen } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import styles from "./coordinator-referrals.module.css";

/**
 * Case-board desk head — a badge, the board title, and the search on the right.
 */
export function CoordinatorReferralsDeskHead({
  query,
  onQueryChange,
  loading = false,
}: {
  query: string;
  onQueryChange: (next: string) => void;
  /** Shows the field's spinner while the debounced server search runs. */
  loading?: boolean;
}) {
  return (
    <header className={styles.deskHead}>
      <span className={styles.deskBadge} aria-hidden>
        <FolderOpen size={16} />
      </span>
      <div className={styles.deskHeading}>
        <h1 className={styles.deskTitle}>ADM Cases</h1>
      </div>
      <div className={styles.deskTools}>
        <SearchField
          className="w-full max-w-60 sm:w-60"
          placeholder="Search ADM cases…"
          value={query}
          onChange={onQueryChange}
          aria-label="Search ADM cases"
          loading={loading}
        />
      </div>
    </header>
  );
}
