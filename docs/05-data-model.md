# FocusForge — Data Model

## User
- userId
- email
- name
- timezone
- createdAt

## Task
- taskId
- userId
- title/description
- deadline
- status
- aiType
- aiDifficulty
- aiPriority
- aiEstimatedMinutes
- userAdjustedEstimate
- createdAt
- updatedAt

## FocusSession
- sessionId
- taskId
- userId
- plannedMinutes
- actualMinutes
- startedAt
- endedAt
- status
- reflection

## DailyPlan
- planId
- userId
- date
- orderedTaskIds
- reasoning/summary
- createdAt

## ProductivityProfile
- userId
- productiveWindows
- averageEstimationError
- taskTypePerformance
- completionRate
- delayPatterns
- updatedAt

## SlagReport
- reportId
- userId
- date
- completedCount
- delayedCount
- incompleteCount
- focusMinutes
- aiInsight
- createdAt

## Data Rules
- Every user-owned entity must contain userId.
- Users must never access another user's data.
- Store timestamps consistently.
- Prefer immutable historical session records.
