"use client";

import clsx from "clsx";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { Checkbox, controlClassName } from "@/components/ui/fields";
import { MonthCalendar } from "@/components/ui/MonthCalendar";
import { RoundButton } from "@/components/ui/RoundButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { daysOffOf, spanSaid, weekdaysSaid } from "@/lib/manage/session-plan";
import type { Transition } from "@/lib/manage/transition";
import { PROGRAMS, programOfKind } from "@/lib/studio/programs";
import { formatDay, formatMonthDay } from "@/lib/time/days";

import { useSessionPlan } from "./use-session-plan";

const MODES = [
  { value: "series", label: "일괄 배치" },
  { value: "day", label: "날짜별 수정" },
] as const;

/** A program's mark in its colour. The two Momentums share one, so Senior's is deeper here. */
const markOf = (kind: string) => {
  const slug = programOfKind(kind);
  if (!slug) return "bg-gray-800/30";
  return slug === "senior-momentum" ? "bg-series-1" : PROGRAMS[slug].tone.accent;
};

/**
 * On which days each program meets in the next generation's first break and the term after
 * it, on one calendar. A save puts them in AIKU's calendar at once (transition.sessions_set), so
 * the Dashboard and the programs' schedules have them. Empty until something is saved, by the
 * owner's choice. Sessions are put in by the series (the programs, how many, and the day they
 * start) or a day at a time.
 */
export function SessionsPlanEditor({
  transition,
  onSaved,
  onClose,
}: {
  transition: Transition;
  onSaved: () => void;
  onClose: () => void;
}) {
  const plan = useSessionPlan(transition, onSaved);
  const { programs, chosen, mode, day, picked } = plan;
  const series = mode === "series";
  const daysOff = daysOffOf(transition);
  const on = (date: string) => programs.filter(({ kind }) => chosen[kind].includes(date));

  return (
    <EditorPeek
      title={`${transition.season} · ${transition.term.season} 정기 활동 일정`}
      about="저장 시 Dashboard와 각 프로그램의 일정표에 즉시 표시됩니다."
      width="max-w-[940px]"
      onSave={plan.save}
      onClose={onClose}
    >
      <div className="grid grid-cols-[19rem_minmax(0,1fr)] gap-x-10 gap-y-6 max-lg:grid-cols-1">
        <div className="grid content-start gap-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <SegmentedControl
              label="입력 방식"
              options={MODES}
              value={mode}
              onChange={plan.setMode}
            />
            <RoundButton
              className="justify-center"
              disabled={!programs.some(({ kind }) => chosen[kind].length)}
              onClick={plan.reset}
            >
              초기화
            </RoundButton>
            <p
              aria-live="polite"
              className={clsx(
                "text-small text-pretty",
                plan.refused
                  ? "text-danger"
                  : day && !series
                    ? "font-semibold text-ink"
                    : "text-muted",
              )}
            >
              {day && !series ? formatDay(day) : plan.hint}
            </p>
            {/* Stays in its place where there is nothing to delete by program. */}
            <RoundButton
              className={clsx("justify-center", !series && "invisible")}
              disabled={![...picked].some((kind) => chosen[kind].length)}
              onClick={plan.clear}
            >
              배치 삭제
            </RoundButton>
          </div>
          <ul className="divide-y divide-soft-line border-y border-soft-line">
            {programs.map((program) => {
              const { kind, label } = program;
              const dates = chosen[kind];
              return (
                <li key={kind} className="flex min-h-18 items-center gap-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 has-disabled:cursor-default">
                    <Checkbox
                      checked={series ? picked.has(kind) : day !== null && dates.includes(day)}
                      disabled={!series && !day}
                      onChange={(event) => plan.choose(kind, event.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 font-semibold text-ink">
                        <span
                          aria-hidden="true"
                          className={clsx("size-2 shrink-0 rounded-full", markOf(kind))}
                        />
                        {label}
                      </span>
                      <span className="mt-0.5 block text-label font-normal text-muted tabular-nums">
                        {dates.length ? spanSaid(dates) : weekdaysSaid(program)}
                      </span>
                    </span>
                  </label>
                  {series ? (
                    <input
                      inputMode="numeric"
                      maxLength={3}
                      aria-label={`${label} 횟수`}
                      value={plan.counts[kind]}
                      onChange={(event) =>
                        plan.setCount(kind, event.target.value.replace(/\D/g, ""))
                      }
                      className={clsx(controlClassName, "!w-14 !px-0 text-center tabular-nums")}
                    />
                  ) : (
                    <span className="text-right font-semibold text-ink tabular-nums">
                      {dates.length}
                    </span>
                  )}
                  <span className="-ml-1 text-small text-muted">회</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="min-w-0">
          <MonthCalendar
            month={plan.month}
            onMonth={plan.setMonth}
            min={plan.min}
            max={plan.max}
            selected={day}
            daysOff={daysOff}
            describe={(date) =>
              on(date)
                .map(({ label }) => label)
                .join(", ")
            }
            onPick={plan.pick}
          >
            {(date) => (
              <span className="flex h-2 gap-1">
                {on(date).map(({ kind }) => (
                  <span
                    key={kind}
                    className={clsx(
                      "size-2 rounded-full transition-opacity max-sm:size-1.5",
                      markOf(kind),
                      series && picked.size > 0 && !picked.has(kind) && "opacity-25",
                    )}
                  />
                ))}
              </span>
            )}
          </MonthCalendar>
          <p aria-live="polite" className="mt-3 min-h-5 text-label text-pretty text-muted">
            {plan.passed.length
              ? `제외된 날짜: ${plan.passed.map((date) => `${formatMonthDay(date)} ${daysOff.get(date)}`).join(", ")}`
              : ""}
          </p>
        </div>
      </div>
    </EditorPeek>
  );
}
