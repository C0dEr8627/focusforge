# FocusForge — Requirements

## Functional Requirements

### Authentication
- User can register and sign in.
- User can sign out.
- User data must be isolated by authenticated identity.

### Task Management
- Create a task with description and deadline.
- View today's tasks.
- Edit or delete tasks.
- View AI-inferred task attributes.
- Allow user corrections to AI suggestions.

### AI Planning
- Estimate task effort.
- Classify task type.
- Estimate difficulty.
- Assign priority.
- Recommend task order and focus sessions.
- Generate a daily plan from available tasks and user history.

### Focus Chambers
- Start a focused work session for a task.
- Show countdown/progress.
- Record session start/end and duration.
- Allow session completion/cancellation.
- Collect a short reflection after a session.

### Outcome Tracking
- Mark task as completed, delayed, or incomplete.
- Compare planned effort with actual focused time.
- Preserve historical outcomes.

### Personal Insights
- Calculate basic productivity statistics.
- Generate an AI-powered daily Slag Report.
- Identify recurring productivity patterns.

### Real-Time
- Synchronize active focus-session state in real time where practical.

## Non-Functional Requirements
- Serverless-first AWS architecture.
- Secure authentication and authorization.
- Responsive web UI.
- Clear separation between frontend, backend, AI, and data layers.
- Avoid unnecessary AWS services.
- Keep AI outputs structured and validated.
- MVP must remain deployable within the challenge window.
- Maintain documentation in `/docs`.

## MVP Priority
P0: Authentication, task creation, task persistence, AI task analysis, daily plan, focus timer, outcome tracking.

P1: AppSync real-time state, personalized insights, Slag Report, polished dashboard.

P2: Advanced analytics, exports, additional integrations.
