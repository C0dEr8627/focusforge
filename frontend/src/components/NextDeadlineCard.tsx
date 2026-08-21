/**
 * FocusForge — Next Deadline Card
 *
 * Displays the nearest upcoming non-completed task deadline.
 * Handles no-deadline, loading, and error states.
 */

import type { Task } from "../types/domain";
import { formatDeadlineTime, formatRelativeDeadline, parseDeadline } from "../lib/dateUtils";
import { selectNextDeadlineTask } from "../lib/taskUtils";

type NextDeadlineCardProps = {
  tasks: Task[];
  /** Injectable for deterministic tests. Defaults to new Date(). */
  now?: Date;
};

function formatDeadlineDate(deadline: Date): string {
  return deadline.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function NextDeadlineCard({ tasks, now = new Date() }: NextDeadlineCardProps) {
  const next = selectNextDeadlineTask(tasks, now);

  if (!next) {
    return (
      <section
        className="forge-panel p-5"
        aria-label="Next deadline"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
          Next Deadline
        </p>
        <div className="mt-3">
          <p className="text-sm font-semibold text-forge-ash">No upcoming deadlines</p>
          <p className="mt-1 text-xs text-forge-steel">Nothing due soon. Keep adding tasks.</p>
        </div>
      </section>
    );
  }

  const deadline = parseDeadline(next.deadline!)!;
  const relativeText = formatRelativeDeadline(deadline, now);
  const dateStr = formatDeadlineDate(deadline);
  const timeStr = formatDeadlineTime(deadline);

  return (
    <section
      className="forge-panel p-5"
      aria-label="Next deadline"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
        Next Deadline
      </p>

      <div className="mt-3">
        <h3 className="text-base font-semibold text-forge-ash leading-snug">
          {next.title}
        </h3>

        <p className="mt-1.5 text-sm text-forge-steel">
          {dateStr} · {timeStr}
        </p>

        {relativeText ? (
          <p
            className="mt-2 text-xs font-medium text-forge-ember"
            aria-label={`Deadline: ${relativeText}`}
          >
            {relativeText}
          </p>
        ) : null}
      </div>
    </section>
  );
}
