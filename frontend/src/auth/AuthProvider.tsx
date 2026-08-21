import {
  confirmResetPassword,
  confirmSignUp,
  getCurrentUser,
  resetPassword,
  resendSignUpCode,
  signIn,
  signOut,
  signUp,
  type ResendSignUpCodeOutput,
  type SignInOutput,
  type SignUpOutput,
} from "aws-amplify/auth";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { configureAmplifyAuth } from "../lib/amplify";

type AuthUser = {
  userId: string;
  username: string;
  signInDetails?: {
    loginId?: string;
  };
};

type SignUpInput = {
  email: string;
  password: string;
  name?: string;
};

type ConfirmSignUpInput = {
  email: string;
  confirmationCode: string;
};

type SignInInput = {
  email: string;
  password: string;
};

type ResetPasswordInput = {
  email: string;
};

type ConfirmResetPasswordInput = {
  email: string;
  confirmationCode: string;
  newPassword: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  configurationError: string | null;
  signUpUser: (input: SignUpInput) => Promise<SignUpOutput>;
  confirmUserSignUp: (input: ConfirmSignUpInput) => Promise<void>;
  resendConfirmationCode: (input: { email: string }) => Promise<ResendSignUpCodeOutput>;
  signInUser: (input: SignInInput) => Promise<SignInOutput>;
  signOutUser: () => Promise<void>;
  resetUserPassword: (input: ResetPasswordInput) => Promise<void>;
  confirmUserPasswordReset: (input: ConfirmResetPasswordInput) => Promise<void>;
  clearAuthError: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getAuthErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong while contacting Cognito.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [configurationError, setConfigurationError] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    const currentUser = await getCurrentUser();

    setUser({
      userId: currentUser.userId,
      username: currentUser.username,
      signInDetails: currentUser.signInDetails,
    });
  }, []);

  useEffect(() => {
    const amplifyConfig = configureAmplifyAuth();

    if (!amplifyConfig.configured) {
      setConfigurationError(
        `Missing Cognito configuration: ${amplifyConfig.missingConfig.join(", ")}.`,
      );
      setIsLoading(false);
      return;
    }

    refreshUser()
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [refreshUser]);

  const signUpUser = useCallback(async ({ email, password, name }: SignUpInput) => {
    setAuthError(null);

    try {
      return await signUp({
        username: email,
        password,
        options: {
          userAttributes: {
            email,
            ...(name ? { name } : {}),
          },
        },
      });
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw error;
    }
  }, []);

  const confirmUserSignUp = useCallback(
    async ({ email, confirmationCode }: ConfirmSignUpInput) => {
      setAuthError(null);

      try {
        await confirmSignUp({
          username: email,
          confirmationCode,
        });
      } catch (error) {
        const message = getAuthErrorMessage(error);
        setAuthError(message);
        throw error;
      }
    },
    [],
  );

  const resendConfirmationCode = useCallback(async ({ email }: { email: string }) => {
    setAuthError(null);

    try {
      return await resendSignUpCode({ username: email });
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw error;
    }
  }, []);

  const signInUser = useCallback(
    async ({ email, password }: SignInInput) => {
      setAuthError(null);

      try {
        const result = await signIn({
          username: email,
          password,
        });

        if (result.isSignedIn) {
          await refreshUser();
        }

        return result;
      } catch (error) {
        const message = getAuthErrorMessage(error);
        setAuthError(message);
        throw error;
      }
    },
    [refreshUser],
  );

  const signOutUser = useCallback(async () => {
    setAuthError(null);

    try {
      await signOut();
      setUser(null);
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw error;
    }
  }, []);

  const resetUserPassword = useCallback(async ({ email }: ResetPasswordInput) => {
    setAuthError(null);

    try {
      await resetPassword({ username: email });
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw error;
    }
  }, []);

  const confirmUserPasswordReset = useCallback(
    async ({ email, confirmationCode, newPassword }: ConfirmResetPasswordInput) => {
      setAuthError(null);

      try {
        await confirmResetPassword({
          username: email,
          confirmationCode,
          newPassword,
        });
      } catch (error) {
        const message = getAuthErrorMessage(error);
        setAuthError(message);
        throw error;
      }
    },
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      authError,
      configurationError,
      signUpUser,
      confirmUserSignUp,
      resendConfirmationCode,
      signInUser,
      signOutUser,
      resetUserPassword,
      confirmUserPasswordReset,
      clearAuthError: () => setAuthError(null),
    }),
    [
      authError,
      configurationError,
      confirmUserPasswordReset,
      confirmUserSignUp,
      isLoading,
      resendConfirmationCode,
      resetUserPassword,
      signInUser,
      signOutUser,
      signUpUser,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return context;
}
