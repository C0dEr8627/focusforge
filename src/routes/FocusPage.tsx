import { SectionHeader } from "../components/SectionHeader";

export function FocusPage() {
  return (
    <div className="grid gap-6">
      <SectionHeader
        eyebrow="Focus Chamber"
        title="Distraction-free session placeholder"
        description="The timer and session persistence will be implemented after task planning is available."
      />

      <section className="forge-panel mx-auto w-full max-w-2xl p-8 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-forge-ember">
          Focus Chamber
        </p>
        <h2 className="mt-6 text-2xl font-semibold">Research Paper</h2>
        <p className="mt-2 text-forge-steel">Complete methodology section</p>
        <p className="mt-8 text-6xl font-semibold text-forge-ash">24:37</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button className="forge-button-secondary" type="button">
            Pause
          </button>
          <button className="forge-button-primary" type="button">
            Finish
          </button>
        </div>
      </section>
    </div>
  );
}
