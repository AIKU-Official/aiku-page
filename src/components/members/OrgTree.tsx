import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

import { TitleIcon } from "@/components/people/RoleSigns";
import { positionCardClassName, positionToneClassName } from "@/components/people/tones";
import { Pill } from "@/components/ui/Pill";
import { DEPARTMENT_LEADS, type DepartmentLead, departmentOf } from "@/lib/members/positions";

/** A box of the tree, by whoever leads it. */
export type OrgBox = "회장" | "부회장" | DepartmentLead;

/**
 * The society's offices as a tree: 회장, 부회장 under them, and the five departments side
 * by side, on phones one under another. What stands in each box is the caller's: who holds
 * the position (OrgChart) or whom it passes to (HandoverBoard, whose boxes open).
 */
export function OrgTree({
  seats,
  people,
  members,
  labelOf,
  onOpen,
  className,
}: {
  /** How many hold it: each has a box of their own, and there is one where nobody does. */
  seats: (title: OrgBox) => number;
  /** Who is in a box: the first of those who hold the position, the second, and so on. */
  people: (title: OrgBox, seat: number) => ReactNode;
  /** The members of a department, under its lead; null for none. */
  members: (title: DepartmentLead) => ReactNode;
  /** What a press on a box does, for a screen reader. */
  labelOf?: (title: OrgBox, seat: number) => string;
  onOpen?: (title: OrgBox) => void;
  className?: string;
}) {
  const seatsOf = (title: OrgBox) => Array.from({ length: Math.max(seats(title), 1) }, (_, n) => n);
  return (
    <div className={clsx("grid", className)}>
      {(["회장", "부회장"] as const).map((title) => {
        const boxes = seatsOf(title);
        const forked = boxes.length > 1;
        return (
          <div
            key={title}
            // The line down to the next level, in the middle; on phones by the rail at the left.
            className="relative justify-self-center pb-6 after:absolute after:bottom-0 after:left-1/2 after:h-6 after:w-px after:bg-line-strong max-sm:justify-self-stretch max-sm:pb-3 max-sm:after:left-5 max-sm:after:h-3"
          >
            <ul className="flex justify-center max-sm:flex-col max-sm:gap-3">
              {boxes.map((seat) => (
                <li
                  key={seat}
                  // Several side by side: a line along their tops and one along their feet, and from each to its box.
                  className={clsx("relative grid", forked && "px-1.5 py-6 max-sm:p-0")}
                >
                  {forked ? (
                    <>
                      <Fork first={seat === 0} last={seat === boxes.length - 1} className="top-0" />
                      <Fork
                        first={seat === 0}
                        last={seat === boxes.length - 1}
                        className="bottom-0"
                      />
                    </>
                  ) : null}
                  {seat > 0 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -top-3 left-5 h-3 w-px bg-line-strong sm:hidden"
                    />
                  ) : null}
                  <Box
                    tone={positionCardClassName(title)}
                    className="min-w-44 max-sm:w-full"
                    label={labelOf?.(title, seat)}
                    onOpen={onOpen && (() => onOpen(title))}
                  >
                    <Pill tone={positionToneClassName(title)}>{title}</Pill>
                    {people(title, seat)}
                  </Box>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <ul
        style={{ "--columns": DEPARTMENT_LEADS.length } as CSSProperties}
        className="-mx-1.5 grid grid-cols-[repeat(var(--columns),minmax(0,1fr))] max-lg:-mx-1 max-sm:mx-0 max-sm:grid-cols-1"
      >
        {DEPARTMENT_LEADS.map((title) => (
          <li
            key={title}
            // `before` is the line along all of them (on phones down them), `after` the one to this box.
            className={clsx(
              "relative px-1.5 pt-6 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-line-strong first:before:left-1/2 last:before:right-1/2 max-lg:px-1",
              "after:absolute after:top-0 after:left-1/2 after:h-6 after:w-px after:bg-line-strong",
              "max-sm:pt-0 max-sm:pr-0 max-sm:pb-2 max-sm:pl-10 max-sm:before:inset-x-auto max-sm:before:inset-y-0 max-sm:before:left-5 max-sm:before:h-auto max-sm:before:w-px max-sm:first:before:left-5 max-sm:last:before:right-auto max-sm:last:before:bottom-[calc(50%+0.25rem)]",
              "max-sm:after:top-[calc(50%-0.25rem)] max-sm:after:left-5 max-sm:after:h-px max-sm:after:w-5",
            )}
          >
            <div className="grid h-full gap-2">
              {seatsOf(title).map((seat, _, { length }) => (
                <Box
                  key={seat}
                  className="h-full w-full"
                  label={labelOf?.(title, seat)}
                  onOpen={onOpen && (() => onOpen(title))}
                >
                  <span className="flex items-center gap-1.5 text-small font-medium whitespace-nowrap text-body">
                    <TitleIcon title={title} className="max-lg:hidden max-sm:block" />
                    {departmentOf(title)}
                  </span>
                  {people(title, seat)}
                  {seat === length - 1 ? members(title) : null}
                </Box>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Above or below one of several boxes side by side: its part of the line along them, and the line to it. */
const Fork = ({ first, last, className }: { first: boolean; last: boolean; className: string }) => (
  <span aria-hidden="true" className="contents max-sm:hidden">
    <span
      className={clsx(
        "absolute h-px bg-line-strong",
        first ? "left-1/2" : "left-0",
        last ? "right-1/2" : "right-0",
        className,
      )}
    />
    <span className={clsx("absolute left-1/2 h-6 w-px bg-line-strong", className)} />
  </span>
);

const Box = ({
  tone,
  className,
  label,
  onOpen,
  children,
}: {
  /** The border and wash of an officer's card, as on Members. */
  tone?: string | null;
  className?: string;
  /** What a press on it does, for a screen reader. */
  label?: string;
  onOpen?: () => void;
  children: ReactNode;
}) => {
  const Tag = onOpen ? "button" : "div";
  return (
    <Tag
      {...(onOpen ? { type: "button", onClick: onOpen, "aria-label": label } : {})}
      className={clsx(
        onOpen && "cursor-pointer transition-colors hover:border-line-strong",
        "grid content-start justify-items-center gap-2 rounded-card border bg-surface px-3 py-3.5 max-sm:flex max-sm:min-h-12 max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:px-4 max-sm:py-2",
        tone ?? "border-line",
        className,
      )}
    >
      {children}
    </Tag>
  );
};
