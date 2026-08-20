import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

export function AppShell() {
  const { isAuthenticated, signOutUser, user } = useAuth();
  const displayName = user?.signInDetails?.loginId ?? user?.username ?? "User";
  const userInitial = displayName.charAt(0).toUpperCase();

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
    <div className="min-h-screen text-forge-ash bg-forge-black">
      {/* Top Navbar */}
      <header className="sticky top-0 z-50 border-b border-forge-coal/60 bg-forge-black/85 backdrop-blur-md">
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
                Bedrock AI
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

          {/* User Profile & Actions */}
          {isAuthenticated ? (
            <div className="flex items-center gap-3 border-l border-forge-coal/60 pl-4">
              <div className="hidden sm:flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-forge-coal border border-forge-copper/40 text-xs font-bold text-forge-ember shadow-inner">
                  {userInitial}
                </div>
                <span className="max-w-36 truncate text-xs font-medium text-forge-steel" title={displayName}>
                  {displayName}
                </span>
              </div>
              <button
                className="flex items-center gap-1.5 rounded-lg border border-forge-coal/80 bg-forge-coal/30 px-3 py-1.5 text-xs font-medium text-forge-steel transition hover:border-forge-copper/60 hover:bg-forge-copper/10 hover:text-forge-ash focus:outline-none"
                onClick={() => void signOutUser()}
                type="button"
                title="Sign out of FocusForge"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          ) : null}

        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
