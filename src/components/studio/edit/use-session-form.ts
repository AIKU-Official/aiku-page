import { useEffect, useState } from "react";

import type { EditOutcome } from "@/components/edit/EditorPeek";
import { useOperations } from "@/components/edit/use-operations";
import { runOp } from "@/lib/ops/client";
import { programOfKind, PROGRAMS } from "@/lib/studio/programs";
import { type DraftRow, draftRows } from "@/lib/studio/schedule-draft";
import {
  type EditableSession,
  getSchedule,
  type KindRow,
  loadKinds,
  nextNumber,
  type Schedule,
} from "@/lib/studio/session-edits";
import {
  addPresentedSession,
  addSessions,
  changeSession,
  daysMoved,
  type NewSession,
  placesOf,
  presenterRows,
  seasonAdded,
  sessionForm,
  type SessionForm,
  sessionProblem,
} from "@/lib/studio/session-form";

/**
 * The state of SessionEditor: the form, what its kind makes of it (a number or a name, where
 * its presenters go), and how it is saved. The kinds, and the season's schedule where the
 * program has one, are read on opening, and why one of them could not be read is said; the
 * schedule knows everyone presenting, guests too, and the run's tracks.
 */
export function useSessionForm(
  session: EditableSession | null,
  start: NewSession,
  onSaved: (change: { season?: string }) => Promise<void>,
) {
  const [form, setForm] = useState(() => sessionForm(session, start));
  const set = (change: Partial<SessionForm>) => setForm((now) => ({ ...now, ...change }));
  const [kinds, setKinds] = useState<KindRow[]>([]);
  const [kindsProblem, setKindsProblem] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [scheduleProblem, setScheduleProblem] = useState<string | null>(null);
  // Who presents it as stored, by track.
  const [before, setBefore] = useState<DraftRow["people"]>({});
  const { save: run } = useOperations((results) =>
    onSaved(session ? {} : { season: seasonAdded(results[0] as object) }),
  );

  useEffect(() => {
    let cancelled = false;
    loadKinds().then(
      (rows) => !cancelled && setKinds(rows),
      (error: Error) => !cancelled && setKindsProblem(error.message),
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
      if (cancelled) return;
      if (!result.ok) return setScheduleProblem(result.message);
      setSchedule(result.data);
      const row = draftRows(result.data).find((one) => one.number === stored);
      if (!row) return;
      setBefore(row.people);
      setForm((now) => ({ ...now, people: row.people }));
    });
    return () => {
      cancelled = true;
    };
  }, [scheduled, programKind, season, stored]);

  const chosen = kinds.find((row) => row.code === form.kind);
  // On a program's page the kind is known before the list of kinds is.
  const numbered = session
    ? session.number !== null
    : (chosen?.numbered ?? start.kind === form.kind);
  const tracks = schedule?.tracks ?? [];
  // The presenters of one session, once it is known who they are.
  const presented = scheduled && form.weeks === null;
  const unread = presented && Boolean(season) && !schedule;
  const places = presented && !unread ? placesOf(tracks) : [];
  const presenters = (number: number, date: string) =>
    places.length ? presenterRows({ number, date }, before, form.people, tracks) : [];

  const add = async (): Promise<EditOutcome> => {
    const { kind, number, date } = form;
    const first = numbered ? Number(number) || (await nextNumber(kind, date)) : null;
    const step = addSessions(form, first);
    const rows = first === null ? [] : presenters(first, date);
    if (first === null || !rows.length) return run([step]);
    // With presenters the session and its talks are one step of schedule.set, in the season
    // the calendar gives the day, which a dry run says (and refuses a number already there).
    const plan = await runOp(step.name, { ...step.args, dry_run: true });
    if (!plan.ok) return plan.message;
    return run([addPresentedSession(form, first, seasonAdded(plan.data), rows)]);
  };

  const change = async (current: EditableSession): Promise<EditOutcome> => {
    const rows = current.number ? presenters(current.number, current.date) : [];
    if (!daysMoved(current, form) || !form.following)
      return run(changeSession(current, form, rows, null));
    // This one and those after it.
    const whole = await getSchedule(current.kind, current.season);
    if (!whole.ok) return whole.message;
    const numbers = new Set(
      whole.data.rows.map((row) => row.number).filter((number) => number >= current.number!),
    );
    return run(changeSession(current, form, rows, [...numbers]));
  };

  const save = async (): Promise<EditOutcome> =>
    sessionProblem(form, { numbered, isNew: !session }) ?? (session ? change(session) : add());

  return {
    form,
    set,
    kinds,
    kindsProblem,
    numbered,
    /** Its kind's name: "Seminar". */
    label: chosen?.label ?? start.label ?? "",
    places,
    /** Its presenters are not known yet, or, with a `problem`, could not be read. */
    unread: unread ? { problem: scheduleProblem } : null,
    moved: daysMoved(session, form),
    save,
  };
}
