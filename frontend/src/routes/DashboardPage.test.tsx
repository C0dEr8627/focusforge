import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import * as amplifyAuth from "aws-amplify/auth";
import * as amplifyLib from "../lib/amplify";
import * as api from "../lib/api";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import type { Task } from "../types/domain";

// ---------------------------------------------------------------------------
// Module mocks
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

let _idCounter = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  _idCounter++;
  return {
    taskId: `task-${String(_idCounter).padStart(3, "0")}`,
    title: `Task ${_idCounter}`,
    status: "Raw",
    deadline: undefined,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

// Fixed time used in tasks so we don't depend on actual system time
const FAR_FUTURE = "2099-01-01T10:00:00.000Z";
const NEAR_FUTURE = "2099-01-01T08:00:00.000Z"; // earlier on the same day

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
  // Default: Forge returns empty (no eligible tasks)
  vi.mocked(api.fetchDailyForge).mockResolvedValue({
    forgeId: "forge-1",
    userId: "user-sub-12345",
    date: "2026-08-21",
    timezone: "UTC",
    generatedAt: new Date().toISOString(),
    tasks: [],
    eligibleTaskCount: 0,
    aiStatus: "SKIPPED",
    promptVersion: "v1",
  });
});

// ---------------------------------------------------------------------------
// Current date display
// ---------------------------------------------------------------------------
describe("Current date display", () => {
  it("shows the current-date element on the dashboard", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId("current-date")).toBeInTheDocument();
    });
  });

  it("displays the day of the week", async () => {
    renderDashboard();
    const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    const today = days[new Date().getDay()];
    await waitFor(() => {
      expect(screen.getByTestId("current-date").textContent).toMatch(
        new RegExp(today, "i"),
      );
    });
  });

  it("displays a four-digit year", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId("current-date").textContent).toMatch(/\d{4}/);
    });
  });

  it("does not show a hardcoded year from the past", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByTestId("current-date").textContent).not.toMatch(/2020|2021|2022|2023/);
    });
  });
});

// ---------------------------------------------------------------------------
// Dashboard heading / humanized copy
// ---------------------------------------------------------------------------
describe("Dashboard heading", () => {
  it("shows the Daily Forge heading", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /daily forge/i })).toBeInTheDocument();
    });
  });

  it("shows a humanized contextual description", async () => {
    renderDashboard();
    await waitFor(() => {
      // The description should contain something human-friendly
      expect(screen.getByText(/here's what you're working with today/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Next Deadline card — no tasks / no deadlines
// ---------------------------------------------------------------------------
describe("Next Deadline card — empty states", () => {
  it("shows no-deadline state when there are no tasks", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no upcoming deadlines/i)).toBeInTheDocument();
    });
  });

  it("shows no-deadline state when all tasks have no deadline", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([makeTask(), makeTask()]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no upcoming deadlines/i)).toBeInTheDocument();
    });
  });

  it("shows no-deadline state when all deadlines are past", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ deadline: "2020-01-01T10:00:00.000Z" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no upcoming deadlines/i)).toBeInTheDocument();
    });
  });

  it("shows no-deadline state when only completed tasks have deadlines", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ deadline: FAR_FUTURE, status: "Completed" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no upcoming deadlines/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Next Deadline card — shows the nearest task
// ---------------------------------------------------------------------------
describe("Next Deadline card — task selection", () => {
  it("shows the nearest upcoming task title in the deadline card", async () => {
    const near = makeTask({ title: "Near task", deadline: NEAR_FUTURE });
    const far = makeTask({ title: "Far task", deadline: FAR_FUTURE });
    vi.mocked(api.fetchTasks).mockResolvedValue([far, near]);

    renderDashboard();
    await waitFor(() => {
      const deadlineSection = screen.getByLabelText("Next deadline");
      expect(deadlineSection).toHaveTextContent("Near task");
      expect(deadlineSection).not.toHaveTextContent("Far task");
    });
  });

  it("does not show completed tasks in the deadline card", async () => {
    const completed = makeTask({ title: "Done task", deadline: NEAR_FUTURE, status: "Completed" });
    const active = makeTask({ title: "Active task", deadline: FAR_FUTURE, status: "Raw" });
    vi.mocked(api.fetchTasks).mockResolvedValue([completed, active]);

    renderDashboard();
    await waitFor(() => {
      // Completed task is in task list but NOT in the deadline card section
      const deadlineSection = screen.getByLabelText("Next deadline");
      expect(deadlineSection).not.toHaveTextContent("Done task");
      expect(deadlineSection).toHaveTextContent("Active task");
    });
  });

  it("shows the 'Next Deadline' label when there is an upcoming task", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ deadline: FAR_FUTURE }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/next deadline/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Next Deadline card — invalid deadlines don't crash
// ---------------------------------------------------------------------------
describe("Next Deadline card — resilience", () => {
  it("renders without crashing when deadline is malformed", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ deadline: "###NOT_A_DATE###" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      // Should fall back to no-deadline state gracefully
      expect(screen.getByLabelText("Next deadline")).toBeInTheDocument();
    });
  });

  it("shows no-deadline state for tasks with only invalid deadlines", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ deadline: "not-a-date" }),
      makeTask({ deadline: "" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no upcoming deadlines/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Existing functionality regression
// ---------------------------------------------------------------------------
describe("Existing Dashboard functionality (regression)", () => {
  it("shows task metrics: completed, total, completion rate", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ status: "Completed" }),
      makeTask({ status: "Raw" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("Tasks completed")).toBeInTheDocument();
      expect(screen.getByText("Total tasks")).toBeInTheDocument();
      expect(screen.getByText("Completion rate")).toBeInTheDocument();
    });
  });

  it("shows the task list after loading", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([
      makeTask({ title: "My forged task" }),
    ]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("My forged task")).toBeInTheDocument();
    });
  });

  it("shows the empty task state when there are no tasks", async () => {
    vi.mocked(api.fetchTasks).mockResolvedValue([]);
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/no tasks yet/i)).toBeInTheDocument();
    });
  });

  it("shows loading state while tasks are being fetched", async () => {
    // Never resolves so loading state stays
    vi.mocked(api.fetchTasks).mockImplementation(() => new Promise(() => {}));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText(/loading your tasks/i)).toBeInTheDocument();
    });
  });

  it("shows an error alert when task fetching fails", async () => {
    vi.mocked(api.fetchTasks).mockRejectedValue(new Error("Network error"));
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  it("shows the task intake form", async () => {
    renderDashboard();
    await waitFor(() => {
      expect(screen.getByLabelText("Task description")).toBeInTheDocument();
    });
  });
});
