/**
 * FocusForge — Today's Forge eligibility and fallback ordering.
 *
 * PRINCIPLE: Application code determines WHICH tasks are eligible.
 * Bedrock only determines HOW to order them.
 *
 * All functions are deterministic and pure (no I/O).
 */

import type { Task } from "../types/task";
import { getDayBoundariesMs } from "./analytics";

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

/**
 * Returns true if a task status is considered "active" (not completed or soft-deleted).
 * We include all non-terminal statuses regardless of exact value, so new statuses
 * added in future phases are included by default unless they are "Completed".
 */
function isActiveStatus(status: string): boolean {
  return status !== "Completed";
}

/**
 * Attempts to parse an ISO deadline string. Returns null for invalid/missing values.
 * Never throws.
 */
function safeParseDate(value: string | undefined): Date | null {
  if (!value) return null;
  try {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

/**
 * A task is eligible for Today's Forge when ALL of the following are true:
 *
 * 1. It belongs to the authenticated user (caller already filtered by userId via DynamoDB).
 * 2. It has a valid title (non-empty string).
 * 3. Its status is NOT Completed.
 * 4. It is "relevant to the day" — defined as either:
 *    a. Has a deadline that falls ON or AFTER the start of the requested day (not overdue), OR
 *    b. Has no deadline (it is an open task that should still be sequenced), OR
 *    c. Was created on or before the requested day (i.e., it already exists; not a future stub).
 *
 * Malformed task data (missing title, unparseable dates) is handled defensively:
 * tasks with genuinely bad data are skipped so they don't crash the handler.
 */
export function selectEligibleTasks(
  tasks: Task[],
  date: string,
  timezone: string,
): Task[] {
  let dayStartMs: number;
  try {
    const boundaries = getDayBoundariesMs(date, timezone);
    dayStartMs = boundaries.startMs;
  } catch {
    // If timezone is truly invalid, getDayBoundariesMs falls back to UTC internally.
    // This catch is a belt-and-suspenders guard.
    dayStartMs = new Date(`${date}T00:00:00Z`).getTime();
  }

  return tasks.filter((task) => {
    // Guard: title must exist
    if (!task.title || typeof task.title !== "string" || task.title.trim().length === 0) {
      return false;
    }

    // Guard: status must be active
    if (!isActiveStatus(task.status)) {
      return false;
    }

    // Guard: task must have been created on or before this day
    const createdAt = safeParseDate(task.createdAt);
    if (!createdAt) return false;
    if (createdAt.getTime() > dayStartMs + 24 * 3_600_000) {
      // Task was created in the future relative to the day — exclude
      return false;
    }

    // If the task has a deadline, it must not be fully in the past
    // (i.e., deadline >= start of the requested day).
    const deadline = safeParseDate(task.deadline);
    if (task.deadline !== undefined && task.deadline !== null && task.deadline !== "") {
      // Only exclude if deadline is clearly before the day's start
      if (deadline === null) {
        // Deadline string is present but unparseable — exclude to be safe
        return false;
      }
      if (deadline.getTime() < dayStartMs) {
        return false; // overdue — don't include in today's plan
      }
    }

    return true;
  });
}

// ---------------------------------------------------------------------------
// Fallback ordering
// ---------------------------------------------------------------------------

const PRIORITY_ORDER: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/**
 * Deterministic fallback ordering when Bedrock fails or returns invalid output.
 *
 * Sort criteria (applied in sequence):
 * 1. Nearest deadline first (tasks without deadlines come after those with).
 * 2. Higher aiPriority first (high > medium > low > undefined).
 * 3. Lower aiEstimatedMinutes first (quick wins surface earlier).
 * 4. taskId ascending (stable tie-breaker).
 *
 * This mirrors the logic from Phase 6B's selectNextDeadlineTask for consistency,
 * extended with priority and effort dimensions.
 */
export function buildFallbackOrdering(tasks: Task[]): Task[] {
  const copy = [...tasks];
  copy.sort((a, b) => {
    // 1. Deadline proximity
    const aDeadline = safeParseDate(a.deadline);
    const bDeadline = safeParseDate(b.deadline);

    if (aDeadline && !bDeadline) return -1;
    if (!aDeadline && bDeadline) return 1;
    if (aDeadline && bDeadline) {
      const diff = aDeadline.getTime() - bDeadline.getTime();
      if (diff !== 0) return diff;
    }

    // 2. Priority
    const aPrio = PRIORITY_ORDER[a.aiPriority ?? ""] ?? 3;
    const bPrio = PRIORITY_ORDER[b.aiPriority ?? ""] ?? 3;
    if (aPrio !== bPrio) return aPrio - bPrio;

    // 3. Estimated effort (quicker tasks first)
    const aEst = a.userAdjustedEstimate ?? a.aiEstimatedMinutes ?? Number.MAX_SAFE_INTEGER;
    const bEst = b.userAdjustedEstimate ?? b.aiEstimatedMinutes ?? Number.MAX_SAFE_INTEGER;
    if (aEst !== bEst) return aEst - bEst;

    // 4. taskId tie-breaker
    return a.taskId < b.taskId ? -1 : 1;
  });
  return copy;
}
