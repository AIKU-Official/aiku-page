"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { SelectField } from "@/components/admin/ui";
import { RoundButton } from "@/components/ui/RoundButton";
import { formatDay } from "@/lib/activity/calendar";
import { latestIn, programsIn, type SheetSession } from "@/lib/attendance/sheet";

const stateOf = (session: SheetSession, today: string) => {
  if (session.taken) return "저장됨";
  if (session.ahead) return "예정";
  return session.date === today ? "오늘" : "미기록";
};

/**
 * Which session's roll: the season, the program, then the session, newest first.
 * Another season keeps the program where it has one; 다가오는 일정 goes to the next
 * sheet to fill.
 */
export function SheetPicker({
  sessions,
  chosen,
  today,
  upcoming,
}: {
  sessions: SheetSession[];
  chosen: SheetSession;
  today: string;
  /** The next sheet to fill, when it is not the one open. */
  upcoming?: SheetSession;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const seasons = [...new Set(sessions.map((session) => session.season))];
  const listed = sessions.filter(
    (session) => session.season === chosen.season && session.program === chosen.program,
  );

  const open = (id: string | undefined) => {
    if (id) start(() => router.replace(`/manage/attendance?session=${id}`, { scroll: false }));
  };

  return (
    <div
      aria-busy={pending}
      className="grid w-[37rem] max-w-full shrink-0 grid-cols-[7.5rem_12rem_minmax(0,1fr)] gap-3 max-sm:grid-cols-[7rem_minmax(0,1fr)] max-sm:gap-y-4"
    >
      <SelectField
        label="시즌"
        value={chosen.season}
        disabled={pending}
        onChange={(event) => open(latestIn(sessions, event.target.value, chosen.program)?.id)}
      >
        {seasons.map((season) => (
          <option key={season}>{season}</option>
        ))}
      </SelectField>
      <SelectField
        label="프로그램"
        value={chosen.program}
        disabled={pending}
        onChange={(event) => open(latestIn(sessions, chosen.season, event.target.value)?.id)}
      >
        {programsIn(sessions, chosen.season).map(({ group, programs }) => {
          const options = programs.map((program) => <option key={program}>{program}</option>);
          return programs.length === 1 && programs[0] === group ? (
            options
          ) : (
            <optgroup key={group} label={group}>
              {options}
            </optgroup>
          );
        })}
      </SelectField>
      <div className="relative max-sm:col-span-2">
        {upcoming ? (
          <RoundButton
            className="absolute -top-1 right-0"
            disabled={pending}
            onClick={() => open(upcoming.id)}
          >
            다가오는 일정
          </RoundButton>
        ) : null}
        <SelectField
          label="일정"
          value={chosen.id}
          disabled={pending}
          onChange={(event) => open(event.target.value)}
        >
          {listed.map((session) => (
            <option key={session.id} value={session.id}>
              {`${session.name} · ${formatDay(session.date)} · ${stateOf(session, today)}`}
            </option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}
