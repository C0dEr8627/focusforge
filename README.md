# FocusForge

> **Focus it. Forge it. Finish it.**

FocusForge is an AI-assisted task planning and focus application built on AWS. It turns a raw task list into a structured daily execution plan, guides timed focus sessions, and generates evidence-based productivity reports — all powered by Amazon Bedrock.

---

## Key Features

### Light / Dark Theme
- System-aware initial theme — uses `prefers-color-scheme` when no preference is saved
- One-click toggle in the navigation bar (☀ / ☾)
- Preference persisted to `localStorage` across sessions
- Flash-free startup — a blocking inline script applies the saved theme before React renders
- Both themes are fully coherent: background, surface, borders, text, accents, status colours

### Authentication
- Sign up, sign in, sign out via Amazon Cognito
- Confirm sign-up via email verification code
- Forgot password / reset password via email
- Session persistence across browser refreshes
- Protected routes — unauthenticated users redirected to `/auth`

### Task Management
- Create tasks with a title and optional deadline
- View, update, and delete tasks
- Task statuses: `Raw` → `Queued` → `InProgress` → `Completed` / `Delayed` / `Incomplete`

### AI Task Analysis (Bedrock)
Every new task is automatically analysed by Amazon Nova Lite. The model infers:
- Task type (e.g. Technical, Research, Administrative)
- Difficulty: `low` / `medium` / `high`
- Priority: `low` / `medium` / `high`
- Estimated focus duration
- One-sentence reasoning

Task creation succeeds even if Bedrock is unavailable. Failed analyses can be retried.

### Focus Chamber
- Start a timed focus session for any task
- Pause and resume mid-session
- Complete or abandon a session
- Session state is persisted — recovers after browser refresh

### Next Deadline
- Prominent card on the Dashboard showing the nearest upcoming non-completed task deadline
- Updates in real time from the user's local timezone
- Human-readable relative time ("Due in 2h 14m", "Tomorrow · 10:00 AM")

### Today's Forge
The centrepiece of the Dashboard. Bedrock determines the optimal execution sequence for the user's active tasks.

- Application code determines which tasks are **eligible** (deadline not passed, not completed, valid data)
- Bedrock proposes the **execution sequence and reasoning** for those tasks
- Application code **validates** the Bedrock response strictly before use
- If Bedrock fails, a **deterministic fallback** orders tasks by deadline → priority → effort
- The daily Forge is **cached in DynamoDB** — subsequent requests return the cached plan without calling Bedrock again
- The timeline UI shows position, title, effort, priority, deadline, and AI reasoning for each step

### Daily Slag Report
- Deterministic metrics calculated in Lambda (no AI involvement): Forge output, execution efficiency, focus behaviour, deadline behaviour, task performance, 7-day personal baseline
- Bedrock interprets pre-calculated metrics and generates observations, patterns, and recommendations
- Reports are cached in DynamoDB per user per date
- Regeneration is throttled to 3 calls per report per hour

---

## User Flow

```
User
 │
 ▼
Sign In / Create Account
 │  (Cognito authentication)
 ▼
Dashboard
 ├── View current date and Next Deadline
 ├── View Today's Forge (AI-planned sequence)
 ├── Add tasks (Bedrock analysis runs automatically)
 └── Task list with status and AI metadata
 │
 ▼
Focus Chamber
 ├── Start focus session for a task
 ├── Pause / resume
 └── Complete or abandon
 │
 ▼
Slag Report
 ├── View deterministic productivity metrics
 └── Read Bedrock-generated observations and recommendations
```

Password reset flow:

```
Forgot Password
 │
 ▼
Enter email → receive verification code
 │
 ▼
Enter code + new password
 │
 ▼
Return to Sign In
```

---

## Architecture

```
Browser (React + Tailwind)
 │
 ├── Amazon Cognito          (authentication)
 │
 ▼
Amazon API Gateway (REST)   (Cognito authorizer on all routes)
 │
 ▼
AWS Lambda (Node.js 20)     (single function, path-dispatched)
 ├── Amazon DynamoDB         (single-table, all entities)
 └── Amazon Bedrock          (Nova Lite — task analysis, Forge planning, Slag Report)
```

### AWS Services Used

| Service | Purpose |
|---|---|
| Amazon Cognito | User authentication and JWT issuance |
| Amazon API Gateway | REST API with Cognito authorizer, CORS |
| AWS Lambda | Application logic — task, session, Forge, and report handling |
| Amazon DynamoDB | Single-table storage (tasks, sessions, Forge plans, reports) |
| Amazon Bedrock (Nova Lite) | Task analysis, daily Forge sequencing, Slag Report generation |
| Amazon CloudWatch | Lambda log group with 14-day retention |
| AWS CDK | Infrastructure as Code |

---

## Today's Forge — Architecture Detail

Today's Forge separates concern clearly between application code and AI:

