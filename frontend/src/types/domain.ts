export type TaskStatus =
  | "Raw"
  | "Queued"
  | "InProgress"
  | "Completed"
  | "Delayed"
  | "Incomplete"
  | "raw"
  | "planned"
  | "completed"
  | "delayed"
  | "incomplete";

export type AIAnalysisStatus = "COMPLETED" | "DEFERRED" | "FAILED";

export type TaskDifficulty = "low" | "medium" | "high";

export type TaskPriority = "low" | "medium" | "high";

export type SessionStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "ABANDONED";

export type Task = {
  taskId: string;
  title: string;
  description?: string;
  deadline?: string;
  status: TaskStatus;
  aiAnalysisStatus?: AIAnalysisStatus;
  aiType?: string;
  aiDifficulty?: TaskDifficulty;
  aiPriority?: TaskPriority;
  aiEstimatedMinutes?: number;
  aiReasoning?: string;
  userAdjustedEstimate?: number;
  createdAt: string;
  updatedAt: string;
};

export type FocusSession = {
  sessionId: string;
  taskId: string;
  userId: string;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt?: string;
  pausedAt?: string;
  totalPausedSeconds: number;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
};
