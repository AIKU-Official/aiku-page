import clsx from "clsx";

import { focusRingClassName } from "@/components/admin/ui";

import { SearchIcon } from "./icons";

/** The round search field over a list of people (Members, 운영자's 회원). */
export function SearchInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  /** For a screen reader: "학회원 검색". */
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative block max-w-[480px]">
      <span className="sr-only">{label}</span>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        className={clsx(
          "h-12 w-full rounded-full border border-line bg-surface pr-5 pl-11 text-ink placeholder:text-muted/70",
          focusRingClassName,
        )}
      />
    </label>
  );
}
