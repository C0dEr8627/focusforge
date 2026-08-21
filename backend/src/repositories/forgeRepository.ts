/**
 * FocusForge — Forge repository.
 *
 * DynamoDB access for FORGE items.
 * Reuses the existing single table using the same pattern as reportRepository:
 *
 *   PK = USER#<userId>
 *   SK = FORGE#DAILY#<YYYY-MM-DD>
 *
 * One Forge per user per date is cached. A new generation overwrites the previous.
 */

import { randomUUID } from "crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "../lib/dynamodb";
import type { DailyForge, ForgeAIStatus, ForgeTaskEntry } from "../types/forge";

// ---------------------------------------------------------------------------
// Deserializer
// ---------------------------------------------------------------------------

function formatForgeFromItem(item: Record<string, any>): DailyForge {
  return {
    forgeId: item.forgeId,
    userId: item.userId,
    date: item.date,
    timezone: item.timezone,
    generatedAt: item.generatedAt,
    tasks: (item.tasks ?? []) as ForgeTaskEntry[],
    eligibleTaskCount: Number(item.eligibleTaskCount) || 0,
    aiStatus: item.aiStatus as ForgeAIStatus,
    promptVersion: item.promptVersion,
  };
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function getForge(
  userId: string,
  date: string,
): Promise<DailyForge | null> {
  const response = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `FORGE#DAILY#${date}`,
      },
    }),
  );

  if (!response.Item || response.Item.type !== "FORGE") {
    return null;
  }

  return formatForgeFromItem(response.Item);
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

export async function saveForge(
  userId: string,
  date: string,
  timezone: string,
  tasks: ForgeTaskEntry[],
  eligibleTaskCount: number,
  aiStatus: ForgeAIStatus,
  promptVersion: string,
  existing: DailyForge | null,
): Promise<DailyForge> {
  const now = new Date().toISOString();

  const forge: DailyForge = {
    forgeId: existing?.forgeId ?? randomUUID(),
    userId,
    date,
    timezone,
    generatedAt: now,
    tasks,
    eligibleTaskCount,
    aiStatus,
    promptVersion,
  };

  const item = {
    PK: `USER#${userId}`,
    SK: `FORGE#DAILY#${date}`,
    type: "FORGE",
    ...forge,
  };

  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }),
  );

  return forge;
}
