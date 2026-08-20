import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  validateSlagReportOutput,
  buildSlagReportPrompt,
  generateSlagReportWithBedrock,
  SLAG_REPORT_PROMPT_VERSION,
} from "./slagReport";
import { bedrockClient, sanitizeAndParseJson } from "./bedrock";
import type { ReportMetrics } from "../types/report";

vi.mock("@aws-sdk/client-bedrock-runtime", () => ({
  BedrockRuntimeClient: vi.fn().mockImplementation(function (this: any) {
    this.send = vi.fn();
  }),
  ConverseCommand: vi.fn().mockImplementation(function (this: any, args: any) {
    Object.assign(this, args);
  }),
}));

function makeMinimalMetrics(): ReportMetrics {
  return {
    reportPeriod: "2026-08-20",
    timezone: "UTC",
    forgeOutput: {
      tasksPlanned: 3,
      tasksCompleted: 2,
      tasksCarriedOver: 1,
      overdueTasks: 0,
      completionRate: 66.7,
      totalFocusMinutes: 90,
      completedSessions: 3,
      abandonedSessions: 1,
      avgSessionDurationMinutes: 30,
    },
    executionEfficiency: {
      eligibleTaskCount: 2,
      meanEstimationErrorMinutes: 8,
      medianEstimationErrorMinutes: 8,
      meanAbsoluteErrorMinutes: 8,
      underestimationRate: 100,
      overestimationRate: 0,
      errorByTaskType: {},
      errorByDifficulty: {},
      errorByPriority: {},
      dataPoints: [],
    },
    focusBehavior: {
      avgSessionDurationMinutes: 30,
      medianSessionDurationMinutes: 30,
      longestSessionMinutes: 45,
      sessionCompletionRate: 75,
      sessionAbandonmentRate: 25,
      focusByHour: { 9: 60, 14: 30 },
      focusByTaskType: { Technical: 90 },
      focusByDifficulty: { medium: 90 },
      focusByPriority: { high: 90 },
      durationGroups: [],
    },
    deadlineBehavior: {
      tasksWithDeadline: 1,
      earlyCount: 1,
      onTimeCount: 0,
      lastMinuteCount: 0,
      overdueCount: 0,
      earlyRate: 100,
      onTimeRate: 0,
      lastMinuteRate: 0,
      overdueRate: 0,
      avgRemainingHoursAtCompletion: 30,
      avgDelayHoursAfterDeadline: null,
      thresholds: { earlyHours: 24, lastMinuteHours: 2 },
    },
    taskPerformance: { byType: {}, byDifficulty: {}, byPriority: {} },
    personalBaseline: {
      windowDays: 7,
      dataPoints: 4,
      sufficient: true,
      avgDailyFocusMinutes: 75,
      avgDailyCompletionRate: 60,
      avgSessionDurationMinutes: 28,
      avgEstimationErrorMinutes: 5,
    },
    comparisons: {
      focusMinutes: { current: 90, baseline: 75, delta: 15, deltaPercent: 20, direction: "up" },
      completionRate: { current: 66.7, baseline: 60, delta: 6.7, deltaPercent: 11.2, direction: "up" },
      estimationError: { current: 8, baseline: 5, delta: 3, deltaPercent: 60, direction: "up" },
    },
  };
}

// ---------------------------------------------------------------------------
// validateSlagReportOutput
// ---------------------------------------------------------------------------

describe("validateSlagReportOutput", () => {
  it("accepts valid structured output", () => {
    const input = {
      summary: "A productive day with 2 tasks completed.",
      observations: ["Focus time was above baseline.", "All sessions ran under 45 minutes."],
      patterns: ["Morning sessions tend to be longer."],
      recommendations: ["Consider scheduling deep work before noon."],
    };
    const result = validateSlagReportOutput(input);
    expect(result.summary).toBe(input.summary);
    expect(result.observations).toHaveLength(2);
    expect(result.patterns).toHaveLength(1);
    expect(result.recommendations).toHaveLength(1);
  });

  it("throws when output is not an object", () => {
    expect(() => validateSlagReportOutput("just a string")).toThrow();
    expect(() => validateSlagReportOutput(null)).toThrow();
    expect(() => validateSlagReportOutput([1, 2])).toThrow();
  });

  it("falls back to default summary when summary is missing", () => {
    const result = validateSlagReportOutput({ observations: [], patterns: [], recommendations: [] });
    expect(typeof result.summary).toBe("string");
    expect(result.summary.length).toBeGreaterThan(0);
  });

  it("returns empty arrays for missing observations/patterns/recommendations", () => {
    const result = validateSlagReportOutput({ summary: "OK" });
    expect(result.observations).toEqual([]);
    expect(result.patterns).toEqual([]);
    expect(result.recommendations).toEqual([]);
  });

  it("ignores non-string items in arrays", () => {
    const input = {
      summary: "OK",
      observations: ["valid", 123, null, "also valid"],
      patterns: [],
      recommendations: [],
    };
    const result = validateSlagReportOutput(input);
    expect(result.observations).toEqual(["valid", "also valid"]);
  });

  it("clamps long summary to MAX_SUMMARY_CHARS", () => {
    const longSummary = "x".repeat(500);
    const result = validateSlagReportOutput({ summary: longSummary });
    expect(result.summary.length).toBeLessThanOrEqual(400);
  });

  it("clamps long observation items to 200 chars", () => {
    const longObs = "y".repeat(300);
    const result = validateSlagReportOutput({ summary: "OK", observations: [longObs] });
    expect(result.observations[0].length).toBeLessThanOrEqual(200);
  });

  it("limits observations to 4 items", () => {
    const input = {
      summary: "OK",
      observations: ["a", "b", "c", "d", "e", "f"],
    };
    const result = validateSlagReportOutput(input);
    expect(result.observations).toHaveLength(4);
  });

  it("limits recommendations to 3 items", () => {
    const input = {
      summary: "OK",
      recommendations: ["r1", "r2", "r3", "r4"],
    };
    const result = validateSlagReportOutput(input);
    expect(result.recommendations).toHaveLength(3);
  });

  it("handles markdown-wrapped JSON via sanitizeAndParseJson", () => {
    const raw = '```json\n{"summary":"MD wrapped","observations":[],"patterns":[],"recommendations":[]}\n```';
    const parsed = sanitizeAndParseJson(raw);
    const result = validateSlagReportOutput(parsed);
    expect(result.summary).toBe("MD wrapped");
  });
});

