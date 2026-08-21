/**
 * FocusForge — Theme Provider
 *
 * Manages Light / Dark theme switching.
 *
 * Strategy:
 *   - Tailwind `darkMode: "class"` — toggling the `dark` class on <html>
 *     activates all `dark:` variants.
 *   - Preference stored in localStorage under the key "focusforge-theme".
 *   - Fallback: system preference via `prefers-color-scheme`.
 *   - A blocking inline script in index.html applies the correct class
 *     before React hydrates to eliminate the flash-of-wrong-theme.
 *
 * Usage:
 *   <ThemeProvider>...</ThemeProvider>
 *   const { theme, toggleTheme } = useTheme();
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type Theme = "dark" | "light";

const STORAGE_KEY = "focusforge-theme";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Read the resolved initial theme before React renders. */
function resolveInitialTheme(): Theme {
  // 1. Saved preference
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // localStorage unavailable (SSR guard, private browsing, etc.)
  }

  // 2. System preference
  try {
    if (window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
  } catch {
    // matchMedia unavailable
  }

  // 3. Default: dark (FocusForge's primary identity)
  return "dark";
}

/** Apply the theme class to <html> and persist to localStorage. */
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
    root.classList.remove("light-theme");
  } else {
    root.classList.remove("dark");
    root.classList.add("light-theme");
  }
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(resolveInitialTheme);

  // Apply on mount and on every change
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, toggleTheme }),
    [theme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider.");
  }
  return context;
}
