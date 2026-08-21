import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import * as amplifyAuth from "aws-amplify/auth";
import * as amplifyLib from "../lib/amplify";
import * as api from "../lib/api";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import type { DailyForge, Task } from "../types/domain";

// ---------------------------------------------------------------------------
// Module mocks — same pattern as existing tests
// ---------------------------------------------------------------------------
vi.mock("aws-amplify/auth", () => ({
  getCurrentUser: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
  signOut: vi.fn(),
  resetPassword: vi.fn(),
  confirmResetPassword: vi.fn(),
  fetchAuthSession: vi.fn().mockResolvedValue({
    tokens: { idToken: { toString: () => "mock-token" } },
  }),
}));

vi.mock("../lib/amplify", () => ({
  configureAmplifyAuth: vi.fn(),
  getMissingCognitoConfig: vi.fn(),
}));

vi.mock("../lib/api", () => ({
  fetchTasks: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  analyzeTask: vi.fn(),
  startSession: vi.fn(),
  updateSession: vi.fn(),
  fetchTaskSessions: vi.fn(),
  fetchUserSessions: vi.fn(),
  generateDailyReport: vi.fn(),
  fetchDailyReport: vi.fn(),
  fetchDailyForge: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockUser = {
  userId: "user-sub-12345",
  username: "forge-user@example.com",
  signInDetails: { loginId: "forge-user@example.com" },
};

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

let _counter = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  _counter++;
  return {
    taskId: `task-${String(_counter).padStart(3, "0")}`,
    title: `Task ${_counter}`,
    status: "Raw",
    createdAt: "2026-08-21T00:00:00.000Z",
    updatedAt: "2026-08-21T00:00:00.000Z",
    ...overrides,
  };
}

function makeForge(overrides: Partial<DailyForge> = {}): DailyForge {
  return {
    forgeId: "forge-1",
    userId: "user-sub-12345",
    date: "2026-08-21",
    timezone: "UTC",
    generatedAt: "2026-08-21T06:00:00.000Z",
    tasks: [],
    eligibleTaskCount: 0,
    aiStatus: "COMPLETED",
    promptVersion: "v1",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(amplifyLib.configureAmplifyAuth).mockReturnValue({
    configured: true,
    missingConfig: [],
  });
  vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
  vi.mocked(api.fetchTasks).mockResolvedValue([]);
  vi.mocked(api.fetchDailyForge).mockResolvedValue(makeForge());
});

// ---------------------------------------------------------------------------
// API integration
// ---------------------------------------------------------------------------
describe("API integration", () => {
  it("calls fetchDailyForge on mount", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(vi.mocked(api.fetchDailyForge)).toHaveBeenCalledOnce();
    });
  });

  it("passes a YYYY-MM-DD date string as the first argument", async () => {
    renderDashboard();
    await waitFor(() => {
      const [date] = vi.mocked(api.fetchDailyForge).mock.calls[0];
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  it("passes a non-empty timezone string as the second argument", async () => {
    renderDashboard();
    await waitFor(() => {
      const [, tz] = vi.mocked(api.fetchDailyForge).mock.calls[0];
      expect(typeof tz).toBe("string");
      expect(tz.length).toBeGreaterThan(0);
      // Should not be hardcoded to Asia/Kolkata
      expect(tz).not.toBe("Asia/Kolkata");
    });
  });

  it("uses the browser IANA timezone (not a hardcoded value)", async () => {
    renderDashboard();
    await waitFor(() => {
      const [, tz] = vi.mocked(api.fetchDailyForge).mock.calls[0];
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      expect(tz).toBe(browserTz);
    });
  });

  it("calls fetchDailyForge only once on mount (no unnecessary re-calls)", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(vi.mocked(api.fetchDailyForge)).toHaveBeenCalledOnce();
    });
    // Wait a tick and confirm it was still only called once
    await new Promise((r) => setTimeout(r, 50));
    expect(vi.mocked(api.fetchDailyForge)).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// Loading state
// ---------------------------------------------------------------------------
describe("Loading state", () => {
  it("shows a planning/loading indicator while Forge loads", async () => {
    // Never resolves
    vi.mocked(api.fetchDailyForge).mockImplementation(() => new Promise(() => {}));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/planning your day/i)).toBeInTheDocument();
    });
  });

  it("shows loading state with aria-busy", async () => {
    vi.mocked(api.fetchDailyForge).mockImplementation(() => new Promise(() => {}));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText(/today's forge loading/i)).toBeInTheDocument();
    });
  });

  it("does not break the rest of the Dashboard while Forge loads", async () => {
    vi.mocked(api.fetchDailyForge).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.fetchTasks).mockResolvedValue([makeTask({ title: "My task" })]);
    renderDashboard();
    // Task section still renders
    await waitFor(() => {
      expect(screen.getByText("My task")).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
describe("Empty state", () => {
  it("shows the Forge clear state when eligibleTaskCount is 0", async () => {
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({ eligibleTaskCount: 0, tasks: [], aiStatus: "SKIPPED" }),
    );
    renderDashboard();
    await waitFor(() => {
      const forgeSection = screen.getByLabelText("Today's Forge");
      expect(forgeSection).toHaveTextContent(/your forge is clear/i);
    });
  });

  it("shows the Forge clear state when tasks array is empty", async () => {
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({ tasks: [], eligibleTaskCount: 0 }),
    );
    renderDashboard();
    await waitFor(() => {
      const forgeSection = screen.getByLabelText("Today's Forge");
      expect(forgeSection).toHaveTextContent(/your forge is clear/i);
    });
  });
});

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
describe("Error state", () => {
  it("shows a friendly error message when Forge API fails", async () => {
    vi.mocked(api.fetchDailyForge).mockRejectedValue(new Error("Network error"));
    renderDashboard();
    await waitFor(() => {
      expect(
        screen.getByText(/we couldn't prepare your forge right now/i),
      ).toBeInTheDocument();
    });
  });

  it("does not crash the Dashboard when Forge API fails", async () => {
    vi.mocked(api.fetchDailyForge).mockRejectedValue(new Error("Forge down"));
    vi.mocked(api.fetchTasks).mockResolvedValue([makeTask({ title: "Still visible" })]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("Still visible")).toBeInTheDocument();
    });
  });

  it("shows a retry button on Forge error", async () => {
    vi.mocked(api.fetchDailyForge).mockRejectedValue(new Error("Forge error"));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    });
  });

  it("retries Forge load when Try again is clicked", async () => {
    vi.mocked(api.fetchDailyForge)
      .mockRejectedValueOnce(new Error("First attempt fails"))
      .mockResolvedValue(makeForge({ eligibleTaskCount: 0, tasks: [], aiStatus: "SKIPPED" }));

    const user = userEvent.setup();
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => {
      expect(vi.mocked(api.fetchDailyForge)).toHaveBeenCalledTimes(2);
    });
  });
});

