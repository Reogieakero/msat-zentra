/**
 * Shared narrative model for the generated "report interpretation" article used
 * by the role desks (teacher, guidance, …). The builder returns this shape; the
 * UI renders it and the PDF exporter paginates it.
 */
export type NarrativeTone = "plain" | "good" | "warn" | "bad";

export interface NarrativeValue {
  value: string;
  tone?: NarrativeTone;
}

export type NarrativePiece = string | NarrativeValue;

export interface NarrativeParagraph {
  id: string;
  pieces: NarrativePiece[];
}

export interface NarrativeSection {
  id: string;
  heading: string;
  paragraphs: NarrativeParagraph[];
}

export interface NarrativeArticle {
  title: string;
  deck: string;
  byline: string;
  meta: string[];
  lede: NarrativeParagraph;
  sections: NarrativeSection[];
  takeaways: NarrativeParagraph[];
  generatedAt: string;
}

export function fig(value: string | number, tone?: NarrativeTone): NarrativeValue {
  return { value: String(value), tone };
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "a, b and c" for short inline lists. */
export function joinList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
