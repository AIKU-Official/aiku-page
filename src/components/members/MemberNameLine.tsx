import clsx from "clsx";
import type { ReactNode } from "react";

import type { HeldPosition } from "@/lib/members/positions";

import { MemberSigns } from "./RoleSigns";

/**
 * A member's name with its signs beside it (MemberSigns), then what they study, on one
 * line: on the cards of Members and the name card beside the cursor, whose signs stand
 * after its pills, as on a profile (`signs` false).
 */
export function MemberNameLine({
  member,
  stack = false,
  signs = true,
  children,
}: {
  member: { name: string; department: string; headOf: HeldPosition[]; isRoot: boolean };
  /** On phones what they study goes under the name. */
  stack?: boolean;
  /** Whether the signs stand beside the name. */
  signs?: boolean;
  /** The name, where it is a button. */
  children?: ReactNode;
}) {
  return (
    <span
      className={clsx("flex min-w-0 items-baseline", stack && "max-sm:flex-col max-sm:items-start")}
    >
      <span className="flex shrink-0 items-center gap-1 font-semibold text-ink">
        {children ?? <span className="shrink-0">{member.name}</span>}
        {signs ? <MemberSigns member={member} /> : null}
      </span>
      {member.department ? (
        <span
          className={clsx(
            "truncate text-small font-normal tracking-normal text-muted",
            stack && "max-sm:max-w-full max-sm:text-[0.8125rem]",
          )}
        >
          <span
            aria-hidden="true"
            className={clsx("mx-1.5 text-line-strong", stack && "max-sm:hidden")}
          >
            ·
          </span>
          {member.department}
        </span>
      ) : null}
    </span>
  );
}
