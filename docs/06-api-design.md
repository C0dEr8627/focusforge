# FocusForge — API Design

## REST API via API Gateway

### Tasks
- `POST /tasks` — create task
- `GET /tasks` — list tasks
- `GET /tasks/{id}` — get task
- `PATCH /tasks/{id}` — update task
- `DELETE /tasks/{id}` — delete task
- `POST /tasks/{id}/analyze` — request AI analysis

### Daily Plan
- `POST /plans/generate` — generate daily plan
- `GET /plans/today` — retrieve today's plan

### Focus Sessions
- `POST /sessions` — start session
- `PATCH /sessions/{id}` — update/end session
- `GET /sessions` — list sessions

### Outcomes
- `POST /tasks/{id}/outcome` — record completed/delayed/incomplete outcome

### Reports
- `POST /reports/daily` — generate Slag Report
- `GET /reports/{date}` — retrieve report

## AppSync
Use GraphQL subscriptions for real-time Focus Chamber state where useful.

Example events:
- sessionStarted
- sessionPaused
- sessionCompleted
- sessionCancelled

## API Principles
- Authenticate every user-owned request.
- Validate all input server-side.
- Never trust client-provided userId.
- Return predictable JSON structures.
