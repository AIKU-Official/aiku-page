"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useOperations } from "@/components/edit/use-operations";
import { TextField } from "@/components/ui/fields";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { offeredDates, openingDates, sessionSteps, type Transition } from "@/lib/manage/transition";
import { formatDay } from "@/lib/time/days";

/**
 * On which days each program meets in the next generation's first season, kept as a plan until
 * the run (transition.sessions_set). Opens with the draft its weekdays give; a press takes a day
 * out or back in, and any other day can be added.
 */
export function SessionsPlanEditor({
  transition: { season, season_ends_on, days, sessions },
  onSaved,
  onClose,
}: {
  transition: Transition;
  onSaved: () => void;
  onClose: () => void;
}) {
  // A program already carried out is changed in its own schedule.
  const programs = sessions.filter((program) => !program.carried_out);
  const [chosen, setChosen] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      programs.map((program) => [
        program.kind,
        // What the calendar has already is not planned a second time unasked.
        program.registered && !program.dates.length ? [] : openingDates(program),
      ]),
    ),
  );
  const { save } = useOperations(onSaved);
  const change = (kind: string, date: string, on: boolean) =>
    setChosen((now) => ({
      ...now,
      [kind]: on ? [...new Set([...now[kind], date])] : now[kind].filter((one) => one !== date),
    }));

  return (
    <EditorPeek
      title={`${season} 정기 활동 일정`}
      about={programs.map(({ kind, label }) => `${label} ${chosen[kind].length}회`).join(" · ")}
      width="max-w-[760px]"
      onSave={() => save(sessionSteps(programs, chosen))}
      onClose={onClose}
    >
      <p className="text-small text-pretty text-muted">
        각 프로그램의 정기 요일에 맞춘 초안입니다. 날짜를 선택하면 제외하거나 다시 포함할 수
        있습니다. 일정에 등록되지 않은 공휴일은 직접 제외해 주세요. 회차는 날짜순으로 부여되며
        발표자는 전환 후 각 일정표에서 지정합니다.
      </p>
      {programs.map((program) => (
        <section key={program.kind} className="grid gap-3 border-t border-soft-line pt-5">
          <h3 className="flex items-baseline gap-2 font-semibold text-ink">
            {program.label}
            <span className="text-small text-muted tabular-nums">
              {chosen[program.kind].length}회
              {program.registered ? ` · 등록된 일정 ${program.registered}회` : ""}
            </span>
          </h3>
          <div role="group" aria-label={`${program.label} 날짜`} className="flex flex-wrap gap-2">
            {offeredDates(program, chosen[program.kind]).map((date) => {
              const on = chosen[program.kind].includes(date);
              return (
                <button
                  key={date}
                  type="button"
                  aria-pressed={on}
                  onClick={() => change(program.kind, date, !on)}
                  className={`${filterChipClassName(on, "sm")} tabular-nums ${on ? "" : "line-through opacity-60"}`}
                >
                  {formatDay(date)}
                </button>
              );
            })}
          </div>
          <AddDay
            label={`${program.label} 날짜 추가`}
            from={days.season_start_day}
            to={season_ends_on}
            onAdd={(date) => change(program.kind, date, true)}
          />
        </section>
      ))}
    </EditorPeek>
  );
}

/** A day is added when its field is left, since a date typed by keyboard changes as it is typed. */
function AddDay({
  label,
  from,
  to,
  onAdd,
}: {
  label: string;
  from: string | null;
  to: string;
  onAdd: (date: string) => void;
}) {
  const [date, setDate] = useState("");
  return (
    <TextField
      label={label}
      type="date"
      className="max-w-48"
      min={from ?? undefined}
      max={to}
      value={date}
      onChange={(event) => setDate(event.target.value)}
      onBlur={() => {
        if (!date) return;
        onAdd(date);
        setDate("");
      }}
    />
  );
}
