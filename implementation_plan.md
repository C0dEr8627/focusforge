# FocusForge — Implementation Plan

---

## Phases 1–4 (Completed and Deployed)

- Phase 1: React + TypeScript + Cognito authentication
- Phase 2: API Gateway + Lambda + DynamoDB Task CRUD
- Phase 3: Amazon Bedrock Task Analyzer (Nova Lite)
- Phase 4: Focus Chamber + Focus Sessions (ACTIVE/PAUSED/COMPLETED/ABANDONED)

Deployed stack: `FocusForgeStack` (ap-south-1)
API: `https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod`
Table: `FocusForgeTable`
Lambda: `FocusForgeTaskHandler`
User Pool: `ap-south-1_l7Icx8nhX`

---

## Phase 5 — Slag Report & Productivity Analytics

### 5.0 Observations from Codebase Inspection

Before any planning, the following was verified by reading every relevant file:

**Existing DynamoDB access patterns (confirmed from code):**
- `PK=USER#<sub> SK=TASK#<taskId>` — Task items
- `PK=USER#<sub> SK=SESSION#<sessionId>` — Session items
- No GSI defined in the CDK stack
- All queries today use `begins_with(SK, "TASK#")` or `begins_with(SK, "SESSION#")`

**Existing Lambda handler (tasks.ts):**
- Single function, single file, route-dispatched
- Already handles sessions and tasks
- Bedrock integration via `analyzeTaskWithBedrock` in `lib/bedrock.ts`
- Auth via `getUserIdFromEvent` → `event.requestContext.authorizer.claims.sub`

**Existing Bedrock integration:**
- Model: `apac.amazon.nova-lite-v1:0`
- IAM permission: `bedrock:InvokeModel` only (not `bedrock:InvokeModelWithResponseStream`)
- `ConverseCommand` pattern with system prompt + user message
- Structured JSON output with sanitize/validate pipeline

**Existing API routes (all in FocusForgeApi):**
- Tasks: POST/GET /tasks, GET/PATCH/DELETE /tasks/{taskId}, POST /tasks/{taskId}/analyze
- Sessions: POST/GET /tasks/{taskId}/sessions, GET/PATCH /sessions/{sessionId}, GET /sessions

**Existing frontend:**
- `ReportPage.tsx` — placeholder only (4 static MetricCards + static text)
- No report API calls exist in `api.ts`
- No chart library installed (only Tailwind + React)
- Design system: Tailwind custom colors (forge-black, forge-iron, forge-copper, forge-ember, forge-steel, forge-ash, forge-coal, forge-success)
- Component library: `MetricCard`, `SectionHeader` — both simple and extensible

**Spec file status:**
- `docs/13-slag-report-specification.md` exists but is nearly empty — only header + pipeline text
- The Phase 5 prompt itself is the authoritative specification

**Confirmed conflicts / gaps:**
1. `docs/06-api-design.md` defines `POST /reports/daily` and `GET /reports/{date}` — this conflicts slightly with the prompt's suggestion of `GET /reports/daily` and `GET /reports/daily/{date}`. Resolution is documented in section 5.4.
2. No chart library is available. SVG-based inline charts using Tailwind will be used rather than adding a dependency. Simple bar charts, sparklines, and gauge rings can be built with inline SVG — matching the existing Focus Chamber timer pattern.
3. The `FocusSession` type in `domain.ts` includes `totalPausedSeconds` and `actualMinutes` — both are present and reliable for time calculations.
4. Tasks have `aiEstimatedMinutes` (Bedrock output) and `userAdjustedEstimate` (user override). The estimation error analysis must use `userAdjustedEstimate` if set, otherwise fall back to `aiEstimatedMinutes`.
5. Lambda timeout is currently 15 seconds. Report generation (scan + Bedrock call) may approach this for users with large history. Timeout must be increased to 29 seconds for the report Lambda path.
6. No `deadline` format is enforced — tasks may have no deadline. Deadline behavior analysis must handle null/missing deadlines gracefully.

---

### 5.1 Required Metrics

All metrics are deterministic (calculated in application code, not by Bedrock).

#### 5.1.1 Forge Output (Section 1)

