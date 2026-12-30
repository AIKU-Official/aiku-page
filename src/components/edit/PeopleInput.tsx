"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { PillBox, pillInputClassName } from "@/components/ui/PillBox";
import { matchMembers, type Person, type RosterMember } from "@/lib/members/people";
import { rosterGradeLabel } from "@/lib/members/roster-edits";
import { runOp } from "@/lib/ops/client";

// The whole roster, OB included, asked again after a minute, since others change it too;
// `known` is the last one there.
const ROSTER_MS = 60_000;
let roster: Promise<RosterMember[]> | null = null;
let askedAt = 0;
let known: RosterMember[] = [];

const loadRoster = () => {
  if (Date.now() - askedAt > ROSTER_MS) roster = null;
  if (!roster) askedAt = Date.now();
  roster ??= runOp<{ members: RosterMember[] }>("members.roster", { include_ob: true }).then(
    (result) => {
      if (!result.ok) throw new Error(result.message);
      return (known = result.data.members);
    },
  );
  roster.catch(() => (roster = null));
  return roster;
};

/** The roster changed (someone added or renamed): ask again next time. */
export const forgetRoster = () => {
  roster = null;
  known = [];
};

/**
 * People as pills: typing a name offers the roster members who have it, with their
 * generation and grade so that namesakes are told apart; the arrows and Enter, or a
 * press, choose one. With `guests` someone who is not on the roster can be kept as
 * a plain name.
 */
export function PeopleInput({
  label,
  hideLabel,
  value,
  onChange,
  guests = false,
  max,
  placeholder = "이름 검색",
}: {
  label: string;
  hideLabel?: boolean;
  value: Person[];
  onChange: (people: Person[]) => void;
  guests?: boolean;
  max?: number;
  placeholder?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [members, setMembers] = useState<RosterMember[]>(known);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) return;
    let cancelled = false;
    loadRoster().then(
      (rows) => !cancelled && setMembers(rows),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [focused]);

  const full = max !== undefined && value.length >= max;
  const name = typed.trim();
  const found = matchMembers(members, typed, value);
  const options: { key: string; person: Person; note: string }[] = [
    ...found.map((row) => ({
      key: row.id,
      person: { ref: row.id, name: row.name, guest: false },
      note: `${row.generation} · ${rosterGradeLabel(row.grade)}`,
    })),
    ...(guests && name && members.length && !value.some((person) => person.ref === name)
      ? [{ key: "guest", person: { ref: name, name, guest: true }, note: "명단 외 인원" }]
      : []),
  ];
  const open = focused && !full && name !== "";
  const index = Math.min(at, options.length - 1);

  const choose = (person: Person) => {
    onChange([...value, person]);
    setTyped("");
    setAt(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter while a Korean syllable is still being composed only finishes it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      // Never saves the form half-typed.
      event.preventDefault();
      if (open && options[index]) choose(options[index].person);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      setAt((index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (event.key === "Escape" && typed) {
      // Escape first drops what is typed, and only then closes the panel.
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      setTyped("");
    } else if (event.key === "Backspace" && !typed && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className="relative min-w-0">
      <PillBox
        inputId={id}
        label={label}
        hideLabel={hideLabel}
        pills={value.map((person, i) => ({
          key: `${i} ${person.ref}`,
          text: person.name,
          title: person.guest ? `${person.name} (명단 외 인원)` : person.name,
          tone: person.guest ? "border border-line text-muted" : undefined,
        }))}
        onRemove={(gone) => onChange(value.filter((_, i) => i !== gone))}
        input={input}
      >
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && options.length ? `${id}-${index}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          value={typed}
          readOnly={full}
          placeholder={value.length ? undefined : placeholder}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setTyped("");
          }}
          className={clsx(pillInputClassName, "!min-w-20")}
        />
      </PillBox>
      {open ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-10 mt-1.5 grid max-h-64 min-w-48 overflow-y-auto rounded-control border border-line bg-surface p-1 shadow-raised"
        >
          {options.length ? (
            options.map((option, i) => (
              <li
                key={option.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === index}
                // Before the input loses focus, which closes the list.
                onPointerDown={(event) => {
                  event.preventDefault();
                  choose(option.person);
                }}
                onPointerMove={() => setAt(i)}
                className={clsx(
                  "flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-2 text-small",
                  i === index && "bg-surface-soft",
                )}
              >
                <span className="font-semibold text-ink">{option.person.name}</span>
                <span className="text-label whitespace-nowrap text-muted">{option.note}</span>
              </li>
            ))
          ) : (
            <li className="px-2.5 py-2 text-small text-muted">
              {members.length ? "명단에 없는 이름입니다." : "명단을 불러오는 중입니다…"}
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
