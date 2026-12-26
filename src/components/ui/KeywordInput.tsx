"use client";

import clsx from "clsx";
import { useId, useRef, type KeyboardEvent, type RefObject } from "react";

import { PillBox, pillInputClassName } from "@/components/ui/PillBox";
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
 * it too (`draftKeywords`).
 */
export function KeywordInput({
  label,
  value,
  onChange,
  limits,
  placeholder,
  disabled = false,
  invalid = false,
  options,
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
  /** Keywords already in use, offered by the browser while typing. */
  options?: string[];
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
    <PillBox
      inputId={id}
      label={label}
      pills={value.keywords.map((keyword) => ({ key: keyword, text: keyword }))}
      onRemove={(index) => onChange(removeKeyword(value, index))}
      disabled={disabled}
      invalid={invalid}
      input={input}
    >
      <input
        ref={input}
        id={id}
        aria-invalid={invalid || undefined}
        value={value.typing}
        disabled={disabled}
        // Full: the input stays for Backspace, but takes no more.
        readOnly={full}
        enterKeyHint="enter"
        list={options ? `${id}-options` : undefined}
        placeholder={full ? `${limits.max}개까지` : value.keywords.length ? undefined : placeholder}
        onChange={(event) => onChange(typeKeywords(value, event.target.value, limits))}
        onKeyDown={onKeyDown}
        onBlur={() => value.typing && onChange(commitKeyword(value, limits))}
        // Without the arrow Chrome draws beside a list of suggestions.
        className={clsx(pillInputClassName, "[&::-webkit-calendar-picker-indicator]:!hidden")}
      />
      {options ? (
        <datalist id={`${id}-options`}>
          {options
            .filter((option) => !value.keywords.includes(option))
            .map((option) => (
              <option key={option} value={option} />
            ))}
        </datalist>
      ) : null}
    </PillBox>
  );
}
