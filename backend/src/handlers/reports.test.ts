import { describe, it, expect, vi, beforeEach } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "./tasks";
import * as taskRepo from "../repositories/taskRepository";
import * as sessionRepo from "../repositories/sessionRepository";
import * as reportRepo from "../repositories/reportRepository";
import * as slagReportLib from "../lib/slagReport";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("../repositories/taskRepository", () => ({
  createTask: vi.fn(),
  listTasks: vi.fn(),
  getTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
}));

vi.mock("../repositories/sessionRepository", () => ({
  createSession: vi.fn(),
  getSession: vi.fn(),
  listTaskSessions: vi.fn(),
  listUserSessions: vi.fn(),
  updateSessionState: vi.fn(),
}));

vi.mock("../repositories/reportRepository", () => ({
  getReport: vi.fn(),
  saveReport: vi.fn(),
  checkRegenerationThrottle: vi.fn(),
}));

vi.mock("../lib/slagReport", () => ({
  generateSlagReportWithBedrock: vi.fn(),
  SLAG_REPORT_PROMPT_VERSION: "v1",
}));

vi.mock("../lib/bedrock", () => ({
  analyzeTaskWithBedrock: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const USER_ID = "user-abc-123";

function createMockEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "POST",
    isBase64Encoded: false,
    path: "/reports/daily",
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
      path: "/reports/daily",
      stage: "prod",
      requestId: "req-1",
      requestTimeEpoch: 0,
      resourceId: "res-1",
      resourcePath: "/reports/daily",
    },
    resource: "/reports/daily",
    ...overrides,
  };
}

