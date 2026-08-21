/**
 * FocusForge — Today's Forge component.
 *
 * Renders the AI-planned execution sequence for the day as a vertical timeline.
 * Handles: loading, error, empty, COMPLETED, FALLBACK, SKIPPED, FAILED states.
 *
 * The component receives:
 *   - `forge`  — the DailyForge response (or null / undefined while loading)
 *   - `tasks`  — the full task list from the existing task API (for metadata join)
 *   - `isLoading` — true while the Forge API call is in flight
 *   - `error`  — error message if the call failed
 *   - `onRetry` — callback to retry after an error
 *   - `onFocusTask` — callback when the user clicks Focus on a step
 */

import type { DailyForge, ForgeTaskEntry, Task } from "../types/domain";
import { formatDeadlineTime, parseDeadline } from "../lib/dateUtils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TodaysForgeProps = {
  forge: DailyForge | null;
  tasks: Task[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onFocusTask: (taskId: string) => void;
  now?: Date;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a lookup map from taskId → Task for O(1) joins */
function buildTaskMap(tasks: Task[]): Map<string, Task> {
  return new Map(tasks.map((t) => [t.taskId, t]));
}

/** Human-friendly deadline label for a single Forge step */
function formatStepDeadline(deadlineStr: string | undefined): string | null {
  if (!deadlineStr) return null;
  const d = parseDeadline(deadlineStr);
  if (!d) return null;

  const dateLabel = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const timeLabel = formatDeadlineTime(d);
  return `${dateLabel} · ${timeLabel}`;
}

/** Human-readable priority label */
function priorityLabel(priority: string | undefined): string | null {
  if (!priority) return null;
  const map: Record<string, string> = {
    high: "High priority",
    medium: "Medium priority",
    low: "Low priority",
  };
  return map[priority] ?? null;
}

/** Human-readable AI-status badge text */
function aiBadgeText(aiStatus: DailyForge["aiStatus"]): string | null {
  if (aiStatus === "COMPLETED") return "AI-planned sequence";
  if (aiStatus === "FALLBACK") return "Priority-based plan";
  return null;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ForgeStepConnector({ isLast }: { isLast: boolean }) {
  if (isLast) return null;
  return (
    <div aria-hidden="true" className="ml-[9px] h-6 w-px bg-forge-coal" />
  );
}

type ForgeStepProps = {
  entry: ForgeTaskEntry;
  task: Task | undefined;
  isLast: boolean;
  onFocusTask: (taskId: string) => void;
};

function ForgeStep({ entry, task, isLast, onFocusTask }: ForgeStepProps) {
  const isCompleted =
    task?.status === "Completed" || task?.status === "completed";

  const title = task?.title ?? `Task ${entry.taskId}`;
  const deadline = formatStepDeadline(task?.deadline);
  const effort =
    task?.userAdjustedEstimate ?? task?.aiEstimatedMinutes
      ? `${task!.userAdjustedEstimate ?? task!.aiEstimatedMinutes} min`
      : null;
  const priority = priorityLabel(task?.aiPriority);
  const metaParts = [effort, priority, deadline].filter(Boolean);

  return (
    <li className="relative">
      <div className="flex items-start gap-3">
        {/* Step indicator */}
        <div className="flex flex-col items-center shrink-0 pt-0.5">
          <div
            aria-hidden="true"
            className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 ${
              isCompleted
                ? "border-forge-success bg-forge-success"
                : "border-forge-copper bg-forge-iron"
            }`}
          >
            {isCompleted ? (
              <svg
                className="h-2.5 w-2.5 text-forge-black"
                fill="none"
                viewBox="0 0 10 10"
                aria-hidden="true"
              >
                <path
                  d="M1.5 5.5 4 8l5-6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-forge-copper" />
            )}
          </div>
          <ForgeStepConnector isLast={isLast} />
        </div>

        {/* Step content */}
        <div
          className={`mb-4 min-w-0 flex-1 rounded-md border p-3 transition ${
            isCompleted
              ? "border-forge-coal/40 bg-forge-black/30"
              : "border-forge-coal bg-forge-black/60 hover:border-forge-ember/50"
          }`}
        >
          {/* Position + title row */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span
                className="mr-2 text-xs font-semibold text-forge-copper"
                aria-label={`Step ${entry.position}`}
              >
                {entry.position}.
              </span>
              <span
                className={`text-sm font-semibold ${
                  isCompleted ? "text-forge-steel line-through" : "text-forge-ash"
                }`}
              >
                {title}
              </span>
            </div>

            {/* Focus button — only for non-completed tasks */}
            {!isCompleted && (
              <button
                type="button"
                aria-label={`Focus on ${title}`}
                className="shrink-0 rounded border border-forge-copper/60 bg-forge-copper/10 px-2 py-0.5 text-xs font-semibold text-forge-ember transition hover:bg-forge-copper hover:text-forge-black focus:outline-none focus-visible:ring-2 focus-visible:ring-forge-ember"
                onClick={() => onFocusTask(entry.taskId)}
              >
                Focus
              </button>
            )}

            {isCompleted && (
              <span className="shrink-0 rounded border border-forge-success/40 bg-forge-success/10 px-2 py-0.5 text-xs font-medium text-forge-success">
                Done
              </span>
            )}
          </div>

          {/* Meta row — effort, priority, deadline */}
          {metaParts.length > 0 && (
            <p className="mt-1.5 text-xs text-forge-steel">
              {metaParts.join(" · ")}
            </p>
          )}

          {/* AI reason */}
          {entry.reason && (
            <p className="mt-2 text-xs text-forge-steel/80 italic">
              "{entry.reason}"
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function ForgeSkeleton() {
  return (
    <div
      className="forge-panel p-5"
      aria-label="Today's Forge loading"
      aria-busy="true"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
        Today's Forge
      </p>
      <p className="mt-1 text-sm text-forge-steel">Planning your day…</p>
      <div className="mt-4 space-y-3" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-md border border-forge-coal bg-forge-black/40"
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------

function ForgeError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="forge-panel p-5" aria-label="Today's Forge error">
      <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
        Today's Forge
      </p>
      <div className="mt-3">
        <p className="text-sm font-semibold text-forge-ash">
          We couldn't prepare your Forge right now.
        </p>
        <p className="mt-1 text-xs text-forge-steel">
          Your tasks are still available below.
        </p>
        <button
          type="button"
          className="forge-button-secondary mt-3 text-xs"
          onClick={onRetry}
        >
          Try again
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function ForgeEmpty() {
  return (
    <div className="forge-panel p-5" aria-label="Today's Forge">
      <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
        Today's Forge
      </p>
      <div className="mt-3">
        <p className="text-sm font-semibold text-forge-ash">Your Forge is clear.</p>
        <p className="mt-1 text-xs text-forge-steel">
          No tasks need your attention right now. Add a task below when you're ready.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function TodaysForge({
  forge,
  tasks,
  isLoading,
  error,
  onRetry,
  onFocusTask,
}: TodaysForgeProps) {
  if (isLoading) return <ForgeSkeleton />;
  if (error) return <ForgeError onRetry={onRetry} />;
  if (!forge || forge.eligibleTaskCount === 0 || forge.tasks.length === 0) {
    return <ForgeEmpty />;
  }

  const taskMap = buildTaskMap(tasks);
  const badge = aiBadgeText(forge.aiStatus);

  // Sort by position (backend should already sort, but defensive)
  const sorted = [...forge.tasks].sort((a, b) => a.position - b.position);

  return (
    <section className="forge-panel p-5" aria-label="Today's Forge">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
          Today's Forge
        </p>
        {badge && (
          <span className="text-xs text-forge-steel/70">{badge}</span>
        )}
      </div>

      <h3 className="mt-1 text-base font-semibold text-forge-ash">
        Your recommended path for today
      </h3>

      {/* Timeline */}
      <ol
        className="mt-4 list-none p-0"
        aria-label="Task sequence"
      >
        {sorted.map((entry, idx) => (
          <ForgeStep
            key={entry.taskId}
            entry={entry}
            task={taskMap.get(entry.taskId)}
            isLast={idx === sorted.length - 1}
            onFocusTask={onFocusTask}
          />
        ))}
      </ol>
    </section>
  );
}
