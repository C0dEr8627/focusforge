import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { getUserIdFromEvent } from "../lib/auth";
import { analyzeTaskWithBedrock } from "../lib/bedrock";
import { createResponse } from "../lib/response";
import { aggregateMetrics, buildEvidenceNotes } from "../lib/analytics";
import { generateSlagReportWithBedrock } from "../lib/slagReport";
import {
  createSession,
  getSession,
  listTaskSessions,
  listUserSessions,
  updateSessionState,
} from "../repositories/sessionRepository";
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  updateTask,
} from "../repositories/taskRepository";
import {
  checkRegenerationThrottle,
  getReport,
  saveReport,
} from "../repositories/reportRepository";
import { handler as forgeHandler } from "./forge";
import type { SessionAction, SessionStatus } from "../types/session";
import type { CreateTaskInput, TaskStatus, UpdateTaskInput } from "../types/task";
import type { GenerateReportInput } from "../types/report";

const VALID_STATUSES: TaskStatus[] = [
  "Raw",
  "Queued",
  "InProgress",
  "Completed",
  "Delayed",
  "Incomplete",
];

function validateCreateInput(body: unknown): { valid: boolean; errors: string[]; data?: CreateTaskInput } {
  const errors: string[] = [];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, errors: ["Request body must be a JSON object"] };
  }

  const raw = body as Record<string, any>;

  if (typeof raw.title !== "string" || raw.title.trim().length === 0) {
    errors.push("Field 'title' is required and must be a non-empty string");
  } else if (raw.title.trim().length > 200) {
    errors.push("Field 'title' must not exceed 200 characters");
  }

  if (raw.deadline !== undefined && raw.deadline !== null) {
    if (typeof raw.deadline !== "string" || raw.deadline.trim().length === 0) {
      errors.push("Field 'deadline' must be a valid date string if provided");
    }
  }

  if (raw.status !== undefined && raw.status !== null) {
    if (!VALID_STATUSES.includes(raw.status)) {
      errors.push(`Field 'status' must be one of: ${VALID_STATUSES.join(", ")}`);
    }
  }

  if (raw.userAdjustedEstimate !== undefined && raw.userAdjustedEstimate !== null) {
    if (typeof raw.userAdjustedEstimate !== "number" || raw.userAdjustedEstimate < 0) {
      errors.push("Field 'userAdjustedEstimate' must be a non-negative number");
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      title: raw.title.trim(),
      deadline: raw.deadline ? String(raw.deadline).trim() : undefined,
      status: raw.status as TaskStatus | undefined,
      userAdjustedEstimate: raw.userAdjustedEstimate,
    },
  };
}

