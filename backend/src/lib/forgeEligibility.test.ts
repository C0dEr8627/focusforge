import { describe, it, expect } from "vitest";
import { selectEligibleTasks, buildFallbackOrdering } from "./forgeEligibility";
import type { Task } from "../types/task";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let _counter = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  _counter++;
  return {
    taskId: `task-${String(_counter).padStart(3, "0")}`,
    userId: "user-abc",
    title: `Task ${_counter}`,
    status: "Raw",
    createdAt: "2026-08-21T00:00:00.000Z", // on the test date
    updatedAt: "2026-08-21T00:00:00.000Z",
    ...overrides,
  };
}

const DATE = "2026-08-21";
const TZ = "UTC";

// ---------------------------------------------------------------------------
// selectEligibleTasks
// ---------------------------------------------------------------------------
describe("selectEligibleTasks", () => {
  it("returns empty list when tasks array is empty", () => {
    expect(selectEligibleTasks([], DATE, TZ)).toHaveLength(0);
  });

  it("includes active tasks without deadlines", () => {
    const task = makeTask({ status: "Raw" });
    const result = selectEligibleTasks([task], DATE, TZ);
    expect(result).toHaveLength(1);
    expect(result[0].taskId).toBe(task.taskId);
  });

  it("excludes Completed tasks", () => {
    const task = makeTask({ status: "Completed" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(0);
  });

  it("includes tasks with various non-Completed statuses", () => {
    const statuses = ["Raw", "Queued", "InProgress", "Delayed", "Incomplete"] as const;
    for (const status of statuses) {
      const task = makeTask({ status });
      expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(1);
    }
  });

  it("includes tasks with a deadline on the same day", () => {
    const task = makeTask({ deadline: "2026-08-21T23:59:00.000Z" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(1);
  });

  it("includes tasks with a deadline in the future", () => {
    const task = makeTask({ deadline: "2026-09-01T10:00:00.000Z" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(1);
  });

  it("excludes tasks with a deadline strictly before the start of the requested day", () => {
    // Deadline on 2026-08-20 — past relative to 2026-08-21
    const task = makeTask({ deadline: "2026-08-20T23:59:59.000Z" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(0);
  });

  it("excludes tasks with unparseable deadline strings", () => {
    const task = makeTask({ deadline: "not-a-date" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(0);
  });

  it("does not throw for malformed task data", () => {
    const malformed = makeTask({ deadline: "###" });
    expect(() => selectEligibleTasks([malformed], DATE, TZ)).not.toThrow();
  });

  it("excludes tasks with empty string title", () => {
    const task = makeTask({ title: "" });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(0);
  });

  it("excludes tasks with missing/null title", () => {
    const task = makeTask({ title: undefined as any });
    expect(selectEligibleTasks([task], DATE, TZ)).toHaveLength(0);
  });

  it("handles a mixed list correctly", () => {
    const eligible1 = makeTask({ status: "Queued" });
    const eligible2 = makeTask({ deadline: "2026-09-01T10:00:00.000Z" });
    const completed = makeTask({ status: "Completed" });
    const overdue = makeTask({ deadline: "2026-08-20T10:00:00.000Z" });
    const badDeadline = makeTask({ deadline: "###" });

    const result = selectEligibleTasks(
      [eligible1, eligible2, completed, overdue, badDeadline],
      DATE,
      TZ,
    );

    expect(result).toHaveLength(2);
    const ids = result.map((t) => t.taskId);
    expect(ids).toContain(eligible1.taskId);
    expect(ids).toContain(eligible2.taskId);
  });

  it("handles invalid timezone gracefully without throwing", () => {
    const task = makeTask();
    expect(() => selectEligibleTasks([task], DATE, "Not/A/Timezone")).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildFallbackOrdering
// ---------------------------------------------------------------------------
describe("buildFallbackOrdering", () => {
  it("returns an empty array for empty input", () => {
    expect(buildFallbackOrdering([])).toHaveLength(0);
  });

  it("returns a copy (does not mutate the original array)", () => {
    const tasks = [makeTask(), makeTask()];
    const original = [...tasks];
    buildFallbackOrdering(tasks);
    expect(tasks).toEqual(original);
  });

  it("puts tasks with earlier deadlines first", () => {
    const later = makeTask({ deadline: "2026-09-01T10:00:00.000Z" });
    const sooner = makeTask({ deadline: "2026-08-25T10:00:00.000Z" });
    const result = buildFallbackOrdering([later, sooner]);
    expect(result[0].taskId).toBe(sooner.taskId);
    expect(result[1].taskId).toBe(later.taskId);
  });

  it("puts tasks with deadlines before tasks without deadlines", () => {
    const noDeadline = makeTask();
    const withDeadline = makeTask({ deadline: "2026-09-01T10:00:00.000Z" });
    const result = buildFallbackOrdering([noDeadline, withDeadline]);
    expect(result[0].taskId).toBe(withDeadline.taskId);
    expect(result[1].taskId).toBe(noDeadline.taskId);
  });

  it("sorts by priority when deadlines are equal", () => {
    const dl = "2026-09-01T10:00:00.000Z";
    const high = makeTask({ deadline: dl, aiPriority: "high" });
    const low = makeTask({ deadline: dl, aiPriority: "low" });
    const medium = makeTask({ deadline: dl, aiPriority: "medium" });
    const result = buildFallbackOrdering([low, medium, high]);
    expect(result[0].aiPriority).toBe("high");
    expect(result[1].aiPriority).toBe("medium");
    expect(result[2].aiPriority).toBe("low");
  });

  it("sorts by estimated effort when deadline and priority are equal", () => {
    const dl = "2026-09-01T10:00:00.000Z";
    const heavy = makeTask({ deadline: dl, aiPriority: "medium", aiEstimatedMinutes: 120 });
    const light = makeTask({ deadline: dl, aiPriority: "medium", aiEstimatedMinutes: 30 });
    const result = buildFallbackOrdering([heavy, light]);
    expect(result[0].taskId).toBe(light.taskId);
    expect(result[1].taskId).toBe(heavy.taskId);
  });

  it("uses taskId as a stable tie-breaker for fully equal tasks", () => {
    const dl = "2026-09-01T10:00:00.000Z";
    const a: Task = makeTask({ deadline: dl });
    a.taskId = "task-aaa";
    const b: Task = makeTask({ deadline: dl });
    b.taskId = "task-zzz";
    const result = buildFallbackOrdering([b, a]);
    expect(result[0].taskId).toBe("task-aaa");
    expect(result[1].taskId).toBe("task-zzz");
  });

  it("prefers userAdjustedEstimate over aiEstimatedMinutes for effort sorting", () => {
    const dl = "2026-09-01T10:00:00.000Z";
    // Task A: aiEstimatedMinutes=10 but userAdjustedEstimate=120 (user override is heavy)
    const a = makeTask({ deadline: dl, aiEstimatedMinutes: 10, userAdjustedEstimate: 120 });
    // Task B: aiEstimatedMinutes=60, no user override (effective = 60)
    const b = makeTask({ deadline: dl, aiEstimatedMinutes: 60 });
    const result = buildFallbackOrdering([a, b]);
    // B (60) should come before A (120)
    expect(result[0].taskId).toBe(b.taskId);
    expect(result[1].taskId).toBe(a.taskId);
  });
});
