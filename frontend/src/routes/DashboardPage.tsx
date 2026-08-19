import { MetricCard } from "../components/MetricCard";
import { SectionHeader } from "../components/SectionHeader";

const plannedTasks = [
  { name: "Finish research paper", priority: "High", estimate: "90m", state: "Raw" },
  { name: "Prepare demo script", priority: "Medium", estimate: "45m", state: "Queued" },
  { name: "Review deployment notes", priority: "Medium", estimate: "30m", state: "Queued" },
];

export function DashboardPage() {
  return (
    <div className="grid gap-6">
      <SectionHeader
        eyebrow="Today"
        title="Daily Forge"
        description="The dashboard will become the control surface for task intake, planning, active focus, and daily progress."
      />

      <section className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Tasks completed" value="0" tone="success" />
        <MetricCard label="Focus minutes" value="0" tone="warm" />
        <MetricCard label="Completion" value="0%" />
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="forge-panel p-5">
          <h3 className="text-lg font-semibold">Quick Add</h3>
          <div className="mt-4 grid gap-4">
            <label className="grid gap-2 text-sm text-forge-steel">
              Task description
              <textarea
                className="min-h-24 resize-y rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                placeholder="Describe the raw material to forge..."
              />
            </label>
            <label className="grid gap-2 text-sm text-forge-steel">
              Deadline
              <input
                className="rounded-md border border-forge-coal bg-forge-black px-3 py-2 text-forge-ash outline-none focus:border-forge-ember"
                type="date"
              />
            </label>
            <button className="forge-button-primary w-fit" type="button">
              Add task
            </button>
          </div>
        </div>

        <div className="forge-panel p-5">
          <h3 className="text-lg font-semibold">Today's Forge</h3>
          <div className="mt-4 grid gap-3">
            {plannedTasks.map((task) => (
              <article
                className="rounded-md border border-forge-coal bg-forge-black/60 p-4"
                key={task.name}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="font-semibold">{task.name}</h4>
                    <p className="text-sm text-forge-steel">
                      {task.priority} priority · {task.estimate}
                    </p>
                  </div>
                  <span className="w-fit rounded-md border border-forge-coal px-2 py-1 text-xs text-forge-ember">
                    {task.state}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
