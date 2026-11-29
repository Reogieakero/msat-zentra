import * as React from "react";
import styles from "./ZentraPageHeader.module.css";

export interface ZentraPageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Draw the hairline under the header. Defaults to true. */
  divider?: boolean;
}

export function ZentraPageHeader({
  title,
  description,
  actions,
  divider = true,
}: ZentraPageHeaderProps) {
  return (
    <div className={`${styles.header} ${divider ? "" : styles.headerNoDivider}`}>
      <div className={styles.headerText}>
        <h1 className={styles.title}>{title}</h1>
        {description ? <p className={styles.subtitle}>{description}</p> : null}
      </div>
      {actions ? <div className={styles.headerActions}>{actions}</div> : null}
    </div>
  );
}
