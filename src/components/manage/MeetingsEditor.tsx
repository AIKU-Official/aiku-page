"use client";

import clsx from "clsx";
import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useOperations } from "@/components/edit/use-operations";
import { TextField } from "@/components/ui/fields";
import {
  type Meeting,
  type Meetings,
  meetingSteps,
  type Period,
  PERIODS,
  WEEKDAYS,
} from "@/lib/studio/meetings";
import { PROGRAM_SLUGS, PROGRAMS } from "@/lib/studio/programs";

const NONE: Meeting = { days: [], from: "", to: "" };

/** The weekdays and hours of every program, in the breaks and in the terms (schedule.meetings_set). */
export function MeetingsEditor({
  meetings,
  onSaved,
  onClose,
}: {
  meetings: Meetings;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(meetings);
  const { save } = useOperations(onSaved);
  const change = (kind: string, period: Period, part: Partial<Meeting>) =>
    setNow((all) => ({
      ...all,
      [kind]: { ...all[kind], [period]: { ...(all[kind]?.[period] ?? NONE), ...part } },
    }));

  return (
    <EditorPeek
      title="정기 활동 시간"
      width="max-w-[720px]"
      onSave={() => save(meetingSteps(meetings, now))}
      onClose={onClose}
    >
      <p className="text-small text-pretty text-muted">
        사이트의 활동 안내와 기수 전환의 일정 초안에 적용됩니다. 이미 등록된 회차의 날짜는 변경되지
        않습니다. 요일을 모두 해제하면 해당 기간에 진행하지 않는 것으로 저장됩니다.
      </p>
      {PROGRAM_SLUGS.map((slug) => {
        const { kind, label } = PROGRAMS[slug];
        return (
          <section key={slug} className="grid gap-3 border-t border-soft-line pt-5">
            <h3 className="font-semibold text-ink">{label}</h3>
            {PERIODS.map(({ period, label: when }) => {
              const { days, from, to } = now[kind]?.[period] ?? NONE;
              const name = `${label} ${when}`;
              return (
                <div
                  key={period}
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 max-sm:pb-2"
                >
                  <span className="w-8 text-small font-semibold text-body">{when}</span>
                  <div role="group" aria-label={`${name} 요일`} className="flex">
                    {WEEKDAYS.map((weekday, at) => {
                      const on = days.includes(at + 1);
                      return (
                        <button
                          key={weekday.code}
                          type="button"
                          aria-label={`${weekday.label}요일`}
                          aria-pressed={on}
                          onClick={() =>
                            change(kind, period, {
                              days: on
                                ? days.filter((day) => day !== at + 1)
                                : [...days, at + 1].sort(),
                            })
                          }
                          className={clsx(
                            "size-9 cursor-pointer rounded-md text-small transition-colors",
                            on
                              ? "bg-ink font-semibold text-surface"
                              : "text-muted hover:bg-ink/6 hover:text-ink",
                          )}
                        >
                          {weekday.label}
                        </button>
                      );
                    })}
                  </div>
                  {days.length ? (
                    <div className="flex items-center gap-2 max-sm:w-full max-sm:pl-12">
                      <TextField
                        label={`${name} 시작 시각`}
                        hideLabel
                        type="time"
                        className="!w-32"
                        value={from}
                        onChange={(event) => change(kind, period, { from: event.target.value })}
                      />
                      <span aria-hidden="true" className="text-muted">
                        –
                      </span>
                      <TextField
                        label={`${name} 종료 시각`}
                        hideLabel
                        type="time"
                        className="!w-32"
                        value={to}
                        onChange={(event) => change(kind, period, { to: event.target.value })}
                      />
                    </div>
                  ) : (
                    <span className="text-small text-muted">진행하지 않음</span>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </EditorPeek>
  );
}
