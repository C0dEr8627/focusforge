export type TaskStatus =
  | "Raw"
  | "Queued"
  | "InProgress"
  | "Completed"
  | "Delayed"
  | "Incomplete";

export type AIAnalysisStatus = "COMPLETED" | "DEFERRED" | "FAILED";

export interface Task {
  taskId: string;
  userId: string;
  title: string;
  deadline?: string;
  status: TaskStatus;
  aiAnalysisStatus?: AIAnalysisStatus;
  aiType?: string;
  aiDifficulty?: "low" | "medium" | "high";
  aiPriority?: "low" | "medium" | "high";
  aiEstimatedMinutes?: number;
  aiReasoning?: string;
  userAdjustedEstimate?: number;
  /** Set when task status is explicitly changed to "Completed". Authoritative for deadline analysis. */
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskInput {
  title: string;
  deadline?: string;
  status?: TaskStatus;
  userAdjustedEstimate?: number;
  aiAnalysisStatus?: AIAnalysisStatus;
  aiType?: string;
  aiDifficulty?: "low" | "medium" | "high";
  aiPriority?: "low" | "medium" | "high";
  aiEstimatedMinutes?: number;
  aiReasoning?: string;
}

export interface UpdateTaskInput {
  title?: string;
  deadline?: string;
  status?: TaskStatus;
  userAdjustedEstimate?: number;
  aiAnalysisStatus?: AIAnalysisStatus;
  aiType?: string;
  aiDifficulty?: "low" | "medium" | "high";
  aiPriority?: "low" | "medium" | "high";
  aiEstimatedMinutes?: number;
  aiReasoning?: string;
}

export interface BedrockTaskAnalysis {
  taskType: string;
  difficulty: "low" | "medium" | "high";
  estimatedMinutes: number;
  priority: "low" | "medium" | "high";
  reasoning: string;
}
