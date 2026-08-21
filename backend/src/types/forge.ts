/**
 * FocusForge — Today's Forge types.
 *
 * The Forge represents the AI-determined execution sequence for the user's
 * eligible tasks on a given day. All data structure decisions follow the
 * existing patterns established by the SlagReport types.
 */

export type ForgeAIStatus = "COMPLETED" | "FAILED" | "FALLBACK" | "SKIPPED";

/**
 * A single task's position in today's Forge, as determined by Bedrock.
 * Application code validates that every field is within acceptable bounds.
 */
export interface ForgeTaskEntry {
  taskId: string;
  position: number; // 1-indexed, sequential
  reason: string;   // Bedrock's stated rationale
}

/**
 * The full Today's Forge record stored in and retrieved from DynamoDB.
 * PK = USER#<userId>
 * SK = FORGE#DAILY#<YYYY-MM-DD>
 */
export interface DailyForge {
  forgeId: string;        // UUID stable across regenerations
  userId: string;
  date: string;           // YYYY-MM-DD in the user's timezone
  timezone: string;       // IANA timezone e.g. "Asia/Kolkata"
  generatedAt: string;    // ISO timestamp of this generation
  tasks: ForgeTaskEntry[];
  eligibleTaskCount: number;  // number of tasks passed to Bedrock
  aiStatus: ForgeAIStatus;
  promptVersion: string;
}

/**
 * Input accepted by POST /forge/daily
 */
export interface GenerateForgeInput {
  date: string;     // YYYY-MM-DD
  timezone: string; // IANA timezone
}

/**
 * The JSON structure Bedrock must return.
 */
export interface BedrockForgeOutput {
  sequence: Array<{
    taskId: string;
    position: number;
    reason: string;
  }>;
}
