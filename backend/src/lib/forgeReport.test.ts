import { describe, it, expect } from "vitest";
import { validateForgeOutput, buildForgePrompt, FORGE_PROMPT_VERSION } from "./forgeReport";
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
    createdAt: "2026-08-21T00:00:00.000Z",
    updatedAt: "2026-08-21T00:00:00.000Z",
    ...overrides,
  };
}

function makeValidSequence(tasks: Task[]) {
  return {
    sequence: tasks.map((t, i) => ({
      taskId: t.taskId,
      position: i + 1,
      reason: `Reason for ${t.taskId}`,
    })),
  };
}

// ---------------------------------------------------------------------------
// FORGE_PROMPT_VERSION
// ---------------------------------------------------------------------------
describe("FORGE_PROMPT_VERSION", () => {
  it("is defined and non-empty", () => {
    expect(typeof FORGE_PROMPT_VERSION).toBe("string");
    expect(FORGE_PROMPT_VERSION.length).toBeGreaterThan(0);
  });

  it("starts with v (versioned identifier)", () => {
    expect(FORGE_PROMPT_VERSION).toMatch(/^v\d+/);
  });
});

// ---------------------------------------------------------------------------
// buildForgePrompt
// ---------------------------------------------------------------------------
describe("buildForgePrompt", () => {
  it("returns a JSON string containing all task IDs", () => {
    const tasks = [makeTask(), makeTask()];
    const prompt = buildForgePrompt(tasks);
    const parsed = JSON.parse(prompt);
    const ids = (parsed.tasksToSequence as any[]).map((t: any) => t.taskId);
    expect(ids).toContain(tasks[0].taskId);
    expect(ids).toContain(tasks[1].taskId);
  });

  it("does not include userId or sensitive fields", () => {
    const task = makeTask();
    const prompt = buildForgePrompt([task]);
    expect(prompt).not.toContain("user-abc");
    expect(prompt).not.toContain("aiReasoning");
  });

  it("includes deadline when present", () => {
    const task = makeTask({ deadline: "2026-09-01T10:00:00.000Z" });
    const prompt = buildForgePrompt([task]);
    expect(prompt).toContain("2026-09-01");
  });

  it("serializes null for missing optional fields", () => {
    const task = makeTask(); // no deadline, priority, difficulty, etc.
    const prompt = buildForgePrompt([task]);
    const parsed = JSON.parse(prompt);
    const entry = parsed.tasksToSequence[0];
    expect(entry.deadline).toBeNull();
    expect(entry.priority).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// validateForgeOutput
// ---------------------------------------------------------------------------
describe("validateForgeOutput", () => {
  it("accepts a valid response with one task", () => {
    const tasks = [makeTask()];
    const response = makeValidSequence(tasks);
    const result = validateForgeOutput(response, tasks);
    expect(result).toHaveLength(1);
    expect(result[0].taskId).toBe(tasks[0].taskId);
    expect(result[0].position).toBe(1);
    expect(typeof result[0].reason).toBe("string");
  });

  it("accepts a valid response with multiple tasks", () => {
    const tasks = [makeTask(), makeTask(), makeTask()];
    const response = makeValidSequence(tasks);
    const result = validateForgeOutput(response, tasks);
    expect(result).toHaveLength(3);
    expect(result.map((e) => e.position)).toEqual([1, 2, 3]);
  });

  it("returns entries sorted by position regardless of input order", () => {
    const tasks = [makeTask(), makeTask()];
    const response = {
      sequence: [
        { taskId: tasks[1].taskId, position: 2, reason: "Second" },
        { taskId: tasks[0].taskId, position: 1, reason: "First" },
      ],
    };
    const result = validateForgeOutput(response, tasks);
    expect(result[0].taskId).toBe(tasks[0].taskId);
    expect(result[1].taskId).toBe(tasks[1].taskId);
  });

  it("throws when output is not an object", () => {
    const tasks = [makeTask()];
    expect(() => validateForgeOutput("not-an-object", tasks)).toThrow();
    expect(() => validateForgeOutput([1, 2, 3], tasks)).toThrow();
    expect(() => validateForgeOutput(null, tasks)).toThrow();
  });

  it("throws when sequence array is missing", () => {
    const tasks = [makeTask()];
    expect(() => validateForgeOutput({ noSequence: true }, tasks)).toThrow(/sequence/i);
  });

  it("throws when an unknown taskId is present", () => {
    const tasks = [makeTask()];
    const response = {
      sequence: [{ taskId: "unknown-id", position: 1, reason: "Reason" }],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/unknown taskId/i);
  });

  it("throws when a taskId appears more than once (duplicate)", () => {
    const tasks = [makeTask()];
    const response = {
      sequence: [
        { taskId: tasks[0].taskId, position: 1, reason: "First" },
        { taskId: tasks[0].taskId, position: 2, reason: "Duplicate" },
      ],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/duplicate taskId/i);
  });

  it("throws when a position is duplicated", () => {
    const tasks = [makeTask(), makeTask()];
    const response = {
      sequence: [
        { taskId: tasks[0].taskId, position: 1, reason: "R1" },
        { taskId: tasks[1].taskId, position: 1, reason: "R2" }, // same position
      ],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/duplicate position/i);
  });

  it("throws when an eligible task is missing from the response", () => {
    const tasks = [makeTask(), makeTask()];
    const response = {
      sequence: [
        { taskId: tasks[0].taskId, position: 1, reason: "Only first" },
        // tasks[1] is missing
      ],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/missing/i);
  });

  it("throws when positions are not sequential starting at 1", () => {
    const tasks = [makeTask(), makeTask()];
    const response = {
      sequence: [
        { taskId: tasks[0].taskId, position: 2, reason: "R1" }, // starts at 2
        { taskId: tasks[1].taskId, position: 3, reason: "R2" },
      ],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/sequential/i);
  });

  it("throws when a reason is empty", () => {
    const tasks = [makeTask()];
    const response = {
      sequence: [{ taskId: tasks[0].taskId, position: 1, reason: "" }],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/reason/i);
  });

  it("throws when a reason is missing", () => {
    const tasks = [makeTask()];
    const response = {
      sequence: [{ taskId: tasks[0].taskId, position: 1 }],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/reason/i);
  });

  it("clamps overly long reasons to 200 characters", () => {
    const tasks = [makeTask()];
    const longReason = "X".repeat(300);
    const response = {
      sequence: [{ taskId: tasks[0].taskId, position: 1, reason: longReason }],
    };
    const result = validateForgeOutput(response, tasks);
    expect(result[0].reason.length).toBeLessThanOrEqual(200);
  });

  it("throws when taskId is missing from a sequence entry", () => {
    const tasks = [makeTask()];
    const response = {
      sequence: [{ position: 1, reason: "R" }],
    };
    expect(() => validateForgeOutput(response, tasks)).toThrow(/taskId/i);
  });

  it("accepts an empty response when there are no eligible tasks", () => {
    const result = validateForgeOutput({ sequence: [] }, []);
    expect(result).toHaveLength(0);
  });
});
