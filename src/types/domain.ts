export type TaskStatus = "raw" | "planned" | "completed" | "delayed" | "incomplete";

export type TaskDifficulty = "low" | "medium" | "high";

export type TaskPriority = "low" | "medium" | "high";

export type FocusSessionStatus = "active" | "completed" | "cancelled";

export type Task = {
  taskId: string;
  description: string;
  deadline: string;
  status: TaskStatus;
  aiType?: string;
  aiDifficulty?: TaskDifficulty;
  aiPriority?: TaskPriority;
  aiEstimatedMinutes?: number;
  userAdjustedEstimate?: number;
  createdAt: string;
  updatedAt: string;
};