```
All user tasks from DynamoDB
 │
 ▼
Application eligibility filtering
(completed tasks, overdue deadlines, invalid data excluded — no AI involvement)
 │
 ▼
Eligible tasks
 │
 ▼
Amazon Bedrock
(proposes execution sequence and per-task reasoning only)
 │
 ▼
Application validation
(task IDs, positions, completeness, reasons — strict checks)
 │
 ├── Valid ──────────────────── Invalid / Bedrock error
 │                                      │
 ▼                                      ▼
Store in DynamoDB              Deterministic fallback
(cache per user per date)      (deadline → priority → effort → taskId)
 │
 ▼
Frontend timeline
```

Bedrock does **not**:
- Create or remove tasks
- Modify task titles, deadlines, priorities, or status
- Determine which tasks are eligible
- Change any task metadata

It only proposes: `taskId → position → reason`.

---

## Technology Stack

### Frontend
- React 19, TypeScript 5.9
- Vite 7 (build), Tailwind CSS 3.4 (Forged Copper design system)
- React Router 7 (routing with protected/public route guards)
- AWS Amplify 6 (Cognito integration)
- Vitest 4 + React Testing Library (testing)
- No external chart or UI component library

### Backend
- Node.js 20, TypeScript 5.7
- AWS Lambda (single function, path-dispatched)
- AWS SDK v3: DynamoDB Document Client, Bedrock Runtime
- Vitest 4 (testing)

### Infrastructure
- AWS CDK v2 (TypeScript)
- Single CloudFormation stack: `FocusForgeStack`

### AI
- Amazon Bedrock — `apac.amazon.nova-lite-v1:0`
- Three distinct uses: task analysis, Forge sequencing, Slag Report interpretation
- Each use has its own prompt, validation pipeline, and version constant

### Database
- Amazon DynamoDB — single table: `FocusForgeTable`
- On-demand billing, no GSI required

---

## API Reference

All endpoints require a Cognito Bearer token (`Authorization: Bearer <idToken>`).

### Today's Forge

**`POST /forge/daily`**

Generates or returns the cached daily Forge plan.

Request:
```json
{
  "date": "2026-08-21",
  "timezone": "Asia/Kolkata"
}
```

Response:
```json
{
  "forge": {
    "forgeId": "uuid",
    "userId": "...",
    "date": "2026-08-21",
    "timezone": "Asia/Kolkata",
    "generatedAt": "2026-08-21T06:00:00.000Z",
    "tasks": [
      { "taskId": "...", "position": 1, "reason": "Approaching deadline and high priority." }
    ],
    "eligibleTaskCount": 3,
    "aiStatus": "COMPLETED",
    "promptVersion": "v1"
  }
}
```

`aiStatus` values:
- `COMPLETED` — Bedrock produced a valid sequence
- `FALLBACK` — Bedrock failed; deterministic ordering used
- `SKIPPED` — No eligible tasks; empty plan returned without calling Bedrock

**Caching**: a valid cached Forge for the requested user+date is returned immediately without calling Bedrock again.

### Tasks

| Method | Path | Description |
|---|---|---|
| `POST` | `/tasks` | Create task (triggers Bedrock analysis) |
| `GET` | `/tasks` | List all tasks for the user |
| `GET` | `/tasks/{taskId}` | Get single task |
| `PATCH` | `/tasks/{taskId}` | Update task |
| `DELETE` | `/tasks/{taskId}` | Delete task |
| `POST` | `/tasks/{taskId}/analyze` | Retry Bedrock analysis |

### Sessions

| Method | Path | Description |
|---|---|---|
| `POST` | `/tasks/{taskId}/sessions` | Start focus session |
| `GET` | `/tasks/{taskId}/sessions` | List sessions for a task |
| `GET` | `/sessions` | List all user sessions |
| `GET` | `/sessions/{sessionId}` | Get single session |
| `PATCH` | `/sessions/{sessionId}` | Update session (pause/resume/complete/abandon) |

### Reports

| Method | Path | Description |
|---|---|---|
| `POST` | `/reports/daily` | Generate daily Slag Report |
| `GET` | `/reports/daily/{date}` | Get cached report for date |
| `GET` | `/reports/daily/{date}?force=true` | Force regeneration |

---

## Data Model

FocusForge uses a single DynamoDB table (`FocusForgeTable`) with a composite key.

| Entity | PK | SK |
|---|---|---|
| Task | `USER#<userId>` | `TASK#<taskId>` |
| Focus Session | `USER#<userId>` | `SESSION#<sessionId>` |
| Daily Forge | `USER#<userId>` | `FORGE#DAILY#<YYYY-MM-DD>` |
| Slag Report | `USER#<userId>` | `REPORT#DAILY#<YYYY-MM-DD>` |

All queries use `PK = USER#<userId>` with `begins_with(SK, ...)`. No GSI required.

---

## AI Safety and Reliability

FocusForge does not blindly trust generative AI output.

### Task Analysis
- JSON output is sanitised (strip markdown fences) then parsed
- Each field is validated: type, range, and length
- Invalid or missing fields fall back to safe defaults
- Task creation succeeds even when Bedrock is unavailable

### Today's Forge
- Application code, not Bedrock, determines which tasks are eligible
- Every Bedrock response is validated: task IDs must match eligible set, no duplicates, sequential positions starting at 1, every eligible task represented exactly once, non-empty reasons
- Any validation failure triggers the deterministic fallback
- Fallback is stored in DynamoDB and serves as a usable plan (marked `aiStatus: FALLBACK`)
- Temperature is set low (0.2) to reduce variance
- Prompt version is stored with each Forge record

