import { useEffect, useRef, useState } from "react";

import { forgetRoster } from "@/components/edit/PeopleInput";
import { readTransition, stepsOf, type Transition } from "@/lib/manage/transition";
import { runOp } from "@/lib/ops/client";
import { warningsOf } from "@/lib/ops/steps";

/** Where the run is: asked about, going on, stopped by a refusal or a lost connection, or over. */
export type RunStage = "ask" | "running" | "stopped" | "done";

/**
 * Carries the plan out, a step at a time (transition.run --step), so that what is shown done is
 * done. Each step is kept whole or not at all by the database, which also says what is left: a run
 * that stopped asks for that first, since the answer to its last step may have been lost alone.
 */
export function useTransitionRun(transition: Transition) {
  const [now, setNow] = useState(transition);
  const [stage, setStage] = useState<RunStage>("ask");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  // What this run has to do: what was left when the panel opened.
  const [whole] = useState(() => transition.run.pending);

  // What is out of the ordinary, or refused, is said before anything is asked.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void runOp("transition.run", { dry_run: true }).then((plan) => {
      if (plan.ok) setWarnings(warningsOf(plan.data));
      else setError(plan.message);
    });
  }, []);

  // The browser asks, in its own words, before the page of a run under way is closed or reloaded.
  useEffect(() => {
    if (stage !== "running") return;
    const hold = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [stage]);

  const stop = (message: string) => {
    setError(message);
    setStep(null);
    setStage("stopped");
  };
  /** How it stands in the record; null when that could not be read. */
  const read = async () => {
    const answer = await runOp("transition.get", {});
    if (!answer.ok) {
      stop(answer.message);
      return null;
    }
    const fresh = readTransition(answer.data);
    // The round was deleted meanwhile, or names another generation by now.
    if (fresh?.generation_number !== transition.generation_number) {
      stop("전환 대상 기수가 변경되었습니다. 페이지를 새로 고친 후 다시 확인해 주세요.");
      return null;
    }
    setNow(fresh);
    return fresh;
  };

  const run = async () => {
    setStage("running");
    setError(null);
    let left = (await read())?.run.pending;
    while (left?.length) {
      setStep(left[0]);
      const answer = await runOp<{ remaining: string[] }>("transition.run", { step: left[0] });
      if (!answer.ok) return stop(answer.message);
      left = answer.data.remaining;
      const pending = left;
      setNow((before) => ({ ...before, run: { ...before.run, pending } }));
    }
    if (!left) return;
    setStep(null);
    forgetRoster();
    await read();
    setStage("done");
  };

  const steps = stepsOf(now, "run")
    .filter(({ code }) => whole.includes(code))
    .map((one) => ({
      ...one,
      state: !now.run.pending.includes(one.code)
        ? ("done" as const)
        : one.code === step
          ? ("running" as const)
          : ("left" as const),
    }));
  return { stage, steps, error, warnings, run };
}
