import { useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";

// ---------------------------------------------------------------------------
// Theme toggle icon
// ---------------------------------------------------------------------------

function SunIcon() {
  return (
    <svg
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="5" strokeWidth="2" strokeLinecap="round" />
      <path
        strokeWidth="2"
        strokeLinecap="round"
        d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// AppShell
// ---------------------------------------------------------------------------

export function AppShell() {
  const { isAuthenticated, signOutUser, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const displayName = user?.signInDetails?.loginId ?? user?.username ?? "User";
  const userInitial = displayName.charAt(0).toUpperCase();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const navItems = isAuthenticated
    ? [
        {
          to: "/dashboard",
          label: "Dashboard",
          icon: (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
            </svg>
          ),
        },
        {
          to: "/focus",
          label: "Focus Chamber",
          icon: (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          ),
        },
        {
          to: "/report",
          label: "Slag Report",
          icon: (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          ),
        },
      ]
    : [{ to: "/auth", label: "Sign In", icon: null }];

  return (
    <div
      className="min-h-screen text-forge-ash bg-forge-black"
      style={{ color: "var(--color-text)", background: "var(--body-gradient)" }}
    >
      {/* Top Navbar */}
      <header
        className="sticky top-0 z-50 border-b border-forge-coal/60 bg-forge-black/85 backdrop-blur-md"
        style={{ borderBottomColor: "var(--color-border-subtle)", backgroundColor: "var(--color-overlay)" }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">

          {/* Brand Logo */}
          <div className="flex items-center gap-5">
            <NavLink to={isAuthenticated ? "/dashboard" : "/auth"} className="flex items-center group">
              <img
                src="/logo.png"
                alt="FocusForge - Focus It. Forge It. Finish It."
                className="h-10 w-auto object-contain transition-transform duration-200 group-hover:scale-105"
              />
            </NavLink>

            {/* AI Status Badge */}
            {isAuthenticated ? (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                AI Active
              </span>
            ) : null}
          </div>

          {/* Center Navigation Tabs */}
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Primary navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    "flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-all duration-150",
                    isActive
                      ? "bg-forge-coal/80 text-forge-ash shadow-sm border border-forge-coal"
                      : "text-forge-steel hover:text-forge-ash hover:bg-forge-coal/40",
                  ].join(" ")
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right controls — theme toggle + user avatar */}
          <div className="flex items-center gap-2">
            {/* Theme toggle */}
            <button
              type="button"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              aria-pressed={theme === "light"}
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-full border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-forge-ember/60"
              style={{
                borderColor: "var(--color-border)",
                background: "var(--color-surface-2)",
                color: "var(--color-text-muted)",
              }}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>

            {/* User Avatar with Expandable Menu */}
            {isAuthenticated ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  aria-label="User menu"
                  aria-expanded={menuOpen}
                  aria-haspopup="true"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-forge-copper/40 text-sm font-bold text-forge-ember shadow-inner transition hover:border-forge-copper/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-forge-copper/60"
                  style={{ background: "var(--color-surface)" }}
                >
                  {userInitial}
                </button>

                {menuOpen && (
                  <>
                    {/* Backdrop to close on outside click */}
                    <div
                      className="fixed inset-0 z-40"
                      aria-hidden="true"
                      onClick={() => setMenuOpen(false)}
                    />

                    {/* Dropdown panel */}
                    <div
                      className="absolute right-0 z-50 mt-2 w-56 origin-top-right rounded-xl border shadow-lg ring-1 ring-black/10"
                      style={{
                        background: "var(--color-surface)",
                        borderColor: "var(--color-border)",
                      }}
                    >
                      {/* Current user info */}
                      <div
                        className="flex items-center gap-3 border-b px-4 py-3"
                        style={{ borderBottomColor: "var(--color-border-subtle)" }}
                      >
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-forge-copper/40 text-xs font-bold text-forge-ember"
                          style={{ background: "var(--color-surface-2)" }}
                        >
                          {userInitial}
                        </div>
                        <span
                          className="truncate text-xs font-medium text-forge-steel"
                          title={displayName}
                          style={{ color: "var(--color-text-muted)" }}
                        >
                          {displayName}
                        </span>
                      </div>

                      {/* Sign out */}
                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => { setMenuOpen(false); void signOutUser(); }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none"
                          style={{ color: "var(--color-text-muted)" }}
                          onMouseEnter={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "var(--color-surface-2)";
                            (e.currentTarget as HTMLElement).style.color = "var(--color-text)";
                          }}
                          onMouseLeave={(e) => {
                            (e.currentTarget as HTMLElement).style.background = "transparent";
                            (e.currentTarget as HTMLElement).style.color = "var(--color-text-muted)";
                          }}
                        >
                          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                          </svg>
                          Sign out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </div>

        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
