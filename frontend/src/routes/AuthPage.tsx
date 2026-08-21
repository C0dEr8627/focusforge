import { type FormEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

type AuthMode = "signIn" | "signUp" | "confirmSignUp" | "forgotPassword" | "resetPassword";

/**
 * Maps raw Cognito/Amplify error messages to human-readable equivalents.
 * We only remap messages that are confusing or overly technical.
 */
function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("user does not exist") || lower.includes("username/client id combination not found")) {
    return "No account found with that email address.";
  }
  if (lower.includes("incorrect username or password")) {
    return "Incorrect email or password.";
  }
  if (lower.includes("user is not confirmed")) {
    return "Your account hasn't been confirmed yet. Check your email for a confirmation code.";
  }
  if (lower.includes("code mismatch") || lower.includes("invalid verification code")) {
    return "That code is incorrect. Double-check it and try again.";
  }
  if (lower.includes("expired") || lower.includes("invalid code provided")) {
    return "This code has expired. Request a new one and try again.";
  }
  if (lower.includes("attempt limit exceeded")) {
    return "Too many attempts. Please wait a few minutes before trying again.";
  }
  if (lower.includes("password did not conform")) {
    return message; // Cognito's policy message is clear enough
  }
  if (lower.includes("network")) {
    return "A network error occurred. Please check your connection and try again.";
  }
  return message;
}

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    authError,
    clearAuthError,
    configurationError,
    confirmUserSignUp,
    confirmUserPasswordReset,
    resendConfirmationCode,
    resetUserPassword,
    signInUser,
    signUpUser,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>("signIn");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [formMessage, setFormMessage] = useState<{ type: "success" | "info"; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [passwordResetEmail, setPasswordResetEmail] = useState("");

  const redirectedFrom = location.state as { from?: { pathname?: string } } | null;
  const destination = redirectedFrom?.from?.pathname ?? "/dashboard";

  function switchMode(nextMode: AuthMode) {
    clearAuthError();
    setFormMessage(null);
    setMode(nextMode);
  }

  function switchModeWithMessage(nextMode: AuthMode, msg: { type: "success" | "info"; text: string }) {
    clearAuthError();
    setMode(nextMode);
    setFormMessage(msg);
  }

  // ── Resend confirmation code ─────────────────────────────────────────────
  async function handleResendCode() {
    if (!email) {
      setFormMessage({ type: "info", text: "Enter your email address above to resend the code." });
      return;
    }
    setIsResending(true);
    setFormMessage(null);
    clearAuthError();
    try {
      await resendConfirmationCode({ email });
      setFormMessage({ type: "success", text: "A new confirmation code has been sent to your email." });
    } catch {
      // authError is set by AuthProvider
    } finally {
      setIsResending(false);
    }
  }

  // ── Main form submit handler ─────────────────────────────────────────────
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setFormMessage(null);
    clearAuthError();

    try {
      // ── Sign In ────────────────────────────────────────────────────────
      if (mode === "signIn") {
        const result = await signInUser({ email, password });

        if (result.isSignedIn) {
          navigate(destination, { replace: true });
          return;
        }

        setFormMessage({ type: "info", text: "An additional sign-in step is required. Please try again." });
      }

      // ── Sign Up ────────────────────────────────────────────────────────
      if (mode === "signUp") {
        const result = await signUpUser({ email, password, name });

        if (result.isSignUpComplete) {
          switchModeWithMessage("signIn", { type: "success", text: "Account created. You can sign in now." });
          return;
        }

        setFormMessage({ type: "info", text: "Check your email for a confirmation code." });
        setMode("confirmSignUp");
      }

      // ── Confirm Sign Up ────────────────────────────────────────────────
      if (mode === "confirmSignUp") {
        await confirmUserSignUp({ email, confirmationCode });
        setConfirmationCode("");
        switchModeWithMessage("signIn", { type: "success", text: "Account confirmed. You can sign in now." });
      }

      // ── Forgot Password ────────────────────────────────────────────────
      if (mode === "forgotPassword") {
        if (!email.trim()) {
          setFormMessage({ type: "info", text: "Please enter your email address." });
          setIsSubmitting(false);
          return;
        }
        // Basic email format check
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setFormMessage({ type: "info", text: "Please enter a valid email address." });
          setIsSubmitting(false);
          return;
        }
        await resetUserPassword({ email });
        setPasswordResetEmail(email);
        setFormMessage({ type: "info", text: `A reset code has been sent to ${email}. Enter it below along with your new password.` });
        setMode("resetPassword");
      }

      // ── Reset Password ─────────────────────────────────────────────────
      if (mode === "resetPassword") {
        if (newPassword !== confirmPassword) {
          setFormMessage({ type: "info", text: "Passwords do not match. Please check and try again." });
          setIsSubmitting(false);
          return;
        }

        await confirmUserPasswordReset({
          email: passwordResetEmail || email,
          confirmationCode,
          newPassword,
        });

        setConfirmationCode("");
        setNewPassword("");
        setConfirmPassword("");
        switchModeWithMessage("signIn", {
          type: "success",
          text: "Password reset successfully. You can now sign in with your new password.",
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === "UserNotConfirmedException") {
        setFormMessage({ type: "info", text: "Your account isn't confirmed yet. Enter your confirmation code below." });
        setMode("confirmSignUp");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  // ── Derived labels ───────────────────────────────────────────────────────
  const titleByMode: Record<AuthMode, string> = {
    signIn: "Welcome back.",
    signUp: "Create your account.",
    confirmSignUp: "Confirm your account.",
    forgotPassword: "Reset your password.",
    resetPassword: "Choose a new password.",
  };

  const subtitleByMode: Record<AuthMode, string> = {
    signIn: "Forge your focus. Finish what matters.",
    signUp: "Start building your productivity forge.",
    confirmSignUp: "Enter the confirmation code we sent to your email.",
    forgotPassword: "Enter your email and we'll send you a reset code.",
    resetPassword: "Enter the code from your email and your new password.",
  };

  const submitLabelByMode: Record<AuthMode, string> = {
    signIn: "Sign In",
    signUp: "Create Account",
    confirmSignUp: "Confirm Account",
    forgotPassword: "Send Reset Code",
    resetPassword: "Reset Password",
  };

  const displayedAuthError = authError ? mapAuthError(authError) : null;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="forge-panel p-8">
          {/* Logo */}
          <div className="mb-6 flex justify-center">
            <img
              src="/logo.png"
              alt="FocusForge"
              className="h-12 w-auto object-contain"
            />
          </div>

          {/* Heading */}
          <div className="mb-6 text-center">
            <h1 className="text-xl font-bold text-forge-ash">
              {titleByMode[mode]}
            </h1>
            <p className="mt-1 text-sm text-forge-steel">
              {subtitleByMode[mode]}
            </p>
          </div>

          {/* Configuration error */}
          {configurationError ? (
            <div className="mb-5 rounded-md border border-forge-copper bg-forge-copper/10 p-3.5 text-sm text-forge-ash">
              {configurationError} Add the missing values to your environment configuration.
            </div>
          ) : null}

          {/* Auth error */}
          {displayedAuthError ? (
            <div
              className="mb-5 rounded-md border border-forge-copper bg-forge-copper/10 p-3.5 text-sm text-forge-ash"
              role="alert"
            >
              {displayedAuthError}
            </div>
          ) : null}

          {/* Form message (info / success) */}
          {formMessage ? (
            <div
              className={[
                "mb-5 rounded-md border p-3.5 text-sm text-forge-ash",
                formMessage.type === "success"
                  ? "border-forge-success/40 bg-forge-success/10"
                  : "border-forge-ember/40 bg-forge-ember/10",
              ].join(" ")}
              role="status"
            >
              {formMessage.text}
            </div>
          ) : null}

          {/* Form */}
          <form
            className="grid gap-4"
            onSubmit={(event) => void handleSubmit(event)}
            noValidate
          >
            {/* Email — shown on all states */}
            {mode !== "resetPassword" ? (
              <div className="grid gap-1.5">
                <label htmlFor="auth-email" className="text-sm font-medium text-forge-steel">
                  Email
                </label>
                <input
                  id="auth-email"
                  aria-label="Email"
                  type="email"
                  autoComplete="email"
                  className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSubmitting || Boolean(configurationError)}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  value={email}
                />
              </div>
            ) : null}

            {/* Name — sign up only */}
            {mode === "signUp" ? (
              <div className="grid gap-1.5">
                <label htmlFor="auth-name" className="text-sm font-medium text-forge-steel">
                  Name <span className="text-forge-steel/60 font-normal">(optional)</span>
                </label>
                <input
                  id="auth-name"
                  aria-label="Name"
                  type="text"
                  autoComplete="name"
                  className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSubmitting || Boolean(configurationError)}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  value={name}
                />
              </div>
            ) : null}

            {/* Password — sign in and sign up */}
            {(mode === "signIn" || mode === "signUp") ? (
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-sm font-medium text-forge-steel">
                    Password
                  </label>
                  {mode === "signIn" ? (
                    <button
                      type="button"
                      className="text-xs text-forge-steel underline-offset-2 hover:text-forge-ember hover:underline focus:outline-none focus-visible:underline"
                      onClick={() => switchMode("forgotPassword")}
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>
                <input
                  id="auth-password"
                  aria-label="Password"
                  type="password"
                  autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                  className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSubmitting || Boolean(configurationError)}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  value={password}
                />
              </div>
            ) : null}

            {/* Confirmation code — confirmSignUp and resetPassword */}
            {(mode === "confirmSignUp" || mode === "resetPassword") ? (
              <div className="grid gap-1.5">
                <label htmlFor="auth-code" className="text-sm font-medium text-forge-steel">
                  Confirmation code
                </label>
                <input
                  id="auth-code"
                  aria-label="Confirmation code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSubmitting || Boolean(configurationError)}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                  placeholder="123456"
                  required
                  value={confirmationCode}
                />
              </div>
            ) : null}

            {/* New password — resetPassword only */}
            {mode === "resetPassword" ? (
              <>
                <div className="grid gap-1.5">
                  <label htmlFor="auth-new-password" className="text-sm font-medium text-forge-steel">
                    New password
                  </label>
                  <input
                    id="auth-new-password"
                    aria-label="New password"
                    type="password"
                    autoComplete="new-password"
                    className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={isSubmitting || Boolean(configurationError)}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    value={newPassword}
                  />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="auth-confirm-password" className="text-sm font-medium text-forge-steel">
                    Confirm new password
                  </label>
                  <input
                    id="auth-confirm-password"
                    aria-label="Confirm new password"
                    type="password"
                    autoComplete="new-password"
                    className="rounded-md border border-forge-coal bg-forge-black px-3 py-2.5 text-sm text-forge-ash outline-none transition focus:border-forge-ember focus-visible:ring-2 focus-visible:ring-forge-ember/40 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={isSubmitting || Boolean(configurationError)}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    value={confirmPassword}
                  />
                </div>
              </>
            ) : null}

            {/* Submit button */}
            <button
              className="forge-button-primary mt-1 w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting || isResending || Boolean(configurationError)}
              type="submit"
            >
              {isSubmitting ? "Working…" : submitLabelByMode[mode]}
            </button>

            {/* Resend code link — confirmSignUp only */}
            {mode === "confirmSignUp" ? (
              <div className="flex justify-center">
                <button
                  type="button"
                  className="text-xs text-forge-steel underline-offset-2 hover:text-forge-ember hover:underline focus:outline-none focus-visible:underline disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSubmitting || isResending}
                  onClick={() => void handleResendCode()}
                >
                  {isResending ? "Resending…" : "Resend confirmation code"}
                </button>
              </div>
            ) : null}
          </form>

          {/* Footer links */}
          <div className="mt-6 border-t border-forge-coal/60 pt-5 text-center text-sm text-forge-steel">
            {mode === "signIn" ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  className="font-medium text-forge-ember underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                  onClick={() => switchMode("signUp")}
                >
                  Create account
                </button>
              </>
            ) : mode === "signUp" ? (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  className="font-medium text-forge-ember underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                  onClick={() => switchMode("signIn")}
                >
                  Sign in
                </button>
              </>
            ) : (
              <button
                type="button"
                className="font-medium text-forge-ember underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                onClick={() => switchMode("signIn")}
              >
                ← Back to sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
