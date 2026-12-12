// Dates as the design writes them ("Sep 2, 2026", "Today, 2:41 PM"), in the visitor's own time zone.

const plain = (s: string) => s.replaceAll(String.fromCharCode(0x202f), " "); // newer browsers put a narrow no-break space before AM/PM

/** "Sep 2, 2026" */
export const formatDate = (iso: string): string => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));

/** "Today, 2:41 PM", "Yesterday, 9:05 AM", "Nov 12, 11:08 PM", and with the year when it's not this one. */
export function formatWhen(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = plain(new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date));
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(date);
  return `${day}, ${time}`;
}

/**
 * When another device was last active. The API's time is accurate to about 15 minutes, so nothing under an hour is
 * given in minutes.
 */
export function formatLastActive(iso: string, now = Date.now()): string {
  const hours = Math.floor((now - new Date(iso).getTime()) / 3_600_000);
  if (hours < 1) return "Active in the last hour";
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days} ${days === 1 ? "day" : "days"} ago` : formatDate(iso);
}

const some = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** How long something has waited: "2 days", "5 hours", "20 minutes", "less than a minute". */
export function formatSince(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return some(minutes, "minute");
  if (minutes < 24 * 60) return some(Math.floor(minutes / 60), "hour");
  return some(Math.floor(minutes / (24 * 60)), "day");
}

/** "2 days ago", "5 hours ago", "just now"; the date after 30 days. */
export function formatAgo(iso: string, now = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  if (ms < 60_000) return "just now";
  return ms < 30 * 24 * 3_600_000 ? `${formatSince(iso, now)} ago` : formatDate(iso);
}

/** "Arrives Nov 24 – Nov 27" (the API's estimate for a package on its way); one date when both fall on the same day. */
export function formatArrival(earliest: string, latest: string): string {
  const day = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(iso));
  const [from, to] = [day(earliest), day(latest)];
  return from === to ? `Arrives ${from}` : `Arrives ${from} – ${to}`;
}

/** "Nov 2": a day this year ("Delivered Nov 2", "we'll confirm it automatically on Nov 21"), with the year otherwise. */
export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(date);
}

/** "Mar 2025": when someone joined, or a store was approved. */
export const formatMonth = (iso: string): string => new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(iso));

/** "3:41 PM" */
export const formatTime = (iso: string): string => plain(new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(iso)));

/** "Nov 15, 9:12 AM": a step on an order's timeline (with the year when it's not this one). */
export const formatDayTime = (iso: string, now = new Date()): string => `${formatDay(iso, now)}, ${formatTime(iso)}`;

/** "Dec 9, 2026, 2:41 PM": when a payment was made (the receipt's wording). */
export const formatDateTime = (iso: string): string =>
  plain(new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)));
