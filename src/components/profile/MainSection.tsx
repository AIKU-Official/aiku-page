import type { ReactNode } from "react";

/** One titled part of a profile's main column, never wider than it whatever is written there. */
export function MainSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-5 max-sm:gap-4">
      <h3 className="text-heading">{title}</h3>
      {children}
    </section>
  );
}
