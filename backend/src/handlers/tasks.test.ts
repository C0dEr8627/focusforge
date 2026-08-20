import { describe, it, expect, vi, beforeEach } from "vitest";
import type { APIGatewayProxyEvent } from "aws-lambda";
import { handler } from "./tasks";
import * as taskRepo from "../repositories/taskRepository";
import * as bedrockLib from "../lib/bedrock";

vi.mock("../repositories/taskRepository", () => ({
  createTask: vi.fn(),
  listTasks: vi.fn(),
  getTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
}));

vi.mock("../lib/bedrock", () => ({
  analyzeTaskWithBedrock: vi.fn(),
}));

function createMockEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "GET",
    isBase64Encoded: false,
    path: "/tasks",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      accountId: "123456789012",
      apiId: "api-id",
      authorizer: {
        claims: {
          sub: "user-123",
          email: "user@example.com",
        },
      },
      protocol: "HTTP/1.1",
      httpMethod: "GET",
      identity: {} as any,
      path: "/tasks",
      stage: "prod",
      requestId: "req-1",
      requestTimeEpoch: 0,
      resourceId: "res-1",
      resourcePath: "/tasks",
    },
    resource: "/tasks",
    ...overrides,
  };
}

describe("Task API Lambda Handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles CORS OPTIONS preflight requests", async () => {
    const event = createMockEvent({ httpMethod: "OPTIONS" });
    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(response.headers?.["Access-Control-Allow-Origin"]).toBe("*");
  });

  it("returns 401 Unauthorized when Cognito identity is missing", async () => {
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

  describe("POST /tasks (with Bedrock Analysis)", () => {
    it("returns 400 on invalid JSON body", async () => {
      const event = createMockEvent({
        httpMethod: "POST",
        body: "invalid-json",
      });
      const response = await handler(event);
      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.message).toMatch(/invalid json/i);
    });

    it("returns 400 when title is missing or empty", async () => {
      const event = createMockEvent({
        httpMethod: "POST",
        body: JSON.stringify({ deadline: "2026-12-31" }),
      });
      const response = await handler(event);
      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.errors).toBeDefined();
    });

    it("creates a task with COMPLETED AI metadata when Bedrock succeeds", async () => {
      vi.mocked(bedrockLib.analyzeTaskWithBedrock).mockResolvedValueOnce({
        success: true,
        data: {
          taskType: "Deep Work",
          difficulty: "high",
          priority: "high",
          estimatedMinutes: 90,
          reasoning: "Complex logic implementation required.",
        },
      });

      const mockCreatedTask = {
        taskId: "task-uuid-1",
        userId: "user-123",
        title: "Complete research",
        deadline: "2026-09-01",
        status: "Raw" as const,
        aiAnalysisStatus: "COMPLETED" as const,
        aiType: "Deep Work",
        aiDifficulty: "high" as const,
        aiPriority: "high" as const,
        aiEstimatedMinutes: 90,
        aiReasoning: "Complex logic implementation required.",
        createdAt: "2026-08-20T12:00:00.000Z",
        updatedAt: "2026-08-20T12:00:00.000Z",
      };

      vi.mocked(taskRepo.createTask).mockResolvedValue(mockCreatedTask);

      const event = createMockEvent({
        httpMethod: "POST",
        body: JSON.stringify({
          title: "Complete research",
          deadline: "2026-09-01",
        }),
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.body);
      expect(body.task).toEqual(mockCreatedTask);
      expect(taskRepo.createTask).toHaveBeenCalledWith("user-123", {
        title: "Complete research",
        deadline: "2026-09-01",
        status: undefined,
        userAdjustedEstimate: undefined,
        aiAnalysisStatus: "COMPLETED",
        aiType: "Deep Work",
        aiDifficulty: "high",
        aiPriority: "high",
        aiEstimatedMinutes: 90,
        aiReasoning: "Complex logic implementation required.",
      });
    });

    it("creates a task with FAILED status and no fabricated AI metadata when Bedrock fails", async () => {
      vi.mocked(bedrockLib.analyzeTaskWithBedrock).mockResolvedValueOnce({
        success: false,
        error: "Bedrock throttling exception",
      });

      const mockFallbackTask = {
        taskId: "task-uuid-2",
        userId: "user-123",
        title: "Write documentation",
        status: "Raw" as const,
        aiAnalysisStatus: "FAILED" as const,
        createdAt: "2026-08-20T12:00:00.000Z",
        updatedAt: "2026-08-20T12:00:00.000Z",
      };

      vi.mocked(taskRepo.createTask).mockResolvedValue(mockFallbackTask);

      const event = createMockEvent({
        httpMethod: "POST",
        body: JSON.stringify({ title: "Write documentation" }),
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.body);
      expect(body.task.aiAnalysisStatus).toBe("FAILED");
      expect(body.task.aiType).toBeUndefined();
      expect(taskRepo.createTask).toHaveBeenCalledWith("user-123", {
        title: "Write documentation",
        deadline: undefined,
        status: undefined,
        userAdjustedEstimate: undefined,
        aiAnalysisStatus: "FAILED",
      });
    });
  });

  describe("POST /tasks/{taskId}/analyze (Re-analysis)", () => {
    it("re-analyzes an existing task and updates DynamoDB", async () => {
      const existingTask = {
        taskId: "task-1",
        userId: "user-123",
        title: "Refactor backend",
        status: "Raw" as const,
        aiAnalysisStatus: "FAILED" as const,
        createdAt: "2026-08-20T12:00:00.000Z",
        updatedAt: "2026-08-20T12:00:00.000Z",
      };

      vi.mocked(taskRepo.getTask).mockResolvedValue(existingTask);
      vi.mocked(bedrockLib.analyzeTaskWithBedrock).mockResolvedValue({
        success: true,
        data: {
          taskType: "Technical",
          difficulty: "high",
          priority: "high",
          estimatedMinutes: 60,
          reasoning: "Architectural refactoring requires concentrated focus.",
        },
      });

      const updatedTask = {
        ...existingTask,
        aiAnalysisStatus: "COMPLETED" as const,
        aiType: "Technical",
        aiDifficulty: "high" as const,
        aiPriority: "high" as const,
        aiEstimatedMinutes: 60,
        aiReasoning: "Architectural refactoring requires concentrated focus.",
      };

      vi.mocked(taskRepo.updateTask).mockResolvedValue(updatedTask);

      const event = createMockEvent({
        httpMethod: "POST",
        path: "/tasks/task-1/analyze",
        pathParameters: { taskId: "task-1" },
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.task.aiAnalysisStatus).toBe("COMPLETED");
      expect(body.task.aiType).toBe("Technical");
    });
  });

  describe("GET /tasks", () => {
    it("returns 200 OK with list of tasks for the user", async () => {
      const mockTasks = [
        {
          taskId: "task-1",
          userId: "user-123",
          title: "Task 1",
          status: "Raw" as const,
          createdAt: "2026-08-20T12:00:00.000Z",
          updatedAt: "2026-08-20T12:00:00.000Z",
        },
      ];

      vi.mocked(taskRepo.listTasks).mockResolvedValue(mockTasks);

      const event = createMockEvent({ httpMethod: "GET" });
      const response = await handler(event);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.tasks).toEqual(mockTasks);
      expect(taskRepo.listTasks).toHaveBeenCalledWith("user-123");
    });
  });

  describe("GET /tasks/{taskId}", () => {
    it("returns 200 OK when task exists", async () => {
      const mockTask = {
        taskId: "task-1",
        userId: "user-123",
        title: "Task 1",
        status: "Raw" as const,
        createdAt: "2026-08-20T12:00:00.000Z",
        updatedAt: "2026-08-20T12:00:00.000Z",
      };

      vi.mocked(taskRepo.getTask).mockResolvedValue(mockTask);

      const event = createMockEvent({
        httpMethod: "GET",
        pathParameters: { taskId: "task-1" },
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.task).toEqual(mockTask);
      expect(taskRepo.getTask).toHaveBeenCalledWith("user-123", "task-1");
    });

    it("returns 404 Not Found when task does not exist", async () => {
      vi.mocked(taskRepo.getTask).mockResolvedValue(null);

      const event = createMockEvent({
        httpMethod: "GET",
        pathParameters: { taskId: "non-existent" },
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.message).toMatch(/not found/i);
    });
  });

  describe("PATCH /tasks/{taskId}", () => {
    it("updates task and returns 200 OK", async () => {
      const updatedTask = {
        taskId: "task-1",
        userId: "user-123",
        title: "Updated Title",
        status: "Queued" as const,
        createdAt: "2026-08-20T12:00:00.000Z",
        updatedAt: "2026-08-20T12:05:00.000Z",
      };

      vi.mocked(taskRepo.updateTask).mockResolvedValue(updatedTask);

      const event = createMockEvent({
        httpMethod: "PATCH",
        pathParameters: { taskId: "task-1" },
        body: JSON.stringify({ title: "Updated Title", status: "Queued" }),
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.task).toEqual(updatedTask);
      expect(taskRepo.updateTask).toHaveBeenCalledWith("user-123", "task-1", {
        title: "Updated Title",
        status: "Queued",
      });
    });

    it("returns 404 Not Found when updating a non-existent task", async () => {
      vi.mocked(taskRepo.updateTask).mockResolvedValue(null);

      const event = createMockEvent({
        httpMethod: "PATCH",
        pathParameters: { taskId: "non-existent" },
        body: JSON.stringify({ title: "Updated Title" }),
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(404);
    });
  });

  describe("DELETE /tasks/{taskId}", () => {
    it("deletes task and returns 200 OK", async () => {
      vi.mocked(taskRepo.deleteTask).mockResolvedValue(true);

      const event = createMockEvent({
        httpMethod: "DELETE",
        pathParameters: { taskId: "task-1" },
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.message).toMatch(/deleted/i);
      expect(taskRepo.deleteTask).toHaveBeenCalledWith("user-123", "task-1");
    });

    it("returns 404 Not Found when deleting non-existent task", async () => {
      vi.mocked(taskRepo.deleteTask).mockResolvedValue(false);

      const event = createMockEvent({
        httpMethod: "DELETE",
        pathParameters: { taskId: "non-existent" },
      });

      const response = await handler(event);
      expect(response.statusCode).toBe(404);
    });
  });
});
