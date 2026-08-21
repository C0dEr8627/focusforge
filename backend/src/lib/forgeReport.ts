/**
 * FocusForge — Today's Forge AI integration.
 *
 * Responsibilities:
 * - Build the Bedrock prompt with only the information needed to sequence tasks.
 * - Invoke Bedrock via the existing client abstraction.
 * - Strictly validate Bedrock's output (task IDs, positions, reasons).
 * - Fall back deterministically if Bedrock fails or returns invalid output.
 *
 * Bedrock ONLY determines order and reasoning.
 * Application code determines eligibility and validates output.
 */

import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { bedrockClient, BEDROCK_MODEL_ID, sanitizeAndParseJson } from "./bedrock";
import { buildFallbackOrdering } from "./forgeEligibility";
import type { Task } from "../types/task";
import type { BedrockForgeOutput, ForgeTaskEntry } from "../types/forge";

// ---------------------------------------------------------------------------
// Prompt versioning — bump when the prompt is meaningfully changed
// ---------------------------------------------------------------------------

export const FORGE_PROMPT_VERSION = "v1";

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

const FORGE_SYSTEM_PROMPT = `You are FocusForge's task execution planner.
Given a list of eligible tasks for today, determine the most effective execution sequence.

When deciding order, consider:
- Deadline proximity (tasks due sooner should generally come first)
- AI-assessed priority (high before medium before low)
- Estimated effort and difficulty (avoid scheduling the hardest work back-to-back)
- Avoiding unnecessary context switching between unrelated task types
- Shorter tasks can be good early wins to build momentum

Rules:
1. Return ONLY a valid JSON object. No markdown, no code fences, no preamble, no trailing text.
2. Include EVERY task from the input exactly once.
3. Do NOT create new tasks, remove tasks, or modify task IDs.
4. Do NOT modify task titles, deadlines, priorities, or any other task attributes.
5. Positions must start at 1 and be sequential with no gaps or duplicates.
6. Each reason must be a concise 1–2 sentence explanation (max 200 characters).

Required output schema:
{
  "sequence": [
    {
      "taskId": "string (exact taskId from input)",
      "position": integer (1-indexed, sequential),
      "reason": "string (concise rationale)"
    }
  ]
}`;

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------

/**
 * Builds a concise payload for the Bedrock prompt.
 * Only includes the fields that are genuinely useful for sequencing.
 * Full task metadata (userId, AI reasoning, etc.) is intentionally excluded.
 */
export function buildForgePrompt(tasks: Task[]): string {
  const taskSummaries = tasks.map((t) => ({
    taskId: t.taskId,
    title: t.title,
    deadline: t.deadline ?? null,
    priority: t.aiPriority ?? null,
    difficulty: t.aiDifficulty ?? null,
    estimatedMinutes: t.userAdjustedEstimate ?? t.aiEstimatedMinutes ?? null,
    taskType: t.aiType ?? null,
    status: t.status,
  }));

  return JSON.stringify({ tasksToSequence: taskSummaries });
}

// ---------------------------------------------------------------------------
// Bedrock output validation
// ---------------------------------------------------------------------------

const MAX_REASON_CHARS = 200;

/**
 * Validates the parsed Bedrock output against the eligible task set.
 *
 * Checks:
 * - Response is an object with a `sequence` array.
 * - Every entry has a valid taskId that belongs to the eligible set.
 * - No duplicate taskIds.
 * - No duplicate positions.
 * - Positions are sequential starting at 1.
 * - Every eligible task is represented exactly once.
 * - Each reason is a non-empty string (clamped to MAX_REASON_CHARS).
 *
 * Throws a descriptive Error if validation fails so the caller can fall back.
 */
