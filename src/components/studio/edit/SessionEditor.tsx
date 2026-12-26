"use client";

import { useEffect, useState } from "react";

import { Checkbox, SelectField, TextField } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { formatDay } from "@/lib/activity/calendar";
import { runOp } from "@/lib/ops/client";
import { objectParticle } from "@/lib/ui/korean";
import {
  getSchedule,
  loadKinds,
  nextNumber,
  sessionsRemoval,
  type EditableSession,
  type KindRow,
} from "@/lib/studio/session-edits";

const DAY_MS = 86_400_000;

/** What a new entry starts from: on a program's page its kind and the next number and day. */
export type NewSession = { kind?: string; label?: string; number?: number; date?: string };

/**
 * The one form for an entry of the calendar, new or not, whatever its kind: a
 * program session has a number and may be added for several weeks at once; every
 * other entry has a name and may last several days. Saves through sessions.add,
 * sessions.update and sessions.remove.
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
  const [weeks, setWeeks] = useState("1");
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

  const chosen = kinds.find((row) => row.code === kind);
  // On a program's page the kind is known before the list of kinds is.
  const numbered = session ? session.number !== null : (chosen?.numbered ?? start.kind === kind);
  const label = chosen?.label ?? start.label ?? "";
  const moved =
    session && date ? Math.round((Date.parse(date) - Date.parse(session.date)) / DAY_MS) : 0;

  const add = async (): Promise<EditOutcome> => {
    const first = numbered ? Number(number) || (await nextNumber(kind, date)) : null;
    const result = await runOp<{ sessions: { run_season: string | null; season: string }[] }>(
      "sessions.add",
      {
        kind,
        ...(numbered ? { from: date, weeks: Number(weeks) || 1, start_number: first } : {}),
        ...(numbered ? {} : { dates: [date], title: title.trim() }),
        ...(!numbered && until ? { ends_on: until } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
    );
    if (!result.ok) return result.message;
    const made = result.data.sessions[0];
    await onSaved({ season: made?.run_season ?? made?.season });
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
    if (moved && following) {
      // This one and those after it, by the same number of days, in one step.
      const schedule = await getSchedule(current.kind, current.season);
      if (!schedule.ok) return schedule.message;
      const numbers = new Set(
        schedule.data.rows.map((row) => row.number).filter((n) => n >= current.number!),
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
    if (!kind) return "종류를 골라 주세요.";
    if (!numbered && !title.trim()) return "이름을 적어 주세요.";
    if (!date) return "날짜를 골라 주세요.";
    if (numbered && session && !(Number(number) >= 1)) return "회차를 1 이상으로 적어 주세요.";
    if (!numbered && until && until <= date) {
      return "종료일은 시작일보다 뒤여야 합니다. 하루 일정이면 비워 주세요.";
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
              question: `${name}${objectParticle(name)} 삭제할까요?`,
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
            {kinds.length ? "고르기" : "불러오는 중입니다…"}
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
            label={session ? "회차" : "시작 회차"}
            type="number"
            min={1}
            inputMode="numeric"
            value={number}
            placeholder={session ? undefined : "다음 회차"}
            onChange={(event) => setNumber(event.target.value)}
          />
          <TextField
            label={session ? "날짜" : "첫 날짜"}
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
      {numbered && !session ? (
        <TextField
          label="매주 반복 (회)"
          type="number"
          min={1}
          max={52}
          inputMode="numeric"
          value={weeks}
          onChange={(event) => setWeeks(event.target.value)}
        />
      ) : null}
      {kind ? (
        <TextField
          label="비고 (선택)"
          value={note}
          maxLength={200}
          placeholder="예: 뒤풀이"
          onChange={(event) => setNote(event.target.value)}
        />
      ) : null}
      {numbered && moved ? (
        <label className="flex cursor-pointer items-center gap-2.5 text-small text-body">
          <Checkbox checked={following} onChange={(event) => setFollowing(event.target.checked)} />
          뒤 회차도 모두 {Math.abs(moved)}일 {moved > 0 ? "뒤로" : "앞으로"} 옮기기
        </label>
      ) : null}
    </EditorPeek>
  );
}
