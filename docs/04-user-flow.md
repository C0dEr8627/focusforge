# FocusForge — User Flow

## First-Time User

```text
Open App
  ↓
Sign Up / Sign In
  ↓
Dashboard
  ↓
Add Tasks
  ↓
AI Analyzes Tasks
  ↓
Review Daily Forge
  ↓
Start Focus Chamber
```

## Task Flow

```text
User enters:
"Finish research paper"
Deadline: Friday
        ↓
Bedrock analysis
        ↓
Estimated effort
Difficulty
Type
Priority
Suggested sessions
        ↓
User can correct suggestions
        ↓
Task saved to DynamoDB
```

## Focus Session

```text
Select Task
   ↓
Start Chamber
   ↓
Timer runs
   ↓
Session ends
   ↓
User writes optional reflection
   ↓
Session stored
```

## Outcome Flow

```text
Task
 ↓
Completed / Delayed / Incomplete
 ↓
Compare planned vs actual
 ↓
Store outcome
 ↓
Update productivity history
 ↓
Future AI planning becomes personalized
```

## Daily Close

```text
Today's activity
     ↓
DynamoDB history
     ↓
Lambda
     ↓
Bedrock
     ↓
Slag Report
     ↓
User sees insights
```
