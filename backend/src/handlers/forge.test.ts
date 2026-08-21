import { describe, it, expect, vi, beforeEach } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "./forge";
import * as taskRepo from "../repositories/taskRepository";
import * as forgeRepo from "../repositories/forgeRepository";
import * as forgeReportLib from "../lib/forgeReport";
import type { Task } from "../types/task";
import type { DailyForge, ForgeTaskEntry } from "../types/forge";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("../repositories/taskRepository", () => ({
  listTasks: vi.fn(),
}));

vi.mock("../repositories/forgeRepository", () => ({
  getForge: vi.fn(),
  saveForge: vi.fn(),
}));

vi.mock("../lib/forgeReport", () => ({
  generateForgeWithBedrock: vi.fn(),
  FORGE_PROMPT_VERSION: "v1",
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const USER_ID = "user-cognito-sub-123";

function createMockEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "POST",
    isBase64Encoded: false,
    path: "/forge/daily",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      accountId: "123456789012",
      apiId: "api-id",
      authorizer: {
        claims: { sub: USER_ID, email: "user@example.com" },
      },
      protocol: "HTTP/1.1",
      httpMethod: "POST",
      identity: {} as any,
      path: "/forge/daily",
      stage: "prod",
      requestId: "req-1",
      requestTimeEpoch: 0,
      resourceId: "res-1",
      resourcePath: "/forge/daily",
    },
    resource: "/forge/daily",
    ...overrides,
  };
}

let _taskCounter = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  _taskCounter++;
  return {
    taskId: `task-${String(_taskCounter).padStart(3, "0")}`,
    userId: USER_ID,
    title: `Task ${_taskCounter}`,
    status: "Raw",
    createdAt: "2026-08-21T00:00:00.000Z",
    updatedAt: "2026-08-21T00:00:00.000Z",
    ...overrides,
  };
}

function makeForge(tasks: ForgeTaskEntry[], overrides: Partial<DailyForge> = {}): DailyForge {
  return {
    forgeId: "forge-uuid-1",
    userId: USER_ID,
    date: "2026-08-21",
    timezone: "UTC",
    generatedAt: new Date().toISOString(),
    tasks,
    eligibleTaskCount: tasks.length,
    aiStatus: "COMPLETED",
    promptVersion: "v1",
    ...overrides,
  };
}

const VALID_BODY = JSON.stringify({ date: "2026-08-21", timezone: "UTC" });

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(forgeRepo.getForge).mockResolvedValue(null); // cache miss by default
  vi.mocked(taskRepo.listTasks).mockResolvedValue([]);
  vi.mocked(forgeRepo.saveForge).mockImplementation(async (userId, date, timezone, tasks, count, status, version, _existing) => {
    return makeForge(tasks, { aiStatus: status as any, eligibleTaskCount: count, timezone, date, promptVersion: version });
  });
  vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
    success: true,
    entries: [],
  });
});

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

describe("Authentication", () => {
  it("returns 401 when Cognito identity is missing", async () => {
    const event = createMockEvent({
      requestContext: {
        ...createMockEvent().requestContext,
        authorizer: undefined,
      },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/unauthorized/i);
  });

  it("uses userId from Cognito claims, not from request body", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });

    // Attacker tries to inject a different userId in the body
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-21", timezone: "UTC", userId: "attacker-id" }),
    });
    await handler(event);

    // listTasks must be called with the real Cognito sub
    expect(vi.mocked(taskRepo.listTasks)).toHaveBeenCalledWith(USER_ID);
    expect(vi.mocked(taskRepo.listTasks)).not.toHaveBeenCalledWith("attacker-id");
  });
});

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

