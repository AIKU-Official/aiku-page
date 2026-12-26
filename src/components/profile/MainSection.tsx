import type { ReactNode } from "react";

/** One titled part of a profile's main column. */
export function MainSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 max-sm:gap-4">
      <h3 className="text-heading">{title}</h3>
      {children}
    </section>
  );
}
