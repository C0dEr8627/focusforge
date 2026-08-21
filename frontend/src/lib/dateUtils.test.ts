import { describe, it, expect } from "vitest";
import {
  formatCurrentDate,
  formatRelativeDeadline,
  formatDeadlineTime,
  parseDeadline,
} from "./dateUtils";

// ---------------------------------------------------------------------------
// formatCurrentDate
// ---------------------------------------------------------------------------
describe("formatCurrentDate", () => {
  it("includes the day of the week", () => {
    // 2026-08-21 is a Friday
    const date = new Date(2026, 7, 21); // month is 0-indexed
    const result = formatCurrentDate(date);
    expect(result).toMatch(/friday/i);
  });

  it("includes the month name", () => {
    const date = new Date(2026, 7, 21);
    const result = formatCurrentDate(date);
    expect(result).toMatch(/august/i);
  });

  it("includes the day number", () => {
    const date = new Date(2026, 7, 21);
    const result = formatCurrentDate(date);
    expect(result).toMatch(/21/);
  });

  it("includes the year", () => {
    const date = new Date(2026, 7, 21);
    const result = formatCurrentDate(date);
    expect(result).toMatch(/2026/);
  });

  it("returns a dynamic date (not hardcoded)", () => {
    // Call twice with different dates — they must differ
    const a = formatCurrentDate(new Date(2026, 0, 1));
    const b = formatCurrentDate(new Date(2026, 11, 31));
    expect(a).not.toBe(b);
  });

  it("defaults to the current date when no argument is given", () => {
    // Should not throw and should return a non-empty string
    const result = formatCurrentDate();
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// parseDeadline
// ---------------------------------------------------------------------------
describe("parseDeadline", () => {
  it("parses a full ISO timestamp", () => {
    const d = parseDeadline("2026-08-21T20:30:00");
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
  });

  it("parses a date-only string", () => {
    const d = parseDeadline("2026-08-21");
    expect(d).not.toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(parseDeadline("")).toBeNull();
  });

  it("returns null for a clearly invalid string", () => {
    expect(parseDeadline("not-a-date")).toBeNull();
  });

  it("does not throw for malformed input", () => {
    expect(() => parseDeadline("###")).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// formatRelativeDeadline
// ---------------------------------------------------------------------------

/** Helper: creates a Date `ms` milliseconds in the future from `now` */
function futureDate(now: Date, ms: number): Date {
  return new Date(now.getTime() + ms);
}

const ONE_MIN = 60_000;
const ONE_HOUR = 60 * ONE_MIN;
const ONE_DAY = 24 * ONE_HOUR;

describe("formatRelativeDeadline", () => {
  // Use a fixed "now" so tests are deterministic
  // Friday 2026-08-21 at 14:00:00 local (we pin to UTC to avoid tz variance)
  const now = new Date("2026-08-21T14:00:00.000Z");

  it("shows minutes when due in under 60 minutes", () => {
    const deadline = futureDate(now, 45 * ONE_MIN);
    const result = formatRelativeDeadline(deadline, now);
    expect(result).toMatch(/due in 45 min/i);
  });

  it("shows minutes boundary: 59 min", () => {
    const deadline = futureDate(now, 59 * ONE_MIN);
    const result = formatRelativeDeadline(deadline, now);
    expect(result).toMatch(/due in 59 min/i);
  });

  it("shows hours when due same day and >= 60 minutes", () => {
    // Same day, 2 hours 14 minutes away
    const deadline = futureDate(now, 2 * ONE_HOUR + 14 * ONE_MIN);
    const result = formatRelativeDeadline(deadline, now);
    expect(result).toMatch(/today/i);
    expect(result).toMatch(/2h 14m/i);
  });

  it("shows 'Tomorrow' when due the next calendar day", () => {
    // now is 14:00 on day D; add enough to land on day D+1 at 10:00
    const deadline = futureDate(now, ONE_DAY); // roughly same time next day
    const result = formatRelativeDeadline(deadline, now);
    expect(result).toMatch(/tomorrow/i);
  });

  it("shows day name when more than one day but within a week", () => {
    const deadline = futureDate(now, 3 * ONE_DAY);
    const result = formatRelativeDeadline(deadline, now);
    // Should show a day name (not "today" or "tomorrow")
    expect(result).not.toMatch(/today/i);
    expect(result).not.toMatch(/tomorrow/i);
  });

  it("returns empty string for a past deadline (defensive guard)", () => {
    const past = new Date(now.getTime() - ONE_MIN);
    expect(formatRelativeDeadline(past, now)).toBe("");
  });
});

// ---------------------------------------------------------------------------
// formatDeadlineTime
// ---------------------------------------------------------------------------
describe("formatDeadlineTime", () => {
  it("returns a non-empty string", () => {
    const d = new Date(2026, 7, 21, 20, 30, 0);
    expect(formatDeadlineTime(d).length).toBeGreaterThan(0);
  });
});
