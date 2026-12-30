import clsx from "clsx";

// The outline every resource link wears: a project's slides and GitHub, a talk's slides.
export const resourceSurface =
  "border border-line bg-surface text-ink transition-colors hover:border-line-strong hover:bg-surface-soft";

/** A resource as a round icon: a project's links on phones, a talk's slides everywhere. */
export const resourceIconClassName = clsx(
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full",
  resourceSurface,
);
