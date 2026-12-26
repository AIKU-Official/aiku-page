"use client";

import clsx from "clsx";
import type { ReactNode, RefObject } from "react";

import { controlBoxClassName, fieldLabelClassName } from "@/components/admin/ui";
import { Pill } from "@/components/ui/Pill";

/** The look of the input among the pills; the box has the height a phone's other inputs are given. */
export const pillInputClassName =
  "h-6 !min-h-0 min-w-32 flex-1 !py-0 bg-transparent text-ink outline-none placeholder:text-muted/70 disabled:cursor-not-allowed";

/**
 * A field whose value is pills with an input after them (keywords, people): same
 * height as the other inputs while it fits one line. Not inside a <label>: the
 * label would click the first pill's ×.
 */
export function PillBox({
  inputId,
  label,
  hideLabel = false,
  pills,
  onRemove,
  disabled = false,
  invalid = false,
  input,
  children,
}: {
  inputId: string;
  label: string;
  /** The label is for screen readers only, where a heading already says it. */
  hideLabel?: boolean;
  pills: { key: string; text: string; title?: string; tone?: string }[];
  onRemove: (index: number) => void;
  disabled?: boolean;
  invalid?: boolean;
  input: RefObject<HTMLInputElement | null>;
  /** The input, after the pills. */
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <label htmlFor={inputId} className={hideLabel ? "sr-only" : fieldLabelClassName}>
        {label}
      </label>
      {/* A click anywhere in the box (not on a pill's ×) puts the cursor in the input. */}
      <div
        className={clsx(
          controlBoxClassName,
          // Pills are 1.5rem tall where text is 1.45 lines: less padding keeps the inputs' height.
          "flex flex-wrap items-center gap-1.5 py-[0.6rem]",
          disabled ? "cursor-not-allowed bg-surface-soft" : "cursor-text",
        )}
        data-invalid={invalid || undefined}
        onClick={() => input.current?.focus()}
      >
        {pills.map(({ key, text, title, tone }, index) => (
          <Pill
            key={key}
            title={title ?? text}
            tone={tone}
            onRemove={disabled ? undefined : () => onRemove(index)}
            removeLabel={`${text} 지우기`}
          >
            {text}
          </Pill>
        ))}
        {children}
      </div>
    </div>
  );
}
