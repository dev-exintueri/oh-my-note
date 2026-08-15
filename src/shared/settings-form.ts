import { parseExtList } from "./ext-rules";

export function parseIgnoreText(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function formatIgnore(ignore: string[]): string {
  return ignore.join("\n");
}

export function parseExtText(text: string): string[] {
  return parseExtList(parseIgnoreText(text)) ?? [];
}
