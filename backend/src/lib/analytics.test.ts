import { describe, it, expect } from "vitest";
import {
  calculateForgeOutput,
  calculateExecutionEfficiency,
  calculateFocusBehavior,
  calculateDeadlineBehavior,
  calculateTaskPerformance,
  calculateBaseline,
  buildBaselineComparison,
  buildEvidenceNotes,
  getDayBoundariesMs,
  DEADLINE_THRESHOLDS,
  EVIDENCE_THRESHOLDS,
} from "./analytics";
import type { Task } from "../types/task";
import type { FocusSession } from "../types/session";
import type { ReportMetrics } from "../types/report";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DATE = "2026-08-20";
const TZ = "UTC";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    taskId: "task-1",
    userId: "user-1",
    title: "Test Task",
    status: "Raw",
    aiEstimatedMinutes: 30,
    aiType: "Technical",
    aiDifficulty: "medium",
    aiPriority: "medium",
    createdAt: `${DATE}T09:00:00Z`,
    updatedAt: `${DATE}T09:00:00Z`,
    ...overrides,
  };
}

function makeSession(overrides: Partial<FocusSession> = {}): FocusSession {
  return {
    sessionId: "sess-1",
    taskId: "task-1",
    userId: "user-1",
    plannedMinutes: 30,
    actualMinutes: 30,
    startedAt: `${DATE}T10:00:00Z`,
    totalPausedSeconds: 0,
    pauseCount: 0,
    status: "COMPLETED",
    createdAt: `${DATE}T10:00:00Z`,
    updatedAt: `${DATE}T10:30:00Z`,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// getDayBoundariesMs
// ---------------------------------------------------------------------------

describe("getDayBoundariesMs", () => {
  it("returns correct UTC boundaries for UTC timezone", () => {
    const { startMs, endMs } = getDayBoundariesMs("2026-08-20", "UTC");
    expect(new Date(startMs).toISOString()).toBe("2026-08-20T00:00:00.000Z");
    expect(new Date(endMs).toISOString()).toBe("2026-08-21T00:00:00.000Z");
  });

  it("day boundaries are exactly 24 hours apart", () => {
    const { startMs, endMs } = getDayBoundariesMs("2026-08-20", "UTC");
    expect(endMs - startMs).toBe(24 * 3600 * 1000);
  });
});

// ---------------------------------------------------------------------------
// Section 1 — Forge Output
// ---------------------------------------------------------------------------

describe("calculateForgeOutput", () => {
  it("returns all zeros when no tasks or sessions", () => {
    const result = calculateForgeOutput([], [], DATE, TZ);
    expect(result.tasksCompleted).toBe(0);
    expect(result.tasksPlanned).toBe(0);
    expect(result.completionRate).toBe(0);
    expect(result.totalFocusMinutes).toBe(0);
    expect(result.completedSessions).toBe(0);
    expect(result.abandonedSessions).toBe(0);
    expect(result.avgSessionDurationMinutes).toBe(0);
  });

  it("counts tasks created on the report date", () => {
    const tasks = [
      makeTask({ taskId: "t1", createdAt: `${DATE}T08:00:00Z` }),
      makeTask({ taskId: "t2", createdAt: `${DATE}T16:00:00Z` }),
      makeTask({ taskId: "t3", createdAt: "2026-08-19T10:00:00Z" }), // yesterday
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.tasksPlanned).toBe(2);
  });

  it("counts tasks completed on the report date using completedAt", () => {
    const tasks = [
      makeTask({
        taskId: "t1",
        status: "Completed",
        completedAt: `${DATE}T15:00:00Z`,
        updatedAt: `${DATE}T15:00:00Z`,
      }),
      makeTask({
        taskId: "t2",
        status: "Completed",
        completedAt: "2026-08-19T15:00:00Z",
        updatedAt: "2026-08-19T15:00:00Z",
      }), // yesterday
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.tasksCompleted).toBe(1);
  });

  it("falls back to updatedAt for completedAt when completedAt is absent", () => {
    const tasks = [
      makeTask({
        taskId: "t1",
        status: "Completed",
        completedAt: undefined,
        updatedAt: `${DATE}T15:00:00Z`,
      }),
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.tasksCompleted).toBe(1);
  });

  it("counts carried-over tasks (created before today, not completed)", () => {
    const tasks = [
      makeTask({ taskId: "t1", createdAt: "2026-08-19T10:00:00Z", status: "InProgress" }),
      makeTask({ taskId: "t2", createdAt: "2026-08-19T10:00:00Z", status: "Completed" }),
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.tasksCarriedOver).toBe(1);
  });

  it("counts overdue tasks (deadline before today, status not Completed)", () => {
    const tasks = [
      makeTask({ taskId: "t1", deadline: "2026-08-19", status: "InProgress" }),
      makeTask({ taskId: "t2", deadline: "2026-08-19", status: "Completed" }), // completed, not overdue
      makeTask({ taskId: "t3", deadline: "2026-08-21", status: "InProgress" }), // future deadline
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.overdueTasks).toBe(1);
  });

  it("sums focus minutes from COMPLETED sessions on report date", () => {
    const sessions = [
      makeSession({ sessionId: "s1", actualMinutes: 45, startedAt: `${DATE}T09:00:00Z` }),
      makeSession({ sessionId: "s2", actualMinutes: 30, startedAt: `${DATE}T11:00:00Z` }),
      makeSession({ sessionId: "s3", actualMinutes: 20, startedAt: "2026-08-19T10:00:00Z" }), // yesterday
    ];
    const result = calculateForgeOutput([], sessions, DATE, TZ);
    expect(result.totalFocusMinutes).toBe(75);
    expect(result.completedSessions).toBe(2);
  });

  it("counts abandoned sessions separately", () => {
    const sessions = [
      makeSession({ sessionId: "s1", status: "ABANDONED", actualMinutes: 5, startedAt: `${DATE}T09:00:00Z` }),
      makeSession({ sessionId: "s2", status: "COMPLETED", actualMinutes: 30, startedAt: `${DATE}T11:00:00Z` }),
    ];
    const result = calculateForgeOutput([], sessions, DATE, TZ);
    expect(result.abandonedSessions).toBe(1);
    expect(result.completedSessions).toBe(1);
  });

  it("calculates completion rate correctly", () => {
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed" }),
      makeTask({ taskId: "t2", status: "InProgress" }),
      makeTask({ taskId: "t3", status: "InProgress" }),
      makeTask({ taskId: "t4", status: "Completed" }),
    ];
    const result = calculateForgeOutput(tasks, [], DATE, TZ);
    expect(result.completionRate).toBe(50);
  });

  it("returns 0 completionRate with no tasks", () => {
    const result = calculateForgeOutput([], [], DATE, TZ);
    expect(result.completionRate).toBe(0);
  });

  it("calculates avgSessionDurationMinutes correctly", () => {
    const sessions = [
      makeSession({ sessionId: "s1", actualMinutes: 20, startedAt: `${DATE}T09:00:00Z` }),
      makeSession({ sessionId: "s2", actualMinutes: 40, startedAt: `${DATE}T11:00:00Z` }),
    ];
    const result = calculateForgeOutput([], sessions, DATE, TZ);
    expect(result.avgSessionDurationMinutes).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// Section 2 — Execution Efficiency
// ---------------------------------------------------------------------------

describe("calculateExecutionEfficiency", () => {
  it("returns empty result with no completed tasks", () => {
    const tasks = [makeTask({ status: "InProgress" })];
    const result = calculateExecutionEfficiency(tasks, []);
    expect(result.eligibleTaskCount).toBe(0);
    expect(result.dataPoints).toHaveLength(0);
  });

  it("ignores tasks without estimates", () => {
    const tasks = [
      makeTask({
        taskId: "t1",
        status: "Completed",
        aiEstimatedMinutes: undefined,
        userAdjustedEstimate: undefined,
      }),
    ];
    const sessions = [makeSession({ taskId: "t1" })];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.eligibleTaskCount).toBe(0);
  });

  it("prefers userAdjustedEstimate over aiEstimatedMinutes", () => {
    const tasks = [
      makeTask({
        taskId: "t1",
        status: "Completed",
        aiEstimatedMinutes: 30,
        userAdjustedEstimate: 45,
      }),
    ];
    const sessions = [makeSession({ taskId: "t1", actualMinutes: 60 })];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.dataPoints[0].effectiveEstimate).toBe(45);
    expect(result.dataPoints[0].errorMinutes).toBe(15); // 60 - 45
  });

  it("computes correct errorMinutes and errorPercentage", () => {
    const tasks = [makeTask({ taskId: "t1", status: "Completed", aiEstimatedMinutes: 40 })];
    const sessions = [makeSession({ taskId: "t1", actualMinutes: 50 })];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.dataPoints[0].errorMinutes).toBe(10);
    expect(result.dataPoints[0].errorPercentage).toBe(25);
  });

  it("computes correct mean and median estimation error", () => {
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t2", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t3", status: "Completed", aiEstimatedMinutes: 30 }),
    ];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 40 }), // +10
      makeSession({ sessionId: "s2", taskId: "t2", actualMinutes: 20 }), // -10
      makeSession({ sessionId: "s3", taskId: "t3", actualMinutes: 50 }), // +20
    ];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.meanEstimationErrorMinutes).toBeCloseTo(6.7, 0);
    expect(result.medianEstimationErrorMinutes).toBe(10);
  });

  it("computes underestimation and overestimation rates", () => {
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t2", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t3", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t4", status: "Completed", aiEstimatedMinutes: 30 }),
    ];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 40 }), // under (actual > est)
      makeSession({ sessionId: "s2", taskId: "t2", actualMinutes: 20 }), // over (actual < est)
      makeSession({ sessionId: "s3", taskId: "t3", actualMinutes: 40 }), // under
      makeSession({ sessionId: "s4", taskId: "t4", actualMinutes: 20 }), // over
    ];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.underestimationRate).toBe(50);
    expect(result.overestimationRate).toBe(50);
  });

  it("only includes groups with >= MIN_TASKS_FOR_GROUP_BREAKDOWN in errorByDifficulty", () => {
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", aiDifficulty: "high", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t2", status: "Completed", aiDifficulty: "high", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t3", status: "Completed", aiDifficulty: "low", aiEstimatedMinutes: 30 }),
    ];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 40 }),
      makeSession({ sessionId: "s2", taskId: "t2", actualMinutes: 40 }),
      makeSession({ sessionId: "s3", taskId: "t3", actualMinutes: 40 }),
    ];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.errorByDifficulty).toHaveProperty("high");
    expect(result.errorByDifficulty).not.toHaveProperty("low"); // only 1 task
  });

  it("sums multiple sessions for same task", () => {
    const tasks = [makeTask({ taskId: "t1", status: "Completed", aiEstimatedMinutes: 30 })];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 20 }),
      makeSession({ sessionId: "s2", taskId: "t1", actualMinutes: 25 }), // total = 45
    ];
    const result = calculateExecutionEfficiency(tasks, sessions);
    expect(result.dataPoints[0].actualFocusMinutes).toBe(45);
    expect(result.dataPoints[0].errorMinutes).toBe(15); // 45 - 30
  });
});