describe("Input validation", () => {
  it("returns 400 for invalid JSON body", async () => {
    const event = createMockEvent({ body: "not-json" });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/json/i);
  });

  it("returns 400 when date is missing", async () => {
    const event = createMockEvent({ body: JSON.stringify({ timezone: "UTC" }) });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/date/i);
  });

  it("returns 400 when date format is invalid", async () => {
    const event = createMockEvent({ body: JSON.stringify({ date: "21-08-2026", timezone: "UTC" }) });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/YYYY-MM-DD/i);
  });

  it("returns 400 when timezone is missing", async () => {
    const event = createMockEvent({ body: JSON.stringify({ date: "2026-08-21" }) });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/timezone/i);
  });

  it("returns 400 for an invalid timezone identifier", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-21", timezone: "Not/Valid" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/timezone/i);
  });

  it("accepts a valid IANA timezone", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-21", timezone: "Asia/Kolkata" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
  });

  it("handles CORS OPTIONS preflight", async () => {
    const event = createMockEvent({ httpMethod: "OPTIONS" });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(response.headers?.["Access-Control-Allow-Origin"]).toBe("*");
  });

  it("returns 404 for unknown routes", async () => {
    const event = createMockEvent({ path: "/forge/unknown" });
    const response = await handler(event);
    expect(response.statusCode).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Cache behaviour
// ---------------------------------------------------------------------------

describe("Cache behaviour", () => {
  it("returns cached Forge without calling Bedrock on cache HIT", async () => {
    const cachedForge = makeForge([{ taskId: "task-001", position: 1, reason: "Cached" }]);
    vi.mocked(forgeRepo.getForge).mockResolvedValue(cachedForge);

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.forge.forgeId).toBe("forge-uuid-1");
    expect(vi.mocked(forgeReportLib.generateForgeWithBedrock)).not.toHaveBeenCalled();
    expect(vi.mocked(taskRepo.listTasks)).not.toHaveBeenCalled();
  });

  it("calls Bedrock and saves result on cache MISS", async () => {
    vi.mocked(forgeRepo.getForge).mockResolvedValue(null);
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "Best first." }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    expect(vi.mocked(forgeReportLib.generateForgeWithBedrock)).toHaveBeenCalledOnce();
    expect(vi.mocked(forgeRepo.saveForge)).toHaveBeenCalledOnce();
  });

  it("persists the Forge to DynamoDB so subsequent requests can use the cache", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "Good." }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    await handler(event);

    expect(vi.mocked(forgeRepo.saveForge)).toHaveBeenCalledWith(
      USER_ID,
      "2026-08-21",
      "UTC",
      expect.arrayContaining([expect.objectContaining({ taskId: task.taskId })]),
      1, // eligibleTaskCount
      "COMPLETED",
      "v1",
      null,
    );
  });
});

// ---------------------------------------------------------------------------
// Eligibility — empty states
// ---------------------------------------------------------------------------

describe("Eligibility — empty states", () => {
  it("returns aiStatus=SKIPPED without calling Bedrock when there are no tasks", async () => {
    vi.mocked(taskRepo.listTasks).mockResolvedValue([]);

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.forge.tasks).toHaveLength(0);
    expect(body.forge.aiStatus).toBe("SKIPPED");
    expect(vi.mocked(forgeReportLib.generateForgeWithBedrock)).not.toHaveBeenCalled();
  });

  it("returns aiStatus=SKIPPED when all tasks are Completed", async () => {
    vi.mocked(taskRepo.listTasks).mockResolvedValue([
      makeTask({ status: "Completed" }),
    ]);

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.forge.aiStatus).toBe("SKIPPED");
    expect(vi.mocked(forgeReportLib.generateForgeWithBedrock)).not.toHaveBeenCalled();
  });

  it("returns aiStatus=SKIPPED and empty tasks when tasks exist but none are eligible", async () => {
    vi.mocked(taskRepo.listTasks).mockResolvedValue([
      // Overdue task
      makeTask({ deadline: "2020-01-01T00:00:00.000Z", status: "Raw" }),
    ]);

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    const body = JSON.parse(response.body);
    expect(body.forge.tasks).toHaveLength(0);
    expect(body.forge.aiStatus).toBe("SKIPPED");
  });
});

// ---------------------------------------------------------------------------
// Eligibility — valid eligible tasks
// ---------------------------------------------------------------------------

