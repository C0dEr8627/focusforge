import { useCallback, useEffect, useState } from "react";
import { SectionHeader } from "../components/SectionHeader";
import { fetchDailyReport, generateDailyReport } from "../lib/api";
import type {
  BaselineComparison,
  DeadlineBehavior,
  ExecutionEfficiency,
  FocusBehavior,
  ForgeOutput,
  PersonalBaseline,
  SessionDurationGroup,
  SlagReport,
  TaskCategoryMetrics,
  TaskPerformance,
} from "../types/domain";

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

function todayLocalDate(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatMinutes(mins: number): string {
  if (mins === 0) return "0m";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatPercent(n: number): string {
  return `${Math.round(n * 10) / 10}%`;
}

function formatDelta(c: BaselineComparison, unit = ""): string {
  const sign = c.delta > 0 ? "+" : "";
  return `${sign}${Math.round(c.delta * 10) / 10}${unit}`;
}

function deltaColor(c: BaselineComparison, positiveIsGood = true): string {
  if (c.direction === "flat") return "text-forge-steel";
  const good = c.direction === "up" ? positiveIsGood : !positiveIsGood;
  return good ? "text-forge-success" : "text-red-400";
}

function deltaArrow(c: BaselineComparison): string {
  if (c.direction === "flat") return "→";
  return c.direction === "up" ? "↑" : "↓";
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`animate-pulse rounded bg-forge-coal/60 ${className}`} />
  );
}

function ReportMetricCard({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "neutral" | "warm" | "success" | "danger";
}) {
  const valueColor =
    tone === "warm"
      ? "text-forge-ember"
      : tone === "success"
        ? "text-forge-success"
        : tone === "danger"
          ? "text-red-400"
          : "text-forge-ash";

  return (
    <div className="forge-panel p-4">
      <p className="text-xs text-forge-steel">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold font-mono ${valueColor}`}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-forge-steel">{sub}</p> : null}
    </div>
  );
}

function ComparisonBadge({
  comparison,
  unit = "",
  positiveIsGood = true,
}: {
  comparison: BaselineComparison;
  unit?: string;
  positiveIsGood?: boolean;
}) {
  if (!comparison || comparison.direction === "flat") {
    return <span className="text-xs text-forge-steel">→ vs baseline</span>;
  }
  const color = deltaColor(comparison, positiveIsGood);
  return (
    <span className={`text-xs font-medium ${color}`}>
      {deltaArrow(comparison)} {formatDelta(comparison, unit)} vs 7-day avg
    </span>
  );
}

// Inline SVG horizontal bar chart
function HorizontalBarChart({
  data,
  maxValue,
  colorClass = "fill-forge-ember",
  formatLabel,
}: {
  data: Array<{ label: string; value: number }>;
  maxValue: number;
  colorClass?: string;
  formatLabel?: (v: number) => string;
}) {
  if (data.length === 0) return <p className="text-xs text-forge-steel">No data</p>;
  const fmt = formatLabel ?? ((v: number) => String(Math.round(v)));

  return (
    <div className="grid gap-1.5">
      {data.map(({ label, value }) => {
        const pct = maxValue > 0 ? (value / maxValue) * 100 : 0;
        return (
          <div key={label} className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-right text-xs text-forge-steel truncate">{label}</span>
            <div className="relative flex-1 h-4 rounded overflow-hidden bg-forge-coal/60">
              <div
                className={`h-full rounded transition-all duration-500 ${colorClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-10 text-right text-xs text-forge-ash">{fmt(value)}</span>
          </div>
        );
      })}
    </div>
  );
}

