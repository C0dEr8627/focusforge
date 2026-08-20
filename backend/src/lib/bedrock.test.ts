import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  analyzeTaskWithBedrock,
  bedrockClient,
  sanitizeAndParseJson,
  validateAnalysisResult,
} from "./bedrock";

vi.mock("@aws-sdk/client-bedrock-runtime", () => {
  return {
    BedrockRuntimeClient: vi.fn().mockImplementation(function (this: any) {
      this.send = vi.fn();
    }),
    ConverseCommand: vi.fn().mockImplementation(function (this: any, args: any) {
      Object.assign(this, args);
    }),
  };
});

describe("Bedrock Task Analyzer", () => {
  describe("sanitizeAndParseJson", () => {
    it("parses clean JSON string", () => {
      const json = '{"taskType": "Technical", "difficulty": "high"}';
      expect(sanitizeAndParseJson(json)).toEqual({
        taskType: "Technical",
        difficulty: "high",
      });
    });

    it("parses JSON wrapped in markdown code fences with json tag", () => {
      const json = '```json\n{"taskType": "Deep Work", "difficulty": "medium"}\n```';
      expect(sanitizeAndParseJson(json)).toEqual({
        taskType: "Deep Work",
        difficulty: "medium",
      });
    });

    it("parses JSON wrapped in generic markdown code fences", () => {
      const json = '```\n{"taskType": "Research"}\n```';
      expect(sanitizeAndParseJson(json)).toEqual({
        taskType: "Research",
      });
    });

    it("throws error on invalid JSON", () => {
      expect(() => sanitizeAndParseJson("not-a-json")).toThrow();
    });
  });

  describe("validateAnalysisResult", () => {
    it("validates and normalizes valid model response", () => {
      const input = {
        taskType: "Technical Architecture",
        difficulty: "HIGH",
        priority: "HIGH",
        estimatedMinutes: 60,
        reasoning: "Complex infrastructure task requires deep concentration.",
      };

      const result = validateAnalysisResult(input);
      expect(result).toEqual({
        taskType: "Technical Architecture",
        difficulty: "high",
        priority: "high",
        estimatedMinutes: 60,
        reasoning: "Complex infrastructure task requires deep concentration.",
      });
    });

    it("clamps estimatedMinutes to [5, 480]", () => {
      expect(validateAnalysisResult({ estimatedMinutes: 2 }).estimatedMinutes).toBe(30);
      expect(validateAnalysisResult({ estimatedMinutes: 999 }).estimatedMinutes).toBe(480);
      expect(validateAnalysisResult({ estimatedMinutes: 45 }).estimatedMinutes).toBe(45);
    });

    it("fallbacks invalid difficulty and priority to medium", () => {
      const result = validateAnalysisResult({
        difficulty: "impossible",
        priority: "urgent",
      });
      expect(result.difficulty).toBe("medium");
      expect(result.priority).toBe("medium");
    });
  });

  describe("analyzeTaskWithBedrock", () => {
    it("returns success with validated data when ConverseCommand succeeds", async () => {
      const mockResponse = {
        output: {
          message: {
            content: [
              {
                text: JSON.stringify({
                  taskType: "Research",
                  difficulty: "medium",
                  priority: "high",
                  estimatedMinutes: 45,
                  reasoning: "Analyzing market data requires moderate focus.",
                }),
              },
            ],
          },
        },
      };

      vi.spyOn(bedrockClient, "send").mockResolvedValueOnce(mockResponse as any);

      const result = await analyzeTaskWithBedrock("Competitor Research", "2026-09-01");
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.taskType).toBe("Research");
        expect(result.data.estimatedMinutes).toBe(45);
        expect(result.data.difficulty).toBe("medium");
      }
    });

    it("returns failure when Bedrock throws an error", async () => {
      vi.spyOn(bedrockClient, "send").mockRejectedValueOnce(
        new Error("Bedrock model unavailable"),
      );

      const result = await analyzeTaskWithBedrock("Some task");
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain("Bedrock model unavailable");
      }
    });
  });
});
