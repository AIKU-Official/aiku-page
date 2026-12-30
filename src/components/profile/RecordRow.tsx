import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

/** The rows of one section of a profile, between hairlines. */
export function RecordList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-soft-line border-y border-soft-line">{children}</ul>;
}

/**
 * One thing a member did, on their profile: when, its title over a quieter line, and what
 * stands at the right (a prize, a part taken). With `href` the row leads to its page here;
 * with `titleHref` the title alone, to a page elsewhere.
 */
export function RecordRow({
  when,
  title,
  below,
  href,
  titleHref,
  children,
}: {
  when: string;
  title: string;
  below?: string | null;
  href?: string;
  titleHref?: string | null;
  children?: ReactNode;
}) {
  const titleClassName = "block font-semibold break-words text-ink underline-offset-4";
  const rowClassName = "group flex flex-wrap items-baseline gap-x-3 gap-y-1 py-4";
  const row = (
    <>
      <span className="w-16 shrink-0 text-small text-muted tabular-nums">{when}</span>
      <span className="min-w-0 flex-1">
        {titleHref ? (
          <a
            href={titleHref}
            target="_blank"
            rel="noreferrer"
            className={clsx(titleClassName, "hover:underline")}
          >
            {title}
          </a>
        ) : (
          <span className={clsx(titleClassName, href && "group-hover:underline")}>{title}</span>
        )}
        {below ? <span className="mt-0.5 block text-small text-muted">{below}</span> : null}
      </span>
      {children}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} prefetch={false} className={rowClassName}>
          {row}
        </Link>
      ) : (
        <div className={rowClassName}>{row}</div>
      )}
    </li>
  );
}