// Hour-of-day focus chart (24 hours)
function HourChart({ focusByHour }: { focusByHour: Record<number, number> }) {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const max = Math.max(...hours.map((h) => focusByHour[h] ?? 0), 1);

  return (
    <div className="flex items-end gap-0.5 h-16 w-full">
      {hours.map((h) => {
        const val = focusByHour[h] ?? 0;
        const pct = (val / max) * 100;
        return (
          <div key={h} className="flex flex-col items-center flex-1 h-full justify-end" title={`${h}:00 — ${formatMinutes(val)}`}>
            <div
              className="w-full rounded-sm bg-forge-ember/80 hover:bg-forge-ember transition-all duration-300"
              style={{ height: `${Math.max(pct, val > 0 ? 4 : 0)}%` }}
            />
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section renderers
// ---------------------------------------------------------------------------

function ForgeOutputSection({ fo, comparisons }: { fo: ForgeOutput; comparisons: SlagReport["metrics"]["comparisons"] }) {
  const isEmpty = fo.tasksCompleted === 0 && fo.totalFocusMinutes === 0 && fo.completedSessions === 0;
  if (isEmpty) return null;

  return (
    <section aria-labelledby="forge-output-heading">
      <h3 id="forge-output-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        1 — Forge Output
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ReportMetricCard
          label="Tasks completed"
          value={String(fo.tasksCompleted)}
          sub={`of ${fo.tasksPlanned} planned`}
          tone="success"
        />
        <ReportMetricCard
          label="Completion rate"
          value={formatPercent(fo.completionRate)}
          sub={<ComparisonBadge comparison={comparisons.completionRate} unit="%" /> as any}
          tone={fo.completionRate >= 50 ? "success" : "neutral"}
        />
        <ReportMetricCard
          label="Focus time"
          value={formatMinutes(fo.totalFocusMinutes)}
          sub={<ComparisonBadge comparison={comparisons.focusMinutes} unit="m" /> as any}
          tone="warm"
        />
        <ReportMetricCard
          label="Sessions"
          value={String(fo.completedSessions)}
          sub={fo.abandonedSessions > 0 ? `${fo.abandonedSessions} abandoned` : "all completed"}
          tone="neutral"
        />
      </div>
      {(fo.overdueTasks > 0 || fo.tasksCarriedOver > 0) && (
        <div className="mt-3 flex flex-wrap gap-3">
          {fo.overdueTasks > 0 && (
            <span className="rounded-full border border-red-800/50 bg-red-950/40 px-3 py-1 text-xs text-red-300">
              {fo.overdueTasks} overdue task{fo.overdueTasks > 1 ? "s" : ""}
            </span>
          )}
          {fo.tasksCarriedOver > 0 && (
            <span className="rounded-full border border-forge-coal bg-forge-coal/40 px-3 py-1 text-xs text-forge-steel">
              {fo.tasksCarriedOver} carried over from previous days
            </span>
          )}
        </div>
      )}
    </section>
  );
}

function ExecutionSection({ ee, comparisons }: { ee: ExecutionEfficiency; comparisons: SlagReport["metrics"]["comparisons"] }) {
  if (ee.eligibleTaskCount === 0) return null;

  const errorDirection = ee.meanEstimationErrorMinutes > 0 ? "You took longer than estimated." : ee.meanEstimationErrorMinutes < 0 ? "You finished faster than estimated." : "Estimates were accurate.";

  return (
    <section aria-labelledby="efficiency-heading">
      <h3 id="efficiency-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        2 — Execution Efficiency
      </h3>
      <div className="forge-panel p-5 grid gap-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-forge-steel">Mean estimation error</p>
            <p className={`mt-1 text-2xl font-bold font-mono ${ee.meanEstimationErrorMinutes > 0 ? "text-amber-400" : ee.meanEstimationErrorMinutes < 0 ? "text-forge-success" : "text-forge-ash"}`}>
              {ee.meanEstimationErrorMinutes > 0 ? "+" : ""}{ee.meanEstimationErrorMinutes}m
            </p>
            <p className="mt-0.5 text-xs text-forge-steel">{errorDirection}</p>
            <div className="mt-1">
              <ComparisonBadge comparison={comparisons.estimationError} unit="m" positiveIsGood={false} />
            </div>
          </div>
          <div>
            <p className="text-xs text-forge-steel">Underestimation rate</p>
            <p className="mt-1 text-2xl font-bold font-mono text-forge-ash">{formatPercent(ee.underestimationRate)}</p>
            <p className="mt-0.5 text-xs text-forge-steel">tasks took longer than estimated</p>
          </div>
          <div>
            <p className="text-xs text-forge-steel">Based on</p>
            <p className="mt-1 text-2xl font-bold font-mono text-forge-ash">{ee.eligibleTaskCount}</p>
            <p className="mt-0.5 text-xs text-forge-steel">completed task{ee.eligibleTaskCount !== 1 ? "s" : ""} with estimates</p>
          </div>
        </div>

        {(Object.keys(ee.errorByDifficulty).length > 0 || Object.keys(ee.errorByTaskType).length > 0) && (
          <div className="border-t border-forge-coal/60 pt-4 grid gap-4 sm:grid-cols-2">
            {Object.keys(ee.errorByDifficulty).length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">Error by difficulty</p>
                <HorizontalBarChart
                  data={Object.entries(ee.errorByDifficulty).map(([k, v]) => ({ label: k, value: Math.abs(v) }))}
                  maxValue={Math.max(...Object.values(ee.errorByDifficulty).map(Math.abs), 1)}
                  formatLabel={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}m`}
                />
              </div>
            )}
            {Object.keys(ee.errorByTaskType).length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">Error by task type</p>
                <HorizontalBarChart
                  data={Object.entries(ee.errorByTaskType).map(([k, v]) => ({ label: k, value: Math.abs(v) }))}
                  maxValue={Math.max(...Object.values(ee.errorByTaskType).map(Math.abs), 1)}
                  formatLabel={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}m`}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function FocusBehaviorSection({ fb }: { fb: FocusBehavior }) {
  const hasData = fb.avgSessionDurationMinutes > 0 || Object.keys(fb.focusByHour).length > 0;
  if (!hasData) return null;

  const hourData = Array.from({ length: 24 }, (_, i) => ({
    label: `${i}:00`,
    value: fb.focusByHour[i] ?? 0,
  })).filter((d) => d.value > 0);

  const nonEmptyGroups = fb.durationGroups.filter((g) => g.count > 0);

  return (
    <section aria-labelledby="focus-heading">
      <h3 id="focus-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        3 — Focus Behavior
      </h3>
      <div className="forge-panel p-5 grid gap-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <ReportMetricCard label="Avg session duration" value={formatMinutes(fb.avgSessionDurationMinutes)} />
          <ReportMetricCard label="Session completion rate" value={formatPercent(fb.sessionCompletionRate)} tone={fb.sessionCompletionRate >= 70 ? "success" : "neutral"} />
          <ReportMetricCard label="Longest session" value={formatMinutes(fb.longestSessionMinutes)} tone="warm" />
        </div>

        {Object.keys(fb.focusByHour).length > 0 && (
          <div className="border-t border-forge-coal/60 pt-4">
            <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">Focus by hour (UTC)</p>
            <HourChart focusByHour={fb.focusByHour} />
            <div className="mt-1 flex justify-between text-xs text-forge-steel/60">
              <span>0:00</span><span>12:00</span><span>23:00</span>
            </div>
          </div>
        )}

        {nonEmptyGroups.length > 0 && (
          <div className="border-t border-forge-coal/60 pt-4">
            <p className="mb-3 text-xs font-semibold text-forge-steel uppercase tracking-wider">Session duration distribution</p>
            <div className="grid gap-2">
              {nonEmptyGroups.map((g: SessionDurationGroup) => (
                <div key={g.label} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-forge-steel">{g.label}</span>
                  <div className="flex-1 h-5 rounded bg-forge-coal/60 overflow-hidden">
                    <div
                      className="h-full bg-forge-ember/70 rounded"
                      style={{ width: `${g.completionRate}%` }}
                      title={`${g.completionRate}% completion`}
                    />
                  </div>
                  <span className="text-xs text-forge-ash w-6 text-right">{g.count}</span>
                  <span className="text-xs text-forge-steel w-16">{formatPercent(g.completionRate)} done</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {Object.keys(fb.focusByTaskType).length > 0 && (
          <div className="border-t border-forge-coal/60 pt-4">
            <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">Focus time by task type</p>
            <HorizontalBarChart
              data={Object.entries(fb.focusByTaskType)
                .sort(([, a], [, b]) => b - a)
                .map(([k, v]) => ({ label: k, value: v }))}
              maxValue={Math.max(...Object.values(fb.focusByTaskType), 1)}
              colorClass="fill-forge-copper/70"
              formatLabel={formatMinutes}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function DeadlineSection({ db }: { db: DeadlineBehavior }) {
  if (db.tasksWithDeadline === 0) return null;

  const segments = [
    { label: "Early", count: db.earlyCount, rate: db.earlyRate, color: "bg-forge-success" },
    { label: "On time", count: db.onTimeCount, rate: db.onTimeRate, color: "bg-blue-500" },
    { label: "Last minute", count: db.lastMinuteCount, rate: db.lastMinuteRate, color: "bg-amber-400" },
    { label: "Overdue", count: db.overdueCount, rate: db.overdueRate, color: "bg-red-500" },
  ].filter((s) => s.count > 0);

  return (
    <section aria-labelledby="deadline-heading">
      <h3 id="deadline-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        4 — Deadline Behavior
      </h3>
      <div className="forge-panel p-5 grid gap-4">
        <div className="grid gap-3 sm:grid-cols-4">
          {segments.map((s) => (
            <div key={s.label} className="text-center">
              <p className="text-xs text-forge-steel">{s.label}</p>
              <p className="mt-1 text-2xl font-bold font-mono text-forge-ash">{s.count}</p>
              <p className="text-xs text-forge-steel">{formatPercent(s.rate)}</p>
            </div>
          ))}
        </div>

        {/* Stacked bar */}
        <div className="flex h-3 rounded overflow-hidden gap-px">
          {segments.map((s) => (
            <div
              key={s.label}
              className={`${s.color} transition-all duration-500`}
              style={{ width: `${s.rate}%` }}
              title={`${s.label}: ${s.count} (${formatPercent(s.rate)})`}
            />
          ))}
        </div>

        <p className="text-xs text-forge-steel/70">
          Early = completed {db.thresholds.earlyHours}h+ before deadline · Last minute = within {db.thresholds.lastMinuteHours}h
          {db.avgRemainingHoursAtCompletion != null && (
            <> · Avg {Math.round(db.avgRemainingHoursAtCompletion)}h remaining at completion</>
          )}
          {db.avgDelayHoursAfterDeadline != null && (
            <> · Avg {Math.round(db.avgDelayHoursAfterDeadline)}h late on overdue tasks</>
          )}
        </p>
      </div>
    </section>
  );
}

function TaskPerformanceSection({ tp }: { tp: TaskPerformance }) {
  const types = Object.entries(tp.byType);
  const difficulties = Object.entries(tp.byDifficulty);
  const priorities = Object.entries(tp.byPriority);

  const hasData = types.length > 0 || difficulties.length > 0 || priorities.length > 0;
  if (!hasData) return null;

  function MetricsTable({ rows }: { rows: Array<[string, TaskCategoryMetrics]> }) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-forge-coal/60">
              <th className="py-1.5 pr-3 text-left font-semibold text-forge-steel">Category</th>
              <th className="py-1.5 px-2 text-right font-semibold text-forge-steel">Tasks</th>
              <th className="py-1.5 px-2 text-right font-semibold text-forge-steel">Done</th>
              <th className="py-1.5 px-2 text-right font-semibold text-forge-steel">Avg focus</th>
              <th className="py-1.5 px-2 text-right font-semibold text-forge-steel">Est error</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, m]) => (
              <tr key={key} className="border-b border-forge-coal/30">
                <td className="py-1.5 pr-3 font-medium text-forge-ash">{key}</td>
                <td className="py-1.5 px-2 text-right text-forge-ash">{m.taskCount}</td>
                <td className="py-1.5 px-2 text-right">
                  <span className={m.completionRate >= 50 ? "text-forge-success" : "text-forge-steel"}>
                    {formatPercent(m.completionRate)}
                  </span>
                </td>
                <td className="py-1.5 px-2 text-right text-forge-ash">{formatMinutes(m.avgFocusMinutes)}</td>
                <td className="py-1.5 px-2 text-right">
                  <span className={m.avgEstimationErrorMinutes > 0 ? "text-amber-400" : m.avgEstimationErrorMinutes < 0 ? "text-forge-success" : "text-forge-steel"}>
                    {m.avgEstimationErrorMinutes > 0 ? "+" : ""}{m.avgEstimationErrorMinutes}m
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section aria-labelledby="task-perf-heading">
      <h3 id="task-perf-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        5 — Task Performance
      </h3>
      <div className="forge-panel p-5 grid gap-5">
        {types.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">By task type</p>
            <MetricsTable rows={types} />
          </div>
        )}
        {difficulties.length > 0 && (
          <div className={types.length > 0 ? "border-t border-forge-coal/60 pt-4" : ""}>
            <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">By difficulty</p>
            <MetricsTable rows={difficulties} />
          </div>
        )}
        {priorities.length > 0 && (
          <div className={(types.length > 0 || difficulties.length > 0) ? "border-t border-forge-coal/60 pt-4" : ""}>
            <p className="mb-2 text-xs font-semibold text-forge-steel uppercase tracking-wider">By priority</p>
            <MetricsTable rows={priorities} />
          </div>
        )}
      </div>
    </section>
  );
}

function BaselineSection({ baseline, comparisons }: { baseline: PersonalBaseline; comparisons: SlagReport["metrics"]["comparisons"] }) {
  if (!baseline.sufficient) return null;

  return (
    <section aria-labelledby="baseline-heading">
      <h3 id="baseline-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        Personal Baseline (7-day avg · {baseline.dataPoints} days of data)
      </h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="forge-panel p-4">
          <p className="text-xs text-forge-steel">Focus time</p>
          <p className="mt-1 text-lg font-bold text-forge-ash">{formatMinutes(baseline.avgDailyFocusMinutes)}<span className="ml-1 text-xs text-forge-steel">/day</span></p>
          <ComparisonBadge comparison={comparisons.focusMinutes} unit="m" />
        </div>
        <div className="forge-panel p-4">
          <p className="text-xs text-forge-steel">Completion rate</p>
          <p className="mt-1 text-lg font-bold text-forge-ash">{formatPercent(baseline.avgDailyCompletionRate)}</p>
          <ComparisonBadge comparison={comparisons.completionRate} unit="%" />
        </div>
        <div className="forge-panel p-4">
          <p className="text-xs text-forge-steel">Avg session duration</p>
          <p className="mt-1 text-lg font-bold text-forge-ash">{formatMinutes(baseline.avgSessionDurationMinutes)}</p>
        </div>
      </div>
    </section>
  );
}

function ForgeIntelligenceSection({ report }: { report: SlagReport }) {
  const { aiOutput, aiStatus } = report;

  if (aiStatus === "SKIPPED") {
    return (
      <section aria-labelledby="ai-heading">
        <h3 id="ai-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
          6 — Forge Intelligence
        </h3>
        <div className="forge-panel p-5 text-sm text-forge-steel">
          No activity recorded for this date — AI analysis was not generated.
        </div>
      </section>
    );
  }

  if (aiStatus === "FAILED" || !aiOutput) {
    return (
      <section aria-labelledby="ai-heading">
        <h3 id="ai-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
          6 — Forge Intelligence
        </h3>
        <div className="forge-panel p-5 border-amber-800/40 text-sm text-amber-300">
          AI analysis unavailable for this report. Deterministic metrics in sections 1–5 are complete.
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="ai-heading">
      <h3 id="ai-heading" className="mb-3 text-sm font-semibold uppercase tracking-wider text-forge-ember">
        6 — Forge Intelligence
      </h3>
      <div className="forge-panel p-5 grid gap-5">
        {/* Summary */}
        <div className="rounded-md border border-forge-ember/20 bg-forge-ember/5 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-forge-ember mb-2">Summary</p>
          <p className="text-sm text-forge-ash leading-relaxed">{aiOutput.summary}</p>
        </div>

        {/* Observations */}
        {aiOutput.observations.length > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-forge-steel mb-2">
              Facts &amp; Observations
            </p>
            <ul className="grid gap-1.5">
              {aiOutput.observations.map((obs, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-forge-ash">
                  <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-forge-coal/80 flex items-center justify-center text-forge-ember text-xs font-bold">
                    {i + 1}
                  </span>
                  {obs}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Patterns */}
        {aiOutput.patterns.length > 0 && (
          <div className="border-t border-forge-coal/60 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-forge-steel mb-2">
              Patterns
            </p>
            <ul className="grid gap-1.5">
              {aiOutput.patterns.map((pat, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-forge-ash">
                  <span className="mt-0.5 text-forge-ember">◆</span>
                  {pat}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Recommendations */}
        {aiOutput.recommendations.length > 0 && (
          <div className="border-t border-forge-coal/60 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-forge-steel mb-2">
              Recommendations
            </p>
            <div className="grid gap-2">
              {aiOutput.recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="rounded-md border border-forge-copper/30 bg-forge-copper/8 px-4 py-2.5 text-sm text-forge-ash"
                >
                  <span className="mr-2 text-forge-ember font-semibold">{i + 1}.</span>
                  {rec}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Evidence footer */}
        <p className="text-xs text-forge-steel/60 border-t border-forge-coal/40 pt-3">
          Based on {report.metrics.forgeOutput.tasksCompleted} completed task{report.metrics.forgeOutput.tasksCompleted !== 1 ? "s" : ""} and {report.metrics.forgeOutput.completedSessions} focus session{report.metrics.forgeOutput.completedSessions !== 1 ? "s" : ""}.
          {!report.metrics.personalBaseline.sufficient && " Baseline data is limited — patterns reflect short-term observations only."}
        </p>
      </div>
    </section>
  );
}

function LoadingSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading report">
      <div className="grid gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
      </div>
      <Skeleton className="h-40" />
      <Skeleton className="h-56" />
      <Skeleton className="h-32" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main ReportPage component
// ---------------------------------------------------------------------------

export function ReportPage() {
  const timezone = getUserTimezone();
  const [selectedDate, setSelectedDate] = useState<string>(() => todayLocalDate(timezone));
  const [report, setReport] = useState<SlagReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (date: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const existing = await fetchDailyReport(date);
      setReport(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load report.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(selectedDate);
  }, [selectedDate, loadReport]);

  async function handleGenerate(force = false) {
    setIsGenerating(true);
    setError(null);
    try {
      if (force && report) {
        // Use force-regen endpoint
        const headers = await (await import("aws-amplify/auth").then((m) => m.fetchAuthSession))();
        const token = headers.tokens?.idToken?.toString();
        if (!token) throw new Error("Not authenticated");
        const apiBase = import.meta.env.VITE_API_BASE_URL || "https://vsb15hikre.execute-api.ap-south-1.amazonaws.com/prod";
        const resp = await fetch(`${apiBase}/reports/daily/${encodeURIComponent(selectedDate)}?force=true`, {
          method: "GET",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        });
        if (resp.status === 429) {
          const body = await resp.json();
          throw new Error(body.message || "Regeneration limit reached. Please try again later.");
        }
        if (!resp.ok) throw new Error(`Failed to regenerate report (HTTP ${resp.status})`);
        const data = await resp.json();
        setReport(data.report);
      } else {
        const generated = await generateDailyReport(selectedDate, timezone);
        setReport(generated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report.");
    } finally {
      setIsGenerating(false);
    }
  }

  const hasActivity = report
    ? report.metrics.forgeOutput.tasksCompleted > 0 ||
      report.metrics.forgeOutput.completedSessions > 0 ||
      report.metrics.forgeOutput.tasksPlanned > 0
    : false;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SectionHeader
          eyebrow="Slag Report"
          title="Productivity Analysis"
          description="Evidence-based review of your work patterns, estimation accuracy, and focus behavior."
        />
        <div className="flex items-center gap-3 pt-1">
          <input
            type="date"
            value={selectedDate}
            max={todayLocalDate(timezone)}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-md border border-forge-coal bg-forge-black px-3 py-1.5 text-sm text-forge-ash outline-none focus:border-forge-ember"
            aria-label="Select report date"
          />
          {!report && !isLoading && (
            <button
              className="forge-button-primary py-1.5 text-sm disabled:opacity-50"
              onClick={() => void handleGenerate(false)}
              disabled={isGenerating}
              type="button"
            >
              {isGenerating ? "Generating…" : "Generate Report"}
            </button>
          )}
          {report && (
            <button
              className="forge-button-secondary py-1.5 text-sm disabled:opacity-50"
              onClick={() => void handleGenerate(true)}
              disabled={isGenerating}
              type="button"
              title="Regenerate this report (limited to 3 per hour)"
            >
              {isGenerating ? "Regenerating…" : "↺ Regenerate"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-forge-copper bg-forge-copper/10 p-4 text-sm text-forge-ash" role="alert">
          {error}
        </div>
      )}

      {isLoading || isGenerating ? (
        <LoadingSkeleton />
      ) : !report ? (
        <div className="forge-panel p-8 text-center">
          <p className="text-lg font-semibold text-forge-ash">No report for {selectedDate}</p>
          <p className="mt-2 text-sm text-forge-steel max-w-md mx-auto">
            Complete tasks and focus sessions, then generate your Slag Report to see evidence-based productivity analysis.
          </p>
          <button
            className="forge-button-primary mt-4 py-2"
            onClick={() => void handleGenerate(false)}
            disabled={isGenerating}
            type="button"
          >
            Generate Report
          </button>
        </div>
      ) : !hasActivity ? (
        <div className="grid gap-6">
          <div className="forge-panel p-6 text-center">
            <p className="text-base font-semibold text-forge-ash">No activity recorded for {selectedDate}</p>
            <p className="mt-2 text-sm text-forge-steel">
              This is a valid report — there were no completed tasks or focus sessions on this day.
            </p>
          </div>
          <ForgeIntelligenceSection report={report} />
        </div>
      ) : (
        <div className="grid gap-6">
          <ForgeOutputSection fo={report.metrics.forgeOutput} comparisons={report.metrics.comparisons} />
          <ExecutionSection ee={report.metrics.executionEfficiency} comparisons={report.metrics.comparisons} />
          <FocusBehaviorSection fb={report.metrics.focusBehavior} />
          <DeadlineSection db={report.metrics.deadlineBehavior} />
          <TaskPerformanceSection tp={report.metrics.taskPerformance} />
          <BaselineSection baseline={report.metrics.personalBaseline} comparisons={report.metrics.comparisons} />
          <ForgeIntelligenceSection report={report} />

          <footer className="text-xs text-forge-steel/50 text-center pb-2">
            Generated {new Date(report.generatedAt).toLocaleString()} ·
            Prompt {report.promptVersion} ·
            Timezone {report.timezone} ·
            Powered by Amazon Bedrock Nova Lite
            {report.generationCount > 1 && ` · Regenerated ${report.generationCount}× today`}
          </footer>
        </div>
      )}
    </div>
  );
}
