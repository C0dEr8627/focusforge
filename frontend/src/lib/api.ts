import { fetchAuthSession } from "aws-amplify/auth";
import type { Task, TaskStatus } from "../types/domain";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  "https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod";

export interface CreateTaskPayload {
  title: string;
  deadline?: string;
  status?: TaskStatus;
  userAdjustedEstimate?: number;
}

export interface UpdateTaskPayload {
  title?: string;
  deadline?: string;
  status?: TaskStatus;
  userAdjustedEstimate?: number;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();

  if (!token) {
    throw new Error("No active Cognito session found. Please sign in.");
  }

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchTasks(): Promise<Task[]> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks`, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to fetch tasks (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.tasks || [];
}

export async function createTask(payload: CreateTaskPayload): Promise<Task> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const detail = errorBody.errors ? `: ${errorBody.errors.join(", ")}` : "";
    throw new Error(
      `${errorBody.message || `Failed to create task (HTTP ${response.status})`}${detail}`,
    );
  }

  const data = await response.json();
  return data.task;
}

export async function getTask(taskId: string): Promise<Task> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}`, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to get task (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.task;
}

export async function updateTask(taskId: string, payload: UpdateTaskPayload): Promise<Task> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const detail = errorBody.errors ? `: ${errorBody.errors.join(", ")}` : "";
    throw new Error(
      `${errorBody.message || `Failed to update task (HTTP ${response.status})`}${detail}`,
    );
  }

  const data = await response.json();
  return data.task;
}

export async function deleteTask(taskId: string): Promise<void> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}`, {
    method: "DELETE",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to delete task (HTTP ${response.status})`);
  }
}

export async function analyzeTask(taskId: string): Promise<Task> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}/analyze`, {
    method: "POST",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to analyze task (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.task;
}

export async function startSession(
  taskId: string,
  plannedMinutes?: number,
): Promise<import("../types/domain").FocusSession> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}/sessions`, {
    method: "POST",
    headers,
    body: JSON.stringify(plannedMinutes ? { plannedMinutes } : {}),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to start focus session (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.session;
}

export async function updateSession(
  sessionId: string,
  action: "pause" | "resume" | "complete" | "abandon",
): Promise<import("../types/domain").FocusSession> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/sessions/${encodeURIComponent(sessionId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ action }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to update session (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.session;
}

export async function fetchTaskSessions(taskId: string): Promise<import("../types/domain").FocusSession[]> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/tasks/${encodeURIComponent(taskId)}/sessions`, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to fetch task sessions (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.sessions || [];
}

export async function fetchUserSessions(status?: string): Promise<import("../types/domain").FocusSession[]> {
  const headers = await getAuthHeaders();
  const url = status
    ? `${API_BASE_URL}/sessions?status=${encodeURIComponent(status)}`
    : `${API_BASE_URL}/sessions`;

  const response = await fetch(url, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || `Failed to fetch sessions (HTTP ${response.status})`);
  }

  const data = await response.json();
  return data.sessions || [];
}

// ---------------------------------------------------------------------------
// Slag Report API
// ---------------------------------------------------------------------------

export async function generateDailyReport(
  date: string,
  timezone: string,
): Promise<import("../types/domain").SlagReport> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/reports/daily`, {
    method: "POST",
    headers,
    body: JSON.stringify({ date, timezone }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(
      errorBody.message || `Failed to generate report (HTTP ${response.status})`,
    );
  }

  const data = await response.json();
  return data.report;
}

export async function fetchDailyReport(
  date: string,
): Promise<import("../types/domain").SlagReport | null> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/reports/daily/${encodeURIComponent(date)}`, {
    method: "GET",
    headers,
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(
      errorBody.message || `Failed to fetch report (HTTP ${response.status})`,
    );
  }

  const data = await response.json();
  return data.report;
}

// ---------------------------------------------------------------------------
// Today's Forge API
// ---------------------------------------------------------------------------

export async function fetchDailyForge(
  date: string,
  timezone: string,
): Promise<import("../types/domain").DailyForge> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${API_BASE_URL}/forge/daily`, {
    method: "POST",
    headers,
    body: JSON.stringify({ date, timezone }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(
      errorBody.message || `Failed to fetch today's forge (HTTP ${response.status})`,
    );
  }

  const data = await response.json();
  return data.forge;
}
