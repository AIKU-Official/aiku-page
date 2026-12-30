import { filterChipClassName } from "./filter-chip";

/**
 * A row of what a list can be narrowed to, as round chips, each with how many it has where
 * that is said. Whether one or several are on at once is up to the list; null is its 전체.
 */
export function FilterChips<T extends string | null>({
  label,
  options,
  isOn,
  onPress,
}: {
  /** For a screen reader: "기수 필터". */
  label: string;
  options: readonly { value: T; text: string; count?: number }[];
  isOn: (value: T) => boolean;
  onPress: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map(({ value, text, count }) => (
        <button
          key={value ?? "all"}
          type="button"
          aria-pressed={isOn(value)}
          onClick={() => onPress(value)}
          className={filterChipClassName(isOn(value))}
        >
          {text}
          {count === undefined ? null : (
            <span className="font-medium text-muted tabular-nums">{count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
