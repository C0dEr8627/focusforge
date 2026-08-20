/**
 * FocusForge Analytics — Deterministic metric calculations.
 *
 * All functions are pure (no DynamoDB, no Bedrock).
 * Input: arrays of Task and FocusSession records already loaded from DynamoDB.
 * Output: typed metric structs used to build the Slag Report.
 */

import type { Task } from "../types/task";
import type { FocusSession } from "../types/session";
import type {
  BaselineComparison,
  DeadlineBehavior,
  EstimationDataPoint,
  ExecutionEfficiency,
  FocusBehavior,
  ForgeOutput,
  PersonalBaseline,
  ReportMetrics,
  SessionDurationGroup,
  TaskCategoryMetrics,
  TaskPerformance,
} from "../types/report";

// ---------------------------------------------------------------------------
// Configurable constants — document before use
// ---------------------------------------------------------------------------

export const DEADLINE_THRESHOLDS = {
  /** A completed task is "EARLY" if completed more than this many hours before deadline */
  EARLY_THRESHOLD_HOURS: 24,
  /** A completed task is "LAST_MINUTE" if completed within this many hours of deadline */
  LAST_MINUTE_THRESHOLD_HOURS: 2,
} as const;

export const EVIDENCE_THRESHOLDS = {
  MIN_TASKS_FOR_GROUP_BREAKDOWN: 2,
  MIN_TASKS_FOR_PATTERN_CLAIM: 3,
  MIN_DAYS_FOR_BASELINE: 3,
  MIN_SESSIONS_FOR_BEHAVIOR_ANALYSIS: 3,
} as const;

export const SESSION_DURATION_GROUPS: Array<{
  label: string;
  minMinutes: number;
  maxMinutes: number | null;
}> = [
  { label: "< 25 min", minMinutes: 0, maxMinutes: 24 },
  { label: "25–44 min", minMinutes: 25, maxMinutes: 44 },
  { label: "45–59 min", minMinutes: 45, maxMinutes: 59 },
  { label: "60–89 min", minMinutes: 60, maxMinutes: 89 },
  { label: "90+ min", minMinutes: 90, maxMinutes: null },
];

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

/** Returns the day boundary range [startMs, endMs) for a YYYY-MM-DD date in a given timezone. */
export function getDayBoundariesMs(
  dateStr: string,
  timezone: string,
): { startMs: number; endMs: number } {
  // Build ISO strings for midnight in the target timezone using Intl.DateTimeFormat
  // Strategy: find the UTC offset at midnight for the given date/timezone
  const startMs = localMidnightToUtcMs(dateStr, timezone);
  const endMs = localMidnightToUtcMs(nextDay(dateStr), timezone);
  return { startMs, endMs };
}

