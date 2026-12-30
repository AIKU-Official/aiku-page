import clsx from "clsx";
import type { ReactNode } from "react";

/** One card of the profile's edit page, under what it is about. */
export function EditPanel({
  id,
  title,
  hint,
  children,
}: {
  /** What an address with `#id` scrolls to this card by. */
  id?: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={clsx("grid gap-5 card p-7 max-sm:p-5", id && "scroll-mt-24")}>
      <div>
        <h2 className="text-subheading">{title}</h2>
        {hint ? <p className="mt-1 text-small text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}