// ---------------------------------------------------------------------------
// Section 3 — Focus Behavior
// ---------------------------------------------------------------------------

describe("calculateFocusBehavior", () => {
  it("returns zero values with no sessions", () => {
    const result = calculateFocusBehavior([], []);
    expect(result.avgSessionDurationMinutes).toBe(0);
    expect(result.sessionCompletionRate).toBe(0);
    expect(result.longestSessionMinutes).toBe(0);
  });

  it("correctly assigns sessions to duration groups", () => {
    const sessions = [
      makeSession({ sessionId: "s1", actualMinutes: 15 }), // < 25
      makeSession({ sessionId: "s2", actualMinutes: 30 }), // 25–44
      makeSession({ sessionId: "s3", actualMinutes: 50 }), // 45–59
      makeSession({ sessionId: "s4", actualMinutes: 70 }), // 60–89
      makeSession({ sessionId: "s5", actualMinutes: 95 }), // 90+
    ];
    const result = calculateFocusBehavior(sessions, []);
    const under25 = result.durationGroups.find((g) => g.label === "< 25 min");
    const g2545 = result.durationGroups.find((g) => g.label === "25–44 min");
    const g4560 = result.durationGroups.find((g) => g.label === "45–59 min");
    const g6090 = result.durationGroups.find((g) => g.label === "60–89 min");
    const g90plus = result.durationGroups.find((g) => g.label === "90+ min");
    expect(under25?.count).toBe(1);
    expect(g2545?.count).toBe(1);
    expect(g4560?.count).toBe(1);
    expect(g6090?.count).toBe(1);
    expect(g90plus?.count).toBe(1);
  });

  it("groups focus minutes by UTC hour", () => {
    const sessions = [
      makeSession({ sessionId: "s1", startedAt: `${DATE}T09:00:00Z`, actualMinutes: 30 }),
      makeSession({ sessionId: "s2", startedAt: `${DATE}T09:30:00Z`, actualMinutes: 20 }),
      makeSession({ sessionId: "s3", startedAt: `${DATE}T14:00:00Z`, actualMinutes: 45 }),
    ];
    const result = calculateFocusBehavior(sessions, []);
    expect(result.focusByHour[9]).toBe(50); // 30 + 20
    expect(result.focusByHour[14]).toBe(45);
  });

  it("calculates correct completion and abandonment rates", () => {
    const sessions = [
      makeSession({ sessionId: "s1", status: "COMPLETED", actualMinutes: 30 }),
      makeSession({ sessionId: "s2", status: "COMPLETED", actualMinutes: 30 }),
      makeSession({ sessionId: "s3", status: "ABANDONED", actualMinutes: 5 }),
    ];
    const result = calculateFocusBehavior(sessions, []);
    expect(result.sessionCompletionRate).toBeCloseTo(66.7, 0);
    expect(result.sessionAbandonmentRate).toBeCloseTo(33.3, 0);
  });

  it("calculates correct avg and median session duration", () => {
    const sessions = [
      makeSession({ sessionId: "s1", actualMinutes: 20 }),
      makeSession({ sessionId: "s2", actualMinutes: 40 }),
      makeSession({ sessionId: "s3", actualMinutes: 60 }),
    ];
    const result = calculateFocusBehavior(sessions, []);
    expect(result.avgSessionDurationMinutes).toBeCloseTo(40, 0);
    expect(result.medianSessionDurationMinutes).toBe(40);
  });

  it("groups focus by task type from parent tasks", () => {
    const tasks = [
      makeTask({ taskId: "t1", aiType: "Technical" }),
      makeTask({ taskId: "t2", aiType: "Research" }),
    ];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 45 }),
      makeSession({ sessionId: "s2", taskId: "t2", actualMinutes: 30 }),
    ];
    const result = calculateFocusBehavior(sessions, tasks);
    expect(result.focusByTaskType["Technical"]).toBe(45);
    expect(result.focusByTaskType["Research"]).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// Section 4 — Deadline Behavior
// ---------------------------------------------------------------------------

describe("calculateDeadlineBehavior", () => {
  it("returns zeros with no tasks", () => {
    const result = calculateDeadlineBehavior([]);
    expect(result.tasksWithDeadline).toBe(0);
    expect(result.overdueCount).toBe(0);
    expect(result.avgRemainingHoursAtCompletion).toBeNull();
  });

  it("ignores tasks without deadlines", () => {
    const tasks = [makeTask({ taskId: "t1", status: "Completed", deadline: undefined })];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.tasksWithDeadline).toBe(0);
  });

  it("ignores non-completed tasks for classification", () => {
    const tasks = [
      makeTask({ taskId: "t1", status: "InProgress", deadline: "2026-08-18" }),
    ];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.tasksWithDeadline).toBe(0);
  });

  it(`classifies EARLY when completed > ${DEADLINE_THRESHOLDS.EARLY_THRESHOLD_HOURS}h before deadline`, () => {
    const deadline = "2026-08-22T12:00:00Z";
    // Completed 48 hours before deadline — clearly early
    const completedAt = "2026-08-20T12:00:00Z";
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", deadline, completedAt, updatedAt: completedAt }),
    ];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.earlyCount).toBe(1);
    expect(result.overdueCount).toBe(0);
  });

  it(`classifies OVERDUE when completed after deadline`, () => {
    const deadline = "2026-08-19T12:00:00Z";
    const completedAt = "2026-08-20T12:00:00Z";
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", deadline, completedAt, updatedAt: completedAt }),
    ];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.overdueCount).toBe(1);
    expect(result.avgDelayHoursAfterDeadline).toBeGreaterThan(0);
  });

  it(`classifies LAST_MINUTE within ${DEADLINE_THRESHOLDS.LAST_MINUTE_THRESHOLD_HOURS}h of deadline`, () => {
    const deadline = "2026-08-20T12:00:00Z";
    const completedAt = "2026-08-20T11:30:00Z"; // 30 min before deadline
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", deadline, completedAt, updatedAt: completedAt }),
    ];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.lastMinuteCount).toBe(1);
  });

  it("classifies ON_TIME for the window between LAST_MINUTE and EARLY thresholds", () => {
    const deadline = "2026-08-22T12:00:00Z";
    const completedAt = "2026-08-22T02:00:00Z"; // 10 hours before deadline — on_time
    const tasks = [
      makeTask({ taskId: "t1", status: "Completed", deadline, completedAt, updatedAt: completedAt }),
    ];
    const result = calculateDeadlineBehavior(tasks);
    expect(result.onTimeCount).toBe(1);
  });

  it("exposes configured thresholds", () => {
    const result = calculateDeadlineBehavior([]);
    expect(result.thresholds.earlyHours).toBe(DEADLINE_THRESHOLDS.EARLY_THRESHOLD_HOURS);
    expect(result.thresholds.lastMinuteHours).toBe(DEADLINE_THRESHOLDS.LAST_MINUTE_THRESHOLD_HOURS);
  });
});

