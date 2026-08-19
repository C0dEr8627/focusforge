import { NavLink, Outlet } from "react-router-dom";

const navItems = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/focus", label: "Focus" },
  { to: "/report", label: "Report" },
  { to: "/auth", label: "Auth" },
];

export function AppShell() {
  return (
    <div className="min-h-screen text-forge-ash">
      <header className="border-b border-forge-coal bg-forge-black/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
              FocusForge
            </p>
            <h1 className="text-xl font-semibold">Forge your focus. Finish what matters.</h1>
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Primary navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    "rounded-md border px-3 py-2 text-sm font-medium transition",
                    isActive
                      ? "border-forge-copper bg-forge-copper text-forge-ash"
                      : "border-forge-coal text-forge-steel hover:border-forge-ember hover:text-forge-ash",
                  ].join(" ")
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-8">
        <Outlet />
      </main>
    </div>
  );
}
