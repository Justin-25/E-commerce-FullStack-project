/** Joins class names, skipping empty ones: cn("a", busy && "b", undefined) → "a b". */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
