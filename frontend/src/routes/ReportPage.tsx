import { MetricCard } from "../components/MetricCard";
import { SectionHeader } from "../components/SectionHeader";

export function ReportPage() {
  return (
    <div className="grid gap-6">
      <SectionHeader
        eyebrow="Slag Report"
        title="Daily insight placeholder"
        description="This screen will combine deterministic session statistics with Bedrock-generated observations."
      />

      <section className="grid gap-4 sm:grid-cols-4">
        <MetricCard label="Completed" value="0" tone="success" />
        <MetricCard label="Delayed" value="0" />
        <MetricCard label="Incomplete" value="0" />
        <MetricCard label="Focus" value="0m" tone="warm" />
      </section>

      <section className="forge-panel p-6">
        <h3 className="text-lg font-semibold">Observed pattern</h3>
        <p className="mt-3 max-w-3xl text-forge-steel">
          FocusForge will describe observed patterns and estimates here, avoiding claims
          that the product has scientifically measured a user's capability.
        </p>
      </section>
    </div>
  );
}
