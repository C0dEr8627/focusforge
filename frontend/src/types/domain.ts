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
  completedAt?: string;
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
  pauseCount: number;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
};

// ---------------------------------------------------------------------------
// Slag Report types (mirrors backend/src/types/report.ts)
// ---------------------------------------------------------------------------

export type AIReportStatus = "COMPLETED" | "FAILED" | "SKIPPED";

export type BaselineComparison = {
  current: number;
  baseline: number;
  delta: number;
  deltaPercent: number;
  direction: "up" | "down" | "flat";
};

export type ForgeOutput = {
  tasksPlanned: number;
  tasksCompleted: number;
  tasksCarriedOver: number;
  overdueTasks: number;
  completionRate: number;
  totalFocusMinutes: number;
  completedSessions: number;
  abandonedSessions: number;
  avgSessionDurationMinutes: number;
};

export type ExecutionEfficiency = {
  eligibleTaskCount: number;
  meanEstimationErrorMinutes: number;
  medianEstimationErrorMinutes: number;
  meanAbsoluteErrorMinutes: number;
  underestimationRate: number;
  overestimationRate: number;
  errorByTaskType: Record<string, number>;
  errorByDifficulty: Record<string, number>;
  errorByPriority: Record<string, number>;
};

export type SessionDurationGroup = {
  label: string;
  count: number;
  completionRate: number;
  abandonmentRate: number;
};

export type FocusBehavior = {
  avgSessionDurationMinutes: number;
  medianSessionDurationMinutes: number;
  longestSessionMinutes: number;
  sessionCompletionRate: number;
  sessionAbandonmentRate: number;
  focusByHour: Record<number, number>;
  focusByTaskType: Record<string, number>;
  focusByDifficulty: Record<string, number>;
  focusByPriority: Record<string, number>;
  durationGroups: SessionDurationGroup[];
};

export type DeadlineBehavior = {
  tasksWithDeadline: number;
  earlyCount: number;
  onTimeCount: number;
  lastMinuteCount: number;
  overdueCount: number;
  earlyRate: number;
  onTimeRate: number;
  lastMinuteRate: number;
  overdueRate: number;
  avgRemainingHoursAtCompletion: number | null;
  avgDelayHoursAfterDeadline: number | null;
  thresholds: { earlyHours: number; lastMinuteHours: number };
};

export type TaskCategoryMetrics = {
  taskCount: number;
  completionRate: number;
  avgFocusMinutes: number;
  avgEstimationErrorMinutes: number;
  avgSessionsRequired: number;
  abandonmentRate: number;
};

export type TaskPerformance = {
  byType: Record<string, TaskCategoryMetrics>;
  byDifficulty: Record<string, TaskCategoryMetrics>;
  byPriority: Record<string, TaskCategoryMetrics>;
};

export type PersonalBaseline = {
  windowDays: 7;
  dataPoints: number;
  sufficient: boolean;
  avgDailyFocusMinutes: number;
  avgDailyCompletionRate: number;
  avgSessionDurationMinutes: number;
  avgEstimationErrorMinutes: number;
};

export type ReportMetrics = {
  reportPeriod: string;
  timezone: string;
  forgeOutput: ForgeOutput;
  executionEfficiency: ExecutionEfficiency;
  focusBehavior: FocusBehavior;
  deadlineBehavior: DeadlineBehavior;
  taskPerformance: TaskPerformance;
  personalBaseline: PersonalBaseline;
  comparisons: {
    focusMinutes: BaselineComparison;
    completionRate: BaselineComparison;
    estimationError: BaselineComparison;
  };
};

export type AIReportOutput = {
  summary: string;
  observations: string[];
  patterns: string[];
  recommendations: string[];
};

export type SlagReport = {
  reportId: string;
  userId: string;
  reportType: "DAILY";
  reportPeriod: string;
  timezone: string;
  promptVersion: string;
  generatedAt: string;
  generationCount: number;
  lastGeneratedAt: string;
  metrics: ReportMetrics;
  aiOutput: AIReportOutput | null;
  aiStatus: AIReportStatus;
};

// ---------------------------------------------------------------------------
// Today's Forge types (mirrors backend/src/types/forge.ts)
// ---------------------------------------------------------------------------

export type ForgeAIStatus = "COMPLETED" | "FAILED" | "FALLBACK" | "SKIPPED";

export type ForgeTaskEntry = {
  taskId: string;
  position: number;
  reason: string;
};

export type DailyForge = {
  forgeId: string;
  userId: string;
  date: string;
  timezone: string;
  generatedAt: string;
  tasks: ForgeTaskEntry[];
  eligibleTaskCount: number;
  aiStatus: ForgeAIStatus;
  promptVersion: string;
};
