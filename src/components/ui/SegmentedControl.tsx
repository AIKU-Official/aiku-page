import clsx from "clsx";

/** One of a few ways of working, side by side in one box. */
export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-looks
      className="grid auto-cols-fr grid-flow-col rounded-control border border-line p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={clsx(
            "h-9 cursor-pointer rounded-md text-small font-semibold transition-colors",
            option.value === value ? "bg-ink/8 text-ink" : "text-muted hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