// ---------------------------------------------------------------------------
// buildSlagReportPrompt
// ---------------------------------------------------------------------------

describe("buildSlagReportPrompt", () => {
  it("produces valid JSON string", () => {
    const metrics = makeMinimalMetrics();
    const promptStr = buildSlagReportPrompt(metrics, []);
    expect(() => JSON.parse(promptStr)).not.toThrow();
  });

  it("includes reportPeriod", () => {
    const metrics = makeMinimalMetrics();
    const promptStr = buildSlagReportPrompt(metrics, []);
    const payload = JSON.parse(promptStr);
    expect(payload.reportPeriod).toBe("2026-08-20");
  });

  it("includes promptVersion", () => {
    const metrics = makeMinimalMetrics();
    const promptStr = buildSlagReportPrompt(metrics, []);
    const payload = JSON.parse(promptStr);
    expect(payload.promptVersion).toBe(SLAG_REPORT_PROMPT_VERSION);
  });

  it("includes evidenceNotes", () => {
    const metrics = makeMinimalMetrics();
    const notes = ["Small sample size.", "Baseline insufficient."];
    const promptStr = buildSlagReportPrompt(metrics, notes);
    const payload = JSON.parse(promptStr);
    expect(payload.evidenceNotes).toEqual(notes);
  });

  it("includes forge output metrics", () => {
    const metrics = makeMinimalMetrics();
    const promptStr = buildSlagReportPrompt(metrics, []);
    const payload = JSON.parse(promptStr);
    expect(payload.currentMetrics.forgeOutput.tasksCompleted).toBe(2);
    expect(payload.currentMetrics.forgeOutput.totalFocusMinutes).toBe(90);
  });

  it("includes baseline data when sufficient", () => {
    const metrics = makeMinimalMetrics();
    const promptStr = buildSlagReportPrompt(metrics, []);
    const payload = JSON.parse(promptStr);
    expect(payload.sevenDayBaseline.avgDailyFocusMinutes).toBe(75);
  });

  it("marks baseline as insufficient in prompt when not sufficient", () => {
    const metrics = makeMinimalMetrics();
    metrics.personalBaseline.sufficient = false;
    metrics.personalBaseline.dataPoints = 1;
    const promptStr = buildSlagReportPrompt(metrics, []);
    const payload = JSON.parse(promptStr);
    expect(payload.sevenDayBaseline.note).toMatch(/insufficient/i);
  });
});

// ---------------------------------------------------------------------------
// generateSlagReportWithBedrock
// ---------------------------------------------------------------------------

describe("generateSlagReportWithBedrock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns success with validated data on valid Bedrock response", async () => {
    const mockResponse = {
      output: {
        message: {
          content: [
            {
              text: JSON.stringify({
                summary: "Productive day with good focus.",
                observations: ["Completed 2 of 3 tasks."],
                patterns: [],
                recommendations: ["Maintain morning focus blocks."],
              }),
            },
          ],
        },
      },
    };
    vi.spyOn(bedrockClient, "send").mockResolvedValueOnce(mockResponse as any);

    const result = await generateSlagReportWithBedrock(makeMinimalMetrics(), []);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.summary).toBe("Productive day with good focus.");
      expect(result.data.observations).toHaveLength(1);
    }
  });

  it("returns failure when Bedrock throws", async () => {
    vi.spyOn(bedrockClient, "send").mockRejectedValueOnce(new Error("Bedrock timeout"));

    const result = await generateSlagReportWithBedrock(makeMinimalMetrics(), []);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("Bedrock timeout");
    }
  });

  it("returns failure when Bedrock returns empty output", async () => {
    vi.spyOn(bedrockClient, "send").mockResolvedValueOnce({
      output: { message: { content: [{ text: "" }] } },
    } as any);

    const result = await generateSlagReportWithBedrock(makeMinimalMetrics(), []);
    expect(result.success).toBe(false);
  });

  it("handles markdown-wrapped JSON from Bedrock", async () => {
    const mockResponse = {
      output: {
        message: {
          content: [
            {
              text: '```json\n{"summary":"Wrapped output","observations":["One"],"patterns":[],"recommendations":["Two"]}\n```',
            },
          ],
        },
      },
    };
    vi.spyOn(bedrockClient, "send").mockResolvedValueOnce(mockResponse as any);

    const result = await generateSlagReportWithBedrock(makeMinimalMetrics(), []);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.summary).toBe("Wrapped output");
    }
  });

  it("returns failure on invalid JSON from Bedrock", async () => {
    vi.spyOn(bedrockClient, "send").mockResolvedValueOnce({
      output: { message: { content: [{ text: "not valid json at all" }] } },
    } as any);

    const result = await generateSlagReportWithBedrock(makeMinimalMetrics(), []);
    expect(result.success).toBe(false);
  });
});
