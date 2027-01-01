"use client";

import clsx from "clsx";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { Checkbox, controlClassName } from "@/components/ui/fields";
import { MonthCalendar } from "@/components/ui/MonthCalendar";
import { RoundButton } from "@/components/ui/RoundButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { daysOffOf, weekdaysSaid } from "@/lib/manage/session-plan";
import type { Transition } from "@/lib/manage/transition";
import { PROGRAMS, programOfKind } from "@/lib/studio/programs";
import { formatDay } from "@/lib/time/days";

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
 * it, on one calendar, kept as a plan until the run (transition.sessions_set). Empty until
 * something is kept, by the owner's choice. Sessions are put in by the series (the programs, how many, and the
 * day they start) or a day at a time.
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
  const on = (date: string) =>
    programs.filter(
      ({ kind, registered_dates }) =>
        chosen[kind].includes(date) || registered_dates.includes(date),
    );

  return (
    <EditorPeek
      title={`${transition.season} · ${transition.term.season} 정기 활동 일정`}
      width="max-w-[1000px]"
      onSave={plan.save}
      onClose={onClose}
    >
      <div className="grid grid-cols-[19rem_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-10 gap-y-4 max-lg:grid-cols-1 max-lg:grid-rows-none max-lg:gap-y-5">
        <div className="grid content-start gap-4">
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <SegmentedControl
                label="입력 방식"
                options={MODES}
                value={mode}
                onChange={plan.setMode}
              />
            </div>
            <RoundButton
              disabled={!programs.some(({ kind }) => chosen[kind].length)}
              onClick={plan.reset}
            >
              초기화
            </RoundButton>
          </div>
          <p className="text-small text-pretty text-muted">
            {series
              ? "프로그램과 횟수를 선택한 후 달력에서 시작일을 선택해 주세요. 공휴일과 시험 기간을 제외한 정기 요일에 배치되며, 해당 프로그램의 기존 배치는 대체됩니다."
              : "달력에서 날짜를 선택한 후 해당 날짜에 진행할 프로그램을 선택해 주세요."}
          </p>
          <div>
            {series ? null : (
              <p className="pb-2 font-semibold text-ink" aria-live="polite">
                {day ? formatDay(day) : "선택한 날짜 없음"}
              </p>
            )}
            <ul className="divide-y divide-soft-line border-y border-soft-line">
              {programs.map((program) => {
                const { kind, label, registered, registered_dates } = program;
                const fixed = !series && day !== null && registered_dates.includes(day);
                return (
                  <li key={kind} className="flex min-h-16 items-center gap-3 py-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 has-disabled:cursor-default">
                      <Checkbox
                        checked={
                          series
                            ? picked.has(kind)
                            : fixed || (day !== null && chosen[kind].includes(day))
                        }
                        disabled={fixed || (!series && !day)}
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
                        <span className="block text-label font-normal text-muted">
                          {[
                            weekdaysSaid(program),
                            series ? `${chosen[kind].length}회 배치됨` : "",
                            fixed
                              ? "일정에 등록됨"
                              : registered
                                ? `등록된 일정 ${registered}회`
                                : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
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
                        className={clsx(controlClassName, "!w-16 text-center tabular-nums")}
                      />
                    ) : (
                      <span className="font-semibold text-ink tabular-nums">
                        {chosen[kind].length}
                      </span>
                    )}
                    <span className="-ml-2 text-small text-muted">회</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="col-start-2 row-span-2 row-start-1 min-w-0 max-lg:col-start-1 max-lg:row-span-1 max-lg:row-start-2">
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
        </div>
        {/* Under the programs; after the calendar where that is below them. */}
        <div className="col-start-1 row-start-2 grid content-start gap-4 max-lg:row-start-3">
          <div aria-live="polite" className="grid gap-1 text-small text-pretty text-body">
            {plan.said.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {series && [...picked].some((kind) => chosen[kind].length) ? (
            <button
              type="button"
              onClick={plan.clear}
              className="cursor-pointer justify-self-start text-small font-medium text-body underline-offset-4 hover:underline"
            >
              선택한 프로그램의 배치 삭제
            </button>
          ) : null}
        </div>
      </div>
    </EditorPeek>
  );
}
