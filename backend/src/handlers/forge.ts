/**
 * FocusForge — Today's Forge Lambda handler.
 *
 * Endpoint: POST /forge/daily
 *
 * Flow:
 *   1. Authenticate via Cognito (existing auth lib).
 *   2. Validate request body (date, timezone).
 *   3. Check DynamoDB cache — return cached Forge if it exists.
 *   4. Load all tasks for the authenticated user from DynamoDB.
 *   5. Application code selects eligible tasks deterministically.
 *   6. If no eligible tasks → return an empty Forge (no Bedrock call).
 *   7. Invoke Bedrock to sequence eligible tasks.
 *   8. Validate Bedrock output strictly.
 *   9. If validation fails → fall back to deterministic ordering (aiStatus = FALLBACK).
 *  10. Persist Forge to DynamoDB.
 *  11. Return Forge to client.
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { getUserIdFromEvent } from "../lib/auth";
import { createResponse } from "../lib/response";
import { selectEligibleTasks } from "../lib/forgeEligibility";
import { generateForgeWithBedrock, FORGE_PROMPT_VERSION } from "../lib/forgeReport";
import { getForge, saveForge } from "../repositories/forgeRepository";
import { listTasks } from "../repositories/taskRepository";
import type { ForgeTaskEntry, GenerateForgeInput } from "../types/forge";

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate that a string is a recognizable IANA timezone by attempting to
 * use it in an Intl.DateTimeFormat. This is the same approach used by the
 * analytics library.
 */
function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function validateInput(
  body: unknown,
): { valid: true; data: GenerateForgeInput } | { valid: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, message: "Request body must be a JSON object" };
  }

  const raw = body as Record<string, unknown>;

  if (!raw.date || typeof raw.date !== "string" || !DATE_REGEX.test(raw.date)) {
    return {
      valid: false,
      message: "Field 'date' is required and must be in YYYY-MM-DD format",
    };
  }

  if (!raw.timezone || typeof raw.timezone !== "string" || raw.timezone.trim().length === 0) {
    return {
      valid: false,
      message: "Field 'timezone' is required (IANA timezone string, e.g. 'Asia/Kolkata')",
    };
  }

  if (!isValidTimezone(raw.timezone.trim())) {
    return {
      valid: false,
      message: `Field 'timezone' is not a recognized IANA timezone: ${raw.timezone.trim()}`,
    };
  }

  return {
    valid: true,
    data: { date: raw.date, timezone: raw.timezone.trim() },
  };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handler(
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> {
  // CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return createResponse(200, { status: "ok" });
  }

  // 1. Authenticate
  const userId = getUserIdFromEvent(event);
  if (!userId) {
    return createResponse(401, {
      message: "Unauthorized: Missing valid Cognito authentication identity.",
    });
  }

  const method = event.httpMethod.toUpperCase();
  const path = event.path;

  try {
    // POST /forge/daily
    if (method === "POST" && path === "/forge/daily") {
      // 2. Parse + validate body
      let body: unknown;
      try {
        body = event.body ? JSON.parse(event.body) : null;
      } catch {
        return createResponse(400, { message: "Invalid JSON in request body" });
      }

      const validation = validateInput(body);
      if (!validation.valid) {
        return createResponse(400, { message: validation.message });
      }
      const { date, timezone } = validation.data;

      // 3. Cache check
      const existing = await getForge(userId, date);
      if (existing) {
        console.log(`[Forge] Cache HIT for user=${userId} date=${date}`);
        return createResponse(200, { forge: existing });
      }
      console.log(`[Forge] Cache MISS for user=${userId} date=${date}`);

      // 4. Load user's tasks
      const allTasks = await listTasks(userId);

      // 5. Determine eligible tasks (application code only)
      const eligibleTasks = selectEligibleTasks(allTasks, date, timezone);
      console.log(
        `[Forge] user=${userId} date=${date} eligible=${eligibleTasks.length}/${allTasks.length}`,
      );

      // 6. No eligible tasks → return empty Forge without calling Bedrock
      if (eligibleTasks.length === 0) {
        const emptyForge = await saveForge(
          userId,
          date,
          timezone,
          [],
          0,
          "SKIPPED",
          FORGE_PROMPT_VERSION,
          null,
        );
        console.log(`[Forge] No eligible tasks for user=${userId} date=${date} — returning empty Forge`);
        return createResponse(200, { forge: emptyForge });
      }

      // 7 + 8 + 9. Invoke Bedrock, validate, fall back if needed
      const result = await generateForgeWithBedrock(eligibleTasks);

      let aiStatus: "COMPLETED" | "FAILED" | "FALLBACK";
      let taskEntries: ForgeTaskEntry[];

      if (result.success) {
        aiStatus = "COMPLETED";
        taskEntries = result.entries;
        console.log(
          `[Forge] Bedrock sequencing SUCCEEDED for user=${userId} date=${date} promptVersion=${FORGE_PROMPT_VERSION}`,
        );
      } else {
        // Bedrock failed or returned invalid output → use fallback
        aiStatus = "FALLBACK";
        taskEntries = result.fallbackEntries;
        console.warn(
          `[Forge] Bedrock sequencing FAILED for user=${userId} date=${date} — using fallback. Error: ${result.error}`,
        );
      }

      // 10. Persist
      const forge = await saveForge(
        userId,
        date,
        timezone,
        taskEntries,
        eligibleTasks.length,
        aiStatus,
        FORGE_PROMPT_VERSION,
        null,
      );

      // 11. Return
      return createResponse(200, { forge });
    }

    return createResponse(404, {
      message: `Resource not found: ${method} ${path}`,
    });
  } catch (error) {
    console.error("[Forge] Internal error:", error);
    return createResponse(500, {
      message: "Internal server error occurred while processing request",
    });
  }
}
