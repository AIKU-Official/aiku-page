import { useState } from "react";

import { useOperations } from "@/components/edit/use-operations";
import { placed, type PlannedDays, sessionSteps, withDay } from "@/lib/manage/session-plan";
import type { Transition } from "@/lib/manage/transition";
import { todayInKorea } from "@/lib/time/days";
import { monthOf } from "@/lib/time/month";

/** A program's sessions put in at once from a day on, or one day changed. */
export type PlanMode = "series" | "day";

/**
 * The state of SessionsPlanEditor: the days of every program, and how the calendar works on
 * them. In `series` a day pressed is where the chosen programs start, each with its count;
 * in `day` it is the day whose programs are chosen.
 */
export function useSessionPlan(transition: Transition, onSaved: () => void) {
  const { sessions: programs, days, term } = transition;
  const [chosen, setChosen] = useState<PlannedDays>(() =>
    Object.fromEntries(programs.map((program) => [program.kind, program.dates])),
  );
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      programs.map((program) => [program.kind, String(program.dates.length || "")]),
    ),
  );
  const first = Object.values(chosen).flat().sort()[0];
  const min = days.season_start_day ?? first ?? todayInKorea();
  const [mode, setMode] = useState<PlanMode>("series");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState(monthOf(first ?? min));
  const [said, setSaid] = useState<string[]>([]);
  const { save } = useOperations(onSaved);

  const place = (from: string) => {
    const wanted = programs.filter(({ kind }) => picked.has(kind));
    if (!wanted.length) return setSaid(["배치할 프로그램을 먼저 선택해 주세요."]);
    const uncounted = wanted.find(({ kind }) => !(Number(counts[kind]) >= 1));
    if (uncounted) return setSaid([`${uncounted.label}의 횟수를 입력해 주세요.`]);
    const made = wanted.map((program) => ({
      kind: program.kind,
      ...placed(transition, program, from, Math.floor(Number(counts[program.kind]))),
    }));
    setSaid(made.map((one) => one.said));
    // A program with no day left from there on stays as it was.
    setChosen((now) => ({
      ...now,
      ...Object.fromEntries(
        made.filter(({ dates }) => dates.length).map(({ kind, dates }) => [kind, dates]),
      ),
    }));
  };

  return {
    programs,
    chosen,
    counts,
    setCount: (kind: string, count: string) => setCounts((now) => ({ ...now, [kind]: count })),
    mode,
    setMode: (next: PlanMode) => {
      setMode(next);
      setDay(null);
      setSaid([]);
    },
    picked,
    day,
    month,
    setMonth,
    min,
    max: term.ends_on,
    /** What the last press came to. */
    said,
    /** A day of the calendar was pressed. */
    pick: (date: string) => {
      setDay(date);
      if (mode === "series") place(date);
    },
    /** A program's box was pressed: to be placed, or held on the day. */
    choose: (kind: string, on: boolean) => {
      if (mode === "day" && day)
        return setChosen((now) => ({ ...now, [kind]: withDay(now[kind], day, on) }));
      setSaid([]);
      setDay(null);
      setPicked((now) => {
        const next = new Set(now);
        if (on) next.add(kind);
        else next.delete(kind);
        return next;
      });
    },
    clear: () => {
      setDay(null);
      setSaid([]);
      setChosen((now) => ({
        ...now,
        ...Object.fromEntries([...picked].map((kind) => [kind, []])),
      }));
    },
    /** Nothing placed, ticked or counted: as a plan begins. */
    reset: () => {
      setChosen(Object.fromEntries(programs.map(({ kind }) => [kind, []])));
      setCounts(Object.fromEntries(programs.map(({ kind }) => [kind, ""])));
      setPicked(new Set());
      setDay(null);
      setSaid([]);
    },
    save: () => save(sessionSteps(programs, chosen)),
  };
}