export function validateForgeOutput(
  parsed: unknown,
  eligibleTasks: Task[],
): ForgeTaskEntry[] {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Forge output is not a JSON object");
  }

  const raw = parsed as Record<string, unknown>;
  if (!Array.isArray(raw.sequence)) {
    throw new Error("Forge output missing 'sequence' array");
  }

  const eligibleIds = new Set(eligibleTasks.map((t) => t.taskId));
  const seenIds = new Set<string>();
  const seenPositions = new Set<number>();

  const entries: ForgeTaskEntry[] = [];

  for (const item of raw.sequence) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Sequence entry is not an object");
    }
    const entry = item as Record<string, unknown>;

    // Validate taskId
    if (typeof entry.taskId !== "string" || entry.taskId.trim().length === 0) {
      throw new Error("Sequence entry missing valid taskId");
    }
    const taskId = entry.taskId.trim();

    if (!eligibleIds.has(taskId)) {
      throw new Error(`Unknown taskId in Bedrock response: ${taskId}`);
    }
    if (seenIds.has(taskId)) {
      throw new Error(`Duplicate taskId in Bedrock response: ${taskId}`);
    }
    seenIds.add(taskId);

    // Validate position
    const position = Number(entry.position);
    if (!Number.isInteger(position) || position < 1) {
      throw new Error(`Invalid position value: ${String(entry.position)}`);
    }
    if (seenPositions.has(position)) {
      throw new Error(`Duplicate position in Bedrock response: ${position}`);
    }
    seenPositions.add(position);

    // Validate reason
    if (typeof entry.reason !== "string" || entry.reason.trim().length === 0) {
      throw new Error(`Missing or empty reason for taskId: ${taskId}`);
    }
    const reason = entry.reason.trim().slice(0, MAX_REASON_CHARS);

    entries.push({ taskId, position, reason });
  }

  // Check completeness: every eligible task must appear
  for (const id of eligibleIds) {
    if (!seenIds.has(id)) {
      throw new Error(`Eligible task missing from Bedrock response: ${id}`);
    }
  }

  // Check sequential positions starting at 1
  const sortedPositions = [...seenPositions].sort((a, b) => a - b);
  for (let i = 0; i < sortedPositions.length; i++) {
    if (sortedPositions[i] !== i + 1) {
      throw new Error(
        `Positions are not sequential starting at 1: got ${sortedPositions.join(", ")}`,
      );
    }
  }

  // Return entries sorted by position for deterministic output
  return entries.sort((a, b) => a.position - b.position);
}

// ---------------------------------------------------------------------------
// Invoke Bedrock
// ---------------------------------------------------------------------------

export async function generateForgeWithBedrock(
  eligibleTasks: Task[],
): Promise<
  | { success: true; entries: ForgeTaskEntry[] }
  | { success: false; error: string; fallbackEntries: ForgeTaskEntry[] }
> {
  const fallback = buildFallbackOrdering(eligibleTasks).map((t, idx) => ({
    taskId: t.taskId,
    position: idx + 1,
    reason: "Sequenced by deadline, priority, and estimated effort.",
  }));

  try {
    const userPrompt = buildForgePrompt(eligibleTasks);

    const command = new ConverseCommand({
      modelId: BEDROCK_MODEL_ID,
      system: [{ text: FORGE_SYSTEM_PROMPT }],
      messages: [
        {
          role: "user",
          content: [{ text: userPrompt }],
        },
      ],
      inferenceConfig: {
        // Enough for ~20 tasks with reasons
        maxTokens: 1200,
        temperature: 0.2,
        topP: 0.9,
      },
    });

    const response = await bedrockClient.send(command);
    const outputText = response.output?.message?.content?.[0]?.text;

    if (!outputText) {
      return {
        success: false,
        error: "Bedrock returned empty response for forge",
        fallbackEntries: fallback,
      };
    }

    let parsed: unknown;
    try {
      parsed = sanitizeAndParseJson(outputText);
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
      return {
        success: false,
        error: `Failed to parse Bedrock forge response as JSON: ${msg}`,
        fallbackEntries: fallback,
      };
    }

    const validated = validateForgeOutput(parsed, eligibleTasks);
    return { success: true, entries: validated };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Forge Bedrock error:", message);
    return { success: false, error: message, fallbackEntries: fallback };
  }
}
