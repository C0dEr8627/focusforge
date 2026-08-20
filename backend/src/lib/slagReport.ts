/**
 * FocusForge — Slag Report AI integration.
 *
 * Handles Bedrock prompt construction, invocation, and output validation
 * for the Slag Report. The deterministic metrics are calculated separately
 * in analytics.ts — Bedrock only interprets.
 */

import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { bedrockClient, BEDROCK_MODEL_ID, sanitizeAndParseJson } from "./bedrock";
import type { AIReportOutput } from "../types/report";
import type { ReportMetrics } from "../types/report";

// ---------------------------------------------------------------------------
// Prompt — versioned constant
// ---------------------------------------------------------------------------

export const SLAG_REPORT_PROMPT_VERSION = "v1";

export const SLAG_REPORT_SYSTEM_PROMPT_V1 = `You are the FocusForge Slag Report AI.
Your role is to interpret pre-calculated productivity metrics and produce structured observations.

Core rules:
1. Base ALL observations strictly on the provided metrics. Do not invent data.
2. If evidenceNotes indicate small sample sizes, qualify observations with phrases such as "Early observation:" or "Based on limited data:".
3. Only state patterns when there is repeated evidence across multiple sessions or tasks.
4. Do NOT produce a single productivity score or rating.
5. Do NOT make psychological, medical, or personality claims.
6. Do NOT invent metrics not present in the input JSON.
7. Distinguish clearly: FACTS are in observations, PATTERNS are in patterns, RECOMMENDATIONS are actionable next steps.
8. Keep language factual, direct, and concise.
9. Return ONLY a valid JSON object. No markdown, no preamble, no trailing text.

Required output schema:
{
  "summary": "string (2-3 sentences maximum, factual overview of the day)",
  "observations": ["string (each max 200 chars)"],
  "patterns": ["string (each max 200 chars, omit array if no strong pattern evidence)"],
  "recommendations": ["string (each max 200 chars, 1-3 actionable items)"]
}`;

// ---------------------------------------------------------------------------
// Prepare the Bedrock input payload
// ---------------------------------------------------------------------------

export function buildSlagReportPrompt(
  metrics: ReportMetrics,
  evidenceNotes: string[],
): string {
  const { forgeOutput, executionEfficiency, focusBehavior, deadlineBehavior, personalBaseline } =
    metrics;

  // Build a concise but complete metrics snapshot for the model
  const payload = {
    reportPeriod: metrics.reportPeriod,
    promptVersion: SLAG_REPORT_PROMPT_VERSION,
    currentMetrics: {
      forgeOutput: {
        tasksCompleted: forgeOutput.tasksCompleted,
        tasksPlanned: forgeOutput.tasksPlanned,
        completionRate: forgeOutput.completionRate,
        totalFocusMinutes: forgeOutput.totalFocusMinutes,
        completedSessions: forgeOutput.completedSessions,
        abandonedSessions: forgeOutput.abandonedSessions,
        avgSessionDurationMinutes: forgeOutput.avgSessionDurationMinutes,
        overdueTasks: forgeOutput.overdueTasks,
        tasksCarriedOver: forgeOutput.tasksCarriedOver,
      },
      executionEfficiency: {
        eligibleTasks: executionEfficiency.eligibleTaskCount,
        meanEstimationErrorMinutes: executionEfficiency.meanEstimationErrorMinutes,
        medianEstimationErrorMinutes: executionEfficiency.medianEstimationErrorMinutes,
        underestimationRate: executionEfficiency.underestimationRate,
        overestimationRate: executionEfficiency.overestimationRate,
        errorByDifficulty: executionEfficiency.errorByDifficulty,
        errorByPriority: executionEfficiency.errorByPriority,
        errorByTaskType: executionEfficiency.errorByTaskType,
      },
      focusBehavior: {
        avgSessionDurationMinutes: focusBehavior.avgSessionDurationMinutes,
        medianSessionDurationMinutes: focusBehavior.medianSessionDurationMinutes,
        sessionCompletionRate: focusBehavior.sessionCompletionRate,
        sessionAbandonmentRate: focusBehavior.sessionAbandonmentRate,
        focusByHour: Object.entries(focusBehavior.focusByHour)
          .sort(([a], [b]) => Number(a) - Number(b))
          .reduce<Record<string, number>>((acc, [h, m]) => { acc[`${h}:00`] = m; return acc; }, {}),
        focusByTaskType: focusBehavior.focusByTaskType,
        focusByDifficulty: focusBehavior.focusByDifficulty,
      },
      deadlineBehavior:
        deadlineBehavior.tasksWithDeadline > 0
          ? {
              tasksWithDeadline: deadlineBehavior.tasksWithDeadline,
              earlyRate: deadlineBehavior.earlyRate,
              onTimeRate: deadlineBehavior.onTimeRate,
              lastMinuteRate: deadlineBehavior.lastMinuteRate,
              overdueRate: deadlineBehavior.overdueRate,
            }
          : "No completed tasks with deadlines in this period.",
    },
    sevenDayBaseline: personalBaseline.sufficient
      ? {
          avgDailyFocusMinutes: personalBaseline.avgDailyFocusMinutes,
          avgCompletionRate: personalBaseline.avgDailyCompletionRate,
          avgSessionDurationMinutes: personalBaseline.avgSessionDurationMinutes,
          dataPoints: personalBaseline.dataPoints,
        }
      : {
          note: `Baseline insufficient: only ${personalBaseline.dataPoints} of 7 days have data.`,
        },
    evidenceNotes: evidenceNotes.length > 0 ? evidenceNotes : ["Sufficient data for analysis."],
  };

  return JSON.stringify(payload);
}

