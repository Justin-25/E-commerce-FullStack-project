import { useLocation } from "react-router";

/**
 * Where a record's "Back to users" goes: the list as it was left (its tab, search and page travel with the link,
 * RecordName), or the list itself when the record was opened any other way. Only an address of that list counts.
 */
export function backTo(state: unknown, list: string): string {
  const back = state && typeof state === "object" ? (state as { back?: unknown }).back : undefined;
  return typeof back === "string" && (back === list || back.startsWith(`${list}?`)) ? back : list;
}

export const useBackTo = (list: string): string => backTo(useLocation().state, list);
