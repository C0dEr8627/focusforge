import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SectionHeader } from "../components/SectionHeader";
import {
  fetchTasks,
  fetchUserSessions,
  startSession,
  updateSession,
} from "../lib/api";
import type { FocusSession, Task } from "../types/domain";

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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

export function FocusPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTaskId = searchParams.get("taskId");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(requestedTaskId || "");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const [activeSession, setActiveSession] = useState<FocusSession | null>(null);
  const [sessionStatus, setSessionStatus] = useState<"IDLE" | "ACTIVE" | "PAUSED" | "COMPLETED" | "ABANDONED">("IDLE");
  const [plannedMinutes, setPlannedMinutes] = useState<number>(25);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(25 * 60);
  const [totalSeconds, setTotalSeconds] = useState<number>(25 * 60);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 1. Load tasks and recover active/paused session
  useEffect(() => {
    async function initFocusChamber() {
      setIsLoading(true);
      setError(null);
      try {
        const userTasks = await fetchTasks();
        setTasks(userTasks);

        // Check for active or paused session
        const activeSessions = await fetchUserSessions("ACTIVE");
        const pausedSessions = await fetchUserSessions("PAUSED");

        const running = activeSessions[0] || pausedSessions[0];

        if (running) {
          setActiveSession(running);
          setSelectedTaskId(running.taskId);
          const boundTask = userTasks.find((t) => t.taskId === running.taskId);
          if (boundTask) setSelectedTask(boundTask);

          const plannedSecs = running.plannedMinutes * 60;
          setTotalSeconds(plannedSecs);

          const nowMs = Date.now();
          const startedMs = new Date(running.startedAt).getTime();
          let elapsedSecs = Math.floor((nowMs - startedMs) / 1000) - running.totalPausedSeconds;

          if (running.status === "PAUSED" && running.pausedAt) {
            const pausedMs = new Date(running.pausedAt).getTime();
            const currentPauseSecs = Math.floor((nowMs - pausedMs) / 1000);
            elapsedSecs -= currentPauseSecs;
          }

          const remaining = Math.max(0, plannedSecs - Math.max(0, elapsedSecs));
          setRemainingSeconds(remaining);
          setSessionStatus(running.status);
        } else if (requestedTaskId) {
          const matched = userTasks.find((t) => t.taskId === requestedTaskId);
          if (matched) {
            setSelectedTask(matched);
            const defaultMins = matched.aiEstimatedMinutes || matched.userAdjustedEstimate || 25;
            setPlannedMinutes(defaultMins);
            setTotalSeconds(defaultMins * 60);
            setRemainingSeconds(defaultMins * 60);
          }
        } else if (userTasks.length > 0) {
          const firstTask = userTasks[0];
          setSelectedTaskId(firstTask.taskId);
          setSelectedTask(firstTask);
          const defaultMins = firstTask.aiEstimatedMinutes || firstTask.userAdjustedEstimate || 25;
          setPlannedMinutes(defaultMins);
          setTotalSeconds(defaultMins * 60);
          setRemainingSeconds(defaultMins * 60);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to initialize Focus Chamber.");
      } finally {
        setIsLoading(false);
      }
    }

    void initFocusChamber();
  }, [requestedTaskId]);

  // Handle task selection change
  function handleSelectTask(taskId: string) {
    if (sessionStatus === "ACTIVE" || sessionStatus === "PAUSED") {
      if (!window.confirm("You have an active focus session. Changing tasks will not abandon your current session.")) {
        return;
      }
    }
    setSelectedTaskId(taskId);
    setSearchParams({ taskId });

    const matched = tasks.find((t) => t.taskId === taskId);
    if (matched) {
      setSelectedTask(matched);
      if (sessionStatus === "IDLE") {
        const mins = matched.aiEstimatedMinutes || matched.userAdjustedEstimate || 25;
        setPlannedMinutes(mins);
        setTotalSeconds(mins * 60);
        setRemainingSeconds(mins * 60);
      }
    }
  }

  // 2. Countdown timer interval loop
  useEffect(() => {
    if (sessionStatus === "ACTIVE") {
      timerRef.current = setInterval(() => {
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            void handleAutoFinish();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [sessionStatus]);

  // 3. Accidental loss prevention listener
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (sessionStatus === "ACTIVE" || sessionStatus === "PAUSED") {
        e.preventDefault();
        e.returnValue = "You have an active focus session in progress.";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [sessionStatus]);

  async function handleAutoFinish() {
    if (!activeSession) return;
    try {
      const updated = await updateSession(activeSession.sessionId, "complete");
      setActiveSession(updated);
      setSessionStatus("COMPLETED");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to auto-complete session.");
    }
  }

  // 4. Session Action Handlers
  async function handleStartSession() {
    if (!selectedTaskId) {
      setError("Please select a task to begin your focus session.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const session = await startSession(selectedTaskId, plannedMinutes);
      setActiveSession(session);
      setSessionStatus("ACTIVE");
      const secs = session.plannedMinutes * 60;
      setTotalSeconds(secs);
      setRemainingSeconds(secs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start focus session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePauseSession() {
    if (!activeSession) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const updated = await updateSession(activeSession.sessionId, "pause");
      setActiveSession(updated);
      setSessionStatus("PAUSED");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResumeSession() {
    if (!activeSession) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const updated = await updateSession(activeSession.sessionId, "resume");
      setActiveSession(updated);
      setSessionStatus("ACTIVE");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resume session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCompleteSession() {
    if (!activeSession) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const updated = await updateSession(activeSession.sessionId, "complete");
      setActiveSession(updated);
      setSessionStatus("COMPLETED");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAbandonSession() {
    if (!activeSession) return;
    if (!window.confirm("Are you sure you want to abandon this focus session?")) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const updated = await updateSession(activeSession.sessionId, "abandon");
      setActiveSession(updated);
      setSessionStatus("ABANDONED");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to abandon session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleResetNewSession() {
    setActiveSession(null);
    setSessionStatus("IDLE");
    const defaultMins = selectedTask?.aiEstimatedMinutes || selectedTask?.userAdjustedEstimate || 25;
    setPlannedMinutes(defaultMins);
    setTotalSeconds(defaultMins * 60);
    setRemainingSeconds(defaultMins * 60);
  }

  const progressPercent = totalSeconds > 0 ? ((totalSeconds - remainingSeconds) / totalSeconds) * 100 : 0;
  const strokeDashoffset = 283 - (283 * progressPercent) / 100;

  return (
    <div className="grid gap-6">
      <SectionHeader
        eyebrow="Focus Chamber"
        title="Distraction-Free Focus Execution"
        description="Immersion chamber for deep work sessions with active state tracking and persistence."
      />

      {error ? (
        <div className="rounded-md border border-forge-copper bg-forge-copper/10 p-4 text-sm text-forge-ash" role="alert">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        
        {/* Left Column: Task Context & Selector */}
        <section className="forge-panel flex flex-col justify-between p-6">
          <div>
            <div className="flex items-center justify-between border-b border-forge-coal/60 pb-4">
              <h3 className="text-lg font-semibold text-forge-ash">Target Task</h3>
              <label className="text-xs text-forge-steel">
                Select Task:
                <select
                  aria-label="Select Task"
                  className="ml-2 rounded border border-forge-coal bg-forge-black px-2 py-1 text-xs text-forge-ash outline-none focus:border-forge-ember"
                  disabled={sessionStatus === "ACTIVE" || sessionStatus === "PAUSED"}
                  onChange={(e) => handleSelectTask(e.target.value)}
                  value={selectedTaskId}
                >
                  {tasks.map((t) => (
                    <option key={t.taskId} value={t.taskId}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-sm text-forge-steel">
                Loading task context...
              </div>
            ) : selectedTask ? (
              <div className="mt-5 grid gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-forge-ember">
                    {selectedTask.status}
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-forge-ash">{selectedTask.title}</h2>
                  <p className="mt-1 text-xs text-forge-steel">
                    {formatDeadline(selectedTask.deadline)}
                  </p>
                </div>

                {/* AI Metadata Badge Bar */}
                <div className="rounded-md border border-forge-coal/80 bg-forge-black/60 p-4 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-forge-copper/20 px-2.5 py-1 font-medium text-forge-ember">
                      {selectedTask.aiType || "General"}
                    </span>
                    <span
                      className={`rounded px-2.5 py-1 font-medium ${
                        selectedTask.aiDifficulty === "high"
                          ? "bg-red-950/60 text-red-300 border border-red-800/40"
                          : selectedTask.aiDifficulty === "medium"
                            ? "bg-amber-950/60 text-amber-300 border border-amber-800/40"
                            : "bg-green-950/60 text-green-300 border border-green-800/40"
                      }`}
                    >
                      {selectedTask.aiDifficulty ? `${selectedTask.aiDifficulty.toUpperCase()} DIFFICULTY` : "MED DIFFICULTY"}
                    </span>
                    <span className="rounded bg-forge-coal px-2.5 py-1 font-medium text-forge-ash">
                      ⏱ {selectedTask.aiEstimatedMinutes || 30}m Est
                    </span>
                    {selectedTask.aiPriority ? (
                      <span className="text-forge-steel">
                        Priority: <strong className="text-forge-ash">{selectedTask.aiPriority}</strong>
                      </span>
                    ) : null}
                  </div>

                  {selectedTask.aiReasoning ? (
                    <p className="mt-3 text-xs text-forge-steel italic border-t border-forge-coal/40 pt-2">
                      "{selectedTask.aiReasoning}"
                    </p>
                  ) : null}
                </div>

                {/* Planned Duration Picker */}
                {sessionStatus === "IDLE" ? (
                  <div className="mt-2 grid gap-2">
                    <label className="text-xs text-forge-steel">
                      Target Session Duration:
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[15, 25, 45, 60, 90].map((mins) => (
                        <button
                          key={mins}
                          className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                            plannedMinutes === mins
                              ? "border-forge-copper bg-forge-copper text-forge-ash shadow-sm"
                              : "border-forge-coal bg-forge-black/40 text-forge-steel hover:border-forge-ember hover:text-forge-ash"
                          }`}
                          onClick={() => {
                            setPlannedMinutes(mins);
                            setTotalSeconds(mins * 60);
                            setRemainingSeconds(mins * 60);
                          }}
                          type="button"
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-forge-steel">
                No task selected. Add a task on the Dashboard first.
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-forge-coal/60 pt-4 text-xs text-forge-steel flex items-center justify-between">
            <span>Session state persists to DynamoDB</span>
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Active Sync
            </span>
          </div>
        </section>

        {/* Right Column: Central Timer Display */}
        <section className="forge-panel flex flex-col items-center justify-center p-8 text-center relative overflow-hidden">
          
          {/* Status Banner */}
          <div className="mb-4">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                sessionStatus === "ACTIVE"
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                  : sessionStatus === "PAUSED"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : sessionStatus === "COMPLETED"
                      ? "bg-forge-copper/20 text-forge-ember border border-forge-copper/40"
                      : sessionStatus === "ABANDONED"
                        ? "bg-red-950/60 text-red-400 border border-red-800/40"
                        : "bg-forge-coal text-forge-steel"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  sessionStatus === "ACTIVE"
                    ? "bg-emerald-400 animate-ping"
                    : sessionStatus === "PAUSED"
                      ? "bg-amber-400"
                      : "bg-forge-steel"
                }`}
              />
              {sessionStatus === "IDLE" ? "Ready to Forge" : sessionStatus}
            </span>
          </div>

          {/* Radial Countdown Timer */}
          <div className="relative flex items-center justify-center my-4">
            <svg className="h-64 w-64 transform -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="45"
                className="stroke-forge-coal"
                strokeWidth="6"
                fill="transparent"
              />
              <circle
                cx="50"
                cy="50"
                r="45"
                className={`transition-all duration-1000 ${
                  sessionStatus === "ACTIVE"
                    ? "stroke-forge-ember"
                    : sessionStatus === "PAUSED"
                      ? "stroke-amber-400"
                      : "stroke-forge-copper"
                }`}
                strokeWidth="6"
                strokeDasharray="283"
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center">
              <span className="text-5xl font-extrabold tracking-tight text-forge-ash font-mono">
                {formatTime(remainingSeconds)}
              </span>
              <span className="mt-1 text-xs text-forge-steel uppercase tracking-widest font-semibold">
                {sessionStatus === "IDLE"
                  ? `${plannedMinutes} Min Session`
                  : sessionStatus === "COMPLETED"
                    ? "Session Finished"
                    : sessionStatus === "ABANDONED"
                      ? "Session Abandoned"
                      : `${Math.round(progressPercent)}% Elapsed`}
              </span>
            </div>
          </div>

          {/* Action Control Buttons */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {sessionStatus === "IDLE" ? (
              <button
                className="forge-button-primary min-w-36 py-2.5 text-base disabled:opacity-50"
                disabled={isSubmitting || !selectedTaskId}
                onClick={() => void handleStartSession()}
                type="button"
              >
                {isSubmitting ? "Starting..." : "Start Focus"}
              </button>
            ) : sessionStatus === "ACTIVE" ? (
              <>
                <button
                  className="forge-button-secondary min-w-28 py-2.5 disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handlePauseSession()}
                  type="button"
                >
                  Pause
                </button>
                <button
                  className="forge-button-primary min-w-36 py-2.5 disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handleCompleteSession()}
                  type="button"
                >
                  Complete
                </button>
                <button
                  className="rounded-md border border-red-900/60 bg-red-950/30 px-4 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-900/40 focus:outline-none disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handleAbandonSession()}
                  type="button"
                >
                  Abandon
                </button>
              </>
            ) : sessionStatus === "PAUSED" ? (
              <>
                <button
                  className="forge-button-primary min-w-32 py-2.5 disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handleResumeSession()}
                  type="button"
                >
                  Resume
                </button>
                <button
                  className="forge-button-secondary min-w-32 py-2.5 disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handleCompleteSession()}
                  type="button"
                >
                  Complete
                </button>
                <button
                  className="rounded-md border border-red-900/60 bg-red-950/30 px-4 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-900/40 focus:outline-none disabled:opacity-50"
                  disabled={isSubmitting}
                  onClick={() => void handleAbandonSession()}
                  type="button"
                >
                  Abandon
                </button>
              </>
            ) : (
              <button
                className="forge-button-primary min-w-36 py-2.5"
                onClick={handleResetNewSession}
                type="button"
              >
                New Session
              </button>
            )}
          </div>
        </section>

      </div>
    </div>
  );
}