// ---------------------------------------------------------------------------
// Output validation
// ---------------------------------------------------------------------------

const MAX_SUMMARY_CHARS = 400;
const MAX_ITEM_CHARS = 200;
const MAX_OBSERVATIONS = 4;
const MAX_PATTERNS = 3;
const MAX_RECOMMENDATIONS = 3;

function clamp(str: string, max: number): string {
  return str.length > max ? str.slice(0, max - 1) + "…" : str;
}

export function validateSlagReportOutput(parsed: unknown): AIReportOutput {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Slag report output is not a JSON object");
  }

  const raw = parsed as Record<string, unknown>;

  const summary =
    typeof raw.summary === "string" && raw.summary.trim().length > 0
      ? clamp(raw.summary.trim(), MAX_SUMMARY_CHARS)
      : "Report generated. Review the metrics above for details.";

  const toStringArray = (val: unknown, max: number): string[] => {
    if (!Array.isArray(val)) return [];
    return val
      .filter((item) => typeof item === "string" && item.trim().length > 0)
      .slice(0, max)
      .map((item) => clamp(String(item).trim(), MAX_ITEM_CHARS));
  };

  const observations = toStringArray(raw.observations, MAX_OBSERVATIONS);
  const patterns = toStringArray(raw.patterns, MAX_PATTERNS);
  const recommendations = toStringArray(raw.recommendations, MAX_RECOMMENDATIONS);

  // Require at least a summary to consider output valid
  return { summary, observations, patterns, recommendations };
}

// ---------------------------------------------------------------------------
// Invoke Bedrock
// ---------------------------------------------------------------------------

export async function generateSlagReportWithBedrock(
  metrics: ReportMetrics,
  evidenceNotes: string[],
): Promise<{ success: true; data: AIReportOutput } | { success: false; error: string }> {
  try {
    const userPrompt = buildSlagReportPrompt(metrics, evidenceNotes);

    const command = new ConverseCommand({
      modelId: BEDROCK_MODEL_ID,
      system: [{ text: SLAG_REPORT_SYSTEM_PROMPT_V1 }],
      messages: [
        {
          role: "user",
          content: [{ text: userPrompt }],
        },
      ],
      inferenceConfig: {
        maxTokens: 600,
        temperature: 0.3,
        topP: 0.9,
      },
    });

    const response = await bedrockClient.send(command);
    const outputText = response.output?.message?.content?.[0]?.text;

    if (!outputText) {
      return { success: false, error: "Bedrock returned empty response for slag report" };
    }

    const parsed = sanitizeAndParseJson(outputText);
    const validated = validateSlagReportOutput(parsed);

    return { success: true, data: validated };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Slag Report Bedrock error:", message);
    return { success: false, error: message };
  }
}
