import { describe, expect, it } from "vitest";
import { formatAgo, formatArrival, formatDate, formatDateTime, formatDay, formatDayTime, formatLastActive, formatSince, formatTime, formatWhen } from "./time";

// Built from local parts, so the tests pass in any time zone.
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const now = at(2026, 12, 3, 15);

describe("formatWhen / formatDate", () => {
  it("says Today and Yesterday, then the day, and the year only when it's another one", () => {
    expect(formatWhen(at(2026, 12, 3, 14, 41).toISOString(), now)).toBe("Today, 2:41 PM");
    expect(formatWhen(at(2026, 12, 2, 23, 59).toISOString(), now)).toBe("Yesterday, 11:59 PM");
    expect(formatWhen(at(2026, 11, 12, 23, 8).toISOString(), now)).toBe("Nov 12, 11:08 PM");
    expect(formatWhen(at(2025, 11, 12, 9, 5).toISOString(), now)).toBe("Nov 12, 2025, 9:05 AM");
    expect(formatDate(at(2026, 9, 2).toISOString())).toBe("Sep 2, 2026");
  });
  it("knows yesterday across a month and a year", () => {
    expect(formatWhen(at(2026, 12, 31, 8).toISOString(), at(2027, 1, 1, 7))).toBe("Yesterday, 8:00 AM");
  });
});

describe("formatLastActive", () => {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  it("never gives minutes (the API's time is about 15 minutes exact)", () => {
    expect(formatLastActive(ago(0.1), now.getTime())).toBe("Active in the last hour");
    expect(formatLastActive(ago(1), now.getTime())).toBe("1 hour ago");
    expect(formatLastActive(ago(2.5), now.getTime())).toBe("2 hours ago");
    expect(formatLastActive(ago(24), now.getTime())).toBe("1 day ago");
    expect(formatLastActive(ago(24 * 3), now.getTime())).toBe("3 days ago");
    expect(formatLastActive(at(2026, 9, 2).toISOString(), now.getTime())).toBe("Sep 2, 2026");
  });
});

describe("formatArrival / formatDateTime", () => {
  it("gives the delivery window, or one day when it's a single day", () => {
    expect(formatArrival(at(2026, 11, 24).toISOString(), at(2026, 11, 27).toISOString())).toBe("Arrives Nov 24 – Nov 27");
    expect(formatArrival(at(2026, 12, 30).toISOString(), at(2027, 1, 2).toISOString())).toBe("Arrives Dec 30 – Jan 2");
    expect(formatArrival(at(2026, 12, 10, 9).toISOString(), at(2026, 12, 10, 18).toISOString())).toBe("Arrives Dec 10");
  });
  it("writes a payment's date and time like a receipt", () => {
    expect(formatDateTime(at(2026, 11, 17, 14, 41).toISOString())).toBe("Nov 17, 2026, 2:41 PM");
  });
});

describe("formatDay / formatTime / formatDayTime", () => {
  it("leaves the year out when it's this one", () => {
    expect(formatDay(at(2026, 11, 2).toISOString(), now)).toBe("Nov 2");
    expect(formatDay(at(2025, 11, 2).toISOString(), now)).toBe("Nov 2, 2025");
    expect(formatTime(at(2026, 12, 3, 15, 41).toISOString())).toBe("3:41 PM");
    expect(formatDayTime(at(2026, 11, 15, 9, 12).toISOString(), now)).toBe("Nov 15, 9:12 AM");
    expect(formatDayTime(at(2025, 11, 15, 21, 5).toISOString(), now)).toBe("Nov 15, 2025, 9:05 PM");
  });
});

describe("formatSince / formatAgo", () => {
  const now = new Date("2026-11-17T07:00:00.000Z").getTime();
  const before = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  it("counts in the biggest whole unit", () => {
    expect([0.5, 1, 59, 60, 119, 24 * 60 - 1, 24 * 60, 50 * 60].map((m) => formatSince(before(m), now))).toEqual(["less than a minute", "1 minute", "59 minutes", "1 hour", "1 hour", "23 hours", "1 day", "2 days"]);
  });
  it("says ago, 'just now' at first (also for a clock a little ahead), and the date after 30 days", () => {
    expect([formatAgo(before(0), now), formatAgo(before(-1), now), formatAgo(before(300), now)]).toEqual(["just now", "just now", "5 hours ago"]);
    expect(formatAgo("2026-09-01T07:00:00.000Z", now)).toBe("Sep 1, 2026");
  });
});
