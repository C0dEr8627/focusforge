# FocusForge — AI Design

## AI Responsibilities

### Task Analyzer
Input:
- task description
- deadline
- user historical data where useful

Output:
- task type
- difficulty
- estimated minutes
- priority
- suggested reasoning

### Daily Planner
Input:
- today's tasks
- deadlines
- available time
- historical productivity profile

Output:
- ordered tasks
- recommended sessions
- concise planning rationale

### Slag Report
Input:
- completed tasks
- delayed/incomplete tasks
- planned vs actual durations
- focus sessions
- historical patterns

Output:
- daily summary
- one or more useful insights
- actionable recommendation

## AI Safety/Quality
- AI suggestions are recommendations, not facts.
- User corrections override AI predictions for the current task.
- Validate structured AI output before storing it.
- Use deterministic calculations for measurable values such as session duration.
- Do not claim that FocusForge has scientifically measured a user's "capability"; describe observed patterns and estimates instead.

## Personalization Loop

```text
Historical Tasks
+ Focus Sessions
+ Outcomes
+ Corrections
        ↓
Productivity Profile
        ↓
Bedrock
        ↓
Better Future Recommendations
```