// ---------------------------------------------------------------------------
// Rendering — tasks in sequence
// ---------------------------------------------------------------------------
describe("Forge task rendering", () => {
  it("renders the Today's Forge heading when tasks are present", async () => {
    const task = makeTask({ title: "Write tests" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Earliest deadline." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/today's forge/i)).toBeInTheDocument();
    });
  });

  it("renders task titles joined from task data", async () => {
    const t1 = makeTask({ title: "Research proposal" });
    const t2 = makeTask({ title: "Implement API" });
    vi.mocked(api.fetchTasks).mockResolvedValue([t1, t2]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [
          { taskId: t1.taskId, position: 1, reason: "Closest deadline." },
          { taskId: t2.taskId, position: 2, reason: "High priority." },
        ],
        eligibleTaskCount: 2,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    const forgeSection = await screen.findByLabelText("Today's Forge");
    expect(forgeSection).toHaveTextContent("Research proposal");
    expect(forgeSection).toHaveTextContent("Implement API");
  });

  it("renders tasks in position order (1, 2, 3…)", async () => {
    const t1 = makeTask({ title: "First task" });
    const t2 = makeTask({ title: "Second task" });
    // Deliberately pass in reverse order — should still render 1 before 2
    vi.mocked(api.fetchTasks).mockResolvedValue([t2, t1]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [
          { taskId: t2.taskId, position: 2, reason: "Second." },
          { taskId: t1.taskId, position: 1, reason: "First." },
        ],
        eligibleTaskCount: 2,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    const forgeSection = await screen.findByLabelText("Today's Forge");
    const items = forgeSection.querySelectorAll("li");
    expect(items[0]).toHaveTextContent("First task");
    expect(items[1]).toHaveTextContent("Second task");
  });

  it("displays the AI reason for each task", async () => {
    const task = makeTask({ title: "Important work" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Approaching deadline." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/approaching deadline/i)).toBeInTheDocument();
    });
  });

  it("displays task deadline when present", async () => {
    const task = makeTask({
      title: "Deadline task",
      deadline: "2026-09-01T10:00:00.000Z",
    });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Has a deadline." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    const forgeSection = await screen.findByLabelText("Today's Forge");
    // Should display the month/day
    expect(forgeSection).toHaveTextContent(/sep|1/i);
  });

  it("displays effort (estimated minutes) when available", async () => {
    const task = makeTask({ title: "Timed task", aiEstimatedMinutes: 45 });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Time-boxed task." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Today's Forge")).toHaveTextContent("45 min");
    });
  });

  it("displays priority when available", async () => {
    const task = makeTask({ title: "Priority task", aiPriority: "high" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Highest priority." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Today's Forge")).toHaveTextContent(/high priority/i);
    });
  });
});

