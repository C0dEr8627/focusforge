import { randomUUID } from "crypto";
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "../lib/dynamodb";
import type { FocusSession, SessionAction, SessionStatus } from "../types/session";
import { getTask, updateTask } from "./taskRepository";

export function formatSessionFromItem(item: Record<string, any>): FocusSession {
  return {
    sessionId: item.sessionId,
    taskId: item.taskId,
    userId: item.userId,
    plannedMinutes: Number(item.plannedMinutes) || 25,
    actualMinutes: Number(item.actualMinutes) || 0,
    startedAt: item.startedAt,
    endedAt: item.endedAt || undefined,
    pausedAt: item.pausedAt || undefined,
    totalPausedSeconds: Number(item.totalPausedSeconds) || 0,
    pauseCount: Number(item.pauseCount) || 0,
    status: item.status as SessionStatus,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function createSession(
  userId: string,
  taskId: string,
  plannedMinutesInput?: number,
): Promise<{ success: true; session: FocusSession } | { success: false; error: string; code: 404 | 400 }> {
  // 1. Verify task ownership
  const task = await getTask(userId, taskId);
  if (!task) {
    return { success: false, error: `Task not found with id: ${taskId}`, code: 404 };
  }

  // 2. Check for active/paused session for this task
  const existingTaskSessions = await listTaskSessions(userId, taskId);
  const activeOrPaused = existingTaskSessions.find(
    (s) => s.status === "ACTIVE" || s.status === "PAUSED",
  );

  if (activeOrPaused) {
    // Return existing active session instead of creating a duplicate
    return { success: true, session: activeOrPaused };
  }

  const sessionId = randomUUID();
  const now = new Date().toISOString();
  const plannedMinutes =
    plannedMinutesInput && plannedMinutesInput > 0
      ? plannedMinutesInput
      : task.aiEstimatedMinutes || task.userAdjustedEstimate || 25;

  const session: FocusSession = {
    sessionId,
    taskId,
    userId,
    plannedMinutes,
    actualMinutes: 0,
    startedAt: now,
    totalPausedSeconds: 0,
    pauseCount: 0,
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  };

  const item = {
    PK: `USER#${userId}`,
    SK: `SESSION#${sessionId}`,
    type: "SESSION",
    ...session,
  };

  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }),
  );

  // Update task status to InProgress
  if (task.status === "Raw" || task.status === "Queued") {
    await updateTask(userId, taskId, { status: "InProgress" });
  }

  return { success: true, session };
}

export async function getSession(userId: string, sessionId: string): Promise<FocusSession | null> {
  const response = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `SESSION#${sessionId}`,
      },
    }),
  );

  if (!response.Item || response.Item.type !== "SESSION") {
    return null;
  }

  return formatSessionFromItem(response.Item);
}

export async function listUserSessions(
  userId: string,
  statusFilter?: SessionStatus,
): Promise<FocusSession[]> {
  const response = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": `USER#${userId}`,
        ":skPrefix": "SESSION#",
      },
    }),
  );

  if (!response.Items) {
    return [];
  }

  let sessions = response.Items.map(formatSessionFromItem);

  if (statusFilter) {
    sessions = sessions.filter((s) => s.status === statusFilter);
  }

  // Sort newest first
  return sessions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function listTaskSessions(userId: string, taskId: string): Promise<FocusSession[]> {
  const allUserSessions = await listUserSessions(userId);
  return allUserSessions.filter((s) => s.taskId === taskId);
}

export async function updateSessionState(
  userId: string,
  sessionId: string,
  action: SessionAction,
): Promise<{ success: true; session: FocusSession } | { success: false; error: string; code: 400 | 404 }> {
  const session = await getSession(userId, sessionId);
  if (!session) {
    return { success: false, error: `Session not found with id: ${sessionId}`, code: 404 };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const startedAtMs = new Date(session.startedAt).getTime();

  let nextStatus: SessionStatus = session.status;
  let nextPausedAt: string | null = session.pausedAt || null;
  let nextTotalPausedSeconds = session.totalPausedSeconds;
  let nextEndedAt: string | null = session.endedAt || null;
  let nextActualMinutes = session.actualMinutes;
  let nextPauseCount = session.pauseCount;

  if (action === "pause") {
    if (session.status !== "ACTIVE") {
      return {
        success: false,
        error: `Cannot pause a session with status '${session.status}'. Must be ACTIVE.`,
        code: 400,
      };
    }
    nextStatus = "PAUSED";
    nextPausedAt = nowIso;
    nextPauseCount += 1;
  } else if (action === "resume") {
    if (session.status !== "PAUSED") {
      return {
        success: false,
        error: `Cannot resume a session with status '${session.status}'. Must be PAUSED.`,
        code: 400,
      };
    }
    nextStatus = "ACTIVE";
    if (session.pausedAt) {
      const pausedMs = new Date(session.pausedAt).getTime();
      const additionalPaused = Math.max(0, Math.floor((nowMs - pausedMs) / 1000));
      nextTotalPausedSeconds += additionalPaused;
    }
    nextPausedAt = null;
  } else if (action === "complete" || action === "abandon") {
    if (session.status !== "ACTIVE" && session.status !== "PAUSED") {
      return {
        success: false,
        error: `Cannot ${action} a session with terminal status '${session.status}'.`,
        code: 400,
      };
    }

    nextStatus = action === "complete" ? "COMPLETED" : "ABANDONED";
    nextEndedAt = nowIso;

    let accumulatedPaused = session.totalPausedSeconds;
    if (session.status === "PAUSED" && session.pausedAt) {
      const pausedMs = new Date(session.pausedAt).getTime();
      accumulatedPaused += Math.max(0, Math.floor((nowMs - pausedMs) / 1000));
    }
    nextTotalPausedSeconds = accumulatedPaused;

    const endMs = session.status === "PAUSED" && session.pausedAt
      ? new Date(session.pausedAt).getTime()
      : nowMs;

    const activeMs = Math.max(0, endMs - startedAtMs - accumulatedPaused * 1000);
    nextActualMinutes = Math.max(1, Math.round(activeMs / 60000));
    nextPausedAt = null;
  } else {
    return { success: false, error: `Invalid action: ${action}`, code: 400 };
  }

  const response = await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `SESSION#${sessionId}`,
      },
      UpdateExpression:
        "SET #status = :status, pausedAt = :pausedAt, totalPausedSeconds = :totalPausedSeconds, endedAt = :endedAt, actualMinutes = :actualMinutes, pauseCount = :pauseCount, updatedAt = :updatedAt",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":status": nextStatus,
        ":pausedAt": nextPausedAt,
        ":totalPausedSeconds": nextTotalPausedSeconds,
        ":endedAt": nextEndedAt,
        ":actualMinutes": nextActualMinutes,
        ":pauseCount": nextPauseCount,
        ":updatedAt": nowIso,
      },
      ReturnValues: "ALL_NEW",
    }),
  );

  if (!response.Attributes) {
    return { success: false, error: "Failed to update session attributes", code: 400 };
  }

  const updatedSession = formatSessionFromItem(response.Attributes);

  return { success: true, session: updatedSession };
}
