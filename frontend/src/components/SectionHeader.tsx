type SectionHeaderProps = {
  eyebrow: string;
  title: string;
  description?: string;
};

export function SectionHeader({ eyebrow, title, description }: SectionHeaderProps) {
  return (
    <div className="mb-5">
      <p className="text-xs font-semibold uppercase tracking-widest text-forge-ember">
        {eyebrow}
      </p>
      <h2 className="mt-2 text-2xl font-semibold text-forge-ash sm:text-3xl">{title}</h2>
      {description ? <p className="mt-2 max-w-2xl text-sm text-forge-steel">{description}</p> : null}
    </div>
  );
}