### Slag Report
- Bedrock receives only pre-calculated metrics — never raw task or session records
- Output is validated: summary, observations, patterns, and recommendations are each checked for type and length
- If Bedrock fails, deterministic metrics are still returned with `aiStatus: FAILED`
- Regeneration is throttled to 3 calls per report per hour

---

## Setup Guide

### Prerequisites

- Node.js 20+
- npm
- AWS CLI configured with credentials for account `161086579147` (or your own)
- AWS CDK v2 installed globally: `npm install -g aws-cdk`
- An Amazon Cognito User Pool (the existing one is referenced by ARN in the CDK stack)
- Bedrock model access enabled for `apac.amazon.nova-lite-v1:0` in `ap-south-1`

### Clone and Install

```bash
git clone <repository-url>
cd focusforge

# Frontend
cd frontend && npm install

# Backend (for local testing only — Lambda is bundled by CDK)
cd ../backend && npm install

# Infrastructure
cd ../infrastructure && npm install
```

### Environment Variables

Copy `frontend/.env.example` to `frontend/.env.local` and fill in your values:

```
VITE_AWS_REGION=ap-south-1
VITE_COGNITO_USER_POOL_ID=<your-user-pool-id>
VITE_COGNITO_USER_POOL_CLIENT_ID=<your-user-pool-client-id>
VITE_API_BASE_URL=https://<your-api-id>.execute-api.ap-south-1.amazonaws.com/prod
```

Never commit `.env.local`. It is excluded by `.gitignore`.

### Local Development

```bash
# Start the frontend dev server
cd frontend
npm run dev
```

The backend runs in Lambda — there is no local backend server. The frontend calls the deployed API.

### Running Tests

```bash
# Frontend
cd frontend && npm test

# Backend
cd backend && npm test
```

---

## Deployment Guide

### 1. Synthesise (validate CloudFormation)

```bash
cd infrastructure
npx cdk synth
```

### 2. Review the diff

```bash
npx cdk diff
```

Review every resource change before deploying. Look for unexpected replacements, IAM changes, or destructive operations.

### 3. Deploy

```bash
npx cdk deploy
```

This deploys the Lambda, API Gateway, DynamoDB table, IAM roles, and CloudWatch log group.

### 4. Deploy the frontend

Build the production bundle:

```bash
cd frontend
npm run build
```

The output is in `frontend/dist/`. Deploy it to your hosting provider. If using AWS Amplify Hosting, connect the repository and set the build command to `npm run build` with the output directory as `dist`.

---

## Deployed Application

**Live Application:** https://main.d1h3eqrqeubhv6.amplifyapp.com

**API Base URL:** `https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod`

**Region:** `ap-south-1` (Mumbai)

---

## Project Structure

```
focusforge/
├── frontend/
│   ├── src/
│   │   ├── auth/          AuthProvider, AuthRoutes
│   │   ├── components/    AppShell, MetricCard, NextDeadlineCard,
│   │   │                  SectionHeader, TodaysForge
│   │   ├── lib/           api.ts, amplify.ts, dateUtils.ts, taskUtils.ts
│   │   ├── routes/        AuthPage, DashboardPage, FocusPage, ReportPage
│   │   └── types/         domain.ts
│   └── ...
├── backend/
│   └── src/
│       ├── handlers/      forge.ts, tasks.ts (main entry point)
│       ├── lib/           analytics.ts, auth.ts, bedrock.ts,
│       │                  dynamodb.ts, forgeEligibility.ts,
│       │                  forgeReport.ts, response.ts, slagReport.ts
│       ├── repositories/  forgeRepository.ts, reportRepository.ts,
│       │                  sessionRepository.ts, taskRepository.ts
│       └── types/         forge.ts, report.ts, session.ts, task.ts
├── infrastructure/
│   ├── bin/               focusforge-infra.ts
│   └── lib/               focusforge-stack.ts
└── docs/                  Architecture and specification documents
```

---

## Testing

| Suite | Tests | Result |
|---|---|---|
| Frontend | 135 | ✅ Pass |
| Backend | 215 | ✅ Pass |
| **Total** | **350** | **✅ All pass** |

**Build:** ✅ Production build passes  
**CDK synth:** ✅ No errors  
**Diagnostics:** ✅ Zero across all changed files

---

## Known Limitations

- The daily Forge is generated once per day and cached. If new tasks are added after the Forge is generated, they will not appear in the current day's plan until the next day (or if the cache is cleared).
- The Slag Report personal baseline requires at least 3 days of prior activity to activate comparisons. New users will see baseline metrics as "insufficient" until enough history accumulates.
- Focus session pause count is only tracked for sessions created after Phase 5. Historical sessions default to `pauseCount: 0`.
- The frontend is not deployed to CloudFront in the current infrastructure stack — it runs separately via Amplify Hosting.
- `nodejs20.x` Lambda runtime will require upgrade to `nodejs24.x` before the AWS deprecation enforcement date (2027-03-03).
