import { describe, it, expect } from "vitest";
import { selectNextDeadlineTask } from "./taskUtils";
import type { Task } from "../types/domain";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let _idCounter = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  _idCounter++;
  return {
    taskId: `task-${String(_idCounter).padStart(3, "0")}`,
    title: `Task ${_idCounter}`,
    status: "Raw",
    deadline: undefined,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

// Fixed "now": 2026-08-21 14:00:00 UTC
const NOW = new Date("2026-08-21T14:00:00.000Z");

// Shortcuts
function futureISO(msFromNow: number): string {
  return new Date(NOW.getTime() + msFromNow).toISOString();
}
function pastISO(msAgo: number): string {
  return new Date(NOW.getTime() - msAgo).toISOString();
}

const ONE_HOUR = 3_600_000;
const ONE_DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("selectNextDeadlineTask", () => {
  it("returns null when the task array is empty", () => {
    expect(selectNextDeadlineTask([], NOW)).toBeNull();
  });

  it("returns null when no task has a deadline", () => {
    const tasks = [makeTask(), makeTask()];
    expect(selectNextDeadlineTask(tasks, NOW)).toBeNull();
  });

  it("ignores tasks without deadlines", () => {
    const withDeadline = makeTask({ deadline: futureISO(ONE_HOUR) });
    const withoutDeadline = makeTask({ deadline: undefined });
    const result = selectNextDeadlineTask([withoutDeadline, withDeadline], NOW);
    expect(result?.taskId).toBe(withDeadline.taskId);
  });

  it("selects the nearest future deadline", () => {
    const closer = makeTask({ deadline: futureISO(ONE_HOUR) });
    const farther = makeTask({ deadline: futureISO(ONE_DAY) });
    const result = selectNextDeadlineTask([farther, closer], NOW);
    expect(result?.taskId).toBe(closer.taskId);
  });

  it("ignores past deadlines", () => {
    const past = makeTask({ deadline: pastISO(ONE_HOUR) });
    expect(selectNextDeadlineTask([past], NOW)).toBeNull();
  });

  it("ignores tasks with status Completed", () => {
    const completed = makeTask({
      deadline: futureISO(ONE_HOUR),
      status: "Completed",
    });
    expect(selectNextDeadlineTask([completed], NOW)).toBeNull();
  });

  it("ignores tasks with lowercase status 'completed'", () => {
    const completed = makeTask({
      deadline: futureISO(ONE_HOUR),
      status: "completed",
    });
    expect(selectNextDeadlineTask([completed], NOW)).toBeNull();
  });

  it("skips completed tasks and picks next eligible one", () => {
    const completedSoon = makeTask({
      deadline: futureISO(ONE_HOUR),
      status: "Completed",
    });
    const activeLater = makeTask({
      deadline: futureISO(2 * ONE_HOUR),
      status: "Raw",
    });
    const result = selectNextDeadlineTask([completedSoon, activeLater], NOW);
    expect(result?.taskId).toBe(activeLater.taskId);
  });

  it("handles multiple tasks with mixed states", () => {
    const past = makeTask({ deadline: pastISO(ONE_HOUR) });
    const completed = makeTask({ deadline: futureISO(30 * 60_000), status: "Completed" });
    const noDeadline = makeTask();
    const nearest = makeTask({ deadline: futureISO(ONE_HOUR), status: "InProgress" });
    const far = makeTask({ deadline: futureISO(ONE_DAY) });

    const result = selectNextDeadlineTask([past, completed, noDeadline, far, nearest], NOW);
    expect(result?.taskId).toBe(nearest.taskId);
  });

  it("uses taskId as a stable tie-breaker when deadlines are equal", () => {
    // task-aaa has a lexicographically smaller taskId → should win
    const taskA: Task = makeTask({ deadline: futureISO(ONE_HOUR) });
    taskA.taskId = "task-aaa";
    const taskB: Task = makeTask({ deadline: futureISO(ONE_HOUR) });
    taskB.taskId = "task-zzz";

    const result = selectNextDeadlineTask([taskB, taskA], NOW);
    expect(result?.taskId).toBe("task-aaa");
  });

  it("handles invalid deadline strings gracefully without throwing", () => {
    const invalid = makeTask({ deadline: "not-a-date" });
    expect(() => selectNextDeadlineTask([invalid], NOW)).not.toThrow();
    expect(selectNextDeadlineTask([invalid], NOW)).toBeNull();
  });

  it("handles malformed deadline strings gracefully", () => {
    const malformed = makeTask({ deadline: "###" });
    expect(() => selectNextDeadlineTask([malformed], NOW)).not.toThrow();
    expect(selectNextDeadlineTask([malformed], NOW)).toBeNull();
  });

  it("returns a single eligible task when it is the only one", () => {
    const task = makeTask({ deadline: futureISO(ONE_HOUR), status: "Queued" });
    expect(selectNextDeadlineTask([task], NOW)?.taskId).toBe(task.taskId);
  });

  it("works with non-Raw statuses that are not Completed (Queued, InProgress, Delayed, Incomplete)", () => {
    const statuses = ["Queued", "InProgress", "Delayed", "Incomplete"] as const;
    for (const status of statuses) {
      const task = makeTask({ deadline: futureISO(ONE_HOUR), status });
      expect(selectNextDeadlineTask([task], NOW)?.taskId).toBe(task.taskId);
    }
  });
});
