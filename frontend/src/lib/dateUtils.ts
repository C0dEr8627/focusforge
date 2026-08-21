/**
 * FocusForge — Date/Time Utilities
 *
 * All functions use the browser's local timezone unless an explicit timezone
 * is provided. No date library is introduced — native Intl and Date APIs
 * are sufficient for the formatting required here.
 */

// ---------------------------------------------------------------------------
// Current date display
// ---------------------------------------------------------------------------

/**
 * Formats a Date as a human-readable day + date string.
 * Example: "Friday, 21 August 2026"
 */
export function formatCurrentDate(date: Date = new Date()): string {
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Returns the current Date object. Extracted so tests can inject a
 * deterministic value via vi.spyOn without patching global Date.
 */
export function getCurrentDate(): Date {
  return new Date();
}

// ---------------------------------------------------------------------------
// Relative deadline descriptions
// ---------------------------------------------------------------------------

const ONE_MINUTE_MS = 60_000;
const ONE_HOUR_MS = 60 * ONE_MINUTE_MS;
const ONE_DAY_MS = 24 * ONE_HOUR_MS;

/**
 * Returns true if two Dates fall on the same calendar day in local time.
 */
function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Returns true if `candidate` is exactly one calendar day after `reference`
 * in local time.
 */
function isNextLocalDay(candidate: Date, reference: Date): boolean {
  const next = new Date(reference);
  next.setDate(reference.getDate() + 1);
  return isSameLocalDay(candidate, next);
}

/**
 * Formats the time portion of a deadline in local time.
 * Example: "8:30 PM" or "10:00 AM"
 */
export function formatDeadlineTime(date: Date): string {
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Formats the date portion of a future deadline in local time.
 * Example: "Friday · 4:00 PM"
 */
function formatFutureDayTime(date: Date): string {
  const day = date.toLocaleDateString(undefined, { weekday: "long" });
  return `${day} · ${formatDeadlineTime(date)}`;
}

/**
 * Produces a human-readable relative deadline description.
 *
 * Examples:
 *   "Due in 45 min"
 *   "Due in 3 hours"
 *   "Today · 8:30 PM — Due in 2h 14m"
 *   "Tomorrow · 10:00 AM"
 *   "Friday · 4:00 PM"
 *
 * @param deadline  The task's deadline as a Date
 * @param now       The current time (injectable for tests)
 */
export function formatRelativeDeadline(deadline: Date, now: Date = new Date()): string {
  const diffMs = deadline.getTime() - now.getTime();

  // Should not be called with past deadlines, but guard defensively.
  if (diffMs <= 0) return "";

  const diffMinutes = Math.floor(diffMs / ONE_MINUTE_MS);
  const diffHours = Math.floor(diffMs / ONE_HOUR_MS);

  // Within 60 minutes
  if (diffMinutes < 60) {
    return `Due in ${diffMinutes} min`;
  }

  // Today — show hours remaining with time
  if (isSameLocalDay(deadline, now)) {
    const hours = Math.floor(diffMs / ONE_HOUR_MS);
    const minutes = Math.floor((diffMs % ONE_HOUR_MS) / ONE_MINUTE_MS);
    const timeStr = formatDeadlineTime(deadline);
    if (minutes === 0) {
      return `Today · ${timeStr} — Due in ${hours}h`;
    }
    return `Today · ${timeStr} — Due in ${hours}h ${minutes}m`;
  }

  // Tomorrow
  if (isNextLocalDay(deadline, now)) {
    const timeStr = formatDeadlineTime(deadline);
    return `Tomorrow · ${timeStr}`;
  }

  // Beyond tomorrow — show day name
  if (diffHours < 7 * 24) {
    return formatFutureDayTime(deadline);
  }

  // More than a week away — show full date
  const dateStr = deadline.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${dateStr} · ${formatDeadlineTime(deadline)}`;
}

/**
 * Parses a deadline string to a Date, returning null if invalid or unparseable.
 * Handles both ISO timestamps (with T) and date-only strings.
 */
export function parseDeadline(deadlineStr: string): Date | null {
  if (!deadlineStr || typeof deadlineStr !== "string") return null;

  try {
    const d = new Date(deadlineStr);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  } catch {
    return null;
  }
}
