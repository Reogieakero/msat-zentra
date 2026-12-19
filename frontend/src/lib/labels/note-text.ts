/**
 * Note text shown on every desk. Strips em/en dash separators and collapses the
 * surrounding whitespace so stored notes never render with a dash between
 * sentences or fields.
 */
export function plainNoteText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\s*[—–]\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