function nextDay(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`); // noon UTC to avoid DST edge cases
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function localMidnightToUtcMs(dateStr: string, timezone: string): number {
  // Use the Date constructor with a locale-aware trick via Intl
  // Build a date string that represents midnight in the given timezone
  // Then convert to UTC milliseconds
  try {
    // Construct a date at midnight local time using the Temporal-free approach:
    // Parse as if it were UTC midnight, then apply the offset
    const tentative = new Date(`${dateStr}T00:00:00`);
    // Get what the wall-clock time would be in the target timezone at that UTC instant
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(tentative);

    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    // hours can come as "24" for midnight in some locales
    const localHour = get("hour") % 24;
    const localMin = get("minute");
    const localSec = get("second");
    const localYear = get("year");
    const localMonth = get("month");
    const localDay = get("day");

    // Compute the offset: UTC - local
    const localDate = new Date(Date.UTC(localYear, localMonth - 1, localDay, localHour, localMin, localSec));
    const offsetMs = tentative.getTime() - localDate.getTime();

    // Midnight in timezone = UTC midnight + offset
    const utcMidnight = new Date(`${dateStr}T00:00:00Z`);
    return utcMidnight.getTime() + offsetMs;
  } catch {
    // Fallback to UTC if timezone is invalid
    return new Date(`${dateStr}T00:00:00Z`).getTime();
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function groupByKey<T>(items: T[], keyFn: (item: T) => string | undefined): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFn(item) ?? "Unknown";
    const arr = map.get(key) ?? [];
    arr.push(item);
    map.set(key, arr);
  }
  return map;
}

/**
 * Returns the authoritative completion timestamp for a task.
 * Uses completedAt if present, otherwise falls back to updatedAt.
 */
function taskCompletedTs(task: Task): string {
  return task.completedAt ?? task.updatedAt;
}

// ---------------------------------------------------------------------------
// Section 1 — Forge Output
// ---------------------------------------------------------------------------

export function calculateForgeOutput(
  allTasks: Task[],
  allSessions: FocusSession[],
  dateStr: string,
  timezone: string,
): ForgeOutput {
  const { startMs, endMs } = getDayBoundariesMs(dateStr, timezone);

  // Tasks created on this day
  const tasksPlanned = allTasks.filter((t) => {
    const ts = new Date(t.createdAt).getTime();
    return ts >= startMs && ts < endMs;
  }).length;

  // Tasks completed on this day (use completedAt or updatedAt)
  const completedOnDay = allTasks.filter((t) => {
    if (t.status !== "Completed") return false;
    const ts = new Date(taskCompletedTs(t)).getTime();
    return ts >= startMs && ts < endMs;
  });

  // Tasks created before today that are still not completed
  const tasksCarriedOver = allTasks.filter((t) => {
    const created = new Date(t.createdAt).getTime();
    return created < startMs && t.status !== "Completed";
  }).length;

  // Tasks with a deadline before today's start and status not Completed
  const overdueTasks = allTasks.filter((t) => {
    if (!t.deadline) return false;
    if (t.status === "Completed") return false;
    return new Date(t.deadline).getTime() < startMs;
  }).length;

  const completionRate =
    allTasks.length > 0
      ? (completedOnDay.length / allTasks.length) * 100
      : 0;

  // Sessions that started on this day
  const daySessions = allSessions.filter((s) => {
    const ts = new Date(s.startedAt).getTime();
    return ts >= startMs && ts < endMs;
  });

  const completedSessions = daySessions.filter((s) => s.status === "COMPLETED");
  const abandonedSessions = daySessions.filter((s) => s.status === "ABANDONED");
  const totalFocusMinutes = completedSessions.reduce((sum, s) => sum + s.actualMinutes, 0);
  const avgSessionDurationMinutes =
    completedSessions.length > 0 ? totalFocusMinutes / completedSessions.length : 0;

  return {
    tasksPlanned,
    tasksCompleted: completedOnDay.length,
    tasksCarriedOver,
    overdueTasks,
    completionRate: Math.round(completionRate * 10) / 10,
    totalFocusMinutes,
    completedSessions: completedSessions.length,
    abandonedSessions: abandonedSessions.length,
    avgSessionDurationMinutes: Math.round(avgSessionDurationMinutes * 10) / 10,
  };
}

// ---------------------------------------------------------------------------
// Section 2 — Execution Efficiency
// ---------------------------------------------------------------------------

export function calculateExecutionEfficiency(
  allTasks: Task[],
  allSessions: FocusSession[],
): ExecutionEfficiency {
  // Build a map: taskId → COMPLETED sessions
  const sessionsByTask = new Map<string, FocusSession[]>();
  for (const s of allSessions.filter((s) => s.status === "COMPLETED")) {
    const arr = sessionsByTask.get(s.taskId) ?? [];
    arr.push(s);
    sessionsByTask.set(s.taskId, arr);
  }

  // Eligible tasks: Completed status + has an estimate + has ≥1 completed session
  const dataPoints: EstimationDataPoint[] = [];
  for (const task of allTasks) {
    if (task.status !== "Completed") continue;
    const effectiveEstimate = task.userAdjustedEstimate ?? task.aiEstimatedMinutes;
    if (!effectiveEstimate || effectiveEstimate <= 0) continue;
    const sessions = sessionsByTask.get(task.taskId);
    if (!sessions || sessions.length === 0) continue;

    const actualFocusMinutes = sessions.reduce((sum, s) => sum + s.actualMinutes, 0);
    const errorMinutes = actualFocusMinutes - effectiveEstimate;
    const errorPercentage = (errorMinutes / effectiveEstimate) * 100;

    dataPoints.push({
      taskId: task.taskId,
      title: task.title,
      effectiveEstimate,
      actualFocusMinutes,
      errorMinutes,
      errorPercentage: Math.round(errorPercentage * 10) / 10,
    });
  }

  if (dataPoints.length === 0) {
    return {
      eligibleTaskCount: 0,
      meanEstimationErrorMinutes: 0,
      medianEstimationErrorMinutes: 0,
      meanAbsoluteErrorMinutes: 0,
      underestimationRate: 0,
      overestimationRate: 0,
      errorByTaskType: {},
      errorByDifficulty: {},
      errorByPriority: {},
      dataPoints: [],
    };
  }

  const errors = dataPoints.map((d) => d.errorMinutes);
  const undercount = errors.filter((e) => e > 0).length;
  const overcount = errors.filter((e) => e < 0).length;

  // Group breakdowns — only groups with ≥ MIN_TASKS_FOR_GROUP_BREAKDOWN tasks
  function groupedErrors(keyFn: (dp: EstimationDataPoint) => string | undefined): Record<string, number> {
    const groups = new Map<string, number[]>();
    for (const dp of dataPoints) {
      const key = keyFn(dp) ?? "Unknown";
      const arr = groups.get(key) ?? [];
      arr.push(dp.errorMinutes);
      groups.set(key, arr);
    }
    const result: Record<string, number> = {};
    for (const [key, vals] of groups) {
      if (vals.length >= EVIDENCE_THRESHOLDS.MIN_TASKS_FOR_GROUP_BREAKDOWN) {
        result[key] = Math.round(mean(vals) * 10) / 10;
      }
    }
    return result;
  }

  // Need to look up task attributes for grouping
  const taskMap = new Map(allTasks.map((t) => [t.taskId, t]));
  const enrichedDataPoints = dataPoints.map((dp) => ({
    dp,
    task: taskMap.get(dp.taskId),
  }));

  const errorByTaskType = groupedErrors(
    ({ taskId }) => taskMap.get(taskId)?.aiType,
  );
  const errorByDifficulty = groupedErrors(
    ({ taskId }) => taskMap.get(taskId)?.aiDifficulty,
  );
  const errorByPriority = groupedErrors(
    ({ taskId }) => taskMap.get(taskId)?.aiPriority,
  );

  // suppress unused variable warning
  void enrichedDataPoints;

  return {
    eligibleTaskCount: dataPoints.length,
    meanEstimationErrorMinutes: Math.round(mean(errors) * 10) / 10,
    medianEstimationErrorMinutes: Math.round(median(errors) * 10) / 10,
    meanAbsoluteErrorMinutes: Math.round(mean(errors.map(Math.abs)) * 10) / 10,
    underestimationRate: Math.round((undercount / dataPoints.length) * 100 * 10) / 10,
    overestimationRate: Math.round((overcount / dataPoints.length) * 100 * 10) / 10,
    errorByTaskType,
    errorByDifficulty,
    errorByPriority,
    dataPoints,
  };
}

// ---------------------------------------------------------------------------
// Section 3 — Focus Behavior
// ---------------------------------------------------------------------------

export function calculateFocusBehavior(
  allSessions: FocusSession[],
  allTasks: Task[],
): FocusBehavior {
  const taskMap = new Map(allTasks.map((t) => [t.taskId, t]));
  const completed = allSessions.filter((s) => s.status === "COMPLETED");
  const terminal = allSessions.filter(
    (s) => s.status === "COMPLETED" || s.status === "ABANDONED",
  );

  const durations = completed.map((s) => s.actualMinutes);

  const avgSessionDurationMinutes =
    durations.length > 0 ? Math.round(mean(durations) * 10) / 10 : 0;
  const medianSessionDurationMinutes =
    durations.length > 0 ? Math.round(median(durations) * 10) / 10 : 0;
  const longestSessionMinutes = durations.length > 0 ? Math.max(...durations) : 0;

  const completedCount = completed.length;
  const abandonedCount = allSessions.filter((s) => s.status === "ABANDONED").length;
  const totalTerminal = terminal.length;

  const sessionCompletionRate =
    totalTerminal > 0 ? Math.round((completedCount / totalTerminal) * 100 * 10) / 10 : 0;
  const sessionAbandonmentRate =
    totalTerminal > 0 ? Math.round((abandonedCount / totalTerminal) * 100 * 10) / 10 : 0;

  // Focus by hour (UTC hour of startedAt)
  const focusByHour: Record<number, number> = {};
  for (const s of completed) {
    const hour = new Date(s.startedAt).getUTCHours();
    focusByHour[hour] = (focusByHour[hour] ?? 0) + s.actualMinutes;
  }

  // Focus by task type, difficulty, priority
  const focusByTaskType: Record<string, number> = {};
  const focusByDifficulty: Record<string, number> = {};
  const focusByPriority: Record<string, number> = {};

  for (const s of completed) {
    const task = taskMap.get(s.taskId);
    if (task) {
      const type = task.aiType ?? "Unknown";
      focusByTaskType[type] = (focusByTaskType[type] ?? 0) + s.actualMinutes;

      const diff = task.aiDifficulty ?? "unknown";
      focusByDifficulty[diff] = (focusByDifficulty[diff] ?? 0) + s.actualMinutes;

      const prio = task.aiPriority ?? "unknown";
      focusByPriority[prio] = (focusByPriority[prio] ?? 0) + s.actualMinutes;
    }
  }

  // Duration groups
  const durationGroups: SessionDurationGroup[] = SESSION_DURATION_GROUPS.map((g) => {
    const inGroup = terminal.filter(
      (s) =>
        s.actualMinutes >= g.minMinutes &&
        (g.maxMinutes === null || s.actualMinutes <= g.maxMinutes),
    );
    const groupCompleted = inGroup.filter((s) => s.status === "COMPLETED").length;
    const groupAbandoned = inGroup.filter((s) => s.status === "ABANDONED").length;
    const groupTotal = inGroup.length;

    return {
      label: g.label,
      minMinutes: g.minMinutes,
      maxMinutes: g.maxMinutes,
      count: groupTotal,
      completionRate:
        groupTotal > 0 ? Math.round((groupCompleted / groupTotal) * 100 * 10) / 10 : 0,
      abandonmentRate:
        groupTotal > 0 ? Math.round((groupAbandoned / groupTotal) * 100 * 10) / 10 : 0,
    };
  });

  return {
    avgSessionDurationMinutes,
    medianSessionDurationMinutes,
    longestSessionMinutes,
    sessionCompletionRate,
    sessionAbandonmentRate,
    focusByHour,
    focusByTaskType,
    focusByDifficulty,
    focusByPriority,
    durationGroups,
  };
}

// ---------------------------------------------------------------------------
// Section 4 — Deadline Behavior
// ---------------------------------------------------------------------------

export function calculateDeadlineBehavior(allTasks: Task[]): DeadlineBehavior {
  const EARLY_MS = DEADLINE_THRESHOLDS.EARLY_THRESHOLD_HOURS * 3600 * 1000;
  const LAST_MIN_MS = DEADLINE_THRESHOLDS.LAST_MINUTE_THRESHOLD_HOURS * 3600 * 1000;

  const withDeadline = allTasks.filter(
    (t) => t.deadline && t.status === "Completed",
  );

  let earlyCount = 0;
  let onTimeCount = 0;
  let lastMinuteCount = 0;
  let overdueCount = 0;
  const remainingHoursArr: number[] = [];
  const delayHoursArr: number[] = [];

  for (const task of withDeadline) {
    const deadlineMs = new Date(task.deadline!).getTime();
    const completedMs = new Date(taskCompletedTs(task)).getTime();
    const diff = completedMs - deadlineMs; // positive = late, negative = early

    if (diff < -EARLY_MS) {
      earlyCount++;
      remainingHoursArr.push((-diff) / 3600000);
    } else if (diff <= -LAST_MIN_MS) {
      onTimeCount++;
      remainingHoursArr.push((-diff) / 3600000);
    } else if (diff <= 0) {
      lastMinuteCount++;
      remainingHoursArr.push((-diff) / 3600000);
    } else {
      overdueCount++;
      delayHoursArr.push(diff / 3600000);
    }
  }

  const total = withDeadline.length;
  const rate = (n: number) =>
    total > 0 ? Math.round((n / total) * 100 * 10) / 10 : 0;

  return {
    tasksWithDeadline: total,
    earlyCount,
    onTimeCount,
    lastMinuteCount,
    overdueCount,
    earlyRate: rate(earlyCount),
    onTimeRate: rate(onTimeCount),
    lastMinuteRate: rate(lastMinuteCount),
    overdueRate: rate(overdueCount),
    avgRemainingHoursAtCompletion:
      remainingHoursArr.length > 0
        ? Math.round(mean(remainingHoursArr) * 10) / 10
        : null,
    avgDelayHoursAfterDeadline:
      delayHoursArr.length > 0
        ? Math.round(mean(delayHoursArr) * 10) / 10
        : null,
    thresholds: {
      earlyHours: DEADLINE_THRESHOLDS.EARLY_THRESHOLD_HOURS,
      lastMinuteHours: DEADLINE_THRESHOLDS.LAST_MINUTE_THRESHOLD_HOURS,
    },
  };
}

// ---------------------------------------------------------------------------
// Section 5 — Task Performance
// ---------------------------------------------------------------------------

export function calculateTaskPerformance(
  allTasks: Task[],
  allSessions: FocusSession[],
): TaskPerformance {
  // Build session maps
  const completedSessionsByTask = new Map<string, FocusSession[]>();
  const abandonedSessionsByTask = new Map<string, number>();

  for (const s of allSessions) {
    if (s.status === "COMPLETED") {
      const arr = completedSessionsByTask.get(s.taskId) ?? [];
      arr.push(s);
      completedSessionsByTask.set(s.taskId, arr);
    } else if (s.status === "ABANDONED") {
      abandonedSessionsByTask.set(s.taskId, (abandonedSessionsByTask.get(s.taskId) ?? 0) + 1);
    }
  }

  function computeMetrics(tasks: Task[]): TaskCategoryMetrics {
    const total = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === "Completed");

    const focusMinutes: number[] = [];
    const estimationErrors: number[] = [];
    const sessionCounts: number[] = [];
    let totalAbandoned = 0;

    for (const task of completedTasks) {
      const sessions = completedSessionsByTask.get(task.taskId) ?? [];
      const actualMins = sessions.reduce((sum, s) => sum + s.actualMinutes, 0);
      if (actualMins > 0) focusMinutes.push(actualMins);
      sessionCounts.push(sessions.length);

      const estimate = task.userAdjustedEstimate ?? task.aiEstimatedMinutes;
      if (estimate && estimate > 0) {
        estimationErrors.push(actualMins - estimate);
      }
    }

    for (const task of tasks) {
      totalAbandoned += abandonedSessionsByTask.get(task.taskId) ?? 0;
    }

    const totalSessions =
      tasks.reduce(
        (sum, t) => sum + (completedSessionsByTask.get(t.taskId)?.length ?? 0) + (abandonedSessionsByTask.get(t.taskId) ?? 0),
        0,
      );

    return {
      taskCount: total,
      completionRate:
        total > 0 ? Math.round((completedTasks.length / total) * 100 * 10) / 10 : 0,
      avgFocusMinutes: focusMinutes.length > 0 ? Math.round(mean(focusMinutes) * 10) / 10 : 0,
      avgEstimationErrorMinutes:
        estimationErrors.length > 0 ? Math.round(mean(estimationErrors) * 10) / 10 : 0,
      avgSessionsRequired:
        sessionCounts.length > 0 ? Math.round(mean(sessionCounts) * 10) / 10 : 0,
      abandonmentRate:
        totalSessions > 0
          ? Math.round((totalAbandoned / totalSessions) * 100 * 10) / 10
          : 0,
    };
  }

  function buildGroupedMetrics(
    keyFn: (t: Task) => string | undefined,
  ): Record<string, TaskCategoryMetrics> {
    const groups = groupByKey(allTasks, keyFn);
    const result: Record<string, TaskCategoryMetrics> = {};
    for (const [key, tasks] of groups) {
      if (tasks.length >= EVIDENCE_THRESHOLDS.MIN_TASKS_FOR_GROUP_BREAKDOWN) {
        result[key] = computeMetrics(tasks);
      }
    }
    return result;
  }

  return {
    byType: buildGroupedMetrics((t) => t.aiType),
    byDifficulty: buildGroupedMetrics((t) => t.aiDifficulty),
    byPriority: buildGroupedMetrics((t) => t.aiPriority),
  };
}

// ---------------------------------------------------------------------------
// Section 6 — Personal Baseline
// ---------------------------------------------------------------------------

export function calculateBaseline(
  allTasks: Task[],
  allSessions: FocusSession[],
  dateStr: string,
  timezone: string,
): PersonalBaseline {
  // 7 days BEFORE the report date (not including the report date itself)
  const dayMs = 24 * 3600 * 1000;
  const reportStart = getDayBoundariesMs(dateStr, timezone).startMs;

  interface DayData {
    focusMinutes: number;
    completedTasks: number;
    totalTasks: number;
    sessionDurations: number[];
    estimationErrors: number[];
  }

  const dayDataMap = new Map<string, DayData>();

  for (let i = 1; i <= 7; i++) {
    const dayStartMs = reportStart - i * dayMs;
    const dayEndMs = reportStart - (i - 1) * dayMs;

    const daySessions = allSessions.filter((s) => {
      const ts = new Date(s.startedAt).getTime();
      return ts >= dayStartMs && ts < dayEndMs;
    });

    const dayTasks = allTasks.filter((t) => {
      const ts = new Date(t.createdAt).getTime();
      return ts >= dayStartMs && ts < dayEndMs;
    });

    const completedSessions = daySessions.filter((s) => s.status === "COMPLETED");
    const completedTasks = allTasks.filter((t) => {
      if (t.status !== "Completed") return false;
      const ts = new Date(taskCompletedTs(t)).getTime();
      return ts >= dayStartMs && ts < dayEndMs;
    });

    const focusMinutes = completedSessions.reduce((sum, s) => sum + s.actualMinutes, 0);

    const estErrors: number[] = [];
    for (const task of completedTasks) {
      const estimate = task.userAdjustedEstimate ?? task.aiEstimatedMinutes;
      if (!estimate || estimate <= 0) continue;
      const sessions = allSessions.filter(
        (s) => s.taskId === task.taskId && s.status === "COMPLETED",
      );
      const actual = sessions.reduce((sum, s) => sum + s.actualMinutes, 0);
      if (actual > 0) estErrors.push(actual - estimate);
    }

    const hasActivity =
      focusMinutes > 0 || completedTasks.length > 0 || dayTasks.length > 0;

    if (hasActivity) {
      const dayKey = new Date(dayStartMs).toISOString().slice(0, 10);
      dayDataMap.set(dayKey, {
        focusMinutes,
        completedTasks: completedTasks.length,
        totalTasks: dayTasks.length,
        sessionDurations: completedSessions.map((s) => s.actualMinutes),
        estimationErrors: estErrors,
      });
    }
  }

  const days = Array.from(dayDataMap.values());
  const dataPoints = days.length;
  const sufficient = dataPoints >= EVIDENCE_THRESHOLDS.MIN_DAYS_FOR_BASELINE;

  if (dataPoints === 0) {
    return {
      windowDays: 7,
      dataPoints: 0,
      sufficient: false,
      avgDailyFocusMinutes: 0,
      avgDailyCompletionRate: 0,
      avgSessionDurationMinutes: 0,
      avgEstimationErrorMinutes: 0,
    };
  }

  const avgDailyFocusMinutes =
    Math.round(mean(days.map((d) => d.focusMinutes)) * 10) / 10;

  const completionRates = days.map((d) =>
    d.totalTasks > 0 ? (d.completedTasks / d.totalTasks) * 100 : 0,
  );
  const avgDailyCompletionRate =
    Math.round(mean(completionRates) * 10) / 10;

  const allDurations = days.flatMap((d) => d.sessionDurations);
  const avgSessionDurationMinutes =
    allDurations.length > 0
      ? Math.round(mean(allDurations) * 10) / 10
      : 0;

  const allErrors = days.flatMap((d) => d.estimationErrors);
  const avgEstimationErrorMinutes =
    allErrors.length > 0 ? Math.round(mean(allErrors) * 10) / 10 : 0;

  return {
    windowDays: 7,
    dataPoints,
    sufficient,
    avgDailyFocusMinutes,
    avgDailyCompletionRate,
    avgSessionDurationMinutes,
    avgEstimationErrorMinutes,
  };
}

// ---------------------------------------------------------------------------
// Baseline comparisons
// ---------------------------------------------------------------------------

export function buildBaselineComparison(
  current: number,
  baseline: number,
): BaselineComparison {
  const delta = current - baseline;
  const deltaPercent =
    baseline !== 0 ? Math.round((delta / Math.abs(baseline)) * 100 * 10) / 10 : 0;
  const direction: "up" | "down" | "flat" =
    Math.abs(delta) < 0.5 ? "flat" : delta > 0 ? "up" : "down";
  return { current, baseline, delta: Math.round(delta * 10) / 10, deltaPercent, direction };
}

// ---------------------------------------------------------------------------
// Top-level aggregator
// ---------------------------------------------------------------------------

export function aggregateMetrics(
  dateStr: string,
  timezone: string,
  allTasks: Task[],
  allSessions: FocusSession[],
): ReportMetrics {
  const forgeOutput = calculateForgeOutput(allTasks, allSessions, dateStr, timezone);
  const executionEfficiency = calculateExecutionEfficiency(allTasks, allSessions);
  const focusBehavior = calculateFocusBehavior(allSessions, allTasks);
  const deadlineBehavior = calculateDeadlineBehavior(allTasks);
  const taskPerformance = calculateTaskPerformance(allTasks, allSessions);
  const personalBaseline = calculateBaseline(allTasks, allSessions, dateStr, timezone);

  const focusMinutesComparison = buildBaselineComparison(
    forgeOutput.totalFocusMinutes,
    personalBaseline.avgDailyFocusMinutes,
  );
  const completionRateComparison = buildBaselineComparison(
    forgeOutput.completionRate,
    personalBaseline.avgDailyCompletionRate,
  );
  const estimationErrorComparison = buildBaselineComparison(
    executionEfficiency.meanEstimationErrorMinutes,
    personalBaseline.avgEstimationErrorMinutes,
  );

  return {
    reportPeriod: dateStr,
    timezone,
    forgeOutput,
    executionEfficiency,
    focusBehavior,
    deadlineBehavior,
    taskPerformance,
    personalBaseline,
    comparisons: {
      focusMinutes: focusMinutesComparison,
      completionRate: completionRateComparison,
      estimationError: estimationErrorComparison,
    },
  };
}

// ---------------------------------------------------------------------------
// Evidence notes builder (for Bedrock prompt)
// ---------------------------------------------------------------------------

export function buildEvidenceNotes(metrics: ReportMetrics): string[] {
  const notes: string[] = [];
  const { forgeOutput, executionEfficiency, focusBehavior, personalBaseline } = metrics;

  if (executionEfficiency.eligibleTaskCount < EVIDENCE_THRESHOLDS.MIN_TASKS_FOR_PATTERN_CLAIM) {
    notes.push(
      `Only ${executionEfficiency.eligibleTaskCount} completed task(s) with estimates — estimation patterns should be treated as early observations.`,
    );
  }

  if (forgeOutput.completedSessions < EVIDENCE_THRESHOLDS.MIN_SESSIONS_FOR_BEHAVIOR_ANALYSIS) {
    notes.push(
      `Only ${forgeOutput.completedSessions} completed session(s) — focus behavior analysis has limited statistical basis.`,
    );
  }

  if (!personalBaseline.sufficient) {
    notes.push(
      `Baseline data covers only ${personalBaseline.dataPoints} of 7 days — baseline comparisons should be treated as indicative, not definitive.`,
    );
  }

  if (focusBehavior.sessionCompletionRate > 0 && forgeOutput.completedSessions === 0) {
    notes.push("No completed sessions found for this period.");
  }

  return notes;
}