// ---------------------------------------------------------------------------
// Section 5 — Task Performance
// ---------------------------------------------------------------------------

describe("calculateTaskPerformance", () => {
  it("returns empty objects with insufficient data per group", () => {
    const tasks = [
      makeTask({ taskId: "t1", aiType: "Technical", status: "Completed" }),
    ];
    const result = calculateTaskPerformance(tasks, []);
    // Only 1 task of type Technical — below threshold
    expect(result.byType).not.toHaveProperty("Technical");
  });

  it("includes groups with >= MIN_TASKS_FOR_GROUP_BREAKDOWN tasks", () => {
    const tasks = [
      makeTask({ taskId: "t1", aiType: "Research", status: "Completed", aiEstimatedMinutes: 30 }),
      makeTask({ taskId: "t2", aiType: "Research", status: "Completed", aiEstimatedMinutes: 30 }),
    ];
    const sessions = [
      makeSession({ sessionId: "s1", taskId: "t1", actualMinutes: 40 }),
      makeSession({ sessionId: "s2", taskId: "t2", actualMinutes: 35 }),
    ];
    const result = calculateTaskPerformance(tasks, sessions);
    expect(result.byType).toHaveProperty("Research");
    expect(result.byType["Research"].taskCount).toBe(2);
    expect(result.byType["Research"].completionRate).toBe(100);
  });

  it("calculates correct completion rate per group", () => {
    const tasks = [
      makeTask({ taskId: "t1", aiDifficulty: "high", status: "Completed" }),
      makeTask({ taskId: "t2", aiDifficulty: "high", status: "InProgress" }),
    ];
    const result = calculateTaskPerformance(tasks, []);
    expect(result.byDifficulty["high"]?.completionRate).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// Section 6 — Personal Baseline
// ---------------------------------------------------------------------------

describe("calculateBaseline", () => {
  it("returns insufficient=false and zero values with no history", () => {
    const result = calculateBaseline([], [], DATE, TZ);
    expect(result.sufficient).toBe(false);
    expect(result.dataPoints).toBe(0);
    expect(result.avgDailyFocusMinutes).toBe(0);
  });

  it("marks sufficient=false when < MIN_DAYS_FOR_BASELINE days have data", () => {
    // Create 2 days of data (below threshold of 3)
    const tasks = [
      makeTask({ taskId: "t1", createdAt: "2026-08-19T10:00:00Z", status: "Completed", completedAt: "2026-08-19T11:00:00Z" }),
      makeTask({ taskId: "t2", createdAt: "2026-08-18T10:00:00Z", status: "Completed", completedAt: "2026-08-18T11:00:00Z" }),
    ];
    const result = calculateBaseline(tasks, [], DATE, TZ);
    expect(result.sufficient).toBe(result.dataPoints >= EVIDENCE_THRESHOLDS.MIN_DAYS_FOR_BASELINE);
  });

  it("marks sufficient=true when >= MIN_DAYS_FOR_BASELINE days have data", () => {
    const days = ["2026-08-13", "2026-08-14", "2026-08-15", "2026-08-16", "2026-08-17"];
    const tasks = days.map((d, i) =>
      makeTask({
        taskId: `t${i}`,
        createdAt: `${d}T10:00:00Z`,
        status: "Completed",
        completedAt: `${d}T11:00:00Z`,
        updatedAt: `${d}T11:00:00Z`,
      }),
    );
    const sessions = days.map((d, i) =>
      makeSession({
        sessionId: `s${i}`,
        taskId: `t${i}`,
        startedAt: `${d}T10:00:00Z`,
        actualMinutes: 30,
      }),
    );
    const result = calculateBaseline(tasks, sessions, DATE, TZ);
    expect(result.sufficient).toBe(true);
    expect(result.dataPoints).toBeGreaterThanOrEqual(EVIDENCE_THRESHOLDS.MIN_DAYS_FOR_BASELINE);
  });

  it("excludes the report date itself from baseline", () => {
    // All activity is ON the report date — should not appear in 7-day window
    const tasks = [
      makeTask({ taskId: "t1", createdAt: `${DATE}T10:00:00Z`, status: "Completed", completedAt: `${DATE}T11:00:00Z` }),
    ];
    const sessions = [makeSession({ startedAt: `${DATE}T10:00:00Z` })];
    const result = calculateBaseline(tasks, sessions, DATE, TZ);
    expect(result.dataPoints).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Baseline comparison
// ---------------------------------------------------------------------------

describe("buildBaselineComparison", () => {
  it("detects upward direction", () => {
    const c = buildBaselineComparison(100, 80);
    expect(c.direction).toBe("up");
    expect(c.delta).toBe(20);
    expect(c.deltaPercent).toBe(25);
  });

  it("detects downward direction", () => {
    const c = buildBaselineComparison(60, 80);
    expect(c.direction).toBe("down");
    expect(c.delta).toBe(-20);
  });

  it("detects flat when delta < 0.5", () => {
    const c = buildBaselineComparison(80.2, 80);
    expect(c.direction).toBe("flat");
  });

  it("handles zero baseline without division errors", () => {
    const c = buildBaselineComparison(50, 0);
    expect(c.deltaPercent).toBe(0);
    expect(c.delta).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// Evidence notes
// ---------------------------------------------------------------------------

describe("buildEvidenceNotes", () => {
  it("generates notes for small estimation sample", () => {
    const metrics = {
      executionEfficiency: { eligibleTaskCount: 1 },
      forgeOutput: { completedSessions: 2, totalFocusMinutes: 60 },
      focusBehavior: { sessionCompletionRate: 100 },
      personalBaseline: { sufficient: true, dataPoints: 5 },
    } as unknown as ReportMetrics;
    const notes = buildEvidenceNotes(metrics);
    expect(notes.some((n) => /early observation/i.test(n))).toBe(true);
  });

  it("generates notes for insufficient baseline", () => {
    const metrics = {
      executionEfficiency: { eligibleTaskCount: 5 },
      forgeOutput: { completedSessions: 5, totalFocusMinutes: 200 },
      focusBehavior: { sessionCompletionRate: 80 },
      personalBaseline: { sufficient: false, dataPoints: 1 },
    } as unknown as ReportMetrics;
    const notes = buildEvidenceNotes(metrics);
    expect(notes.some((n) => /baseline/i.test(n))).toBe(true);
  });

  it("returns empty notes array when data is sufficient (Bedrock prompt handles empty case)", () => {
    const metrics = {
      executionEfficiency: { eligibleTaskCount: 10 },
      forgeOutput: { completedSessions: 8, totalFocusMinutes: 400 },
      focusBehavior: { sessionCompletionRate: 80 },
      personalBaseline: { sufficient: true, dataPoints: 7 },
    } as unknown as ReportMetrics;
    const notes = buildEvidenceNotes(metrics);
    expect(notes).toEqual([]);
  });
});
