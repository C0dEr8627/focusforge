import { SectionHeader } from "../components/SectionHeader";

export function AuthPage() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="forge-panel p-6">
        <SectionHeader
          eyebrow="Authentication"
          title="Account access placeholder"
          description="Cognito sign in and registration will be wired here in the next implementation phase."
        />

        <div className="grid gap-4">
          <label className="grid gap-2 text-sm text-forge-steel">
            Email
            <input
              className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
              placeholder="you@example.com"
              type="email"
            />
          </label>
          <label className="grid gap-2 text-sm text-forge-steel">
            Password
            <input
              className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
              placeholder="••••••••"
              type="password"
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <button className="forge-button-primary" type="button">
              Sign in
            </button>
            <button className="forge-button-secondary" type="button">
              Create account
            </button>
          </div>
        </div>
      </section>

      <aside className="forge-panel p-6">
        <p className="text-sm font-semibold uppercase tracking-widest text-forge-ember">
          MVP Boundary
        </p>
        <p className="mt-3 text-forge-steel">
          This route is intentionally local-only. It establishes the UI surface without
          connecting AWS Cognito or storing credentials in the browser.
        </p>
      </aside>
    </div>
  );
}
