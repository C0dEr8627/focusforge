import {
  BedrockRuntimeClient,
  ConverseCommand,
} from "@aws-sdk/client-bedrock-runtime";
import type { BedrockTaskAnalysis } from "../types/task";

const region = process.env.BEDROCK_REGION || process.env.AWS_REGION || "ap-south-1";
export const BEDROCK_MODEL_ID = process.env.BEDROCK_MODEL_ID || "apac.amazon.nova-lite-v1:0";

export const bedrockClient = new BedrockRuntimeClient({ region });

const SYSTEM_PROMPT = `You are the FocusForge Task Analyzer AI.
Analyze the user's task description and optional deadline to generate structured focus planning metadata.

You must return ONLY a JSON object matching this schema:
{
  "taskType": "string (e.g. Deep Work, Administrative, Creative, Technical, Communication, Research, Review, Planning)",
  "difficulty": "low" | "medium" | "high",
  "estimatedMinutes": integer (estimated focus duration in minutes, between 5 and 480),
  "priority": "low" | "medium" | "high",
  "reasoning": "string (concise 1-2 sentence explanation of why this difficulty, duration, and priority were selected)"
}

Rules:
1. Output MUST be strictly valid JSON without any markdown formatting, backticks, or extra text.
2. difficulty must be one of: "low", "medium", "high".
3. priority must be one of: "low", "medium", "high".
4. estimatedMinutes must be a realistic positive integer between 5 and 480.`;

export function sanitizeAndParseJson(rawText: string): unknown {
  let cleaned = rawText.trim();
  // Strip markdown code fences if present
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/, "").replace(/\s*```$/, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }
  return JSON.parse(cleaned.trim());
}

export function validateAnalysisResult(parsed: any): BedrockTaskAnalysis {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Model response is not a valid JSON object");
  }

  // Validate taskType
  const rawType = typeof parsed.taskType === "string" ? parsed.taskType.trim() : "General";
  const taskType = rawType.length > 0 ? rawType.slice(0, 50) : "General";

  // Validate difficulty
  const rawDiff = typeof parsed.difficulty === "string" ? parsed.difficulty.trim().toLowerCase() : "medium";
  const difficulty: "low" | "medium" | "high" =
    rawDiff === "low" || rawDiff === "medium" || rawDiff === "high" ? rawDiff : "medium";

  // Validate priority
  const rawPrio = typeof parsed.priority === "string" ? parsed.priority.trim().toLowerCase() : "medium";
  const priority: "low" | "medium" | "high" =
    rawPrio === "low" || rawPrio === "medium" || rawPrio === "high" ? rawPrio : "medium";

  // Validate estimatedMinutes
  let estMinutes = Number.parseInt(String(parsed.estimatedMinutes), 10);
  if (Number.isNaN(estMinutes) || estMinutes < 5) {
    estMinutes = 30;
  } else if (estMinutes > 480) {
    estMinutes = 480;
  }

  // Validate reasoning
  const rawReasoning = typeof parsed.reasoning === "string" ? parsed.reasoning.trim() : "";
  const reasoning = rawReasoning.length > 0 ? rawReasoning.slice(0, 300) : "Task analyzed by FocusForge AI.";

  return {
    taskType,
    difficulty,
    estimatedMinutes: estMinutes,
    priority,
    reasoning,
  };
}

export async function analyzeTaskWithBedrock(
  title: string,
  deadline?: string,
): Promise<{ success: true; data: BedrockTaskAnalysis } | { success: false; error: string }> {
  try {
    const userPrompt = `Task: ${title.trim()}${deadline ? `\nDeadline: ${deadline.trim()}` : ""}`;

    const command = new ConverseCommand({
      modelId: BEDROCK_MODEL_ID,
      system: [{ text: SYSTEM_PROMPT }],
      messages: [
        {
          role: "user",
          content: [{ text: userPrompt }],
        },
      ],
      inferenceConfig: {
        maxTokens: 300,
        temperature: 0.2,
        topP: 0.9,
      },
    });

    const response = await bedrockClient.send(command);
    const outputText = response.output?.message?.content?.[0]?.text;

    if (!outputText) {
      return { success: false, error: "Bedrock returned empty response" };
    }

    const parsed = sanitizeAndParseJson(outputText);
    const validated = validateAnalysisResult(parsed);

    return { success: true, data: validated };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: message };
  }
}
