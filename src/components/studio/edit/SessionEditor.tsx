"use client";

import { useEffect, useState } from "react";

import { Checkbox, SelectField, TextField } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { formatDay } from "@/lib/activity/calendar";
import type { Person } from "@/lib/members/people";
import { runOp } from "@/lib/ops/client";
import { programOfKind, PROGRAMS } from "@/lib/studio/programs";
import { changedRows, draftRows, NO_TRACK, type DraftRow } from "@/lib/studio/schedule-draft";
import { objectParticle } from "@/lib/ui/korean";
import {
  getSchedule,
  loadKinds,
  nextNumber,
  sessionsRemoval,
  type EditableSession,
  type KindRow,
  type Schedule,
} from "@/lib/studio/session-edits";

const DAY_MS = 86_400_000;

/** What a new entry starts from: on a program's page its kind, the season shown and the next number and day. */
export type NewSession = {
  kind?: string;
  label?: string;
  season?: string;
  number?: number;
  date?: string;
};

/**
 * The one form for one entry of the calendar, new or not, whatever its kind: a
 * program session has a number, and its presenters where the program has a
 * schedule (by track where the run has tracks); every other entry has a name
 * and may last several days. Several weekly sessions are added at once only
 * when asked for. Saves through sessions.add, sessions.update and
 * sessions.remove, and through schedule.set where presenters change.
 */
