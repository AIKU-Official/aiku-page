import clsx from "clsx";

/** The names of a chart's columns under them, the one pointed at (`at`) darker and one that needs attention in red. */
export function ColumnLabels({
  columns,
  at,
}: {
  columns: { key: string; label: string; alert?: boolean }[];
  at: number | null;
}) {
  return (
    <div aria-hidden="true" className="mt-2.5 flex">
      {columns.map(({ key, label, alert }, index) => (
        <span
          key={key}
          className={clsx(
            "flex-1 text-center text-label tabular-nums",
            alert ? "font-semibold text-danger" : at === index ? "text-ink" : "text-muted",
          )}
        >
          {label}
        </span>
      ))}
    </div>
  );
}
