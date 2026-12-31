import { snippet as snippetFromPlain } from "./types";

export function deriveTitleFromMarkdown(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const heading = line.match(/^ {0,3}#{1,6}\s+(.+)$/);
    if (heading?.[1]?.trim()) {
      return heading[1].trim();
    }
  }
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0) {
      return trimmed.slice(0, 200);
    }
  }
  return "Untitled";
}

export function deriveSnippetFromMarkdown(markdown: string): string {
  const withoutHeadings = markdown
    .replace(/^#{1,6}\s+.*$/gm, "")
    .trim();
  return snippetFromPlain(withoutHeadings);
}