function makeMinimalReport(overrides: Record<string, any> = {}) {
  return {
    reportId: "report-1",
    userId: USER_ID,
    reportType: "DAILY",
    reportPeriod: "2026-08-20",
    timezone: "UTC",
    promptVersion: "v1",
    generatedAt: new Date().toISOString(),
    generationCount: 1,
    lastGeneratedAt: new Date().toISOString(),
    metrics: { reportPeriod: "2026-08-20", timezone: "UTC", forgeOutput: { tasksCompleted: 0, tasksPlanned: 0, completionRate: 0, totalFocusMinutes: 0, completedSessions: 0, abandonedSessions: 0, avgSessionDurationMinutes: 0, tasksCarriedOver: 0, overdueTasks: 0 }, executionEfficiency: { eligibleTaskCount: 0, meanEstimationErrorMinutes: 0, medianEstimationErrorMinutes: 0, meanAbsoluteErrorMinutes: 0, underestimationRate: 0, overestimationRate: 0, errorByTaskType: {}, errorByDifficulty: {}, errorByPriority: {}, dataPoints: [] }, focusBehavior: { avgSessionDurationMinutes: 0, medianSessionDurationMinutes: 0, longestSessionMinutes: 0, sessionCompletionRate: 0, sessionAbandonmentRate: 0, focusByHour: {}, focusByTaskType: {}, focusByDifficulty: {}, focusByPriority: {}, durationGroups: [] }, deadlineBehavior: { tasksWithDeadline: 0, earlyCount: 0, onTimeCount: 0, lastMinuteCount: 0, overdueCount: 0, earlyRate: 0, onTimeRate: 0, lastMinuteRate: 0, overdueRate: 0, avgRemainingHoursAtCompletion: null, avgDelayHoursAfterDeadline: null, thresholds: { earlyHours: 24, lastMinuteHours: 2 } }, taskPerformance: { byType: {}, byDifficulty: {}, byPriority: {} }, personalBaseline: { windowDays: 7, dataPoints: 0, sufficient: false, avgDailyFocusMinutes: 0, avgDailyCompletionRate: 0, avgSessionDurationMinutes: 0, avgEstimationErrorMinutes: 0 }, comparisons: { focusMinutes: { current: 0, baseline: 0, delta: 0, deltaPercent: 0, direction: "flat" }, completionRate: { current: 0, baseline: 0, delta: 0, deltaPercent: 0, direction: "flat" }, estimationError: { current: 0, baseline: 0, delta: 0, deltaPercent: 0, direction: "flat" } } },
    aiOutput: null,
    aiStatus: "SKIPPED",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Report Handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default mocks
    vi.mocked(taskRepo.listTasks).mockResolvedValue([]);
    vi.mocked(sessionRepo.listUserSessions).mockResolvedValue([]);
    vi.mocked(reportRepo.getReport).mockResolvedValue(null);
    vi.mocked(reportRepo.checkRegenerationThrottle).mockReturnValue({ allowed: true });
    vi.mocked(reportRepo.saveReport).mockResolvedValue(makeMinimalReport() as any);
    vi.mocked(slagReportLib.generateSlagReportWithBedrock).mockResolvedValue({
      success: false,
      error: "skipped",
    });
  });

  // ── Authentication ──────────────────────────────────────────────────────

  it("returns 401 when Cognito identity is missing on POST /reports/daily", async () => {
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

  it("returns 401 when Cognito identity is missing on GET /reports/daily/date", async () => {
    const event = createMockEvent({
      httpMethod: "GET",
      path: "/reports/daily/2026-08-20",
      pathParameters: { date: "2026-08-20" },
      requestContext: {
        ...createMockEvent().requestContext,
        authorizer: undefined,
      },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(401);
  });

  // ── POST /reports/daily — Input validation ──────────────────────────────

  it("returns 400 when date is missing from POST body", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/date/i);
  });

  it("returns 400 when timezone is missing from POST body", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/timezone/i);
  });

  it("returns 400 when date format is invalid", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ date: "20-08-2026", timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/YYYY-MM-DD/i);
  });

  it("returns 400 on invalid JSON body", async () => {
    const event = createMockEvent({ body: "not-json" });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toMatch(/json/i);
  });

  // ── POST /reports/daily — Throttle ──────────────────────────────────────

  it("returns 429 when regeneration limit is reached", async () => {
    vi.mocked(reportRepo.checkRegenerationThrottle).mockReturnValue({
      allowed: false,
      retryAfterSeconds: 1800,
    });
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20", timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(429);
    const body = JSON.parse(response.body);
    expect(body.retryAfterSeconds).toBe(1800);
  });

  // ── POST /reports/daily — Happy path ────────────────────────────────────

  it("returns 200 with a valid report on POST /reports/daily", async () => {
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20", timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.report).toBeDefined();
    expect(body.report.reportPeriod).toBe("2026-08-20");
  });

  it("skips Bedrock and sets aiStatus=SKIPPED when no activity", async () => {
    // listTasks and listUserSessions return empty — no activity
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20", timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(vi.mocked(slagReportLib.generateSlagReportWithBedrock)).not.toHaveBeenCalled();
  });

  it("calls Bedrock when tasks exist for the report date", async () => {
    const taskDate = "2026-08-20";
    vi.mocked(taskRepo.listTasks).mockResolvedValue([
      {
        taskId: "t1", userId: USER_ID, title: "Write tests", status: "Completed",
        createdAt: `${taskDate}T09:00:00Z`, updatedAt: `${taskDate}T10:00:00Z`,
        completedAt: `${taskDate}T10:00:00Z`,
      } as any,
    ]);
    vi.mocked(slagReportLib.generateSlagReportWithBedrock).mockResolvedValue({
      success: true,
      data: {
        summary: "Good day.",
        observations: ["Completed 1 task."],
        patterns: [],
        recommendations: ["Keep it up."],
      },
    });
    vi.mocked(reportRepo.saveReport).mockResolvedValue(
      makeMinimalReport({ aiStatus: "COMPLETED", aiOutput: { summary: "Good day.", observations: [], patterns: [], recommendations: [] } }) as any
    );

    const event = createMockEvent({
      body: JSON.stringify({ date: taskDate, timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(vi.mocked(slagReportLib.generateSlagReportWithBedrock)).toHaveBeenCalledOnce();
  });

  it("stores aiStatus=FAILED when Bedrock fails but still returns 200", async () => {
    vi.mocked(taskRepo.listTasks).mockResolvedValue([
      {
        taskId: "t1", userId: USER_ID, title: "Write tests", status: "Completed",
        createdAt: "2026-08-20T09:00:00Z", updatedAt: "2026-08-20T10:00:00Z",
        completedAt: "2026-08-20T10:00:00Z",
      } as any,
    ]);
    vi.mocked(slagReportLib.generateSlagReportWithBedrock).mockResolvedValue({
      success: false,
      error: "Bedrock timeout",
    });
    vi.mocked(reportRepo.saveReport).mockResolvedValue(
      makeMinimalReport({ aiStatus: "FAILED" }) as any
    );

    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20", timezone: "UTC" }),
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(vi.mocked(reportRepo.saveReport)).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.any(String),
      expect.any(Object),
      null,
      "FAILED",
      null,
    );
  });

  // ── GET /reports/daily/{date} ────────────────────────────────────────────

  it("returns 200 with cached report on GET /reports/daily/:date", async () => {
    const existing = makeMinimalReport();
    vi.mocked(reportRepo.getReport).mockResolvedValue(existing as any);

    const event = createMockEvent({
      httpMethod: "GET",
      path: "/reports/daily/2026-08-20",
      pathParameters: { date: "2026-08-20" },
      requestContext: { ...createMockEvent().requestContext, httpMethod: "GET" },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.report.reportId).toBe("report-1");
  });

  it("returns 404 when no report exists for GET /reports/daily/:date", async () => {
    vi.mocked(reportRepo.getReport).mockResolvedValue(null);

    const event = createMockEvent({
      httpMethod: "GET",
      path: "/reports/daily/2026-08-20",
      pathParameters: { date: "2026-08-20" },
      requestContext: { ...createMockEvent().requestContext, httpMethod: "GET" },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(404);
  });

  it("returns 400 for invalid date format on GET", async () => {
    const event = createMockEvent({
      httpMethod: "GET",
      path: "/reports/daily/bad-date",
      pathParameters: { date: "bad-date" },
      requestContext: { ...createMockEvent().requestContext, httpMethod: "GET" },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(400);
  });

  it("returns 429 on force regen when throttle exceeded", async () => {
    const existing = makeMinimalReport({ generationCount: 3 });
    vi.mocked(reportRepo.getReport).mockResolvedValue(existing as any);
    vi.mocked(reportRepo.checkRegenerationThrottle).mockReturnValue({
      allowed: false,
      retryAfterSeconds: 900,
    });

    const event = createMockEvent({
      httpMethod: "GET",
      path: "/reports/daily/2026-08-20",
      pathParameters: { date: "2026-08-20" },
      queryStringParameters: { force: "true" },
      requestContext: { ...createMockEvent().requestContext, httpMethod: "GET" },
    });
    const response = await handler(event);
    expect(response.statusCode).toBe(429);
  });

  // ── Security: user isolation ─────────────────────────────────────────────

  it("only fetches data for the authenticated user (never from path/body)", async () => {
    // The route must use userId from Cognito claims, not any request body field
    const event = createMockEvent({
      body: JSON.stringify({ date: "2026-08-20", timezone: "UTC", userId: "attacker-id" }),
    });
    await handler(event);
    // listTasks must be called with the Cognito sub, not the body userId
    expect(vi.mocked(taskRepo.listTasks)).toHaveBeenCalledWith(USER_ID);
    expect(vi.mocked(taskRepo.listTasks)).not.toHaveBeenCalledWith("attacker-id");
  });
});
