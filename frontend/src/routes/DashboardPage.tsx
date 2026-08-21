import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MetricCard } from "../components/MetricCard";
import { NextDeadlineCard } from "../components/NextDeadlineCard";
import { SectionHeader } from "../components/SectionHeader";
import { TodaysForge } from "../components/TodaysForge";
import { analyzeTask, createTask, deleteTask, fetchDailyForge, fetchTasks, updateTask } from "../lib/api";
import { formatCurrentDate } from "../lib/dateUtils";
import type { DailyForge, Task, TaskStatus } from "../types/domain";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDeadline(deadlineStr?: string): string {
  if (!deadlineStr) return "No deadline";
  try {
    const d = new Date(deadlineStr);
    if (Number.isNaN(d.getTime())) return `Due ${deadlineStr}`;

    if (deadlineStr.includes("T") || deadlineStr.includes(":")) {
      return `Due ${d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })} at ${d.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })}`;
    }

    return `Due ${d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    })}`;
  } catch {
    return `Due ${deadlineStr}`;
  }
}

/** Returns today's YYYY-MM-DD in the browser's local timezone */
function getLocalDateString(date: Date): string {
  return date.toLocaleDateString("en-CA"); // en-CA gives YYYY-MM-DD
}

/** Returns the browser's IANA timezone string */
function getBrowserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DashboardPage() {
  const navigate = useNavigate();

  // Task state
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isTasksLoading, setIsTasksLoading] = useState(true);
  const [taskError, setTaskError] = useState<string | null>(null);

  // Forge state
  const [forge, setForge] = useState<DailyForge | null>(null);
  const [isForgeLoading, setIsForgeLoading] = useState(true);
  const [forgeError, setForgeError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [analyzingTaskId, setAnalyzingTaskId] = useState<string | null>(null);

  // Capture date/timezone once on mount
  const [currentDate] = useState<Date>(() => new Date());
  const [timezone] = useState<string>(() => getBrowserTimezone());
  const [localDateStr] = useState<string>(() => getLocalDateString(new Date()));

  // ------------------------------------------------------------------
  // Data loading
  // ------------------------------------------------------------------

  async function loadTasks() {
    setIsTasksLoading(true);
    setTaskError(null);
    try {
      const data = await fetchTasks();
      setTasks(data);
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to load tasks.");
    } finally {
      setIsTasksLoading(false);
    }
  }

  const loadForge = useCallback(async () => {
    setIsForgeLoading(true);
    setForgeError(null);
    try {
      const data = await fetchDailyForge(localDateStr, timezone);
      setForge(data);
    } catch (err) {
      setForgeError(err instanceof Error ? err.message : "Failed to load today's forge.");
    } finally {
      setIsForgeLoading(false);
    }
  }, [localDateStr, timezone]);

  useEffect(() => {
    void loadTasks();
  }, []);

  useEffect(() => {
    void loadForge();
  }, [loadForge]);

  // ------------------------------------------------------------------
  // Task handlers
  // ------------------------------------------------------------------

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;

    setIsSubmitting(true);
    setTaskError(null);
    try {
      const newTask = await createTask({
        title: title.trim(),
        deadline: deadline || undefined,
        status: "Raw" as TaskStatus,
      });
      setTasks((prev) => [newTask, ...prev]);
      setTitle("");
      setDeadline("");
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to create task.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAnalyzeTask(taskId: string) {
    setAnalyzingTaskId(taskId);
    setTaskError(null);
    try {
      const updated = await analyzeTask(taskId);
      setTasks((prev) => prev.map((t) => (t.taskId === taskId ? updated : t)));
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to analyze task.");
    } finally {
      setAnalyzingTaskId(null);
    }
  }

  async function handleToggleStatus(task: Task) {
    const nextStatus: TaskStatus =
      task.status === ("Completed" as TaskStatus)
        ? ("Raw" as TaskStatus)
        : ("Completed" as TaskStatus);

    try {
      const updated = await updateTask(task.taskId, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.taskId === task.taskId ? updated : t)));
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to update task.");
    }
  }

  async function handleDeleteTask(taskId: string) {
    try {
      await deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.taskId !== taskId));
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Failed to delete task.");
    }
  }

  // ------------------------------------------------------------------
  // Derived values
  // ------------------------------------------------------------------

  const completedCount = tasks.filter((t) => t.status === ("Completed" as TaskStatus)).length;
  const completionPercentage =
    tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const isLoading = isTasksLoading; // overall loading: tasks are the primary data

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  return (
    <div className="grid gap-6">
      {/* 1. Current day and date */}
      <p
        className="text-sm font-medium text-forge-steel"
        aria-label="Current date"
        data-testid="current-date"
      >
        {formatCurrentDate(currentDate)}
      </p>

      {/* 2. Section header */}
      <SectionHeader
        eyebrow="Your Forge"
        title="Daily Forge"
        description="Here's what you're working with today."
      />

      {/* 3. Summary metrics + Next Deadline */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Tasks completed" value={String(completedCount)} tone="success" />
        <MetricCard label="Total tasks" value={String(tasks.length)} tone="warm" />
        <MetricCard label="Completion rate" value={`${completionPercentage}%`} />
        {/* Span 2 columns on large screens so Next Deadline gets more room */}
        <div className="sm:col-span-2 lg:col-span-1">
          {!isLoading && <NextDeadlineCard tasks={tasks} now={currentDate} />}
        </div>
      </div>

      {/* Task-level error */}
      {taskError ? (
        <div
          className="rounded-md border border-forge-copper bg-forge-copper/10 p-4 text-sm text-forge-ash"
          role="alert"
        >
          {taskError}
        </div>
      ) : null}

      {/* 4. Today's Forge — primary action area */}
      <TodaysForge
        forge={forge}
        tasks={tasks}
        isLoading={isForgeLoading}
        error={forgeError}
        onRetry={() => void loadForge()}
        onFocusTask={(taskId) => navigate(`/focus?taskId=${taskId}`)}
      />

      {/* 5. Task intake + task list */}
      <section className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="forge-panel p-5">
          <h3 className="text-lg font-semibold">Add a task</h3>
          <p className="mt-1 text-xs text-forge-steel">
            Each task is analysed for type, difficulty, estimated focus time, and priority.
          </p>

          <form className="mt-4 grid gap-4" onSubmit={(e) => void handleCreateTask(e)}>
            <label className="grid gap-2 text-sm text-forge-steel">
              Task description
              <textarea
                aria-label="Task description"
                className="min-h-24 resize-y rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                disabled={isSubmitting}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Draft architectural design for new notification service…"
                required
                value={title}
              />
            </label>
            <label className="grid gap-2 text-sm text-forge-steel">
              Deadline &amp; Time (optional)
              <input
                aria-label="Deadline & Time"
                className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                disabled={isSubmitting}
                onChange={(e) => setDeadline(e.target.value)}
                type="datetime-local"
                value={deadline}
              />
            </label>
            <button
              className="forge-button-primary w-fit disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting || !title.trim()}
              type="submit"
            >
              {isSubmitting ? "Forging…" : "Add task"}
            </button>
          </form>
        </div>

        <div className="forge-panel p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">Task list</h3>
            <button
              className="text-xs text-forge-steel hover:text-forge-ember"
              onClick={() => void loadTasks()}
              type="button"
            >
              Refresh
            </button>
          </div>

          <div className="mt-4 grid gap-3">
            {isTasksLoading ? (
              <div className="py-8 text-center text-sm text-forge-steel">
                Loading your tasks…
              </div>
            ) : tasks.length === 0 ? (
              <div className="rounded-md border border-dashed border-forge-coal p-6 text-center text-sm text-forge-steel">
                No tasks yet. Add something on the left to get started.
              </div>
            ) : (
              tasks.map((task) => (
                <article
                  className="rounded-md border border-forge-coal bg-forge-black/60 p-4 transition hover:border-forge-ember/50"
                  key={task.taskId}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <button
                          aria-label={`Mark task ${task.title || (task as any).description} as ${
                            task.status === ("Completed" as TaskStatus) ? "uncompleted" : "completed"
                          }`}
                          className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                            task.status === ("Completed" as TaskStatus)
                              ? "border-forge-success bg-forge-success text-forge-black"
                              : "border-forge-steel hover:border-forge-ember"
                          }`}
                          onClick={() => void handleToggleStatus(task)}
                          type="button"
                        >
                          {task.status === ("Completed" as TaskStatus) ? "✓" : ""}
                        </button>
                        <div>
                          <h4
                            className={`font-semibold ${
                              task.status === ("Completed" as TaskStatus)
                                ? "line-through text-forge-steel"
                                : "text-forge-ash"
                            }`}
                          >
                            {task.title || (task as any).description}
                          </h4>
                          <p className="text-xs text-forge-steel">
                            {formatDeadline(task.deadline)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          className="rounded border border-forge-copper/60 bg-forge-copper/10 px-2.5 py-1 text-xs font-semibold text-forge-ember transition hover:bg-forge-copper hover:text-forge-black"
                          onClick={() => navigate(`/focus?taskId=${task.taskId}`)}
                          type="button"
                        >
                          Focus
                        </button>
                        <span className="rounded-md border border-forge-coal px-2 py-1 text-xs text-forge-ember">
                          {task.status}
                        </span>
                        <button
                          aria-label={`Delete task ${task.title || (task as any).description}`}
                          className="text-xs text-forge-steel hover:text-forge-copper"
                          onClick={() => void handleDeleteTask(task.taskId)}
                          type="button"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* AI Analysis Badges & Reasoning */}
                    {task.aiAnalysisStatus === "COMPLETED" ? (
                      <div className="ai-meta-card rounded-md border border-forge-coal/60 bg-forge-black/80 p-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-forge-copper/20 px-2 py-0.5 font-medium text-forge-ember">
                            {task.aiType || "General"}
                          </span>
                          <span
                            className={`ai-diff-badge rounded px-2 py-0.5 font-medium ${
                              task.aiDifficulty === "high"
                                ? "diff-high bg-red-950/60 text-red-300"
                                : task.aiDifficulty === "medium"
                                  ? "diff-medium bg-amber-950/60 text-amber-300"
                                  : "diff-low bg-green-950/60 text-green-300"
                            }`}
                          >
                            {task.aiDifficulty
                              ? `${task.aiDifficulty.toUpperCase()} diff`
                              : "MED diff"}
                          </span>
                          <span className="ai-time-badge rounded bg-forge-coal px-2 py-0.5 text-forge-ash font-medium">
                            ⏱ {task.aiEstimatedMinutes || 30}m focus
                          </span>
                          {task.aiPriority ? (
                            <span className="text-forge-steel">
                              Priority:{" "}
                              <strong className="text-forge-ash">{task.aiPriority}</strong>
                            </span>
                          ) : null}
                        </div>
                        {task.aiReasoning ? (
                          <p className="mt-1.5 text-xs text-forge-steel italic">
                            "{task.aiReasoning}"
                          </p>
                        ) : null}
                      </div>
                    ) : task.aiAnalysisStatus === "FAILED" ? (
                      <div className="flex items-center justify-between rounded-md border border-forge-coal/40 bg-forge-black/40 px-3 py-2 text-xs text-forge-steel">
                        <span>Analysis pending</span>
                        <button
                          className="text-forge-ember hover:underline disabled:opacity-50"
                          disabled={analyzingTaskId === task.taskId}
                          onClick={() => void handleAnalyzeTask(task.taskId)}
                          type="button"
                        >
                          {analyzingTaskId === task.taskId ? "Analysing…" : "Analyse"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
