"use client";

import clsx from "clsx";
import { useId, useRef, type KeyboardEvent, type RefObject } from "react";

import { controlBoxClassName, fieldLabelClassName } from "@/components/admin/ui";
import { Pill } from "@/components/ui/Pill";
import {
  commitKeyword,
  removeKeyword,
  typeKeywords,
  type KeywordDraft,
  type KeywordLimits,
} from "@/lib/ui/keywords";

/**
 * A field of keywords as pills: a comma or Enter turns what was typed into a
 * pill, each pill's × removes it, and Backspace in the empty input removes the
 * last. What is still typed becomes a pill on leaving the field; a save takes
 * it too (`draftKeywords`). Same height as the other inputs while it fits one
 * line. Not inside a <label>: the label would click the first pill's ×.
 */
export function KeywordInput({
  label,
  value,
  onChange,
  limits,
  placeholder,
  disabled = false,
  invalid = false,
  inputRef,
}: {
  label: string;
  value: KeywordDraft;
  onChange: (value: KeywordDraft) => void;
  limits: KeywordLimits;
  placeholder?: string;
  disabled?: boolean;
  /** A required field left empty: the box turns red. */
  invalid?: boolean;
  /** The input itself, for a form that moves the cursor to it. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  const full = value.keywords.length >= limits.max;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter while a Korean syllable is still being composed only finishes it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onChange(commitKeyword(value, limits));
    } else if (event.key === "Backspace" && !value.typing && value.keywords.length) {
      onChange(removeKeyword(value, value.keywords.length - 1));
    }
  };

  return (
    <div className="grid gap-2">
      <label htmlFor={id} className={fieldLabelClassName}>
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
        {value.keywords.map((keyword, index) => (
          <Pill
            key={keyword}
            title={keyword}
            onRemove={disabled ? undefined : () => onChange(removeKeyword(value, index))}
            removeLabel={`${keyword} 지우기`}
          >
            {keyword}
          </Pill>
        ))}
        <input
          ref={input}
          id={id}
          aria-invalid={invalid || undefined}
          value={value.typing}
          disabled={disabled}
          // Full: the input stays for Backspace, but takes no more.
          readOnly={full}
          enterKeyHint="enter"
          placeholder={
            full ? `${limits.max}개까지` : value.keywords.length ? undefined : placeholder
          }
          onChange={(event) => onChange(typeKeywords(value, event.target.value, limits))}
          onKeyDown={onKeyDown}
          onBlur={() => value.typing && onChange(commitKeyword(value, limits))}
          className="h-6 min-w-32 flex-1 bg-transparent text-ink outline-none placeholder:text-muted/70 disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );
}
