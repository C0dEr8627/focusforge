import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import * as amplifyAuth from "aws-amplify/auth";
import * as amplifyLib from "../lib/amplify";
import { AuthProvider } from "./AuthProvider";
import App from "../App";

// ---------------------------------------------------------------------------
// Mocks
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function renderApp(initialPath = "/auth") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function waitForSignInPage() {
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
  });
}

// ---------------------------------------------------------------------------
// Common mock state
// ---------------------------------------------------------------------------
const mockUser = {
  userId: "user-sub-12345",
  username: "forge-user@example.com",
  signInDetails: { loginId: "forge-user@example.com" },
};

describe("FocusForge Authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(amplifyLib.configureAmplifyAuth).mockReturnValue({
      configured: true,
      missingConfig: [],
    });
  });

  // ==========================================================================
  // Sign In
  // ==========================================================================
  describe("Sign In", () => {
    it("renders the sign-in form", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      renderApp("/auth");

      await waitForSignInPage();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
      expect(screen.getByText(/forgot password/i)).toBeInTheDocument();
      expect(screen.getByText(/create account/i)).toBeInTheDocument();
    });

    it("signs in successfully and redirects to dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser)
        .mockRejectedValueOnce(new Error("No user"))
        .mockResolvedValue(mockUser);
      vi.mocked(amplifyAuth.signIn).mockResolvedValue({
        isSignedIn: true,
        nextStep: { signInStep: "DONE" },
      });

      const user = userEvent.setup();
      renderApp("/auth");

      await waitForSignInPage();

      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.type(screen.getByLabelText("Password"), "CorrectPassword123!");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      expect(amplifyAuth.signIn).toHaveBeenCalledWith({
        username: "forge-user@example.com",
        password: "CorrectPassword123!",
      });

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
      });
    });

    it("shows error banner on invalid credentials", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.signIn).mockRejectedValue(
        new Error("Incorrect username or password."),
      );

      const user = userEvent.setup();
      renderApp("/auth");

      await waitForSignInPage();
      await user.type(screen.getByLabelText("Email"), "wrong@example.com");
      await user.type(screen.getByLabelText("Password"), "WrongPass!");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(/incorrect email or password/i);
      });
    });

    it("disables the submit button while signing in", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));

      // Never resolves so button stays disabled
      vi.mocked(amplifyAuth.signIn).mockImplementation(() => new Promise(() => {}));

      const user = userEvent.setup();
      renderApp("/auth");

      await waitForSignInPage();
      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "Password123!");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /working/i })).toBeDisabled();
      });
    });

    it("navigates to forgot password when link is clicked", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      const user = userEvent.setup();
      renderApp("/auth");

      await waitForSignInPage();
      await user.click(screen.getByText(/forgot password/i));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /reset your password/i })).toBeInTheDocument();
      });
    });

    it("navigates to create account when link is clicked", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      const user = userEvent.setup();
      renderApp("/auth");

      await waitForSignInPage();
      await user.click(screen.getByText(/create account/i));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /create your account/i })).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Create Account
  // ==========================================================================
  describe("Create Account", () => {
    async function navigateToSignUp() {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      const user = userEvent.setup();
      renderApp("/auth");
      await waitForSignInPage();
      await user.click(screen.getByText(/create account/i));
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /create your account/i })).toBeInTheDocument();
      });
      return user;
    }

    it("renders the create account form with required fields", async () => {
      await navigateToSignUp();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Create Account" })).toBeInTheDocument();
      expect(screen.getByText(/already have an account/i)).toBeInTheDocument();
    });

    it("registers successfully and transitions to confirm sign up", async () => {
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

      const user = await navigateToSignUp();

      await user.type(screen.getByLabelText("Email"), "newuser@example.com");
      await user.type(screen.getByLabelText("Name"), "New User");
      await user.type(screen.getByLabelText("Password"), "ForgePass123!");
      await user.click(screen.getByRole("button", { name: "Create Account" }));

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

      await waitFor(() => {
        expect(screen.getByText(/check your email for a confirmation code/i)).toBeInTheDocument();
        expect(screen.getByLabelText("Confirmation code")).toBeInTheDocument();
      });
    });

    it("shows error on sign up with existing account", async () => {
      vi.mocked(amplifyAuth.signUp).mockRejectedValue(
        new Error("An account with the given email already exists."),
      );

      const user = await navigateToSignUp();

      await user.type(screen.getByLabelText("Email"), "existing@example.com");
      await user.type(screen.getByLabelText("Password"), "ForgePass123!");
      await user.click(screen.getByRole("button", { name: "Create Account" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          /an account with the given email already exists/i,
        );
      });
    });

    it("shows error for password policy violation", async () => {
      vi.mocked(amplifyAuth.signUp).mockRejectedValue(
        new Error("Password did not conform with policy: Password not long enough"),
      );

      const user = await navigateToSignUp();

      await user.type(screen.getByLabelText("Email"), "user@example.com");
      await user.type(screen.getByLabelText("Password"), "short");
      await user.click(screen.getByRole("button", { name: "Create Account" }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          /password did not conform with policy/i,
        );
      });
    });

    it("returns to sign in when back link is clicked", async () => {
      const user = await navigateToSignUp();

      await user.click(screen.getByRole("button", { name: /^sign in$/i }));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Confirm Sign Up (confirmation code flow)
  // ==========================================================================
  describe("Confirm Sign Up", () => {
    it("confirms account and returns to sign in with success message", async () => {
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
      renderApp("/auth");
      await waitForSignInPage();

      // Navigate to sign up
      await user.click(screen.getByText(/create account/i));
      await user.type(screen.getByLabelText("Email"), "newuser@example.com");
      await user.type(screen.getByLabelText("Password"), "ForgePass123!");
      await user.click(screen.getByRole("button", { name: "Create Account" }));

      // Confirm sign up
      await waitFor(() => expect(screen.getByLabelText("Confirmation code")).toBeInTheDocument());
      await user.type(screen.getByLabelText("Confirmation code"), "654321");
      await user.click(screen.getByRole("button", { name: "Confirm Account" }));

      expect(amplifyAuth.confirmSignUp).toHaveBeenCalledWith({
        username: "newuser@example.com",
        confirmationCode: "654321",
      });

      await waitFor(() => {
        expect(screen.getByText(/account confirmed. you can sign in now/i)).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });

    it("resends confirmation code with success feedback", async () => {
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
      vi.mocked(amplifyAuth.resendSignUpCode).mockResolvedValue({
        destination: "u***@e***.com",
        deliveryMedium: "EMAIL",
        attributeName: "email",
      });

      const user = userEvent.setup();
      renderApp("/auth");
      await waitForSignInPage();

      await user.click(screen.getByText(/create account/i));
      await user.type(screen.getByLabelText("Email"), "unconfirmed@example.com");
      await user.type(screen.getByLabelText("Password"), "ForgePass123!");
      await user.click(screen.getByRole("button", { name: "Create Account" }));

      await waitFor(() => expect(screen.getByText(/resend confirmation code/i)).toBeInTheDocument());
      await user.click(screen.getByText(/resend confirmation code/i));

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

  // ==========================================================================
  // Forgot Password
  // ==========================================================================
  describe("Forgot Password", () => {
    async function navigateToForgotPassword() {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      const user = userEvent.setup();
      renderApp("/auth");
      await waitForSignInPage();
      await user.click(screen.getByText(/forgot password/i));
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /reset your password/i })).toBeInTheDocument();
      });
      return user;
    }

    it("renders the forgot password form", async () => {
      await navigateToForgotPassword();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /send reset code/i })).toBeInTheDocument();
    });

    it("validates email is required", async () => {
      const user = await navigateToForgotPassword();
      const submitBtn = screen.getByRole("button", { name: /send reset code/i });
      await user.click(submitBtn);
      // JS validation prevents calling resetPassword when email is empty
      expect(amplifyAuth.resetPassword).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(/please enter your email address/i);
      });
    });

    it("sends reset code and transitions to reset password state", async () => {
      vi.mocked(amplifyAuth.resetPassword).mockResolvedValue({
        isPasswordReset: false,
        nextStep: {
          resetPasswordStep: "CONFIRM_RESET_PASSWORD_WITH_CODE",
          codeDeliveryDetails: {
            deliveryMedium: "EMAIL",
            destination: "f***@e***.com",
            attributeName: "email",
          },
        },
      });

      const user = await navigateToForgotPassword();
      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.click(screen.getByRole("button", { name: /send reset code/i }));

      expect(amplifyAuth.resetPassword).toHaveBeenCalledWith({
        username: "forge-user@example.com",
      });

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /choose a new password/i })).toBeInTheDocument();
        expect(screen.getByLabelText("Confirmation code")).toBeInTheDocument();
        expect(screen.getByLabelText("New password")).toBeInTheDocument();
        expect(screen.getByLabelText("Confirm new password")).toBeInTheDocument();
      });
    });

    it("shows error for unknown email address", async () => {
      vi.mocked(amplifyAuth.resetPassword).mockRejectedValue(
        new Error("Username/client id combination not found."),
      );

      const user = await navigateToForgotPassword();
      await user.type(screen.getByLabelText("Email"), "ghost@example.com");
      await user.click(screen.getByRole("button", { name: /send reset code/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          /no account found with that email address/i,
        );
      });
    });

    it("shows error for invalid email format", async () => {
      const user = await navigateToForgotPassword();
      const emailInput = screen.getByLabelText("Email");
      await user.type(emailInput, "not-an-email");
      await user.click(screen.getByRole("button", { name: /send reset code/i }));
      // JS validation prevents calling resetPassword with invalid format
      expect(amplifyAuth.resetPassword).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(/please enter a valid email address/i);
      });
    });

    it("returns to sign in from forgot password", async () => {
      const user = await navigateToForgotPassword();
      await user.click(screen.getByText(/back to sign in/i));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Reset Password
  // ==========================================================================
  describe("Reset Password", () => {
    async function navigateToResetPassword() {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      vi.mocked(amplifyAuth.resetPassword).mockResolvedValue({
        isPasswordReset: false,
        nextStep: {
          resetPasswordStep: "CONFIRM_RESET_PASSWORD_WITH_CODE",
          codeDeliveryDetails: {
            deliveryMedium: "EMAIL",
            destination: "f***@e***.com",
            attributeName: "email",
          },
        },
      });

      const user = userEvent.setup();
      renderApp("/auth");
      await waitForSignInPage();
      await user.click(screen.getByText(/forgot password/i));
      await waitFor(() =>
        expect(screen.getByRole("heading", { name: /reset your password/i })).toBeInTheDocument(),
      );
      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.click(screen.getByRole("button", { name: /send reset code/i }));
      await waitFor(() =>
        expect(
          screen.getByRole("heading", { name: /choose a new password/i }),
        ).toBeInTheDocument(),
      );
      return user;
    }

    it("renders the reset password form", async () => {
      await navigateToResetPassword();
      expect(screen.getByLabelText("Confirmation code")).toBeInTheDocument();
      expect(screen.getByLabelText("New password")).toBeInTheDocument();
      expect(screen.getByLabelText("Confirm new password")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /reset password/i })).toBeInTheDocument();
    });

    it("shows validation error when passwords do not match", async () => {
      const user = await navigateToResetPassword();
      await user.type(screen.getByLabelText("Confirmation code"), "123456");
      await user.type(screen.getByLabelText("New password"), "NewPassword123!");
      await user.type(screen.getByLabelText("Confirm new password"), "DifferentPassword!");
      await user.click(screen.getByRole("button", { name: /reset password/i }));

      await waitFor(() => {
        expect(screen.getByRole("status")).toHaveTextContent(
          /passwords do not match/i,
        );
      });
      expect(amplifyAuth.confirmResetPassword).not.toHaveBeenCalled();
    });

    it("resets password successfully and returns to sign in", async () => {
      vi.mocked(amplifyAuth.confirmResetPassword).mockResolvedValue();

      const user = await navigateToResetPassword();
      await user.type(screen.getByLabelText("Confirmation code"), "654321");
      await user.type(screen.getByLabelText("New password"), "NewForge456!");
      await user.type(screen.getByLabelText("Confirm new password"), "NewForge456!");
      await user.click(screen.getByRole("button", { name: /reset password/i }));

      expect(amplifyAuth.confirmResetPassword).toHaveBeenCalledWith({
        username: "forge-user@example.com",
        confirmationCode: "654321",
        newPassword: "NewForge456!",
      });

      await waitFor(() => {
        expect(screen.getByText(/password reset successfully/i)).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });

    it("shows error for invalid or expired reset code", async () => {
      vi.mocked(amplifyAuth.confirmResetPassword).mockRejectedValue(
        new Error("Invalid verification code provided, please try again."),
      );

      const user = await navigateToResetPassword();
      await user.type(screen.getByLabelText("Confirmation code"), "000000");
      await user.type(screen.getByLabelText("New password"), "NewForge456!");
      await user.type(screen.getByLabelText("Confirm new password"), "NewForge456!");
      await user.click(screen.getByRole("button", { name: /reset password/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(/that code is incorrect/i);
      });
    });

    it("shows error for password policy violation on reset", async () => {
      vi.mocked(amplifyAuth.confirmResetPassword).mockRejectedValue(
        new Error("Password did not conform with policy: Password not long enough"),
      );

      const user = await navigateToResetPassword();
      await user.type(screen.getByLabelText("Confirmation code"), "123456");
      await user.type(screen.getByLabelText("New password"), "short");
      await user.type(screen.getByLabelText("Confirm new password"), "short");
      await user.click(screen.getByRole("button", { name: /reset password/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(/password did not conform with policy/i);
      });
    });

    it("returns to sign in from reset password", async () => {
      const user = await navigateToResetPassword();
      await user.click(screen.getByText(/back to sign in/i));

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Sign Out
  // ==========================================================================
  describe("Sign Out", () => {
    it("signs out the user and redirects to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      vi.mocked(amplifyAuth.signOut).mockResolvedValue();

      const user = userEvent.setup();
      renderApp("/dashboard");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
      });

      // Open user menu then click sign out
      await user.click(screen.getByRole("button", { name: "User menu" }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
      });
      await user.click(screen.getByRole("button", { name: "Sign out" }));

      expect(amplifyAuth.signOut).toHaveBeenCalledTimes(1);

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Daily Forge" })).not.toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Authentication Persistence
  // ==========================================================================
  describe("Authentication Persistence", () => {
    it("restores user session on initial load without redirecting", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      renderApp("/dashboard");

      expect(screen.getByText(/checking access/i)).toBeInTheDocument();

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(screen.queryByText(/checking access/i)).not.toBeInTheDocument();
      });
    });

    it("redirects unauthenticated user to /auth", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("No user"));
      renderApp("/dashboard");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Routing
  // ==========================================================================
  describe("Routing", () => {
    it("blocks unauthenticated user from /dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));
      renderApp("/dashboard");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Daily Forge" })).not.toBeInTheDocument();
      });
    });

    it("allows authenticated user to view /dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      renderApp("/dashboard");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
      });
    });

    it("blocks unauthenticated user from /focus", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));
      renderApp("/focus");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });

    it("allows authenticated user to view /focus", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      renderApp("/focus");

      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: /distraction-free focus execution/i }),
        ).toBeInTheDocument();
      });
    });

    it("blocks unauthenticated user from /report", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));
      renderApp("/report");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });

    it("allows authenticated user to view /report", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      renderApp("/report");

      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: /productivity analysis/i }),
        ).toBeInTheDocument();
      });
    });

    it("redirects authenticated user visiting /auth to /dashboard", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockResolvedValue(mockUser);
      renderApp("/auth");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Daily Forge" })).toBeInTheDocument();
        expect(
          screen.queryByRole("heading", { name: /welcome back/i }),
        ).not.toBeInTheDocument();
      });
    });

    it("redirects root '/' to /dashboard, then to /auth when unauthenticated", async () => {
      vi.mocked(amplifyAuth.getCurrentUser).mockRejectedValue(new Error("Unauthenticated"));
      renderApp("/");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });
    });

    it("returns user to originally requested route after sign in", async () => {
      vi.mocked(amplifyAuth.getCurrentUser)
        .mockRejectedValueOnce(new Error("Unauthenticated"))
        .mockResolvedValue(mockUser);
      vi.mocked(amplifyAuth.signIn).mockResolvedValue({
        isSignedIn: true,
        nextStep: { signInStep: "DONE" },
      });

      const user = userEvent.setup();
      renderApp("/report");

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
      });

      await user.type(screen.getByLabelText("Email"), "forge-user@example.com");
      await user.type(screen.getByLabelText("Password"), "CorrectPassword123!");
      await user.click(screen.getByRole("button", { name: "Sign In" }));

      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: /productivity analysis/i }),
        ).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Configuration Error
  // ==========================================================================
  describe("Configuration Error", () => {
    it("shows configuration error when Cognito env vars are missing", async () => {
      vi.mocked(amplifyLib.configureAmplifyAuth).mockReturnValue({
        configured: false,
        missingConfig: ["userPoolId", "userPoolClientId"],
      });

      renderApp("/auth");

      await waitFor(() => {
        expect(
          screen.getByText(/missing cognito configuration: userPoolId, userPoolClientId/i),
        ).toBeInTheDocument();
      });
    });
  });
});
