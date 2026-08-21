/**
 * FocusForge — Task Utilities
 *
 * Deterministic task sorting and deadline selection.
 * No AI or Bedrock involvement — pure application logic.
 */

import type { Task } from "../types/domain";
import { parseDeadline } from "./dateUtils";

/**
 * A task is eligible for the "Next Deadline" card when:
 *   1. It has a deadline field.
 *   2. The deadline parses to a valid future Date (strictly after `now`).
 *   3. Its status is not "Completed" (case-insensitive guard included).
 */
function isEligibleForNextDeadline(task: Task, now: Date): boolean {
  // Exclude completed tasks
  if (
    task.status === "Completed" ||
    task.status === "completed"
  ) {
    return false;
  }

  // Must have a deadline
  if (!task.deadline) return false;

  // Must parse to a valid future date
  const deadline = parseDeadline(task.deadline);
  if (!deadline) return false;

  return deadline.getTime() > now.getTime();
}

/**
 * Selects the task with the nearest upcoming deadline.
 *
 * - Completed tasks are excluded.
 * - Tasks without deadlines are excluded.
 * - Past deadlines are excluded.
 * - Invalid/unparseable deadlines are excluded (no crash).
 * - Tie-break: taskId ascending (stable, deterministic, no arbitrary ordering).
 *
 * Returns null if no eligible task exists.
 *
 * @param tasks  Array of tasks from the API
 * @param now    Current time (injectable for tests)
 */
export function selectNextDeadlineTask(tasks: Task[], now: Date = new Date()): Task | null {
  const eligible = tasks.filter((t) => isEligibleForNextDeadline(t, now));

  if (eligible.length === 0) return null;

  // Sort by deadline ascending, then taskId ascending as tie-breaker
  eligible.sort((a, b) => {
    const dA = parseDeadline(a.deadline!)!.getTime();
    const dB = parseDeadline(b.deadline!)!.getTime();
    if (dA !== dB) return dA - dB;
    return a.taskId < b.taskId ? -1 : 1;
  });

  return eligible[0];
}