describe("Eligibility — valid tasks included", () => {
  it("includes active tasks without deadlines", async () => {
    const task = makeTask({ status: "Raw" });
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(vi.mocked(forgeReportLib.generateForgeWithBedrock)).toHaveBeenCalledOnce();
    const [[passedTasks]] = vi.mocked(forgeReportLib.generateForgeWithBedrock).mock.calls;
    expect(passedTasks.some((t: Task) => t.taskId === task.taskId)).toBe(true);
  });

  it("does not pass completed tasks to Bedrock", async () => {
    const active = makeTask({ status: "InProgress" });
    const completed = makeTask({ status: "Completed" });
    vi.mocked(taskRepo.listTasks).mockResolvedValue([active, completed]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: active.taskId, position: 1, reason: "R" }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    await handler(event);

    const [[passedTasks]] = vi.mocked(forgeReportLib.generateForgeWithBedrock).mock.calls;
    expect(passedTasks.some((t: Task) => t.taskId === completed.taskId)).toBe(false);
    expect(passedTasks.some((t: Task) => t.taskId === active.taskId)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bedrock success
// ---------------------------------------------------------------------------

describe("Bedrock success", () => {
  it("returns aiStatus=COMPLETED when Bedrock succeeds", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "High priority." }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.forge.aiStatus).toBe("COMPLETED");
  });

  it("includes task entries with taskId, position, and reason in response", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "Start here." }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    const body = JSON.parse(response.body);

    expect(body.forge.tasks[0]).toMatchObject({
      taskId: task.taskId,
      position: 1,
      reason: "Start here.",
    });
  });
});

// ---------------------------------------------------------------------------
// Bedrock failure — fallback
// ---------------------------------------------------------------------------

describe("Bedrock failure — fallback", () => {
  it("returns aiStatus=FALLBACK when Bedrock fails", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: false,
      error: "Bedrock timeout",
      fallbackEntries: [
        { taskId: task.taskId, position: 1, reason: "Sequenced by deadline, priority, and estimated effort." },
      ],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.forge.aiStatus).toBe("FALLBACK");
    expect(body.forge.tasks).toHaveLength(1);
  });

  it("still returns HTTP 200 when Bedrock fails (does not propagate as 500)", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: false,
      error: "Model unavailable",
      fallbackEntries: [
        { taskId: task.taskId, position: 1, reason: "Fallback." },
      ],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
  });

  it("caches the fallback Forge so it is not regenerated on the next request", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: false,
      error: "Failure",
      fallbackEntries: [{ taskId: task.taskId, position: 1, reason: "Fallback." }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    await handler(event);

    // saveForge must be called with FALLBACK status
    expect(vi.mocked(forgeRepo.saveForge)).toHaveBeenCalledWith(
      USER_ID,
      expect.any(String),
      expect.any(String),
      expect.any(Array),
      expect.any(Number),
      "FALLBACK",
      "v1",
      null,
    );
  });
});

// ---------------------------------------------------------------------------
// Prompt version stored
// ---------------------------------------------------------------------------

describe("Prompt version", () => {
  it("stores the prompt version in the saved Forge", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    await handler(event);

    expect(vi.mocked(forgeRepo.saveForge)).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Array),
      expect.any(Number),
      expect.any(String),
      "v1",
      null,
    );
  });

  it("returns the prompt version in the response", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    const body = JSON.parse(response.body);
    expect(body.forge.promptVersion).toBe("v1");
  });
});

// ---------------------------------------------------------------------------
// DynamoDB failure
// ---------------------------------------------------------------------------

describe("DynamoDB failure", () => {
  it("returns 500 when listTasks throws unexpectedly", async () => {
    vi.mocked(taskRepo.listTasks).mockRejectedValue(new Error("DynamoDB connection error"));

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/internal server error/i);
  });

  it("returns 500 when saveForge throws unexpectedly", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });
    vi.mocked(forgeRepo.saveForge).mockRejectedValue(new Error("DynamoDB write failed"));

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    expect(response.statusCode).toBe(500);
  });
});

// ---------------------------------------------------------------------------
// Response structure
// ---------------------------------------------------------------------------

describe("Response structure", () => {
  it("returns the forge object with required fields", async () => {
    const task = makeTask();
    vi.mocked(taskRepo.listTasks).mockResolvedValue([task]);
    vi.mocked(forgeReportLib.generateForgeWithBedrock).mockResolvedValue({
      success: true,
      entries: [{ taskId: task.taskId, position: 1, reason: "R" }],
    });

    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    const body = JSON.parse(response.body);

    expect(body.forge).toMatchObject({
      userId: USER_ID,
      date: "2026-08-21",
      timezone: "UTC",
      aiStatus: "COMPLETED",
      promptVersion: "v1",
    });
    expect(Array.isArray(body.forge.tasks)).toBe(true);
    expect(typeof body.forge.generatedAt).toBe("string");
  });

  it("includes CORS headers", async () => {
    const event = createMockEvent({ body: VALID_BODY });
    const response = await handler(event);
    expect(response.headers?.["Access-Control-Allow-Origin"]).toBe("*");
  });
});