| Metric | Source |
|---|---|
| tasksPlanned | COUNT tasks where `createdAt` within report period |
| tasksCompleted | COUNT tasks where `status = "Completed"` AND `updatedAt` within report period |
| tasksCancelled | COUNT tasks where `status = "Delayed"` OR `"Incomplete"` AND `updatedAt` within report period |
| completionRate | `tasksCompleted / (tasksCompleted + tasksCancelled + activeTaskCount) × 100` |
| totalFocusMinutes | SUM `actualMinutes` across COMPLETED sessions within report period |
| completedSessions | COUNT sessions where `status = "COMPLETED"` within report period |
| abandonedSessions | COUNT sessions where `status = "ABANDONED"` within report period |
| avgSessionDurationMinutes | `totalFocusMinutes / completedSessions` (guard division by zero) |
| tasksCarriedOver | COUNT tasks with status NOT "Completed"/"Deleted" created before report period start |
| overdueTasks | COUNT tasks where `deadline < reportDate` AND status NOT "Completed" |

**Report period for "daily report":** calendar day in the user's local date (sent as a parameter from the frontend). Since Lambda has no timezone info, the frontend sends `date=YYYY-MM-DD` and the Lambda uses UTC-day boundaries derived from that date string.

#### 5.1.2 Execution Efficiency (Section 2)

Eligible task = task with `status = "Completed"` AND at least one COMPLETED session AND (`aiEstimatedMinutes > 0` OR `userAdjustedEstimate > 0`).

For each eligible task:
```
effectiveEstimate = userAdjustedEstimate ?? aiEstimatedMinutes
actualFocusMinutes = SUM(actualMinutes for COMPLETED sessions of this task)
errorMinutes = actualFocusMinutes - effectiveEstimate
errorPercentage = ((actualFocusMinutes - effectiveEstimate) / effectiveEstimate) × 100
```

Aggregate:
- `meanEstimationError` — arithmetic mean of `errorMinutes`
- `medianEstimationError` — median of `errorMinutes`
- `meanAbsoluteError` — mean of `|errorMinutes|`
- `underestimationRate` — percentage of eligible tasks where `errorMinutes > 0`
- `overestimationRate` — percentage of eligible tasks where `errorMinutes < 0`
- `errorByTaskType` — group by `aiType`, compute mean error per group (only if ≥ 2 tasks per group)
- `errorByDifficulty` — group by `aiDifficulty`, compute mean error per group
- `errorByPriority` — group by `aiPriority`, compute mean error per group

Minimum evidence rule: a group must have ≥ 2 tasks before reporting a breakdown metric.

#### 5.1.3 Focus Behavior (Section 3)

Source: all sessions (any period, for pattern analysis; current period for metrics).

- `avgSessionDuration` — mean of `actualMinutes` for COMPLETED sessions
- `medianSessionDuration` — median of `actualMinutes` for COMPLETED sessions
- `longestSession` — max `actualMinutes`
- `pauseFrequency` — mean number of pause events per session (requires `totalPausedSeconds > 0` as proxy; exact count not stored — see gap note below)
- `avgPauseDuration` — `totalPausedSeconds / pauseCount` per session; we approximate from stored `totalPausedSeconds`
- `sessionCompletionRate` — `COMPLETED / (COMPLETED + ABANDONED) × 100`
- `sessionAbandonmentRate` — inverse
- `focusByHour` — group sessions by `startedAt` hour (0–23), sum `actualMinutes`
- `focusByTaskType` — group by `aiType` of parent task
- `focusByDifficulty` — group by `aiDifficulty`
- `focusByPriority` — group by `aiPriority`
- `sessionDurationGroups` — count sessions per bracket: `<25`, `25–44`, `45–59`, `60–89`, `90+` with completion rate per bracket

**Gap:** The current session model stores `totalPausedSeconds` but not `pauseCount`. Lambda cannot derive exact pause count from the stored data. Options:
1. Use `totalPausedSeconds > 0` as a binary "paused at least once" indicator — acceptable proxy
2. Add `pauseCount` field to session records in Phase 5 (minimal schema change, backward compatible since it defaults to 0 for old records)

**Decision: add `pauseCount` to the session update logic during Phase 5.** This is a non-breaking additive change. Old sessions without `pauseCount` will be treated as 0.

#### 5.1.4 Deadline Behavior (Section 4)

**Configurable thresholds** (stored as constants in application code, documented here):

```typescript
const DEADLINE_THRESHOLDS = {
  // A task completed more than EARLY_THRESHOLD_HOURS before deadline = "early"
  EARLY_THRESHOLD_HOURS: 24,
  // A task completed within LAST_MINUTE_THRESHOLD_HOURS of deadline = "last_minute"
  LAST_MINUTE_THRESHOLD_HOURS: 2,
  // A task completed after deadline = "overdue"
  // Everything in between = "on_time"
} as const;
```

