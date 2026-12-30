import clsx from "clsx";

type ChipSize = "md" | "sm";

/** A chip without its colours, for the prizes, which wear their medal's. */
export const chipShapeClassName = (size: ChipSize = "md") =>
  clsx(
    "inline-flex items-center justify-center gap-1.5 rounded-full border transition-[border-color,background-color,color,scale] active:scale-[0.97]",
    size === "md" ? "h-10 px-4 text-small font-semibold" : "h-8 px-3 text-label",
  );

/**
 * A filter's choice as a round chip (Members' generations, Projects' fields,
 * a Momentum session's tracks): neutral grey when chosen, as every selected
 * filter on the site. A long list of them (the projects' tags) takes them small.
 */
export const filterChipClassName = (active: boolean, size: ChipSize = "md") =>
  clsx(
    chipShapeClassName(size),
    active
      ? "border-line-strong bg-surface-soft text-ink"
      : "border-line bg-surface text-body hover:border-line-strong hover:text-ink",
  );