function validateUpdateInput(body: unknown): { valid: boolean; errors: string[]; data?: UpdateTaskInput } {
  const errors: string[] = [];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, errors: ["Request body must be a JSON object"] };
  }

  const raw = body as Record<string, any>;
  const data: UpdateTaskInput = {};

  if (raw.title !== undefined) {
    if (typeof raw.title !== "string" || raw.title.trim().length === 0) {
      errors.push("Field 'title' must be a non-empty string if provided");
    } else if (raw.title.trim().length > 200) {
      errors.push("Field 'title' must not exceed 200 characters");
    } else {
      data.title = raw.title.trim();
    }
  }

  if (raw.deadline !== undefined) {
    if (raw.deadline === null || raw.deadline === "") {
      data.deadline = undefined;
    } else if (typeof raw.deadline !== "string") {
      errors.push("Field 'deadline' must be a valid string if provided");
    } else {
      data.deadline = raw.deadline.trim();
    }
  }

  if (raw.status !== undefined) {
    if (!VALID_STATUSES.includes(raw.status)) {
      errors.push(`Field 'status' must be one of: ${VALID_STATUSES.join(", ")}`);
    } else {
      data.status = raw.status;
    }
  }

  if (raw.userAdjustedEstimate !== undefined) {
    if (typeof raw.userAdjustedEstimate !== "number" || raw.userAdjustedEstimate < 0) {
      errors.push("Field 'userAdjustedEstimate' must be a non-negative number");
    } else {
      data.userAdjustedEstimate = raw.userAdjustedEstimate;
    }
  }

  if (Object.keys(data).length === 0 && errors.length === 0) {
    errors.push("At least one valid field to update must be provided");
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, errors: [], data };
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  // Handle CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return createResponse(200, { status: "ok" });
  }

  // 1. Authorize user via Cognito context
  const userId = getUserIdFromEvent(event);
  if (!userId) {
    return createResponse(401, {
      message: "Unauthorized: Missing valid Cognito authentication identity.",
    });
  }

  const taskId = event.pathParameters?.taskId;
  const sessionId = event.pathParameters?.sessionId;
  const reportDate = event.pathParameters?.date;
  const method = event.httpMethod.toUpperCase();
  const path = event.path;
  const isAnalyzeRoute = path.endsWith("/analyze");
  const isSessionsSubRoute = path.includes("/sessions");
  const isReportsRoute = path.startsWith("/reports");

  try {
    // ----------------------------------------------------
    // FORGE ROUTES — delegate to forge handler
    // ----------------------------------------------------
    if (path.startsWith("/forge")) {
      return forgeHandler(event);
    }

    // ----------------------------------------------------
    // REPORT ROUTES
    // ----------------------------------------------------

    // POST /reports/daily — generate (or regenerate) a daily report
    if (method === "POST" && path === "/reports/daily") {
      let input: GenerateReportInput;
      try {
        const body = event.body ? JSON.parse(event.body) : {};
        if (!body.date || typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
          return createResponse(400, {
            message: "Field 'date' is required and must be in YYYY-MM-DD format",
          });
        }
        if (!body.timezone || typeof body.timezone !== "string") {
          return createResponse(400, {
            message: "Field 'timezone' is required (IANA timezone string, e.g. 'Asia/Kolkata')",
          });
        }
        input = { date: body.date, timezone: body.timezone };
      } catch {
        return createResponse(400, { message: "Invalid JSON in request body" });
      }

      // Throttle check
      const existing = await getReport(userId, input.date);
      const throttle = checkRegenerationThrottle(existing);
      if (!throttle.allowed) {
        return createResponse(429, {
          message: `Report regeneration limit reached. Retry in ${throttle.retryAfterSeconds} seconds.`,
          retryAfterSeconds: throttle.retryAfterSeconds,
        });
      }

      // Load all user data
      const [allTasks, allSessions] = await Promise.all([
        listTasks(userId),
        listUserSessions(userId),
      ]);

      // Calculate deterministic metrics
      const metrics = aggregateMetrics(input.date, input.timezone, allTasks, allSessions);

      // Decide whether to call Bedrock
      const hasActivity =
        metrics.forgeOutput.tasksCompleted > 0 ||
        metrics.forgeOutput.completedSessions > 0 ||
        metrics.forgeOutput.tasksPlanned > 0;

      let aiOutput = null;
      let aiStatus: "COMPLETED" | "FAILED" | "SKIPPED" = "SKIPPED";

      if (hasActivity) {
        const evidenceNotes = buildEvidenceNotes(metrics);
        const aiResult = await generateSlagReportWithBedrock(metrics, evidenceNotes);
        if (aiResult.success) {
          aiOutput = aiResult.data;
          aiStatus = "COMPLETED";
        } else {
          console.warn("Slag Report Bedrock failed:", aiResult.error);
          aiStatus = "FAILED";
        }
      }

      const report = await saveReport(
        userId,
        input.date,
        input.timezone,
        metrics,
        aiOutput,
        aiStatus,
        existing,
      );

      return createResponse(200, { report });
    }

    // GET /reports/daily/{date} — retrieve cached report (or force regenerate with ?force=true)
    if (method === "GET" && isReportsRoute && reportDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
        return createResponse(400, {
          message: "Date path parameter must be in YYYY-MM-DD format",
        });
      }

      const forceRegen = event.queryStringParameters?.force === "true";

      const existing = await getReport(userId, reportDate);

      if (!forceRegen && existing) {
        return createResponse(200, { report: existing });
      }

      if (forceRegen) {
        const throttle = checkRegenerationThrottle(existing);
        if (!throttle.allowed) {
          return createResponse(429, {
            message: `Report regeneration limit reached. Retry in ${throttle.retryAfterSeconds} seconds.`,
            retryAfterSeconds: throttle.retryAfterSeconds,
          });
        }
      }

      if (!existing && !forceRegen) {
        return createResponse(404, {
          message: `No report found for date: ${reportDate}. POST /reports/daily to generate one.`,
        });
      }

      // Force regeneration path — need timezone from existing report or default
      const timezone = existing?.timezone ?? "UTC";
      const [allTasks, allSessions] = await Promise.all([
        listTasks(userId),
        listUserSessions(userId),
      ]);

      const metrics = aggregateMetrics(reportDate, timezone, allTasks, allSessions);

      const hasActivity =
        metrics.forgeOutput.tasksCompleted > 0 ||
        metrics.forgeOutput.completedSessions > 0 ||
        metrics.forgeOutput.tasksPlanned > 0;

      let aiOutput = null;
      let aiStatus: "COMPLETED" | "FAILED" | "SKIPPED" = "SKIPPED";

      if (hasActivity) {
        const evidenceNotes = buildEvidenceNotes(metrics);
        const aiResult = await generateSlagReportWithBedrock(metrics, evidenceNotes);
        if (aiResult.success) {
          aiOutput = aiResult.data;
          aiStatus = "COMPLETED";
        } else {
          console.warn("Slag Report force-regen Bedrock failed:", aiResult.error);
          aiStatus = "FAILED";
        }
      }

      const report = await saveReport(userId, reportDate, timezone, metrics, aiOutput, aiStatus, existing);
      return createResponse(200, { report });
    }
    // ----------------------------------------------------
    // SESSION ROUTES
    // ----------------------------------------------------

    // POST /tasks/{taskId}/sessions (Start Focus Session)
    if (method === "POST" && taskId && isSessionsSubRoute) {
      let plannedMinutes: number | undefined;
      if (event.body) {
        try {
          const body = JSON.parse(event.body);
          if (typeof body.plannedMinutes === "number" && body.plannedMinutes > 0) {
            plannedMinutes = body.plannedMinutes;
          }
        } catch {
          return createResponse(400, { message: "Invalid JSON in request body" });
        }
      }

      const result = await createSession(userId, taskId, plannedMinutes);
      if (!result.success) {
        return createResponse(result.code, { message: result.error });
      }

      return createResponse(201, { session: result.session });
    }

    // GET /tasks/{taskId}/sessions (List Sessions for Task)
    if (method === "GET" && taskId && isSessionsSubRoute) {
      const task = await getTask(userId, taskId);
      if (!task) {
        return createResponse(404, { message: `Task not found with id: ${taskId}` });
      }

      const sessions = await listTaskSessions(userId, taskId);
      return createResponse(200, { sessions });
    }

    // PATCH /sessions/{sessionId} (Pause, Resume, Complete, Abandon)
    if (method === "PATCH" && sessionId) {
      let action: SessionAction | undefined;
      if (event.body) {
        try {
          const body = JSON.parse(event.body);
          action = body.action as SessionAction;
        } catch {
          return createResponse(400, { message: "Invalid JSON in request body" });
        }
      }

      if (!action || !["pause", "resume", "complete", "abandon"].includes(action)) {
        return createResponse(400, {
          message: "Field 'action' is required and must be one of: pause, resume, complete, abandon",
        });
      }

      const result = await updateSessionState(userId, sessionId, action);
      if (!result.success) {
        return createResponse(result.code, { message: result.error });
      }

      return createResponse(200, { session: result.session });
    }

    // GET /sessions/{sessionId} (Get Single Session)
    if (method === "GET" && sessionId) {
      const session = await getSession(userId, sessionId);
      if (!session) {
        return createResponse(404, { message: `Session not found with id: ${sessionId}` });
      }
      return createResponse(200, { session });
    }

    // GET /sessions (List User Sessions, optional ?status=ACTIVE)
    if (method === "GET" && path.startsWith("/sessions") && !sessionId) {
      const statusParam = event.queryStringParameters?.status as SessionStatus | undefined;
      const sessions = await listUserSessions(userId, statusParam);
      return createResponse(200, { sessions });
    }

    // ----------------------------------------------------
    // TASK ROUTES
    // ----------------------------------------------------

    // POST /tasks/{taskId}/analyze (Re-analysis / retry)
    if (method === "POST" && taskId && isAnalyzeRoute) {
      const existing = await getTask(userId, taskId);
      if (!existing) {
        return createResponse(404, { message: `Task not found with id: ${taskId}` });
      }

      const analysis = await analyzeTaskWithBedrock(existing.title, existing.deadline);

      if (analysis.success) {
        const updated = await updateTask(userId, taskId, {
          aiAnalysisStatus: "COMPLETED",
          aiType: analysis.data.taskType,
          aiDifficulty: analysis.data.difficulty,
          aiPriority: analysis.data.priority,
          aiEstimatedMinutes: analysis.data.estimatedMinutes,
          aiReasoning: analysis.data.reasoning,
        });
        return createResponse(200, { task: updated });
      }

      console.warn(`Bedrock Re-analysis failed for task ${taskId}:`, analysis.error);
      const updated = await updateTask(userId, taskId, {
        aiAnalysisStatus: "FAILED",
      });
      return createResponse(200, {
        task: updated,
        warning: "AI analysis could not be completed at this time.",
      });
    }

    // POST /tasks (Create Task with Bedrock Analysis)
    if (method === "POST" && !taskId && !path.startsWith("/sessions") && !isReportsRoute) {
      let body: unknown;
      try {
        body = event.body ? JSON.parse(event.body) : null;
      } catch {
        return createResponse(400, { message: "Invalid JSON in request body" });
      }

      const validation = validateCreateInput(body);
      if (!validation.valid || !validation.data) {
        return createResponse(400, {
          message: "Validation failed",
          errors: validation.errors,
        });
      }

      // Invoke Bedrock Task Analyzer
      const aiResult = await analyzeTaskWithBedrock(
        validation.data.title,
        validation.data.deadline,
      );

      const taskInput: CreateTaskInput = {
        ...validation.data,
      };

      if (aiResult.success) {
        taskInput.aiAnalysisStatus = "COMPLETED";
        taskInput.aiType = aiResult.data.taskType;
        taskInput.aiDifficulty = aiResult.data.difficulty;
        taskInput.aiPriority = aiResult.data.priority;
        taskInput.aiEstimatedMinutes = aiResult.data.estimatedMinutes;
        taskInput.aiReasoning = aiResult.data.reasoning;
      } else {
        taskInput.aiAnalysisStatus = "FAILED";
        console.warn("Bedrock Task Analysis failed. Error:", aiResult.error);
      }

      const task = await createTask(userId, taskInput);
      return createResponse(201, { task });
    }

    // GET /tasks (List Tasks)
    if (method === "GET" && !taskId && !path.startsWith("/sessions") && !isReportsRoute) {
      const tasks = await listTasks(userId);
      return createResponse(200, { tasks });
    }

    // GET /tasks/{taskId} (Get Single Task)
    if (method === "GET" && taskId && !isAnalyzeRoute && !isSessionsSubRoute) {
      const task = await getTask(userId, taskId);
      if (!task) {
        return createResponse(404, { message: `Task not found with id: ${taskId}` });
      }
      return createResponse(200, { task });
    }

    // PATCH /tasks/{taskId} (Update Task)
    if (method === "PATCH" && taskId && !isAnalyzeRoute && !isSessionsSubRoute) {
      let body: unknown;
      try {
        body = event.body ? JSON.parse(event.body) : null;
      } catch {
        return createResponse(400, { message: "Invalid JSON in request body" });
      }

      const validation = validateUpdateInput(body);
      if (!validation.valid || !validation.data) {
        return createResponse(400, {
          message: "Validation failed",
          errors: validation.errors,
        });
      }

      const updated = await updateTask(userId, taskId, validation.data);
      if (!updated) {
        return createResponse(404, { message: `Task not found with id: ${taskId}` });
      }
      return createResponse(200, { task: updated });
    }

    // DELETE /tasks/{taskId} (Delete Task)
    if (method === "DELETE" && taskId && !isAnalyzeRoute && !isSessionsSubRoute) {
      const success = await deleteTask(userId, taskId);
      if (!success) {
        return createResponse(404, { message: `Task not found with id: ${taskId}` });
      }
      return createResponse(200, { message: "Task deleted successfully", taskId });
    }

    return createResponse(404, {
      message: `Resource not found: ${method} ${event.path}`,
    });
  } catch (error) {
    console.error("Task API execution error:", error);
    return createResponse(500, {
      message: "Internal server error occurred while processing request",
    });
  }
}
