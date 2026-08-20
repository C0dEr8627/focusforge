import { randomUUID } from "crypto";
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "../lib/dynamodb";
import type { CreateTaskInput, Task, UpdateTaskInput } from "../types/task";

export function formatTaskFromItem(item: Record<string, any>): Task {
  return {
    taskId: item.taskId,
    userId: item.userId,
    title: item.title,
    deadline: item.deadline,
    status: item.status,
    aiAnalysisStatus: item.aiAnalysisStatus,
    aiType: item.aiType,
    aiDifficulty: item.aiDifficulty,
    aiPriority: item.aiPriority,
    aiEstimatedMinutes: item.aiEstimatedMinutes,
    aiReasoning: item.aiReasoning,
    userAdjustedEstimate: item.userAdjustedEstimate,
    completedAt: item.completedAt || undefined,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function createTask(userId: string, input: CreateTaskInput): Promise<Task> {
  const taskId = randomUUID();
  const now = new Date().toISOString();

  const task: Task = {
    taskId,
    userId,
    title: input.title.trim(),
    deadline: input.deadline,
    status: input.status ?? "Raw",
    aiAnalysisStatus: input.aiAnalysisStatus,
    aiType: input.aiType,
    aiDifficulty: input.aiDifficulty,
    aiPriority: input.aiPriority,
    aiEstimatedMinutes: input.aiEstimatedMinutes,
    aiReasoning: input.aiReasoning,
    userAdjustedEstimate: input.userAdjustedEstimate,
    createdAt: now,
    updatedAt: now,
  };

  const item = {
    PK: `USER#${userId}`,
    SK: `TASK#${taskId}`,
    type: "TASK",
    ...task,
  };

  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }),
  );

  return task;
}

export async function listTasks(userId: string): Promise<Task[]> {
  const response = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": `USER#${userId}`,
        ":skPrefix": "TASK#",
      },
    }),
  );

  if (!response.Items) {
    return [];
  }

  return response.Items.map(formatTaskFromItem);
}

export async function getTask(userId: string, taskId: string): Promise<Task | null> {
  const response = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `TASK#${taskId}`,
      },
    }),
  );

  if (!response.Item) {
    return null;
  }

  return formatTaskFromItem(response.Item);
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
): Promise<Task | null> {
  // Verify existence first
  const existing = await getTask(userId, taskId);
  if (!existing) {
    return null;
  }

  const updateExpressions: string[] = ["updatedAt = :updatedAt"];
  const expressionAttributeValues: Record<string, any> = {
    ":updatedAt": new Date().toISOString(),
  };
  const expressionAttributeNames: Record<string, string> = {};

  if (input.title !== undefined) {
    updateExpressions.push("#title = :title");
    expressionAttributeNames["#title"] = "title";
    expressionAttributeValues[":title"] = input.title.trim();
  }

  if (input.deadline !== undefined) {
    updateExpressions.push("deadline = :deadline");
    expressionAttributeValues[":deadline"] = input.deadline;
  }

  if (input.status !== undefined) {
    updateExpressions.push("#status = :status");
    expressionAttributeNames["#status"] = "status";
    expressionAttributeValues[":status"] = input.status;

    // Set completedAt when transitioning to Completed; clear it on any other status
    if (input.status === "Completed") {
      updateExpressions.push("completedAt = :completedAt");
      expressionAttributeValues[":completedAt"] = new Date().toISOString();
    } else if (existing.completedAt) {
      // Task moved away from Completed — clear completedAt
      updateExpressions.push("completedAt = :completedAtNull");
      expressionAttributeValues[":completedAtNull"] = null;
    }
  }

  if (input.userAdjustedEstimate !== undefined) {
    updateExpressions.push("userAdjustedEstimate = :userAdjustedEstimate");
    expressionAttributeValues[":userAdjustedEstimate"] = input.userAdjustedEstimate;
  }

  if (input.aiAnalysisStatus !== undefined) {
    updateExpressions.push("aiAnalysisStatus = :aiAnalysisStatus");
    expressionAttributeValues[":aiAnalysisStatus"] = input.aiAnalysisStatus;
  }

  if (input.aiType !== undefined) {
    updateExpressions.push("aiType = :aiType");
    expressionAttributeValues[":aiType"] = input.aiType;
  }

  if (input.aiDifficulty !== undefined) {
    updateExpressions.push("aiDifficulty = :aiDifficulty");
    expressionAttributeValues[":aiDifficulty"] = input.aiDifficulty;
  }

  if (input.aiPriority !== undefined) {
    updateExpressions.push("aiPriority = :aiPriority");
    expressionAttributeValues[":aiPriority"] = input.aiPriority;
  }

  if (input.aiEstimatedMinutes !== undefined) {
    updateExpressions.push("aiEstimatedMinutes = :aiEstimatedMinutes");
    expressionAttributeValues[":aiEstimatedMinutes"] = input.aiEstimatedMinutes;
  }

  if (input.aiReasoning !== undefined) {
    updateExpressions.push("aiReasoning = :aiReasoning");
    expressionAttributeValues[":aiReasoning"] = input.aiReasoning;
  }

  const response = await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `TASK#${taskId}`,
      },
      UpdateExpression: `SET ${updateExpressions.join(", ")}`,
      ExpressionAttributeValues: expressionAttributeValues,
      ...(Object.keys(expressionAttributeNames).length > 0
        ? { ExpressionAttributeNames: expressionAttributeNames }
        : {}),
      ReturnValues: "ALL_NEW",
    }),
  );

  if (!response.Attributes) {
    return null;
  }

  return formatTaskFromItem(response.Attributes);
}

export async function deleteTask(userId: string, taskId: string): Promise<boolean> {
  const existing = await getTask(userId, taskId);
  if (!existing) {
    return false;
  }

  await docClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `TASK#${taskId}`,
      },
    }),
  );

  return true;
}
