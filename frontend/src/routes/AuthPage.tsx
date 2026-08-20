import { type FormEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { SectionHeader } from "../components/SectionHeader";

type AuthMode = "signIn" | "signUp" | "confirmSignUp";

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    authError,
    clearAuthError,
    configurationError,
    confirmUserSignUp,
    resendConfirmationCode,
    signInUser,
    signUpUser,
  } = useAuth();
  const [mode, setMode] = useState<AuthMode>("signIn");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const redirectedFrom = location.state as { from?: { pathname?: string } } | null;
  const destination = redirectedFrom?.from?.pathname ?? "/dashboard";

  function resetMode(nextMode: AuthMode) {
    clearAuthError();
    setFormMessage(null);
    setMode(nextMode);
  }

  async function handleResendCode() {
    if (!email) {
      setFormMessage("Please enter your email to resend the code.");
      return;
    }
    setIsResending(true);
    setFormMessage(null);
    clearAuthError();
    try {
      await resendConfirmationCode({ email });
      setFormMessage("A new confirmation code has been sent to your email.");
    } catch {
      // authError is set by AuthProvider
    } finally {
      setIsResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setFormMessage(null);
    clearAuthError();

    try {
      if (mode === "signIn") {
        const result = await signInUser({ email, password });

        if (result.isSignedIn) {
          navigate(destination, { replace: true });
          return;
        }

        setFormMessage("Cognito requires another sign-in step before access is complete.");
      }

      if (mode === "signUp") {
        const result = await signUpUser({ email, password, name });

        if (result.isSignUpComplete) {
          setFormMessage("Account created. You can sign in now.");
          resetMode("signIn");
          return;
        }

        setFormMessage("Check your email for a Cognito confirmation code.");
        setMode("confirmSignUp");
      }

      if (mode === "confirmSignUp") {
        await confirmUserSignUp({ email, confirmationCode });
        setFormMessage("Account confirmed. You can sign in now.");
        setConfirmationCode("");
        setMode("signIn");
      }
    } catch (err) {
      // If sign in failed because user is not confirmed, provide helpful context
      if (err instanceof Error && err.name === "UserNotConfirmedException") {
        setFormMessage("Your account is not confirmed yet. Enter your confirmation code below.");
        setMode("confirmSignUp");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const titleByMode = {
    signIn: "Sign in to FocusForge",
    signUp: "Create your FocusForge account",
    confirmSignUp: "Confirm your account",
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="forge-panel p-6">
        <SectionHeader
          eyebrow="Authentication"
          title={titleByMode[mode]}
          description="Cognito handles account registration, sign-in, and identity for user isolation."
        />

        {configurationError ? (
          <div className="mb-5 rounded-md border border-forge-copper bg-forge-copper/10 p-4 text-sm text-forge-ash">
            {configurationError} Add the missing values to your frontend environment.
          </div>
        ) : null}

        {authError ? (
          <div className="mb-5 rounded-md border border-forge-copper bg-forge-copper/10 p-4 text-sm text-forge-ash" role="alert">
            {authError}
          </div>
        ) : null}

        {formMessage ? (
          <div className="mb-5 rounded-md border border-forge-ember bg-forge-ember/10 p-4 text-sm text-forge-ash" role="status">
            {formMessage}
          </div>
        ) : null}

        <form className="grid gap-4" onSubmit={(event) => void handleSubmit(event)}>
          <label className="grid gap-2 text-sm text-forge-steel">
            Email
            <input
              aria-label="Email"
              className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
              disabled={isSubmitting || Boolean(configurationError)}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </label>

          {mode === "signUp" ? (
            <label className="grid gap-2 text-sm text-forge-steel">
              Name
              <input
                aria-label="Name"
                className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                disabled={isSubmitting || Boolean(configurationError)}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                type="text"
                value={name}
              />
            </label>
          ) : null}

          {mode === "confirmSignUp" ? (
            <label className="grid gap-2 text-sm text-forge-steel">
              Confirmation code
              <input
                aria-label="Confirmation code"
                className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                disabled={isSubmitting || Boolean(configurationError)}
                inputMode="numeric"
                onChange={(event) => setConfirmationCode(event.target.value)}
                placeholder="123456"
                required
                type="text"
                value={confirmationCode}
              />
            </label>
          ) : (
            <label className="grid gap-2 text-sm text-forge-steel">
              Password
              <input
                aria-label="Password"
                className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                disabled={isSubmitting || Boolean(configurationError)}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
                type="password"
                value={password}
              />
            </label>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              className="forge-button-primary disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting || isResending || Boolean(configurationError)}
              type="submit"
            >
              {isSubmitting
                ? "Working..."
                : mode === "signIn"
                  ? "Sign in"
                  : mode === "signUp"
                    ? "Create account"
                    : "Confirm account"}
            </button>
            {mode === "signIn" ? (
              <>
                <button className="forge-button-secondary" onClick={() => resetMode("signUp")} type="button">
                  Create account
                </button>
                <button
                  className="text-xs text-forge-steel hover:text-forge-ember"
                  onClick={() => resetMode("confirmSignUp")}
                  type="button"
                >
                  Have a confirmation code?
                </button>
              </>
            ) : mode === "confirmSignUp" ? (
              <>
                <button
                  className="forge-button-secondary disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSubmitting || isResending}
                  onClick={() => void handleResendCode()}
                  type="button"
                >
                  {isResending ? "Resending..." : "Resend code"}
                </button>
                <button className="forge-button-secondary" onClick={() => resetMode("signIn")} type="button">
                  Back to sign in
                </button>
              </>
            ) : (
              <button className="forge-button-secondary" onClick={() => resetMode("signIn")} type="button">
                Back to sign in
              </button>
            )}
          </div>
        </form>
      </section>

      <aside className="forge-panel flex flex-col items-center justify-center p-8 text-center">
        <img
          src="/logo.png"
          alt="FocusForge Logo"
          className="h-28 w-auto object-contain drop-shadow-md"
        />
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-forge-ember">
          Cognito Security Boundary
        </p>
        <p className="mt-2 text-xs text-forge-steel max-w-xs">
          Authenticating securely via Amazon Cognito User Pools and JWT tokens.
        </p>
      </aside>
    </div>
  );
}
