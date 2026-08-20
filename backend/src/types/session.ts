export type SessionStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "ABANDONED";

export interface FocusSession {
  sessionId: string;
  taskId: string;
  userId: string;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: string;
  endedAt?: string;
  pausedAt?: string;
  totalPausedSeconds: number;
  /** Number of times the session was paused. Defaults to 0 for records predating Phase 5. */
  pauseCount: number;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSessionInput {
  plannedMinutes?: number;
}

export type SessionAction = "pause" | "resume" | "complete" | "abandon";

export interface UpdateSessionInput {
  action: SessionAction;
}
