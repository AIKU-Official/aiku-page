import { useState } from "react";

import { useOperations } from "@/components/edit/use-operations";
import {
  openingCounts,
  placed,
  type PlannedDays,
  sessionSteps,
  withDay,
} from "@/lib/manage/session-plan";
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
  const [counts, setCounts] = useState(() => openingCounts(programs));
  const first = Object.values(chosen).flat().sort()[0];
  // From the OT on, or from a session left before one that was moved later, to take it out.
  const min = [days.season_start_day, first].filter(Boolean).sort()[0] ?? todayInKorea();
  const [mode, setMode] = useState<PlanMode>("series");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState(monthOf(first ?? min));
  // What the last press could not do, and the days off it passed over.
  const [problem, setProblem] = useState<string | null>(null);
  const [passed, setPassed] = useState<readonly string[]>([]);
  const { save } = useOperations(onSaved);

  const wanted = programs.filter(({ kind }) => picked.has(kind));
  const next = !wanted.length
    ? "배치할 프로그램을 선택해 주세요."
    : wanted.some(({ kind }) => !(Number(counts[kind]) >= 1))
      ? "횟수를 입력해 주세요."
      : null;

  /** Forgets the day pressed and what came of it. */
  const settle = () => {
    setDay(null);
    setProblem(null);
    setPassed([]);
  };
  const place = (from: string, counted: Record<string, string>) => {
    const made = wanted.map((program) => ({
      ...program,
      wanted: Number(counted[program.kind]),
      ...placed(transition, program, from, Number(counted[program.kind])),
    }));
    const short = made.filter(({ dates, wanted }) => dates.length < wanted);
    setDay(from);
    setProblem(
      short.length
        ? `남은 정기 요일이 부족합니다: ${short.map(({ label, dates }) => `${label} ${dates.length}회`).join(", ")}`
        : null,
    );
    setPassed([...new Set(made.flatMap((one) => one.passed))].sort());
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
    setCount: (kind: string, count: string) => {
      const counted = { ...counts, [kind]: count };
      setCounts(counted);
      setProblem(null);
      // Those placed from the day pressed follow their count.
      if (day && wanted.length && wanted.every((one) => Number(counted[one.kind]) >= 1))
        place(day, counted);
    },
    mode,
    setMode: (to: PlanMode) => {
      setMode(to);
      settle();
    },
    picked,
    day,
    month,
    setMonth,
    min,
    max: term.ends_on,
    /** What to do next, or what the last press could not do. */
    hint:
      problem ??
      (mode === "day"
        ? "수정할 날짜를 선택해 주세요."
        : (next ?? "달력에서 시작일을 선택해 주세요.")),
    refused: problem !== null,
    /** The days off the last press passed over. */
    passed,
    /** A day of the calendar was pressed. */
    pick: (date: string) => {
      if (mode === "day") setDay(date);
      else if (next) setProblem(next);
      else place(date, counts);
    },
    /** A program's box was pressed: to be placed, or held on the day. */
    choose: (kind: string, on: boolean) => {
      if (mode === "day" && day)
        return setChosen((now) => ({ ...now, [kind]: withDay(now[kind], day, on) }));
      settle();
      setPicked((now) => new Set(on ? [...now, kind] : [...now].filter((one) => one !== kind)));
    },
    /** Takes out every session of the programs ticked. */
    clear: () => {
      settle();
      setChosen((now) => ({
        ...now,
        ...Object.fromEntries([...picked].map((kind) => [kind, []])),
      }));
    },
    /** Nothing placed or ticked, and the counts of the generation before: as a plan begins. */
    reset: () => {
      setChosen(Object.fromEntries(programs.map(({ kind }) => [kind, []])));
      setCounts(openingCounts(programs.map((program) => ({ ...program, dates: [] }))));
      setPicked(new Set());
      settle();
    },
    save: () => save(sessionSteps(programs, chosen)),
  };
}
