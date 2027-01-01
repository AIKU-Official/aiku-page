"use client";

import clsx from "clsx";
import { useRef, useState } from "react";

import { controlClassName } from "@/components/ui/fields";
import { ChevronDownIcon } from "@/components/ui/icons";
import { useDismiss } from "@/components/ui/use-dismiss";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES } from "@/lib/activity/calendar";
import {
  type Deductions,
  EXCUSES,
  type Mark,
  type SheetMember,
  STATUSES,
} from "@/lib/attendance/sheet";
import { formatPoints } from "@/lib/points/rules";
import { isComposing } from "@/lib/ui/composing";

/** The menu's size, for which way it opens. */
const MENU = { width: 224, height: 300 };

/**
 * One person in the grid. A press anywhere on the name checks or unchecks them,
 * which is all a roll call needs; the status at the right opens the rest (late,
 * excused, a reason). Locked, it only shows. Before the day (`ahead`) everyone is
 * expected, in grey, until they are excused.
 */
export function MemberTile({
  member,
  mark,
  locked,
  ahead,
  deductions,
  onToggle,
  onMark,
}: {
  member: SheetMember;
  mark: Mark;
  locked: boolean;
  ahead: boolean;
  deductions: Deductions;
  onToggle: () => void;
  onMark: (mark: Mark) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ left: false, up: false });
  useDismiss(open, setOpen, root);

  const present = mark.status === "present";
  const expected = ahead && !mark.status;
  /** Checked: here, or expected to be. */
  const checked = present || expected;
  const label = mark.status ? ATTENDANCE_LABELS[mark.status] : ahead ? "참석 예정" : "미기록";

  const toggleMenu = () => {
    const box = root.current?.getBoundingClientRect();
    if (box) {
      setPlace({
        left: box.right - MENU.width < 8,
        up: box.bottom + MENU.height > window.innerHeight - 80 && box.top > MENU.height,
      });
    }
    setOpen((value) => !value);
  };

  return (
    <div
      ref={root}
      className={clsx(
        "relative flex min-h-16 rounded-card border transition-colors",
        checked ? "border-line bg-surface" : "border-soft-line bg-surface-soft",
        !locked && "hover:border-line-strong",
        open && "z-20",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={`${member.name} ${label}`}
        disabled={locked}
        onClick={onToggle}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-card py-2.5 pl-3.5 text-left enabled:cursor-pointer max-sm:gap-2 max-sm:pl-3"
      >
        <span
          aria-hidden="true"
          className={clsx(
            "inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
            present
              ? "border-attend-present bg-attend-present text-white"
              : clsx("border-line-strong bg-surface", expected && "text-muted"),
          )}
        >
          <svg
            viewBox="0 0 16 16"
            className={clsx("size-3", !checked && "opacity-0")}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m3.5 8.5 3 3 6-7" />
          </svg>
        </span>
        <span className="min-w-0">
          <span
            className={clsx(
              "block truncate text-[1.0625rem] font-semibold",
              checked ? "text-ink" : "text-muted",
            )}
          >
            {member.name}
          </span>
          {!checked && mark.reason ? (
            <span title={mark.reason} className="block truncate text-label text-muted">
              {mark.reason}
            </span>
          ) : null}
        </span>
      </button>

      <button
        type="button"
        aria-label={`${member.name} 출결 상태 변경, 현재 ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={locked}
        onClick={toggleMenu}
        className={clsx(
          "flex shrink-0 items-center gap-1.5 rounded-card pr-2.5 pl-2 text-label font-semibold whitespace-nowrap enabled:cursor-pointer enabled:hover:text-ink",
          checked ? "text-muted" : "text-ink",
          locked && "pr-3.5",
        )}
      >
        {checked ? null : (
          <span
            aria-hidden="true"
            className={clsx(
              "size-2 rounded-[2px]",
              mark.status ? ATTENDANCE_TONES[mark.status] : "border border-line-strong",
            )}
          />
        )}
        {/* While checking, who came needs no word: the check says it. */}
        {checked ? null : label}
        {locked ? null : <ChevronDownIcon className="size-4 text-muted" />}
      </button>

      {open ? (
        <div
          className={clsx(
            "absolute grid w-56 gap-0.5 rounded-card border border-line bg-surface p-1.5 shadow-(--shadow-menu)",
            place.left ? "left-0" : "right-0",
            place.up ? "bottom-[calc(100%+0.375rem)]" : "top-[calc(100%+0.375rem)]",
          )}
        >
          <div role="radiogroup" aria-label={`${member.name} 출결`} className="grid gap-0.5">
            {(ahead ? [null, ...EXCUSES] : STATUSES).map((status) => {
              const chosen = mark.status === status;
              const points = status && deductions[status];
              return (
                <button
                  key={status ?? "expected"}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  onClick={() => {
                    const here = !status || status === "present";
                    onMark({ status, reason: here ? "" : mark.reason });
                    if (here) setOpen(false);
                  }}
                  className={clsx(
                    "flex h-10 cursor-pointer items-center gap-2.5 rounded-control px-3 text-left text-small font-medium transition-colors hover:bg-surface-soft hover:text-ink",
                    chosen ? "bg-surface-soft font-semibold text-ink" : "text-body",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "size-2.5 rounded-[3px]",
                      status ? ATTENDANCE_TONES[status] : "border border-line-strong",
                    )}
                  />
                  <span className="flex-1">{status ? ATTENDANCE_LABELS[status] : "참석 예정"}</span>
                  {points ? (
                    <span className="font-medium text-muted tabular-nums">
                      {formatPoints(points)}점
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {mark.status && !present ? (
            <input
              aria-label={`${member.name} 사유`}
              placeholder="사유"
              maxLength={200}
              value={mark.reason}
              onChange={(event) => onMark({ ...mark, reason: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !isComposing(event)) setOpen(false);
              }}
              className={clsx(controlClassName, "mt-1 text-small")}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
