/**
 * Collapse em/en dash separators out of user-facing copy so notes, notification
 * messages and audit reasons never render a dash between sentences or fields.
 */
export function plainText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\s*[—–]\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