Classification (applied to tasks with both `deadline` and a completion timestamp):
- `EARLY`: `completedAt ≤ deadline - 24h`
- `ON_TIME`: `deadline - 24h < completedAt ≤ deadline - 2h`
- `LAST_MINUTE`: `deadline - 2h < completedAt ≤ deadline`
- `OVERDUE`: `completedAt > deadline`

"completedAt" = `updatedAt` timestamp when status changed to "Completed" (this is the only available signal; tasks don't have a separate `completedAt` field).

Metrics:
- `earlyCompletionRate`, `onTimeRate`, `lastMinuteRate`, `overdueRate`
- `avgRemainingHoursAtCompletion` — for EARLY/ON_TIME/LAST_MINUTE tasks
- `avgDelayHoursAfterDeadline` — for OVERDUE tasks
- `carryOverRate` — tasks not completed by EOD of their creation date

**Gap:** There is no `completedAt` field separate from `updatedAt`. If a task status was changed to "Completed" then later changed back and re-completed, `updatedAt` reflects the last change only. This is an acceptable limitation for MVP; it will be documented in the report's evidence note.

#### 5.1.5 Task Performance (Section 5)

For each `aiType`, `aiDifficulty`, and `aiPriority` value:

- `taskCount`
- `completionRate`
- `avgFocusMinutes`
- `avgEstimationError`
- `avgSessionsRequired` — mean number of COMPLETED sessions per task
- `abandonmentRate`

Only reported when `taskCount ≥ 2` (minimum evidence rule).

#### 5.1.6 Personal Baseline (Section 6)

Baseline window: last 7 calendar days (excluding today for daily report).

- `baselineFocusMinutes` — daily average over 7-day window
- `baselineCompletionRate` — daily average
- `baselineAvgSessionDuration`
- `baselineEstimationError`

Comparisons (today vs. 7-day average):
- `focusMinutesDelta` and `focusMinutesDeltaPercent`
- `completionRateDelta`
- `estimationErrorDelta`

If < 3 days of data exist in the 7-day window, the baseline is marked `insufficient` and comparisons are suppressed.

---

### 5.2 Data Sources

All data comes from `FocusForgeTable` using the existing access patterns:

**Tasks (for report period):**
```
Query: PK = "USER#<sub>", begins_with(SK, "TASK#")
Filter (in application): updatedAt or createdAt within report period
```

**Sessions (for report period):**
```
Query: PK = "USER#<sub>", begins_with(SK, "SESSION#")
Filter (in application): startedAt within report period
```

**Historical data (for 7-day baseline):**
- Same queries without date filter, then group by calendar date in application code
- This is a full-table scan per user, which is acceptable given single-user isolation and typical task counts

**Persisted reports (for GET):**
```
PK = "USER#<sub>", SK = "REPORT#DAILY#<YYYY-MM-DD>"
```

No new GSIs are required. All queries use the existing PK + SK begins_with pattern.

---

### 5.3 Deterministic Calculation Layer

A new file: `backend/src/lib/analytics.ts`

Responsibilities:
- Accept raw `Task[]` and `FocusSession[]` arrays
- Return a typed `ReportMetrics` object
- Pure functions — no DynamoDB or Bedrock calls
- Fully unit-testable

Key exported functions:
```typescript
calculateForgeOutput(tasks: Task[], sessions: FocusSession[], date: string): ForgeOutput
calculateExecutionEfficiency(tasks: Task[], sessions: FocusSession[]): ExecutionEfficiency
calculateFocusBehavior(sessions: FocusSession[], tasks: Task[]): FocusBehavior
calculateDeadlineBehavior(tasks: Task[]): DeadlineBehavior
calculateTaskPerformance(tasks: Task[], sessions: FocusSession[]): TaskPerformance
calculateBaseline(tasks: Task[], sessions: FocusSession[], date: string): PersonalBaseline
aggregateMetrics(date: string, tasks: Task[], sessions: FocusSession[]): ReportMetrics
```

---

### 5.4 Bedrock Input / Output Design

#### Input structure (sent to Bedrock)

Bedrock receives only the pre-calculated metrics — not raw records.

```json
{
  "reportPeriod": "2026-08-20",
  "promptVersion": "v1",
  "currentMetrics": {
    "forgeOutput": { "tasksCompleted": 3, "completionRate": 75, "totalFocusMinutes": 112 },
    "executionEfficiency": {
      "eligibleTasks": 2,
      "meanEstimationError": 8.5,
      "underestimationRate": 60,
      "errorByDifficulty": { "high": 14.2, "medium": 2.8 }
    },
    "focusBehavior": {
      "avgSessionDuration": 37,
      "sessionCompletionRate": 85,
      "focusByHour": { "9": 45, "10": 30, "14": 37 }
    },
    "deadlineBehavior": {
      "overdueRate": 25,
      "lastMinuteRate": 40
    },
    "taskPerformance": {
      "byType": { "Research": { "count": 3, "completionRate": 67 } }
    }
  },
  "sevenDayBaseline": {
    "avgDailyFocusMinutes": 95,
    "avgCompletionRate": 68,
    "dataPoints": 5
  },
  "evidenceNotes": [
    "Only 2 completed tasks with estimates — estimation patterns should be treated as early observations.",
    "Deadline data available for 3 of 4 tasks."
  ]
}
```

Confidence levels are calculated in application code and passed as `evidenceNotes` to guide the model.

#### Output structure (expected from Bedrock)

```json
{
  "summary": "string (2–3 sentences, factual, based on metrics)",
  "observations": ["string", "string"],
  "patterns": ["string"],
  "recommendations": ["string", "string"]
}
```

Field constraints:
- `summary`: max 300 chars
- `observations`: 1–4 items, each max 200 chars
- `patterns`: 0–3 items (suppressed if insufficient evidence)
- `recommendations`: 1–3 items, each max 200 chars

All fields are validated before storage. If Bedrock output fails validation, the report is stored with `aiStatus: "FAILED"` and the deterministic metrics are still returned.

#### System prompt (versioned `SLAG_REPORT_PROMPT_V1`)

```
You are the FocusForge Slag Report AI.
Your role is to interpret pre-calculated productivity metrics and produce structured observations.

Rules:
1. Base all observations strictly on the provided metrics.
2. If sample size is small (noted in evidenceNotes), qualify observations with phrases like "Early observation:" or "Based on limited data:".
3. Patterns should only be stated when there is repeated evidence across multiple sessions or tasks.
4. Do NOT produce arbitrary "productivity scores".
5. Do NOT make psychological or medical claims.
6. Do NOT invent metrics not present in the input.
7. Return ONLY valid JSON matching the required schema.
8. Keep language factual, direct, and actionable.

Required output schema:
{
  "summary": "string",
  "observations": ["string"],
  "patterns": ["string"],
  "recommendations": ["string"]
}
```

This prompt is stored as a named constant `SLAG_REPORT_PROMPT_V1` in `backend/src/lib/bedrock.ts` (or a new `backend/src/lib/slagReport.ts`).

---

### 5.5 Report Persistence Strategy

**Decision: persist generated reports in DynamoDB.**

Rationale:
- Avoids re-invoking Bedrock every time the report page loads
- Provides a stable historical record
- Allows re-generation on demand
- Consistent with single-table design already in use

**DynamoDB item schema:**

```
PK = "USER#<userId>"
SK = "REPORT#DAILY#<YYYY-MM-DD>"
type = "REPORT"
reportId = UUID
reportPeriod = "2026-08-20"
reportType = "DAILY"
promptVersion = "v1"
generatedAt = ISO timestamp
metrics = { ... } (full ReportMetrics object)
aiOutput = { summary, observations, patterns, recommendations }
aiStatus = "COMPLETED" | "FAILED"
```

**Caching logic:**
- `GET /reports/daily/{date}` → check for existing `REPORT#DAILY#<date>` item; if found, return it
- `POST /reports/daily` with body `{ date: "YYYY-MM-DD" }` → always regenerates; overwrites existing item
- The frontend uses `GET` first; if 404 it triggers `POST`
- A `?force=true` query param on `GET` also triggers regeneration (for the UI "Regenerate" button)

This avoids repeated Bedrock calls for the same day while allowing explicit refresh.

---

### 5.6 API Design

**Decision:** Align with the existing `docs/06-api-design.md` direction (`POST /reports/daily` + `GET /reports/{date}`) but extend it with the cleaner REST pattern from the prompt, because the date-in-path GET is more RESTful and consistent with the session pattern.

Final routes:

```
POST /reports/daily
  Body: { "date": "YYYY-MM-DD" }
  Response: 201 { report: SlagReport }
  Behavior: generate (or regenerate) report for given date

GET /reports/daily/{date}
  Path param: date = YYYY-MM-DD
  Response: 200 { report: SlagReport } | 404 { message: "..." }
  Behavior: return cached report if exists

GET /reports/daily/{date}?force=true
  Behavior: regenerate and overwrite
```

Future routes (not implemented in Phase 5):
```
GET /reports/weekly/{weekStartDate}
GET /reports/monthly/{yearMonth}
```

Authentication: same Cognito Bearer token pattern as all other routes.
User isolation: `userId` always from `event.requestContext.authorizer.claims.sub`.

---

### 5.7 Lambda / Handler Changes

**Option considered:** New Lambda function vs. extending `FocusForgeTaskHandler`.

**Decision: extend the existing `FocusForgeTaskHandler`.** 

Rationale:
- CDK already bundles the handler from `backend/src/handlers/tasks.ts`
- A single Lambda avoids managing a second function, log group, and IAM role
- The handler is already route-dispatched; adding `/reports` routes follows the established pattern
- The Lambda timeout increase to 29 seconds covers the Bedrock latency for report generation

**New files:**
```
backend/src/handlers/tasks.ts       — add /reports route dispatch (modify)
backend/src/lib/analytics.ts        — new: deterministic metric calculations
backend/src/lib/slagReport.ts       — new: Bedrock prompt + validation for slag report
backend/src/repositories/reportRepository.ts  — new: DynamoDB read/write for REPORT items
backend/src/types/report.ts         — new: TypeScript types for SlagReport, ReportMetrics
```

**Handler routing additions:**
```typescript
// POST /reports/daily
if (method === "POST" && path.startsWith("/reports/daily")) { ... }

// GET /reports/daily/{date}
if (method === "GET" && path.startsWith("/reports/daily/") && date) { ... }
```

**Timeout change:** Lambda timeout increased from 15s → 29s (API Gateway max is 29s). The existing task routes are fast; only the report generation route calls Bedrock with a larger payload.

---

### 5.8 CDK / Infrastructure Changes

**Changes required:**

1. **Lambda timeout**: `Duration.seconds(15)` → `Duration.seconds(29)`
2. **New API Gateway resources:**
   ```
   /reports                       (resource)
   /reports/daily                 (resource)
   POST /reports/daily            (method + Cognito auth)
   /reports/daily/{date}          (resource)
   GET /reports/daily/{date}      (method + Cognito auth)
   ```
3. **IAM**: No new IAM permissions needed.
   - DynamoDB: already has `table.grantReadWriteData(taskHandler)` — REPORT items use same table
   - Bedrock: already has `bedrock:InvokeModel` — same model used

**No new AWS services required.**

The CDK diff will show:
- Updated Lambda function code (new handler logic)
- Updated Lambda timeout
- 2 new API Gateway resources
- 3 new API Gateway methods
- 1 new API Gateway deployment

---

### 5.9 Frontend Changes

**`frontend/src/routes/ReportPage.tsx`** — full redesign (placeholder → functional)

**`frontend/src/lib/api.ts`** — add:
```typescript
generateDailyReport(date: string): Promise<SlagReport>
fetchDailyReport(date: string): Promise<SlagReport>
```

**`frontend/src/types/domain.ts`** — add:
```typescript
SlagReport, ReportMetrics, ForgeOutput, ExecutionEfficiency,
FocusBehavior, DeadlineBehavior, TaskPerformance, PersonalBaseline,
AIReportOutput
```

**No new frontend dependencies.** Charts will use inline SVG (following the radial timer pattern already in FocusPage.tsx). Tailwind handles all styling.

#### Report Page Layout

```
/report
├── Header: "Slag Report" | date picker | "Regenerate" button
├── Loading / Error / Empty states
│
├── Section 1 — Forge Output
│   └── 4-column metric grid: Completed / Completion Rate / Focus Time / Sessions
│
├── Section 2 — Execution Efficiency
│   └── Mean estimation error KPI + direction indicator
│   └── Error breakdown table by task type / difficulty (if sufficient data)
│
├── Section 3 — Focus Behavior
│   └── Session duration distribution bar chart (SVG inline)
│   └── Focus by hour bar chart (24-hr, SVG inline)
│   └── Completion vs. abandonment rate
│
├── Section 4 — Deadline Behavior
│   └── 4-segment breakdown: Early / On-Time / Last-Minute / Overdue
│   └── Only shown if tasks with deadlines exist
│
├── Section 5 — Task Performance
│   └── Table: Type × Completion Rate × Avg Time × Est. Error
│   └── Only shown if ≥ 2 tasks per group
│
├── Section 6 — Forge Intelligence (AI Output)
│   └── Summary paragraph (Ember Gold highlight)
│   └── Observations list (bullet)
│   └── Patterns list (bullet, suppressed if empty)
│   └── Recommendations list (Copper CTA cards)
│   └── Evidence note: "Based on X tasks and Y sessions"
│   └── "FACTS / PATTERNS / RECOMMENDATIONS" clear labels
│
└── Footer: "Generated at <timestamp> · Prompt v1 · Powered by Amazon Bedrock Nova Lite"
```

**States:**
- `loading` — skeleton loaders on each section
- `empty` — "No activity recorded for this date. Complete tasks or sessions to generate a report."
- `ai_failed` — sections 1–5 shown, section 6 shows "AI analysis unavailable — deterministic metrics above are complete."
- `error` — network/API error banner

---

### 5.10 New TypeScript Types

**`backend/src/types/report.ts`**

```typescript
export interface ForgeOutput {
  tasksPlanned: number;
  tasksCompleted: number;
  tasksCarriedOver: number;
  overdueTasks: number;
  completionRate: number;         // percentage 0–100
  totalFocusMinutes: number;
  completedSessions: number;
  abandonedSessions: number;
  avgSessionDurationMinutes: number;
}

export interface EstimationDataPoint {
  taskId: string;
  title: string;
  effectiveEstimate: number;
  actualFocusMinutes: number;
  errorMinutes: number;
  errorPercentage: number;
}

export interface ExecutionEfficiency {
  eligibleTaskCount: number;
  meanEstimationErrorMinutes: number;
  medianEstimationErrorMinutes: number;
  meanAbsoluteErrorMinutes: number;
  underestimationRate: number;
  overestimationRate: number;
  errorByTaskType: Record<string, number>;    // only groups with ≥ 2 tasks
  errorByDifficulty: Record<string, number>;
  errorByPriority: Record<string, number>;
  dataPoints: EstimationDataPoint[];
}

export interface SessionDurationGroup {
  label: string;        // e.g. "25–44 min"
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
  focusByHour: Record<number, number>;         // hour (0–23) → minutes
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
  dataPoints: number;             // actual days with data in window
  sufficient: boolean;            // true if dataPoints >= 3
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
  reportPeriod: string;           // YYYY-MM-DD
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

export interface SlagReport {
  reportId: string;
  userId: string;
  reportType: "DAILY";
  reportPeriod: string;           // YYYY-MM-DD
  promptVersion: string;
  generatedAt: string;            // ISO timestamp
  metrics: ReportMetrics;
  aiOutput: AIReportOutput | null;
  aiStatus: "COMPLETED" | "FAILED" | "SKIPPED";
}
```

---

### 5.11 Testing Strategy

#### Deterministic Analytics Tests (`analytics.test.ts`)

These are the most important tests. All pure functions with no mocks.

| Test | Description |
|---|---|
| `forgeOutput.tasksCompleted` | Count only Completed tasks within date range |
| `forgeOutput.completionRate` | Correct percentage with edge case: 0 tasks |
| `forgeOutput.totalFocusMinutes` | Sum of actualMinutes across COMPLETED sessions |
| `forgeOutput.abandonedSessions` | Only ABANDONED sessions |
| `executionEfficiency.meanError` | Correct arithmetic mean |
| `executionEfficiency.medianError` | Correct median with even/odd sample sizes |
| `executionEfficiency.underestimationRate` | Tasks where actual > estimate |
| `executionEfficiency.errorByDifficulty` | Groups with ≥ 2 tasks only |
| `executionEfficiency.userAdjustedEstimatePriority` | Uses `userAdjustedEstimate` over `aiEstimatedMinutes` |
| `focusBehavior.durationGroups` | Correct bucket assignment for each range |
| `focusBehavior.focusByHour` | Groups by UTC hour of `startedAt` |
| `deadline.EARLY_classification` | `completedAt ≤ deadline - 24h` |
| `deadline.LAST_MINUTE_classification` | Within 2h of deadline |
| `deadline.OVERDUE_classification` | After deadline |
| `deadline.noDeadline_handling` | Tasks without deadline excluded gracefully |
| `baseline.insufficient_flag` | Marked insufficient when < 3 days of data |
| `baseline.delta_calculation` | Correct delta and deltaPercent |

#### Data Sufficiency Tests

| Test | Description |
|---|---|
| No history | Empty tasks and sessions → all metrics zero, `aiStatus: SKIPPED` (no Bedrock call) |
| Single task, no sessions | Forge output shows 0 focus, efficiency section empty |
| Small sample (1 completed task) | No group breakdowns, no patterns from Bedrock |
| errorByType suppressed | Only 1 task per type → no breakdown |

#### AI / Bedrock Tests (unit, fully mocked)

| Test | Description |
|---|---|
| Valid Bedrock JSON | Parse and validate correctly |
| Bedrock returns markdown-wrapped JSON | `sanitizeAndParseJson` handles it |
| Missing `recommendations` field | Falls back gracefully, `aiStatus: FAILED` |
| Extra unexpected fields in response | Ignored safely |
| Bedrock timeout / network error | Report stored with `aiStatus: FAILED`, metrics intact |
| Response exceeds field char limits | Truncated to max lengths |

#### Report Handler Tests (unit, mocked DynamoDB + Bedrock)

| Test | Description |
|---|---|
| `POST /reports/daily` 401 | No Cognito identity → 401 |
| `POST /reports/daily` missing date | 400 bad request |
| `POST /reports/daily` invalid date format | 400 |
| `POST /reports/daily` valid → 201 | Returns full report |
| `GET /reports/daily/:date` cached → 200 | Returns stored report |
| `GET /reports/daily/:date` not found → 404 | Correct 404 response |
| `GET /reports/daily/:date?force=true` | Triggers regeneration |
| Cross-user isolation | User A cannot get User B's report |

#### Security Tests

| Test | Description |
|---|---|
| Unauthenticated request | 401 on both POST and GET report routes |
| Cross-user access | `userId` always from Cognito claims.sub, never from path/body |

#### Regression (run all existing tests unchanged)

- Backend: 57/57 must still pass
- Frontend: 18/18 must still pass
- Production build: must pass

---

### 5.12 Minimum Evidence Rules (Implementation)

```typescript
export const EVIDENCE_THRESHOLDS = {
  MIN_TASKS_FOR_GROUP_BREAKDOWN: 2,
  MIN_TASKS_FOR_PATTERN_CLAIM: 3,
  MIN_DAYS_FOR_BASELINE: 3,
  MIN_SESSIONS_FOR_BEHAVIOR_ANALYSIS: 3,
} as const;

export type ConfidenceLevel = "LOW" | "MEDIUM" | "HIGH";

export function getConfidenceLevel(sampleSize: number): ConfidenceLevel {
  if (sampleSize < 3) return "LOW";
  if (sampleSize < 7) return "MEDIUM";
  return "HIGH";
}
```

Evidence notes passed to Bedrock are generated from these thresholds. Low-confidence evidence notes instruct Bedrock to qualify statements.

---

### 5.13 DynamoDB Access Pattern Summary

**Existing patterns (unchanged):**
| Pattern | PK | SK begins_with |
|---|---|---|
| List user tasks | `USER#<sub>` | `TASK#` |
| List user sessions | `USER#<sub>` | `SESSION#` |
| Get single task | `USER#<sub>` | `TASK#<taskId>` (exact) |
| Get single session | `USER#<sub>` | `SESSION#<sessionId>` (exact) |

**New patterns (Phase 5):**
| Pattern | PK | SK |
|---|---|---|
| Get daily report | `USER#<sub>` | `REPORT#DAILY#<date>` (exact Get) |
| Put daily report | `USER#<sub>` | `REPORT#DAILY#<date>` (Put, overwrites) |
| List all reports | `USER#<sub>` | `begins_with(SK, "REPORT#")` (future use) |

No new GSI required. All patterns use the existing PK + SK index.

**New `pauseCount` attribute on SESSION items:**
- Added as an increment during `pause` action in `sessionRepository.updateSessionState`
- Old SESSION items without `pauseCount` default to 0 in `formatSessionFromItem`
- No migration needed; backward compatible

---

### 5.14 AWS Cost Implications

| Resource | Phase 4 usage | Phase 5 addition | Cost impact |
|---|---|---|---|
| Lambda | Invocations for tasks/sessions | ~1 additional invocation per report view per user per day | Negligible |
| DynamoDB | Read/write for tasks/sessions | ~2 reads (query tasks + sessions) + 1 write (report item) per generation | Negligible (PAY_PER_REQUEST) |
| Bedrock (Nova Lite) | Task analysis (~300 tokens/call) | Report analysis (~1,000 input tokens + ~300 output tokens/call) | ~$0.001–$0.003 per report at Nova Lite pricing |
| API Gateway | Existing calls | 2 new routes | Negligible |
| CloudWatch | Existing logs | Same log group, slightly more log data | Negligible |

**Total estimated additional cost per active user per day: < $0.01**

No new AWS services are introduced. No SageMaker, OpenSearch, ECS, Step Functions, or additional DynamoDB tables.

---

### 5.15 Identified Conflicts and Resolutions

| Conflict | Resolution |
|---|---|
| `docs/06-api-design.md` uses `POST /reports/daily` + `GET /reports/{date}` — the prompt prefers `GET /reports/daily/{date}` | Use `GET /reports/daily/{date}` (more specific, RESTful) AND `POST /reports/daily`. Both are consistent with existing session route pattern. |
| Lambda timeout 15s may be insufficient for Bedrock report call | Increase to 29s (API Gateway maximum). Existing fast routes unaffected. |
| No `completedAt` field on Task — only `updatedAt` | Use `updatedAt` as proxy for completion time. Document as known limitation. |
| No `pauseCount` field on Session | Add `pauseCount` as additive field in Phase 5. Old sessions default to 0. |
| No chart library in frontend | Use inline SVG (same pattern as Focus Chamber radial timer). No new dependency. |
| `docs/13-slag-report-specification.md` is nearly empty | The Phase 5 prompt is the authoritative specification. The doc should be updated after approval. |

---

### 5.16 Files to Create / Modify

**New files:**
```
backend/src/lib/analytics.ts
backend/src/lib/slagReport.ts
backend/src/repositories/reportRepository.ts
backend/src/types/report.ts
backend/src/lib/analytics.test.ts
backend/src/handlers/reports.test.ts
```

**Modified files:**
```
backend/src/handlers/tasks.ts         — add /reports route dispatch
backend/src/repositories/sessionRepository.ts  — add pauseCount increment
backend/src/types/session.ts          — add pauseCount?: number
backend/src/lib/bedrock.ts            — add SLAG_REPORT_PROMPT_V1 and validateSlagReportOutput
infrastructure/lib/focusforge-stack.ts — add /reports routes, increase Lambda timeout
frontend/src/lib/api.ts               — add generateDailyReport / fetchDailyReport
frontend/src/types/domain.ts          — add SlagReport and related types
frontend/src/routes/ReportPage.tsx    — full implementation
```

**No files deleted.**

---

### 5.17 Approved Decisions

The following decisions were confirmed before implementation:

1. **Timezone:** Use the user's configured timezone for determining report dates and day boundaries. The frontend sends `date=YYYY-MM-DD` plus a `timezone` string (IANA format, e.g. `"Asia/Kolkata"`). Lambda computes UTC-epoch day boundaries from that combination. Timestamps stored internally in UTC.

2. **Zero-activity report:** `POST /reports/daily` always returns HTTP 200 with a valid report. A day with no activity returns all-zero metrics with `aiStatus: "SKIPPED"` (no Bedrock call for empty data). Frontend shows an "empty" state explaining no activity was recorded.

3. **`pauseCount` field:** Approved. Added as an additive field to SESSION items. Old records without `pauseCount` default to 0 in `formatSessionFromItem`.

4. **Regeneration throttle:** Limit to 3 regenerations per report (per user, per date) per hour. Enforced in Lambda by reading the `generationCount` and `lastGeneratedAt` from the stored REPORT item before deciding whether to invoke Bedrock. Returns HTTP 429 with a clear message when the limit is exceeded.

5. **Report retention:** No DynamoDB TTL for MVP. Historical REPORT items are retained for baseline and trend analysis.

6. **`completedAt` field on Task:** Add `completedAt` (ISO timestamp) to the Task model. Set when a task is explicitly transitioned to `"Completed"` status. Used as the authoritative completion timestamp for deadline analysis. `updatedAt` remains for general update tracking. Old tasks without `completedAt` fall back to `updatedAt` for deadline analysis.

---

*Plan updated with approved decisions.*
*Status: APPROVED — implementation in progress*