export function SessionEditor({
  session,
  start = {},
  onSaved,
  onClose,
}: {
  /** The entry to change; null for a new one. */
  session: EditableSession | null;
  start?: NewSession;
  /** Reads the page again. Told the season new sessions went to, or that the entry is gone. */
  onSaved: (change: { season?: string; removed?: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const [kinds, setKinds] = useState<KindRow[]>([]);
  const [kind, setKind] = useState(session?.kind ?? start.kind ?? "");
  const [title, setTitle] = useState(session && session.number === null ? session.title : "");
  const [number, setNumber] = useState(String(session?.number ?? start.number ?? ""));
  const [date, setDate] = useState(session?.date ?? start.date ?? "");
  const [until, setUntil] = useState(session?.until ?? "");
  // How many weekly sessions to add at once; null for the one session.
  const [weeks, setWeeks] = useState<string | null>(null);
  // The season's schedule, which knows everyone presenting, guests too, and the run's tracks.
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [people, setPeople] = useState<DraftRow["people"]>({});
  const [note, setNote] = useState(session?.note ?? "");
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadKinds().then(
      (rows) => !cancelled && setKinds(rows),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const program = programOfKind(session?.kind ?? start.kind ?? "");
  const scheduled = program !== null && !PROGRAMS[program].lecture;
  const season = session?.season ?? start.season;
  const programKind = program && PROGRAMS[program].kind;
  const stored = session?.number;
  useEffect(() => {
    if (!scheduled || !programKind || !season) return;
    let cancelled = false;
    void getSchedule(programKind, season).then((result) => {
      if (cancelled || !result.ok) return;
      setSchedule(result.data);
      const row = draftRows(result.data).find((one) => one.number === stored);
      if (row) setPeople(row.people);
    });
    return () => {
      cancelled = true;
    };
  }, [scheduled, programKind, season, stored]);
  const tracks = schedule?.tracks ?? [];
  // The presenters of one session, once it is known who they are.
  const places =
    !scheduled || weeks !== null || (season && !schedule)
      ? []
      : tracks.length
        ? tracks
        : [NO_TRACK];

  const chosen = kinds.find((row) => row.code === kind);
  // On a program's page the kind is known before the list of kinds is.
  const numbered = session ? session.number !== null : (chosen?.numbered ?? start.kind === kind);
  const label = chosen?.label ?? start.label ?? "";
  const moved =
    session && date ? Math.round((Date.parse(date) - Date.parse(session.date)) / DAY_MS) : 0;

  /** What schedule.set is given for this session's presenters, when they changed. */
  const presenterRows = (own: number, day: string) => {
    const row = (one: number, who: Record<string, Person[]>): DraftRow => ({
      number: one,
      date: day,
      note: "",
      people: who,
      gone: false,
    });
    const before = schedule && draftRows(schedule).find((one) => one.number === stored);
    return places.length
      ? changedRows([row(own, before?.people ?? {})], [row(own, people)], tracks)
      : [];
  };

  const add = async (): Promise<EditOutcome> => {
    const first = numbered ? Number(number) || (await nextNumber(kind, date)) : 0;
    const args = {
      kind,
      ...(numbered
        ? { from: date, weeks: Number(weeks ?? 1), start_number: first }
        : { dates: [date], title: title.trim() }),
      ...(!numbered && until ? { ends_on: until } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const presenters = numbered ? presenterRows(first, date) : [];
    // With presenters the session and its talks are one step of schedule.set, in the season
    // the calendar gives the day, which a dry run says (and refuses a number already there).
    const result = await runOp<{ sessions: { run_season: string | null; season: string }[] }>(
      "sessions.add",
      { ...args, ...(presenters.length ? { dry_run: true } : {}) },
    );
    if (!result.ok) return result.message;
    const made = result.data.sessions[0];
    const into = made?.run_season ?? made?.season;
    if (presenters.length) {
      const saved = await runOp("schedule.set", {
        season: into,
        kind,
        rows: [
          { number: first, date, ...(note.trim() ? { note: note.trim() } : {}) },
          ...presenters,
        ],
      });
      if (!saved.ok) return saved.message;
    }
    await onSaved({ season: into });
    return null;
  };

  const change = async (current: EditableSession): Promise<EditOutcome> => {
    const own = {
      ...(note.trim() !== (current.note ?? "") ? { note: note.trim() } : {}),
      ...(numbered && Number(number) !== current.number ? { new_number: Number(number) } : {}),
      ...(!numbered && title.trim() !== current.title ? { title: title.trim() } : {}),
      ...(!numbered && kind !== current.kind ? { new_kind: kind } : {}),
      ...(!numbered && until !== (current.until ?? "") ? { ends_on: until } : {}),
      ...(moved && !following ? { date } : {}),
    };
    const presenters = current.number ? presenterRows(current.number, current.date) : [];
    if (presenters.length) {
      const result = await runOp("schedule.set", {
        season: current.season,
        kind: current.kind,
        rows: presenters,
      });
      if (!result.ok) return result.message;
    }
    if (moved && following) {
      // This one and those after it, by the same number of days, in one step.
      const whole = await getSchedule(current.kind, current.season);
      if (!whole.ok) return whole.message;
      const numbers = new Set(
        whole.data.rows.map((row) => row.number).filter((n) => n >= current.number!),
      );
      const result = await runOp("sessions.update", {
        season: current.season,
        kind: current.kind,
        numbers: [...numbers],
        shift_days: moved,
      });
      if (!result.ok) return result.message;
    }
    if (Object.keys(own).length) {
      const result = await runOp("sessions.update", { session: current.id, ...own });
      if (!result.ok) return result.message;
    }
    await onSaved({});
    return null;
  };

  const save = async (): Promise<EditOutcome> => {
    if (!kind) return "종류를 선택해 주세요.";
    if (!numbered && !title.trim()) return "이름을 입력해 주세요.";
    if (!date) return "날짜를 선택해 주세요.";
    if (numbered && session && !(Number(number) >= 1)) return "회차를 1 이상으로 입력해 주세요.";
    if (weeks !== null && !(Number(weeks) >= 2))
      return "추가할 회차 수를 2 이상으로 입력해 주세요.";
    if (!numbered && until && until <= date) {
      return "종료일은 시작일 이후여야 합니다. 하루 일정인 경우 비워 주세요.";
    }
    return session ? change(session) : add();
  };

  // A kind is changed only among those without numbers: a numbered session belongs to its run.
  const choices = kinds.filter((row) => !session || !row.numbered);
  const groups = [...new Set(choices.map((row) => row.program_name))];
  const name = session ? (numbered ? `${label} ${session.title}` : session.title) : "";

  return (
    <EditorPeek
      title={`${start.kind || session?.number ? "회차" : "일정"} ${session ? "수정" : "추가"}`}
      about={session ? `${name} · ${formatDay(session.date)}` : start.label}
      onSave={save}
      remove={
        session
          ? {
              question: `${name}${objectParticle(name)} 삭제하시겠습니까?`,
              consequence: () => sessionsRemoval({ session: session.id }),
              run: async () => {
                const result = await runOp("sessions.remove", { session: session.id });
                if (!result.ok) return result.message;
                await onSaved({ removed: true });
                return null;
              },
            }
          : undefined
      }
      onClose={onClose}
    >
      {start.kind || (session && numbered) ? null : (
        <SelectField
          label="종류"
          required
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="" disabled>
            {kinds.length ? "선택" : "불러오는 중입니다…"}
          </option>
          {groups.map((group) => {
            const rows = choices.filter((row) => row.program_name === group);
            const options = rows.map((row) => (
              <option key={row.code} value={row.code}>
                {row.label}
              </option>
            ));
            // A program that is its own only kind needs no heading over it.
            return group && rows.length > 1 ? (
              <optgroup key={group} label={group}>
                {options}
              </optgroup>
            ) : (
              options
            );
          })}
        </SelectField>
      )}
      {numbered ? (
        <div className="grid grid-cols-2 gap-4 max-sm:gap-3">
          <TextField
            label={weeks === null ? "회차" : "시작 회차"}
            type="number"
            min={1}
            inputMode="numeric"
            value={number}
            placeholder={session ? undefined : "다음 회차"}
            onChange={(event) => setNumber(event.target.value)}
          />
          <TextField
            label={weeks === null ? "날짜" : "첫 날짜"}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
      ) : kind ? (
        <>
          <TextField
            label="이름"
            value={title}
            maxLength={200}
            placeholder="예: 개강총회"
            onChange={(event) => setTitle(event.target.value)}
          />
          <div className="grid grid-cols-2 gap-4 max-sm:gap-3">
            <TextField
              label="날짜"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <TextField
              label="종료일 (선택)"
              type="date"
              min={date || undefined}
              value={until}
              onChange={(event) => setUntil(event.target.value)}
            />
          </div>
        </>
      ) : null}
      {places.map((place) => (
        <PeopleInput
          key={place}
          label={place ? `${place} 발표자` : "발표자"}
          guests
          value={people[place] ?? []}
          onChange={(next) => setPeople((all) => ({ ...all, [place]: next }))}
        />
      ))}
      {kind ? (
        <TextField
          label="비고 (선택)"
          value={note}
          maxLength={200}
          placeholder="예: 뒤풀이"
          onChange={(event) => setNote(event.target.value)}
        />
      ) : null}
      {numbered && !session ? (
        <div className="grid gap-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-small text-body">
            <Checkbox
              checked={weeks !== null}
              onChange={(event) => setWeeks(event.target.checked ? "2" : null)}
            />
            매주 여러 회차 일괄 추가
          </label>
          {weeks !== null ? (
            <TextField
              label="추가할 회차 수"
              type="number"
              min={2}
              max={52}
              inputMode="numeric"
              value={weeks}
              onChange={(event) => setWeeks(event.target.value)}
            />
          ) : null}
        </div>
      ) : null}
      {numbered && moved ? (
        <label className="flex cursor-pointer items-center gap-2.5 text-small text-body">
          <Checkbox checked={following} onChange={(event) => setFollowing(event.target.checked)} />
          이후 회차도 모두 {Math.abs(moved)}일 {moved > 0 ? "뒤로" : "앞으로"} 옮기기
        </label>
      ) : null}
    </EditorPeek>
  );
}
