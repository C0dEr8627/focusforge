type MetricCardProps = {
  label: string;
  value: string;
  tone?: "neutral" | "warm" | "success";
};

const toneClasses = {
  neutral: "text-forge-ash",
  warm: "text-forge-ember",
  success: "text-forge-success",
};

export function MetricCard({ label, value, tone = "neutral" }: MetricCardProps) {
  return (
    <section className="forge-panel p-5">
      <p className="text-sm text-forge-steel">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${toneClasses[tone]}`}>{value}</p>
    </section>
  );
}
