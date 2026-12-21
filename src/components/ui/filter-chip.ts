import clsx from "clsx";

/**
 * A filter's choice as a round chip (Members' generations, Projects' fields,
 * a Momentum session's tracks): neutral grey when chosen, as every selected
 * filter on the site.
 */
export const filterChipClassName = (active: boolean) =>
  clsx(
    "inline-flex h-10 items-center justify-center gap-1.5 rounded-full border px-4 text-small font-semibold transition-[border-color,background-color,color,scale] active:scale-[0.97]",
    active
      ? "border-line-strong bg-surface-soft text-ink"
      : "border-line bg-surface text-body hover:border-line-strong hover:text-ink",
  );
