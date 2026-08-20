/**
 * FocusForge — Report repository.
 *
 * DynamoDB access for REPORT items.
 * PK = USER#<userId>
 * SK = REPORT#DAILY#<YYYY-MM-DD>
 */

import { randomUUID } from "crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "../lib/dynamodb";
import type {
  AIReportOutput,
  AIReportStatus,
  ReportMetrics,
  SlagReport,
} from "../types/report";
import { SLAG_REPORT_PROMPT_VERSION } from "../lib/slagReport";

// Regeneration throttle: max 3 reports per date per hour
const MAX_GENERATIONS_PER_HOUR = 3;

function formatReportFromItem(item: Record<string, any>): SlagReport {
  return {
    reportId: item.reportId,
    userId: item.userId,
    reportType: "DAILY",
    reportPeriod: item.reportPeriod,
    timezone: item.timezone,
    promptVersion: item.promptVersion,
    generatedAt: item.generatedAt,
    generationCount: Number(item.generationCount) || 1,
    lastGeneratedAt: item.lastGeneratedAt || item.generatedAt,
    metrics: item.metrics as ReportMetrics,
    aiOutput: (item.aiOutput as AIReportOutput) || null,
    aiStatus: item.aiStatus as AIReportStatus,
  };
}

export async function getReport(
  userId: string,
  date: string,
): Promise<SlagReport | null> {
  const response = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: `USER#${userId}`,
        SK: `REPORT#DAILY#${date}`,
      },
    }),
  );

  if (!response.Item || response.Item.type !== "REPORT") {
    return null;
  }

  return formatReportFromItem(response.Item);
}

/**
 * Check whether a regeneration is allowed under the throttle policy.
 * Returns { allowed: true } or { allowed: false, retryAfterSeconds: number }.
 */
export function checkRegenerationThrottle(
  existing: SlagReport | null,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  if (!existing) return { allowed: true };

  const now = Date.now();
  const lastGenMs = new Date(existing.lastGeneratedAt).getTime();
  const windowMs = 60 * 60 * 1000; // 1 hour
  const windowElapsed = now - lastGenMs;

  // Reset count if last generation was more than 1 hour ago
  if (windowElapsed >= windowMs) {
    return { allowed: true };
  }

  if (existing.generationCount >= MAX_GENERATIONS_PER_HOUR) {
    const retryAfterSeconds = Math.ceil((windowMs - windowElapsed) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true };
}

export async function saveReport(
  userId: string,
  date: string,
  timezone: string,
  metrics: ReportMetrics,
  aiOutput: AIReportOutput | null,
  aiStatus: AIReportStatus,
  existing: SlagReport | null,
): Promise<SlagReport> {
  const now = new Date().toISOString();
  const nowMs = Date.now();

  // Compute new generationCount
  let generationCount = 1;
  if (existing) {
    const lastGenMs = new Date(existing.lastGeneratedAt).getTime();
    const windowElapsed = nowMs - lastGenMs;
    if (windowElapsed < 60 * 60 * 1000) {
      generationCount = existing.generationCount + 1;
    }
    // else: reset to 1 (new hour window)
  }

  const report: SlagReport = {
    reportId: existing?.reportId ?? randomUUID(),
    userId,
    reportType: "DAILY",
    reportPeriod: date,
    timezone,
    promptVersion: SLAG_REPORT_PROMPT_VERSION,
    generatedAt: now,
    generationCount,
    lastGeneratedAt: now,
    metrics,
    aiOutput,
    aiStatus,
  };

  const item = {
    PK: `USER#${userId}`,
    SK: `REPORT#DAILY#${date}`,
    type: "REPORT",
    ...report,
  };

  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: item,
    }),
  );

  return report;
}
