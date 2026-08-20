import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as amplifyAuth from "aws-amplify/auth";
import * as amplifyLib from "../lib/amplify";
import { AuthProvider } from "./AuthProvider";
import App from "../App";
import { AuthPage } from "../routes/AuthPage";

// Mock AWS Amplify Auth methods
vi.mock("aws-amplify/auth", () => ({
  getCurrentUser: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendSignUpCode: vi.fn(),
  signOut: vi.fn(),
  fetchAuthSession: vi.fn().mockResolvedValue({ tokens: { idToken: { toString: () => "mock-token" } } }),
}));

// Mock amplify configuration helper
vi.mock("../lib/amplify", () => ({
  configureAmplifyAuth: vi.fn(),
  getMissingCognitoConfig: vi.fn(),
}));

describe("Cognito Authentication End-to-End Verification", () => {
  const mockUser = {
    userId: "user-sub-12345",
    username: "forge-user@example.com",
    signInDetails: { loginId: "forge-user@example.com" },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: amplify configured successfully
    vi.mocked(amplifyLib.configureAmplifyAuth).mockReturnValue({
      configured: true,
      missingConfig: [],
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 1: Sign-up
  // --------------------------------------------------------------------------
  describe("1. Sign-up flow", () => {
    it("renders sign-up form, submits registration, and handles confirmation transition", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.signUp).mockResolvedValue({
        isSignUpComplete: false,
        nextStep: {
          signUpStep: "CONFIRM_SIGN_UP",
          codeDeliveryDetails: {
            deliveryMedium: "EMAIL",
            destination: "n***@e***.com",
            attributeName: "email",
          },
        },
        userId: "new-user-id",
      });
      vi.mocked(amplifyAuth.confirmSignUp).mockResolvedValue({
        isSignUpComplete: true,
        nextStep: { signUpStep: "DONE" },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      // Wait for auth initialization
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
      });

      // Switch to sign-up mode
      await user.click(screen.getByRole("button", { name: "Create account" }));
      expect(screen.getByRole("heading", { name: /create your focusforge account/i })).toBeInTheDocument();

      // Fill out sign-up fields
      await user.type(screen.getByLabelText("Email"), "newuser@example.com");
      await user.type(screen.getByLabelText("Name"), "New User");
      await user.type(screen.getByLabelText("Password"), "ForgePass123!");

      // Submit sign-up
      await user.click(screen.getByRole("button", { name: "Create account" }));

      expect(amplifyAuth.signUp).toHaveBeenCalledWith({
        username: "newuser@example.com",
        password: "ForgePass123!",
        options: {
          userAttributes: {
            email: "newuser@example.com",
            name: "New User",
          },
        },
      });

      // Verify transitioned to confirmSignUp mode
      await waitFor(() => {
        expect(screen.getByText(/check your email for a cognito confirmation code/i)).toBeInTheDocument();
        expect(screen.getByLabelText("Confirmation code")).toBeInTheDocument();
      });

      // Submit confirmation code
      await user.type(screen.getByLabelText("Confirmation code"), "654321");
      await user.click(screen.getByRole("button", { name: "Confirm account" }));

      expect(amplifyAuth.confirmSignUp).toHaveBeenCalledWith({
        username: "newuser@example.com",
        confirmationCode: "654321",
      });

      // Verify transitioned to sign-in mode with success message
      await waitFor(() => {
        expect(screen.getByText(/account confirmed. you can sign in now/i)).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 2: Sign-in
  // --------------------------------------------------------------------------
  describe("2. Sign-in flow", () => {
    it("authenticates user and redirects to the dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser)
        .mockRejectedValueOnce(new Error("No user"))
        .mockResolvedValue(mockUser);

      vi.mocked(amplifyAuth.signIn).mockResolvedValue({
        isSignedIn: true,
        nextStep: { signInStep: "DONE" },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });

      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.type(screen.getByLabelText("Password"), "CorrectPassword123!");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(amplifyAuth.signIn).toHaveBeenCalledWith({
        username: "forge-user@example.com",
        password: "CorrectPassword123!",
      });

      // Verify dashboard is rendered after sign in
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.getByText("forge-user@example.com")).toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 3: Sign-out
  // --------------------------------------------------------------------------
  describe("3. Sign-out flow", () => {
    it("signs out the user, clears session, and redirects to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      vi.mocked(amplifyAuth.signOut).mockResolvedValue();

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      // Verify initially on dashboard
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
      });

      // Click sign out
      await user.click(screen.getByRole("button", { name: "Sign out" }));

      expect(amplifyAuth.signOut).toHaveBeenCalledTimes(1);

      // Verify redirected to /auth
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Daily Forge" })).not.toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 4: Authentication persistence after refresh
  // --------------------------------------------------------------------------
  describe("4. Authentication persistence after refresh", () => {
    it("restores user session on initial load without redirecting", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);

      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      // Initial loading state
      expect(screen.getByText(/checking access/i)).toBeInTheDocument();

      // Session resolved: stays on dashboard
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.getByText("forge-user@example.com")).toBeInTheDocument();
        expect(screen.queryByText(/checking access/i)).not.toBeInTheDocument();
      });
    });

    it("handles unauthenticated state on load and clears user state", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));

      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 5: Protected /dashboard route
  // --------------------------------------------------------------------------
  describe("5. Protected /dashboard route", () => {
    it("allows authenticated user to view /dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);

      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.getByText("Today's Forge")).toBeInTheDocument();
      });
    });

    it("blocks unauthenticated user from /dashboard and redirects to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));

      render(
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Daily Forge" })).not.toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 6: Protected /focus route
  // --------------------------------------------------------------------------
  describe("6. Protected /focus route", () => {
    it("allows authenticated user to access /focus", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);

      render(
        <MemoryRouter initialEntries={["/focus"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /distraction-free focus execution/i })).toBeInTheDocument();
        expect(screen.getByText("25:00")).toBeInTheDocument();
      });
    });

    it("blocks unauthenticated user from /focus and redirects to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));

      render(
        <MemoryRouter initialEntries={["/focus"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
        expect(screen.queryByText("24:37")).not.toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 7: Protected /report route
  // --------------------------------------------------------------------------
  describe("7. Protected /report route", () => {
    it("allows authenticated user to access /report", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);

      render(
        <MemoryRouter initialEntries={["/report"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /daily insight placeholder/i })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Observed pattern" })).toBeInTheDocument();
      });
    });

    it("blocks unauthenticated user from /report and redirects to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));

      render(
        <MemoryRouter initialEntries={["/report"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Observed pattern" })).not.toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 8: Redirect unauthenticated users to /auth and preserve destination
  // --------------------------------------------------------------------------
  describe("8. Redirect unauthenticated users and post-login destination return", () => {
    it("redirects root '/' to /dashboard and then to /auth when unauthenticated", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));

      render(
        <MemoryRouter initialEntries={["/"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });
    });

    it("redirects user to originally requested protected route (/report) after sign in", async () => {
      vi.mocked(amplifyAuth.getCurrentUser)
        .mockRejectedValueOnce(new Error("Unauthenticated"))
        .mockResolvedValue(mockUser);

      vi.mocked(amplifyAuth.signIn).mockResolvedValue({
        isSignedIn: true,
        nextStep: { signInStep: "DONE" },
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/report"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      // Redirected to /auth initially
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });

      // Sign in
      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.type(screen.getByLabelText("Password"), "CorrectPassword123!");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      // Destination /report should be rendered
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /daily insight placeholder/i })).toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 9: Redirect authenticated users from /auth to /dashboard
  // --------------------------------------------------------------------------
  describe("9. Redirect authenticated users from /auth to /dashboard", () => {
    it("redirects authenticated user visiting /auth to /dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);

      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: /sign in to focusforge/i })).not.toBeInTheDocument();
      });
    });
  });

  // --------------------------------------------------------------------------
  // Scenario 10: Proper loading and error states
  // --------------------------------------------------------------------------
  describe("10. Loading and error states", () => {
    it("displays error banner when Cognito authentication fails", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.signIn).mockRejectedValue(new Error("Incorrect username or password."));

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /sign in to focusforge/i })).toBeInTheDocument();
      });

      await user.type(screen.getByLabelText("Email"), "wrong@example.com");
      await user.type(screen.getByLabelText("Password"), "WrongPass123!");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("Incorrect username or password.");
      });
    });

    it("displays error banner on sign up with invalid password", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.signUp).mockRejectedValue(
        new Error("Password did not conform with policy: Password not long enough"),
      );

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
      });

      await user.click(screen.getByRole("button", { name: "Create account" }));
      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "short");
      await user.click(screen.getByRole("button", { name: "Create account" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(/password did not conform with policy/i);
      });
    });

    it("displays configuration error if Cognito environment variables are missing", async () => {
      vi.mocked(amplifyLib.configureAmplifyAuth).mockReturnValue({
        configured: false,
        missingConfig: ["userPoolId", "userPoolClientId"],
      });

      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(
          screen.getByText(/missing cognito configuration: userPoolId, userPoolClientId/i),
        ).toBeInTheDocument();
      });
    });

    it("supports resending confirmation code with feedback", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.resendSignUpCode).mockResolvedValue({
        destination: "u***@e***.com",
        deliveryMedium: "EMAIL",
        attributeName: "email",
      });

      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/auth"]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Have a confirmation code?" })).toBeInTheDocument();
      });

      // Switch to confirm mode
      await user.click(screen.getByRole("button", { name: "Have a confirmation code?" }));
      expect(screen.getByRole("heading", { name: /confirm your account/i })).toBeInTheDocument();

      // Enter email and click resend code
      await user.type(screen.getByLabelText("Email"), "unconfirmed@example.com");
      await user.click(screen.getByRole("button", { name: "Resend code" }));

      expect(amplifyAuth.resendSignUpCode).toHaveBeenCalledWith({
        username: "unconfirmed@example.com",
      });

      await waitFor(() => {
        expect(
          screen.getByText(/a new confirmation code has been sent to your email/i),
        ).toBeInTheDocument();
      });
    });
  });
});
