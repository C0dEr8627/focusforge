# FocusForge

> **Forge your focus. Finish what matters.**

FocusForge is an AI-powered productivity system built on AWS. It turns a raw task list into structured focus sessions, records actual work behavior, and generates evidence-based productivity reports powered by Amazon Bedrock.

The project was built around the challenge word **Furnace**, applied as a product metaphor:

| Metaphor | Meaning |
|---|---|
| Raw material | Unstructured tasks |
| Forging | Active focus sessions |
| Forged output | Completed work |
| Slag Report | End-of-day analysis of what happened |

---

## Table of Contents

1. [Current Capabilities](#current-capabilities)
2. [User Flow](#user-flow)
3. [System Architecture](#system-architecture)
4. [AWS Services](#aws-services)
5. [Technology Stack](#technology-stack)
6. [Project Structure](#project-structure)
7. [Frontend Architecture](#frontend-architecture)
8. [Backend Architecture](#backend-architecture)
9. [Database Architecture](#database-architecture)
10. [API Reference](#api-reference)
11. [AI and Bedrock Architecture](#ai-and-bedrock-architecture)
12. [Slag Report](#slag-report)
13. [Security](#security)
14. [Local Development Setup](#local-development-setup)
15. [AWS Infrastructure Setup](#aws-infrastructure-setup)
16. [Environment Variables](#environment-variables)
17. [Deployed Application](#deployed-application)
18. [Testing](#testing)
19. [Current AWS Resources](#current-aws-resources)
20. [Current Limitations](#current-limitations)
21. [Roadmap](#roadmap)
22. [AWS Cost Note](#aws-cost-note)
23. [Documentation](#documentation)
24. [License](#license)

---

## Current Capabilities

### Authentication
- Sign up, sign in, sign out via Amazon Cognito
- Session persistence across browser refreshes
- Protected routes — unauthenticated users redirected to `/auth`

### Task Management
- Create tasks with a title and optional deadline (date + time)
- View, edit, and delete tasks
- Task statuses: `Raw` → `Queued` → `InProgress` → `Completed` / `Delayed` / `Incomplete`
- `completedAt` timestamp written when a task is explicitly marked Completed, cleared if status changes away
- User-adjustable effort estimate (`userAdjustedEstimate`) overrides AI estimate for analytics

### AI Task Analysis (Amazon Bedrock)
Every new task is automatically analyzed by Amazon Nova Lite:

| Field | Description |
|---|---|
| `aiType` | Task type (e.g. Technical, Research, Administrative) |
| `aiDifficulty` | `low` / `medium` / `high` |
| `aiPriority` | `low` / `medium` / `high` |
| `aiEstimatedMinutes` | Recommended focus duration |
| `aiReasoning` | One-sentence AI explanation |
| `aiAnalysisStatus` | `COMPLETED` / `FAILED` / `DEFERRED` |

Failed analyses can be retried via `POST /tasks/{taskId}/analyze`. Task creation succeeds even when Bedrock is unavailable.

### Focus Chamber
- Start a timed focus session for any task
- Pause and resume mid-session
- Complete or abandon a session at any time
- Session state is persisted to DynamoDB — recovers after browser refresh
- `pauseCount` records how many times a session was paused
- Starting a session automatically moves the parent task to `InProgress`
- Completing or abandoning a session does **not** automatically complete the task — that is an explicit user action

### Productivity Analytics (Slag Report)
- Deterministic metrics calculated in Lambda (no Bedrock involvement):
  - Forge output, execution efficiency, focus behavior, deadline behavior, task performance, personal baseline
- Amazon Bedrock interprets pre-calculated metrics and produces observations, patterns, and recommendations
- Reports are persisted in DynamoDB (`REPORT#DAILY#<date>`)
- `GET /reports/daily/{date}` returns the cached report without calling Bedrock
- Regeneration is throttled to 3 calls per report per hour
- Reports with no activity are returned with `aiStatus: SKIPPED` (Bedrock not called)
- Personal baseline compares current day against the user's own 7-day history

---

## User Flow

```mermaid
flowchart TD
    A([User]) --> B[Sign Up / Sign In\nCognito]
    B --> C[Dashboard]
    C --> D[Create Task\ntitle + deadline]
    D --> E[Lambda → Amazon Bedrock]
    E --> F[AI metadata stored\naiType · aiDifficulty\naiPriority · aiEstimatedMinutes]
    F --> G[Task visible on Dashboard]
    G --> H[User opens Focus Chamber]
    H --> I[Start Focus Session]
    I --> J{Session actions}
    J -->|Pause / Resume| I
    J -->|Complete| K[Session COMPLETED\nactualMinutes recorded]
    J -->|Abandon| L[Session ABANDONED]
    K --> M[User marks task Completed\ncompletedAt set]
    M --> N[DynamoDB stores all activity\nTasks · Sessions]
    N --> O[User opens Slag Report]
    O --> P[Lambda calculates\ndeterministic metrics]
    P --> Q{Has activity?}
    Q -->|Yes| R[Amazon Bedrock\ninterprets metrics]
    Q -->|No| S[Zero-state report\naiStatus: SKIPPED]
    R --> T[Report persisted\nREPORT#DAILY#date]
    S --> T
    T --> U[Observations · Patterns\nRecommendations displayed]
```

**Primary journeys:**

1. **Task creation and analysis** — User describes a task; Bedrock classifies it and estimates effort; metadata is stored and displayed immediately.

2. **Focus session** — User enters the Focus Chamber, selects a task, and starts a timed session. The timer runs client-side; session state is written to DynamoDB at each action (start, pause, resume, complete, abandon). A browser refresh recovers the active session.

3. **Slag Report** — User navigates to `/report`, selects a date, and generates a report. Lambda reads all tasks and sessions, calculates six metric sections deterministically, then sends the structured metrics to Bedrock for interpretation. The resulting report is cached in DynamoDB; subsequent reads return the cache.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Frontend ["React Frontend (localhost:5173)"]
        UI[React + TypeScript\nTailwind CSS]
        Amp[AWS Amplify Auth\nCognito SDK]
    end

    subgraph AWS
        subgraph Auth
            COG[Amazon Cognito\nUser Pool]
        end

        subgraph API ["API Layer"]
            APIGW[Amazon API Gateway\nFocusForgeApi\nprod stage]
        end

        subgraph Compute ["Compute"]
            LAM[AWS Lambda\nFocusForgeTaskHandler\nNode.js 20 · 256 MB · 29s]
        end

        subgraph Storage
            DDB[Amazon DynamoDB\nFocusForgeTable\nPay-per-request]
        end

        subgraph AI
            BED[Amazon Bedrock\napac.amazon.nova-lite-v1:0]
        end

        subgraph Observability
            CW[Amazon CloudWatch\nLog Group\n/aws/lambda/FocusForgeTaskHandler]
        end

        subgraph IaC
            CDK[AWS CDK\nFocusForgeStack\nCloudFormation]
        end
    end

    UI -- "Authorization: Bearer idToken" --> APIGW
    Amp -- "Cognito flows" --> COG
    COG -- "validates token" --> APIGW
    APIGW -- "Cognito authorizer\nclaims.sub" --> LAM
    LAM -- "read / write" --> DDB
    LAM -- "task analysis\nslag report" --> BED
    LAM -- "structured logs" --> CW
    CDK -- "provisions" --> APIGW
    CDK -- "provisions" --> LAM
    CDK -- "provisions" --> DDB
    CDK -- "references" --> COG
```

**Three distinct Lambda execution paths:**

| Path | Flow |
|---|---|
| Task analysis | `POST /tasks` → Lambda → Bedrock → DynamoDB → response |
| Focus session | `POST/PATCH /sessions` → Lambda → DynamoDB → response |
| Slag Report | `POST /reports/daily` → Lambda → DynamoDB (read all) → analytics → Bedrock → DynamoDB (write report) → response |

---

## AWS Services

### Currently Deployed

| Service | Resource Name | Role |
|---|---|---|
| **Amazon Cognito** | `ap-south-1_l7Icx8nhX` | User authentication; `claims.sub` is the authoritative user identity |
| **Amazon API Gateway** | `FocusForgeApi` (prod stage) | REST API entry point; Cognito authorizer validates every request |
| **AWS Lambda** | `FocusForgeTaskHandler` | All business logic: task CRUD, session management, analytics, Bedrock calls |
| **Amazon DynamoDB** | `FocusForgeTable` | Single-table storage for tasks, sessions, and reports; pay-per-request |
| **Amazon Bedrock** | `apac.amazon.nova-lite-v1:0` | Task classification; Slag Report interpretation |
| **Amazon CloudWatch** | `/aws/lambda/FocusForgeTaskHandler` | Lambda logs; 14-day retention |
| **AWS CDK** | `FocusForgeStack` | Infrastructure-as-code; CloudFormation underneath |

### Planned / Not Yet Deployed

| Service | Intended Use |
|---|---|
| AWS Amplify / CloudFront | Frontend hosting and CDN |
| Amazon S3 | Asset storage and report exports |
| AWS AppSync | Real-time session state subscriptions |

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 7, Tailwind CSS 3 |
| **Backend** | Node.js (Lambda), TypeScript, AWS SDK v3 |
| **Infrastructure** | AWS CDK 2, TypeScript, CloudFormation |
| **Authentication** | Amazon Cognito, AWS Amplify v6 (auth library only) |
| **Database** | Amazon DynamoDB (single-table design) |
| **AI** | Amazon Bedrock, `apac.amazon.nova-lite-v1:0` (Amazon Nova Lite) |
| **Testing** | Vitest, Testing Library |
| **Version Control** | Git, GitHub |

---

## Project Structure

```
focusforge/
├── frontend/               React + TypeScript application
│   ├── src/
│   │   ├── auth/           Cognito auth context, protected routes
│   │   ├── components/     Reusable UI (AppShell, MetricCard, SectionHeader)
│   │   ├── lib/            API client, Amplify configuration
│   │   ├── routes/         Page components (Auth, Dashboard, Focus, Report)
│   │   ├── styles/         Design tokens (Forged Copper palette)
│   │   ├── types/          Shared domain types (Task, FocusSession, SlagReport)
│   │   └── App.tsx         Router definition
│   ├── public/             Static assets (logo.png)
│   ├── .env.example        Required environment variables template
│   └── package.json
│
├── backend/                Serverless Lambda application
│   └── src/
│       ├── handlers/       Lambda entry point (tasks.ts) + tests
│       ├── lib/            auth, bedrock, analytics, slagReport, dynamodb, response
│       ├── repositories/   taskRepository, sessionRepository, reportRepository
│       └── types/          task.ts, session.ts, report.ts
│
├── infrastructure/         AWS CDK stack
│   ├── bin/                CDK app entry point
│   ├── lib/                FocusForgeStack definition
│   └── cdk.json
│
├── docs/                   Architecture and specification documents
├── implementation_plan.md  Phase-by-phase development plan
└── README.md
```

---

## Frontend Architecture

The frontend is a single-page application using React Router for client-side routing.

### Routes

| Path | Component | Access |
|---|---|---|
| `/auth` | `AuthPage` | Public only (redirects authenticated users to `/dashboard`) |
| `/dashboard` | `DashboardPage` | Protected |
| `/focus` | `FocusPage` | Protected |
| `/report` | `ReportPage` | Protected |
| `/` | — | Redirects to `/dashboard` |

### Key Modules

| File | Purpose |
|---|---|
| `src/auth/AuthProvider.tsx` | React context providing `user`, `isAuthenticated`, `signOutUser` |
| `src/auth/AuthRoutes.tsx` | `ProtectedRoute` and `PublicOnlyRoute` wrappers |
| `src/lib/amplify.ts` | Amplify configuration using `VITE_*` environment variables |
| `src/lib/api.ts` | Typed fetch wrapper — every request attaches a Cognito ID token |
| `src/types/domain.ts` | All domain types: `Task`, `FocusSession`, `SlagReport`, `ReportMetrics`, etc. |
| `src/components/AppShell.tsx` | Top navigation bar with route links and sign-out |
| `src/components/MetricCard.tsx` | KPI card used on Dashboard and Report pages |
| `src/components/SectionHeader.tsx` | Eyebrow + title + description header pattern |
| `src/styles/design-tokens.ts` | Forged Copper color constants |

### Design System — Forged Copper

The UI uses a custom dark industrial theme. All colors are configured in `tailwind.config.ts` as `forge-*` utilities.

| Token | Hex | Usage |
|---|---|---|
| Forge Black | `#171717` | Page background |
| Iron | `#292929` | Card / panel surfaces |
| Molten Copper | `#C76B32` | Primary actions and active states |
| Ember Gold | `#E0A458` | Highlights, progress, key numbers |
| Forged Steel | `#A7A9AC` | Secondary text |
| Ash White | `#F2EFEA` | Primary text |
| Coal Gray | `#3A3A3A` | Borders, muted surfaces |
| Success Green | `#6FA36F` | Completed states |

The `forge-panel` CSS class (defined in `src/styles.css`) applies the Iron background, Coal border, and a warm ember drop-shadow — used consistently across Dashboard, Focus Chamber, and Report sections.

The FocusForge logo is served from `/public/logo.png` and `src/assets/logo.png`.

---

## Backend Architecture

The backend is entirely serverless. There are no servers, containers, or persistent processes.

### Request Path

```
Client
  → Authorization: Bearer <Cognito ID Token>
  → API Gateway (FocusForgeApi)
  → Cognito Authorizer validates token
  → Lambda (FocusForgeTaskHandler)
      → getUserIdFromEvent() extracts claims.sub
      → route dispatch by method + path
      → repository layer (DynamoDB)
      → lib layer (Bedrock, analytics)
  → HTTP response
```

The user's identity (`claims.sub`) is **always** read from the Cognito JWT claims — never from the request body, query string, or path parameters. This is enforced in `src/lib/auth.ts`.

### Source Layers

| Directory | Contents |
|---|---|
| `src/handlers/tasks.ts` | Single Lambda entry point; dispatches all routes |
| `src/lib/auth.ts` | Extracts `userId` from Cognito JWT claims |
| `src/lib/bedrock.ts` | Bedrock client, task analyzer prompt, JSON sanitizer and validator |
| `src/lib/slagReport.ts` | Slag Report prompt (`SLAG_REPORT_PROMPT_V1`), Bedrock call, output validator |
| `src/lib/analytics.ts` | All deterministic metric calculations — pure functions, no I/O |
| `src/lib/dynamodb.ts` | DynamoDB Document Client singleton |
| `src/lib/response.ts` | `createResponse()` — consistent JSON + CORS headers |
| `src/repositories/taskRepository.ts` | Task CRUD; sets `completedAt` on Completed transition |
| `src/repositories/sessionRepository.ts` | Session lifecycle; increments `pauseCount` on pause |
| `src/repositories/reportRepository.ts` | Report read/write; regeneration throttle logic |
| `src/types/` | TypeScript types: `Task`, `FocusSession`, `SlagReport`, `ReportMetrics` |

### Lambda Configuration

| Parameter | Value |
|---|---|
| Runtime | Node.js 20.x |
| Memory | 256 MB |
| Timeout | 29 seconds (API Gateway maximum; required for Bedrock report calls) |
| Bundling | esbuild, minified, ES2022 target, source maps enabled |

---

## Database Architecture

FocusForge uses a **single DynamoDB table** (`FocusForgeTable`) with a composite primary key.

```
PK  (Partition Key) = USER#<userId>       — always the Cognito sub
SK  (Sort Key)      = <type>#<identifier>  — determines item type
```

No Global Secondary Indexes are currently defined. All queries use `begins_with(SK, "<prefix>")` on the primary key.

### Item Types

#### TASK — `SK = TASK#<taskId>`

| Field | Type | Notes |
|---|---|---|
| `title` | string | User-provided task description |
| `deadline` | string? | ISO date string |
| `status` | string | `Raw` / `Queued` / `InProgress` / `Completed` / `Delayed` / `Incomplete` |
| `aiType` | string? | Bedrock-classified task type |
| `aiDifficulty` | string? | `low` / `medium` / `high` |
| `aiPriority` | string? | `low` / `medium` / `high` |
| `aiEstimatedMinutes` | number? | Bedrock focus duration estimate |
| `aiReasoning` | string? | One-sentence AI explanation |
| `aiAnalysisStatus` | string? | `COMPLETED` / `FAILED` / `DEFERRED` |
| `userAdjustedEstimate` | number? | User override; preferred over `aiEstimatedMinutes` in analytics |
| `completedAt` | string? | Set when status transitions to `Completed`; cleared on any other transition |
| `createdAt` | string | ISO timestamp |
| `updatedAt` | string | ISO timestamp of last update |

#### SESSION — `SK = SESSION#<sessionId>`

| Field | Type | Notes |
|---|---|---|
| `taskId` | string | Parent task reference |
| `plannedMinutes` | number | Intended session duration |
| `actualMinutes` | number | Calculated active focus time, excluding pauses |
| `startedAt` | string | ISO timestamp |
| `endedAt` | string? | Set on complete or abandon |
| `pausedAt` | string? | Set while session is PAUSED |
| `totalPausedSeconds` | number | Cumulative paused duration |
| `pauseCount` | number | Number of pause actions; defaults to 0 for pre-Phase 5 records |
| `status` | string | `ACTIVE` / `PAUSED` / `COMPLETED` / `ABANDONED` |

#### REPORT — `SK = REPORT#DAILY#<YYYY-MM-DD>`

| Field | Type | Notes |
|---|---|---|
| `reportPeriod` | string | `YYYY-MM-DD` |
| `timezone` | string | IANA timezone used for day boundary calculation |
| `metrics` | object | Full `ReportMetrics` object (all six analytical sections) |
| `aiOutput` | object? | `{ summary, observations, patterns, recommendations }` or null |
| `aiStatus` | string | `COMPLETED` / `FAILED` / `SKIPPED` |
| `promptVersion` | string | `v1` — identifies the prompt used to generate the report |
| `generationCount` | number | Number of generations in the current 1-hour window |
| `lastGeneratedAt` | string | Timestamp of most recent generation; used for throttle calculation |
| `generatedAt` | string | Timestamp of first/current generation |

---

## API Reference

All routes require `Authorization: Bearer <Cognito ID Token>`. The API is deployed at:

```
https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod
```

### Tasks

#### `POST /tasks`
Create a task. Triggers Bedrock task analysis automatically.

Request body:
```json
{ "title": "string (required)", "deadline": "ISO string (optional)" }
```
Response `201`: `{ "task": { ...Task } }`
If Bedrock analysis fails, the task is still created with `aiAnalysisStatus: "FAILED"`.

---

#### `GET /tasks`
List all tasks for the authenticated user.

Response `200`: `{ "tasks": [ ...Task ] }`

---

#### `GET /tasks/{taskId}`
Get a single task.

Response `200`: `{ "task": { ...Task } }` | `404`

---

#### `PATCH /tasks/{taskId}`
Update a task. All fields are optional. Setting `status: "Completed"` writes `completedAt`.

Request body: any subset of `{ title, deadline, status, userAdjustedEstimate }`

Response `200`: `{ "task": { ...Task } }` | `400` | `404`

---

#### `DELETE /tasks/{taskId}`
Delete a task.

Response `200`: `{ "message": "Task deleted successfully", "taskId": "..." }` | `404`

---

#### `POST /tasks/{taskId}/analyze`
Re-run Bedrock analysis on an existing task. Useful after a `FAILED` analysis.

Response `200`: `{ "task": { ...Task } }` — includes a `warning` field if Bedrock fails.

---

### Sessions

#### `POST /tasks/{taskId}/sessions`
Start a focus session for a task. If an ACTIVE or PAUSED session already exists for this task, the existing session is returned instead of creating a duplicate.

Request body: `{ "plannedMinutes": number (optional) }`

Response `201`: `{ "session": { ...FocusSession } }` | `404` (task not found)

---

#### `GET /tasks/{taskId}/sessions`
List all sessions for a specific task.

Response `200`: `{ "sessions": [ ...FocusSession ] }`

---

#### `GET /sessions`
List all sessions for the authenticated user. Accepts optional `?status=ACTIVE` query parameter.

Response `200`: `{ "sessions": [ ...FocusSession ] }`

---

#### `GET /sessions/{sessionId}`
Get a single session.

Response `200`: `{ "session": { ...FocusSession } }` | `404`

---

#### `PATCH /sessions/{sessionId}`
Update session state.

Request body: `{ "action": "pause" | "resume" | "complete" | "abandon" }`

Valid transitions:
- `ACTIVE` → `pause` → `PAUSED`
- `PAUSED` → `resume` → `ACTIVE`
- `ACTIVE` or `PAUSED` → `complete` → `COMPLETED`
- `ACTIVE` or `PAUSED` → `abandon` → `ABANDONED`

Response `200`: `{ "session": { ...FocusSession } }` | `400` (invalid transition) | `404`

---

### Reports

#### `POST /reports/daily`
Generate (or regenerate) a daily Slag Report. Throttled to 3 generations per report per hour.

Request body:
```json
{ "date": "YYYY-MM-DD", "timezone": "IANA string (e.g. Asia/Kolkata)" }
```

Response `200`: `{ "report": { ...SlagReport } }`
Response `429`: `{ "message": "...", "retryAfterSeconds": number }` — throttle exceeded.

Bedrock is invoked only if the day has recorded activity. Zero-activity reports return `aiStatus: "SKIPPED"`.

---

#### `GET /reports/daily/{date}`
Retrieve a persisted report. Returns the cached version without calling Bedrock.

Query parameters: `?force=true` — triggers regeneration (subject to throttle).

Response `200`: `{ "report": { ...SlagReport } }` | `404` (not yet generated) | `429` (throttle on force)

---

## AI and Bedrock Architecture

FocusForge uses Amazon Bedrock for two distinct workloads. The principle is clear:

> **DynamoDB = evidence. Application code = measurement. Bedrock = interpretation.**

### Task Analyzer

```
User creates task (title + deadline)
  → Lambda constructs structured prompt
  → Bedrock (apac.amazon.nova-lite-v1:0)
  → JSON output: { taskType, difficulty, priority, estimatedMinutes, reasoning }
  → Validated in Lambda (sanitizeAndParseJson + validateAnalysisResult)
  → Stored in DynamoDB TASK item
```

The system prompt instructs the model to return only a strict JSON object. The validator normalizes and clamps all fields before storage. Task creation is never blocked by Bedrock failure — `aiAnalysisStatus: "FAILED"` is stored and the user can retry.

### Slag Report

```
DynamoDB (all tasks + sessions for user)
  → aggregateMetrics() — six deterministic calculation functions
  → buildEvidenceNotes() — confidence qualifiers for the model
  → Bedrock receives only pre-calculated metrics (not raw records)
  → JSON output: { summary, observations, patterns, recommendations }
  → validateSlagReportOutput() — clamps lengths, validates types
  → Stored in DynamoDB REPORT item
```

**Bedrock receives a structured metrics payload** like:
```json
{
  "reportPeriod": "2026-08-20",
  "promptVersion": "v1",
  "currentMetrics": { "forgeOutput": {...}, "executionEfficiency": {...}, ... },
  "sevenDayBaseline": { "avgDailyFocusMinutes": 75, ... },
  "evidenceNotes": ["Only 2 tasks with estimates — treat as early observations."]
}
```

The system prompt (`SLAG_REPORT_SYSTEM_PROMPT_V1` in `src/lib/slagReport.ts`) instructs the model to base all statements on provided data, qualify low-confidence observations, and never produce arbitrary productivity scores.

**Caching and throttling:**
- `GET /reports/daily/{date}` returns the persisted report — Bedrock is not called
- Regeneration is limited to **3 calls per report per hour** per user
- Zero-activity reports skip Bedrock entirely (`aiStatus: "SKIPPED"`)
- Prompt version is stored with each report (`promptVersion: "v1"`) for future prompt iteration tracking

---

## Slag Report

The Slag Report answers four questions: what did I accomplish, how did I work, where were my estimates inaccurate, and what patterns are observable?

### Six Analytical Sections

| # | Section | Source |
|---|---|---|
| 1 | **Forge Output** | Tasks completed, completion rate, focus time, sessions, overdue tasks, carry-overs |
| 2 | **Execution Efficiency** | Mean/median estimation error, underestimation rate, error by task type/difficulty/priority |
| 3 | **Focus Behavior** | Avg/median session duration, completion rate, focus by hour, focus by task type, duration distribution |
| 4 | **Deadline Behavior** | Early / on-time / last-minute / overdue classification using configurable thresholds |
| 5 | **Task Performance** | Completion rate, avg focus time, avg estimation error grouped by type, difficulty, and priority |
| 6 | **Personal Baseline** | Today vs. the user's own 7-day average for focus time, completion rate, and estimation error |

Sections 1–5 display only when groups have at least 2 data points (minimum evidence rule). Section 6 (baseline) is suppressed until 3 days of history exist.

### Facts vs. Patterns vs. Recommendations

The report distinguishes three types of content:

| Type | Source | Example |
|---|---|---|
| **Facts** | Deterministic calculation | "You completed 3 of 4 tasks (75%)." |
| **Patterns** | Bedrock inference from repeated evidence | "Research tasks consistently take longer than estimated." |
| **Recommendations** | Bedrock suggestions based on patterns | "Consider adding a 20% buffer to research task estimates." |

The personal baseline compares the user against their **own** historical average, not arbitrary population benchmarks.

---

## Security

| Layer | Control |
|---|---|
| **Authentication** | Amazon Cognito User Pool; all routes require a valid ID token |
| **Authorization** | API Gateway Cognito Authorizer validates `Authorization: Bearer <token>` on every request |
| **User identity** | `claims.sub` from the JWT is the authoritative user ID; client-supplied `userId` is never trusted |
| **Data isolation** | All DynamoDB operations use `PK = USER#<claims.sub>`; users cannot access each other's data |
| **IAM** | Lambda role has `dynamodb:GetItem/PutItem/UpdateItem/DeleteItem/Query` on `FocusForgeTable` only; `bedrock:InvokeModel` on foundation model and inference profile ARNs only |
| **Secrets** | No credentials or secrets in frontend code; Lambda environment variables injected by CDK at deploy time |
| **CloudWatch** | All Lambda logs captured in `/aws/lambda/FocusForgeTaskHandler` for audit and debugging |
| **CORS** | API Gateway configured to allow cross-origin requests from any origin (frontend served locally during development) |

---

## Local Development Setup

### Prerequisites

- **Node.js** 20.x or later
- **npm** 10.x or later
- **AWS CLI** v2 configured with appropriate credentials
- **Git**

### 1. Clone the repository

```bash
git clone https://github.com/C0dEr8627/focusforge.git
cd focusforge
```

### 2. Install frontend dependencies

```bash
cd frontend
npm install
```

### 3. Install backend dependencies

```bash
cd backend
npm install
```

### 4. Install infrastructure dependencies

```bash
cd infrastructure
npm install
```

### 5. Configure frontend environment variables

```bash
cp frontend/.env.example frontend/.env.local
```

Edit `frontend/.env.local` with your Cognito and API values (see [Environment Variables](#environment-variables)).

### 6. Run the frontend locally

```bash
cd frontend
npm run dev
```

The application will be available at `http://localhost:5173`.

### 7. Run backend tests

```bash
cd backend
npm test
```

Expected: **144/144 tests passed**

### 8. Run frontend tests

```bash
cd frontend
npm test
```

Expected: **18/18 tests passed**

### 9. Build for production

```bash
cd frontend
npm run build
```

### 10. Compile backend TypeScript

```bash
cd backend
npm run build
```

---

## AWS Infrastructure Setup

### Region

All resources are deployed to `ap-south-1` (Mumbai).

### Prerequisites

- AWS CLI configured: `aws configure` or a named profile
- CDK bootstrap (first-time only for the account/region):

```bash
cd infrastructure
npx cdk bootstrap aws://ACCOUNT_ID/ap-south-1
```

### Synthesize (validate without deploying)

```bash
cd infrastructure
npm run synth
```

### Deploy

```bash
cd infrastructure
npm run deploy
```

This deploys or updates `FocusForgeStack`, which provisions:
- Lambda function (`FocusForgeTaskHandler`)
- API Gateway REST API (`FocusForgeApi`, prod stage)
- DynamoDB table (`FocusForgeTable`)
- CloudWatch log group
- IAM role and policies
- Cognito authorizer linked to the existing User Pool

> **Important:** Do not recreate the existing Cognito User Pool (`ap-south-1_l7Icx8nhX`). The CDK stack references it by ARN — it is not managed by CDK and will not be destroyed or replaced by a deploy.

### Optional deployment environment variables

| Variable | Default | Purpose |
|---|---|---|
| `CDK_DEFAULT_REGION` | `ap-south-1` | Override deployment region |
| `CDK_DEFAULT_ACCOUNT` | `161086579147` | Override target account |
| `COGNITO_USER_POOL_ARN` | Derived from region/account | Override the referenced User Pool ARN |

---

## Environment Variables

### Frontend (`frontend/.env.local`)

| Variable | Required | Example | Notes |
|---|---|---|---|
| `VITE_AWS_REGION` | Yes | `ap-south-1` | AWS region for Cognito |
| `VITE_COGNITO_USER_POOL_ID` | Yes | `ap-south-1_l7Icx8nhX` | Cognito User Pool ID |
| `VITE_COGNITO_USER_POOL_CLIENT_ID` | Yes | `59iiiskbmmgq1q2nbtj8dge4pk` | Cognito App Client ID |
| `VITE_API_BASE_URL` | Yes | `https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod` | Deployed API base URL |

All `VITE_*` variables are embedded into the frontend bundle at build time. They contain only public configuration — no secrets.

### Backend Lambda (injected by CDK at deploy time)

| Variable | Value | Notes |
|---|---|---|
| `TABLE_NAME` | `FocusForgeTable` | DynamoDB table name |
| `BEDROCK_MODEL_ID` | `apac.amazon.nova-lite-v1:0` | Bedrock model identifier |
| `BEDROCK_REGION` | `ap-south-1` | Region for Bedrock client |
| `AWS_NODEJS_CONNECTION_REUSE_ENABLED` | `1` | Reuse HTTP connections to AWS services |

Lambda environment variables are set in `infrastructure/lib/focusforge-stack.ts` and never need to be manually configured.

---

## Deployed Application

### Current Backend API

```
https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod
```

Deployed in `ap-south-1`. All routes require a valid Cognito ID token.

### Current Frontend

The frontend is **not currently publicly hosted**. It runs locally during development:

```
http://localhost:5173
```

Public hosting (AWS Amplify / CloudFront) is planned for a future phase.

---

## Testing

### Test Counts

| Suite | Tests | Status |
|---|---|---|
| Backend unit + integration | 144 / 144 | ✅ Passing |
| Frontend auth + routing | 18 / 18 | ✅ Passing |
| Production build | — | ✅ Passing |
| Phase 5 live E2E (AWS) | 64 / 64 | ✅ Passing |
| Phase 4 live E2E (AWS) | 43 / 43 | ✅ Passing |

### Backend Test Files

| File | Coverage |
|---|---|
| `src/handlers/tasks.test.ts` | Task CRUD routes, validation, Bedrock integration |
| `src/handlers/reports.test.ts` | Report generation, throttle, auth, user isolation |
| `src/lib/bedrock.test.ts` | JSON sanitization, output validation, Bedrock call |
| `src/lib/analytics.test.ts` | All six deterministic metric calculation functions |
| `src/lib/slagReport.test.ts` | Slag Report prompt, Bedrock call, output validation |
| `src/repositories/sessionRepository.test.ts` | Session state machine, pauseCount, time calculations |

### Live E2E Coverage

Authenticated live tests against the deployed API verify:
- Cognito authentication and 401 rejection
- Task CRUD and Bedrock analysis
- Focus session lifecycle (start, pause, resume, complete, abandon)
- `completedAt` and `pauseCount` behavior
- Slag Report generation, caching, throttling, and zero-activity handling
- Cross-user data isolation
- DynamoDB persistence of all item types

---

## Current AWS Resources

All resources are in `ap-south-1` under `FocusForgeStack`:

| Resource | Name / Identifier |
|---|---|
| CloudFormation stack | `FocusForgeStack` |
| API Gateway REST API | `FocusForgeApi` (stage: `prod`) |
| Lambda function | `FocusForgeTaskHandler` |
| DynamoDB table | `FocusForgeTable` |
| Cognito User Pool | `ap-south-1_l7Icx8nhX` _(referenced, not managed by CDK)_ |
| Cognito App Client | `59iiiskbmmgq1q2nbtj8dge4pk` |
| CloudWatch Log Group | `/aws/lambda/FocusForgeTaskHandler` (14-day retention) |

---

## Current Limitations

The following capabilities are **not yet implemented**:

- **Daily Forge / adaptive scheduling** — AI-generated daily work plan ordering tasks by priority and deadlines
- **Public frontend hosting** — the frontend runs locally only; no Amplify/CloudFront deployment
- **Weekly and monthly reports** — only daily reports are currently generated
- **Real-time session state** — AppSync subscriptions are planned but not deployed
- **S3 asset storage and report exports** — planned for a future phase
- **Node.js runtime upgrade** — Lambda currently uses Node.js 20.x (deprecated April 2026; update deadline March 2027)
- **Productivity profile persistence** — behavioral patterns are recalculated on each report; no dedicated profile item yet

---

## Roadmap

| Phase | Status | Description |
|---|---|---|
| **Phase 1** | ✅ Complete | React frontend, Cognito authentication, project structure |
| **Phase 2** | ✅ Complete | API Gateway, Lambda, DynamoDB, Task CRUD |
| **Phase 3** | ✅ Complete | Amazon Bedrock task analyzer (Amazon Nova Lite) |
| **Phase 4** | ✅ Complete | Focus Chamber, session lifecycle, DynamoDB persistence |
| **Phase 5** | ✅ Complete | Slag Report, deterministic analytics, Bedrock interpretation |
| **Phase 6** | Planned | Daily Forge adaptive planning, frontend hosting, Node.js runtime upgrade |
| **Phase 7** | Planned | AppSync real-time state, S3 exports, advanced personalization |

---

## AWS Cost Note

FocusForge uses pay-per-request AWS services where possible (DynamoDB, Lambda, API Gateway). Amazon Bedrock is billed per token consumed.

Actual AWS costs depend on your account's free tier eligibility, usage volume, current AWS pricing, and region. Nothing in this repository guarantees free or zero-cost operation. Review [AWS pricing](https://aws.amazon.com/pricing/) and set up billing alerts before deploying to a personal or production account.

---

## Documentation

Detailed specification documents are in `/docs`:

| Document | Contents |
|---|---|
| [00 — Project Context](docs/00-project-context.md) | Vision, metaphor, guiding principles |
| [01 — Requirements](docs/01-requirements.md) | Functional and non-functional requirements |
| [02 — Architecture](docs/02-architecture.md) | High-level architecture and service roles |
| [03 — Tech Stack](docs/03-tech-stack.md) | Technology choices and rationale |
| [04 — User Flow](docs/04-user-flow.md) | Detailed user journey |
| [05 — Data Model](docs/05-data-model.md) | Entity definitions |
| [06 — API Design](docs/06-api-design.md) | REST API contracts |
| [07 — AI Design](docs/07-ai-design.md) | Bedrock responsibilities and prompt design |
| [08 — AWS Services](docs/08-aws-services.md) | AWS service map and justifications |
| [09 — MVP Scope](docs/09-mvp-scope.md) | Must-ship vs. can-cut decisions |
| [10 — Development Plan](docs/10-development-plan.md) | Phase-by-phase build plan |
| [11 — Agent Instructions](docs/11-agent-instructions.md) | AI coding agent guidelines |
| [12 — UI/UX Specification](docs/12-ui-ux-specification.md) | Design system and screen specifications |
| [13 — Slag Report Specification](docs/13-slag-report-specification.md) | Analytical pipeline and report structure |

---

## License

ISC — see root `package.json`.
