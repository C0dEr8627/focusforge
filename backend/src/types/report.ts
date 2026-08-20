// FocusForge — Slag Report types
// All deterministic metrics are calculated in application code.
// Bedrock only interprets the pre-calculated metrics.

export interface ForgeOutput {
  tasksPlanned: number;
  tasksCompleted: number;
  tasksCarriedOver: number;
  overdueTasks: number;
  completionRate: number; // 0–100
  totalFocusMinutes: number;
  completedSessions: number;
  abandonedSessions: number;
  avgSessionDurationMinutes: number;
}

export interface EstimationDataPoint {
  taskId: string;
  title: string;
  effectiveEstimate: number; // userAdjustedEstimate ?? aiEstimatedMinutes
  actualFocusMinutes: number;
  errorMinutes: number; // actual - estimate
  errorPercentage: number;
}

export interface ExecutionEfficiency {
  eligibleTaskCount: number;
  meanEstimationErrorMinutes: number;
  medianEstimationErrorMinutes: number;
  meanAbsoluteErrorMinutes: number;
  underestimationRate: number; // % of eligible tasks where actual > estimate
  overestimationRate: number;
  errorByTaskType: Record<string, number>; // only groups with ≥ 2 tasks
  errorByDifficulty: Record<string, number>;
  errorByPriority: Record<string, number>;
  dataPoints: EstimationDataPoint[];
}

export interface SessionDurationGroup {
  label: string; // e.g. "25–44 min"
  minMinutes: number;
  maxMinutes: number | null; // null = unbounded
  count: number;
  completionRate: number;
  abandonmentRate: number;
}

export interface FocusBehavior {
  avgSessionDurationMinutes: number;
  medianSessionDurationMinutes: number;
  longestSessionMinutes: number;
  sessionCompletionRate: number;
  sessionAbandonmentRate: number;
  focusByHour: Record<number, number>; // hour 0–23 → total minutes
  focusByTaskType: Record<string, number>;
  focusByDifficulty: Record<string, number>;
  focusByPriority: Record<string, number>;
  durationGroups: SessionDurationGroup[];
}

export type DeadlineCategory = "EARLY" | "ON_TIME" | "LAST_MINUTE" | "OVERDUE" | "NO_DEADLINE";

export interface DeadlineBehavior {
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
}

export interface TaskCategoryMetrics {
  taskCount: number;
  completionRate: number;
  avgFocusMinutes: number;
  avgEstimationErrorMinutes: number;
  avgSessionsRequired: number;
  abandonmentRate: number;
}

export interface TaskPerformance {
  byType: Record<string, TaskCategoryMetrics>;
  byDifficulty: Record<string, TaskCategoryMetrics>;
  byPriority: Record<string, TaskCategoryMetrics>;
}

export interface PersonalBaseline {
  windowDays: 7;
  dataPoints: number; // actual days with data in the 7-day window
  sufficient: boolean; // true if dataPoints >= MIN_DAYS_FOR_BASELINE (3)
  avgDailyFocusMinutes: number;
  avgDailyCompletionRate: number;
  avgSessionDurationMinutes: number;
  avgEstimationErrorMinutes: number;
}

export interface BaselineComparison {
  current: number;
  baseline: number;
  delta: number;
  deltaPercent: number;
  direction: "up" | "down" | "flat";
}

export interface ReportMetrics {
  reportPeriod: string; // YYYY-MM-DD
  timezone: string; // IANA timezone string e.g. "Asia/Kolkata"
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
}

export interface AIReportOutput {
  summary: string;
  observations: string[];
  patterns: string[];
  recommendations: string[];
}

export type AIReportStatus = "COMPLETED" | "FAILED" | "SKIPPED";

export interface SlagReport {
  reportId: string;
  userId: string;
  reportType: "DAILY";
  reportPeriod: string; // YYYY-MM-DD
  timezone: string;
  promptVersion: string;
  generatedAt: string; // ISO timestamp
  generationCount: number; // tracks how many times regenerated this hour
  lastGeneratedAt: string; // ISO timestamp of most recent generation
  metrics: ReportMetrics;
  aiOutput: AIReportOutput | null;
  aiStatus: AIReportStatus;
}

export interface GenerateReportInput {
  date: string; // YYYY-MM-DD
  timezone: string; // IANA e.g. "Asia/Kolkata"
}
