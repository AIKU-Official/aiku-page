import { SelectField } from "@/components/ui/fields";
import { type Reveal, REVEALS, toReveal } from "@/lib/aikuthons/reveal";

/** When the task or the teams become public, in a contest's editor: on the day by itself, now, or not. */
export function RevealField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Reveal;
  onChange: (reveal: Reveal) => void;
}) {
  return (
    <SelectField
      label={label}
      value={value}
      onChange={(change) => onChange(toReveal(change.target.value))}
    >
      {Object.entries(REVEALS).map(([reveal, said]) => (
        <option key={reveal} value={reveal}>
          {said}
        </option>
      ))}
    </SelectField>
  );
}