// ---------------------------------------------------------------------------
// Completed tasks
// ---------------------------------------------------------------------------
describe("Completed tasks in Forge", () => {
  it("shows completed tasks in the Forge but visually marks them done", async () => {
    const task = makeTask({ title: "Finished work", status: "Completed" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Was first." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    const forgeSection = await screen.findByLabelText("Today's Forge");
    expect(forgeSection).toHaveTextContent("Finished work");
    // "Done" badge should be visible
    expect(forgeSection).toHaveTextContent(/done/i);
  });

  it("does not show a Focus button for completed tasks", async () => {
    const task = makeTask({ title: "Done task", status: "Completed" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Completed." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    const forgeSection = await screen.findByLabelText("Today's Forge");
    // No Focus button inside the forge section for this completed task
    const focusBtns = forgeSection.querySelectorAll('button[aria-label*="Focus on"]');
    expect(focusBtns).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// AI status display
// ---------------------------------------------------------------------------
describe("AI status display", () => {
  it("shows AI-planned sequence badge for COMPLETED status", async () => {
    const task = makeTask({ title: "AI task" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "AI planned." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Today's Forge")).toHaveTextContent(/ai-planned sequence/i);
    });
  });

  it("shows Priority-based plan badge for FALLBACK status", async () => {
    const task = makeTask({ title: "Fallback task" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "Fallback." }],
        eligibleTaskCount: 1,
        aiStatus: "FALLBACK",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Today's Forge")).toHaveTextContent(/priority-based plan/i);
    });
  });

  it("shows empty state for SKIPPED status with no tasks", async () => {
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({ aiStatus: "SKIPPED", tasks: [], eligibleTaskCount: 0 }),
    );
    renderDashboard();
    await waitFor(() => {
      const forgeSection = screen.getByLabelText("Today's Forge");
      expect(forgeSection).toHaveTextContent(/your forge is clear/i);
    });
  });
});

// ---------------------------------------------------------------------------
// Focus interaction
// ---------------------------------------------------------------------------
describe("Focus interaction", () => {
  it("shows a Focus button for non-completed tasks in the Forge", async () => {
    const task = makeTask({ title: "Active task", status: "Raw" });
    vi.mocked(api.fetchTasks).mockResolvedValue([task]);
    vi.mocked(api.fetchDailyForge).mockResolvedValue(
      makeForge({
        tasks: [{ taskId: task.taskId, position: 1, reason: "First." }],
        eligibleTaskCount: 1,
        aiStatus: "COMPLETED",
      }),
    );
    renderDashboard();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /focus on active task/i }),
      ).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Regression — existing Dashboard tests must still pass
// ---------------------------------------------------------------------------
describe("Regression — existing Dashboard functionality", () => {
  it("still shows the Daily Forge heading", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /daily forge/i })).toBeInTheDocument();
    });
  });

  it("still shows task metrics", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ status: "Completed" }),
      makeTask({ status: "Raw" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("Tasks completed")).toBeInTheDocument();
    });
  });

  it("still shows the task intake form", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Task description")).toBeInTheDocument();
    });
  });

  it("still shows the task list", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([makeTask({ title: "Visible task" })]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("Visible task")).toBeInTheDocument();
    });
  });

  it("still shows error alert when task fetch fails", async () => {
    vi.mocked(api.fetchTasks).mockRejectedValue(new Error("Boom"));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });
});
