import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createSession,
  updateSessionState,
} from "./sessionRepository";
import * as taskRepo from "./taskRepository";
import { docClient } from "../lib/dynamodb";

vi.mock("./taskRepository", () => ({
  getTask: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock("../lib/dynamodb", () => ({
  docClient: {
    send: vi.fn(),
  },
  TABLE_NAME: "FocusForgeTable",
}));

describe("sessionRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ---------------------------------------------------------------------------
  // createSession
  // ---------------------------------------------------------------------------
  describe("createSession", () => {
    it("returns 404 when task does not exist or does not belong to user", async () => {
      vi.mocked(taskRepo.getTask).mockResolvedValue(null);

      const result = await createSession("user-1", "task-99");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe(404);
        expect(result.error).toMatch(/Task not found/i);
      }
    });

    it("creates a new ACTIVE session and sets task to InProgress", async () => {
      const mockTask = {
        taskId: "task-1",
        userId: "user-1",
        title: "Build Feature",
        status: "Raw" as const,
        aiEstimatedMinutes: 45,
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(taskRepo.getTask).mockResolvedValue(mockTask);
      // listTaskSessions queries all user sessions via Query → empty list
      vi.mocked(docClient.send).mockResolvedValue({ Items: [] } as any);

      const result = await createSession("user-1", "task-1", 30);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("ACTIVE");
        expect(result.session.plannedMinutes).toBe(30);
        expect(result.session.taskId).toBe("task-1");
      }
      // Starting a session marks the task InProgress
      expect(taskRepo.updateTask).toHaveBeenCalledWith("user-1", "task-1", { status: "InProgress" });
    });
  });

  // ---------------------------------------------------------------------------
  // updateSessionState
  // ---------------------------------------------------------------------------
  describe("updateSessionState", () => {
    it("returns 404 when session does not exist", async () => {
      vi.mocked(docClient.send).mockResolvedValue({ Item: null } as any);

      const result = await updateSessionState("user-1", "non-existent", "pause");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe(404);
      }
    });

    it("pauses an ACTIVE session", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 60000).toISOString(),
        totalPausedSeconds: 0,
        status: "ACTIVE",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);
      vi.mocked(docClient.send).mockResolvedValueOnce({
        Attributes: { ...mockItem, status: "PAUSED", pausedAt: new Date().toISOString() },
      } as any);

      const result = await updateSessionState("user-1", "sess-1", "pause");
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("PAUSED");
      }
    });

    it("rejects invalid transition — pausing a PAUSED session", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 60000).toISOString(),
        pausedAt: new Date().toISOString(),
        totalPausedSeconds: 0,
        status: "PAUSED",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);

      const result = await updateSessionState("user-1", "sess-1", "pause");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe(400);
        expect(result.error).toMatch(/Must be ACTIVE/i);
      }
    });

    it("rejects completing an already COMPLETED session", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 25,
        startedAt: new Date(Date.now() - 1500000).toISOString(),
        endedAt: new Date().toISOString(),
        totalPausedSeconds: 0,
        status: "COMPLETED",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);

      const result = await updateSessionState("user-1", "sess-1", "complete");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe(400);
        expect(result.error).toMatch(/terminal status/i);
      }
    });

    it("rejects abandoning an ABANDONED session", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 5,
        startedAt: new Date(Date.now() - 300000).toISOString(),
        endedAt: new Date().toISOString(),
        totalPausedSeconds: 0,
        status: "ABANDONED",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);

      const result = await updateSessionState("user-1", "sess-1", "abandon");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe(400);
        expect(result.error).toMatch(/terminal status/i);
      }
    });

    // -------------------------------------------------------------------------
    // KEY BEHAVIOUR: completing/abandoning a session MUST NOT change task status
    // -------------------------------------------------------------------------
    it("completes an ACTIVE session — does NOT change parent task status", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 1500000).toISOString(), // 25 min ago
        totalPausedSeconds: 0,
        status: "ACTIVE",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);
      vi.mocked(docClient.send).mockResolvedValueOnce({
        Attributes: {
          ...mockItem,
          status: "COMPLETED",
          actualMinutes: 25,
          endedAt: new Date().toISOString(),
        },
      } as any);

      const result = await updateSessionState("user-1", "sess-1", "complete");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("COMPLETED");
        expect(result.session.actualMinutes).toBe(25);
      }

      // Task status must NOT be changed — only explicit task actions may do that
      expect(taskRepo.updateTask).not.toHaveBeenCalled();
    });

    it("abandons a PAUSED session — does NOT change parent task status", async () => {
      const pausedAt = new Date(Date.now() - 60000).toISOString();
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 600000).toISOString(),
        pausedAt,
        totalPausedSeconds: 0,
        status: "PAUSED",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);
      vi.mocked(docClient.send).mockResolvedValueOnce({
        Attributes: {
          ...mockItem,
          status: "ABANDONED",
          endedAt: new Date().toISOString(),
        },
      } as any);

      const result = await updateSessionState("user-1", "sess-1", "abandon");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("ABANDONED");
      }

      // Task status must NOT be changed automatically
      expect(taskRepo.updateTask).not.toHaveBeenCalled();
    });

    it("abandons an ACTIVE session — does NOT change parent task status", async () => {
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 300000).toISOString(),
        totalPausedSeconds: 0,
        status: "ACTIVE",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);
      vi.mocked(docClient.send).mockResolvedValueOnce({
        Attributes: {
          ...mockItem,
          status: "ABANDONED",
          endedAt: new Date().toISOString(),
        },
      } as any);

      const result = await updateSessionState("user-1", "sess-1", "abandon");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("ABANDONED");
      }

      // Task status must NOT be changed automatically
      expect(taskRepo.updateTask).not.toHaveBeenCalled();
    });

    it("resumes a PAUSED session — session becomes ACTIVE, task status unchanged", async () => {
      const pausedAt = new Date(Date.now() - 120000).toISOString();
      const mockItem = {
        PK: "USER#user-1",
        SK: "SESSION#sess-1",
        type: "SESSION",
        sessionId: "sess-1",
        taskId: "task-1",
        userId: "user-1",
        plannedMinutes: 25,
        actualMinutes: 0,
        startedAt: new Date(Date.now() - 600000).toISOString(),
        pausedAt,
        totalPausedSeconds: 0,
        status: "PAUSED",
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-20T10:00:00Z",
      };

      vi.mocked(docClient.send).mockResolvedValueOnce({ Item: mockItem } as any);
      vi.mocked(docClient.send).mockResolvedValueOnce({
        Attributes: {
          ...mockItem,
          status: "ACTIVE",
          pausedAt: null,
          totalPausedSeconds: 120,
        },
      } as any);

      const result = await updateSessionState("user-1", "sess-1", "resume");

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.session.status).toBe("ACTIVE");
      }

      // updateTask is not called during resume either
      expect(taskRepo.updateTask).not.toHaveBeenCalled();
    });
  });
});
