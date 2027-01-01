"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { Button } from "@/components/ui/Button";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ArrowRightIcon, CheckIcon } from "@/components/ui/icons";
import { ManageHead } from "@/components/ui/ManageHead";
import {
  PHASES,
  readTransition,
  stepsOf,
  type Transition,
  type TransitionStep,
} from "@/lib/manage/transition";
import type { Officers } from "@/lib/members/org-chart";
import { runOp, useCan } from "@/lib/ops/client";
import { formatDay } from "@/lib/time/days";

import { HandoverChart } from "./HandoverChart";
import { RecruitingLink, TransitionCountdown } from "./TransitionCountdown";

const ActiveObEditor = dynamic(() =>
  import("./ActiveObEditor").then((module) => module.ActiveObEditor),
);
const NewMembersPlanEditor = dynamic(() =>
  import("./NewMembersPlanEditor").then((module) => module.NewMembersPlanEditor),
);
const SessionsPlanEditor = dynamic(() =>
  import("./SessionsPlanEditor").then((module) => module.SessionsPlanEditor),
);
const TransitionRun = dynamic(() =>
  import("./TransitionRun").then((module) => module.TransitionRun),
);

const CHART = "next-chart";
type Panel = "active_ob" | "new_members" | "sessions" | "run";

/**
 * 기수 전환: the change from one generation to the next as a checklist, in order. What is
 * prepared has its editor on its line, the run has its button under its steps, and the rest
 * comes with its day. Every step is judged by the database from the record (transition.get),
 * so it is checked wherever it was entered.
 */
export function TransitionBoard({
  transition,
  officers,
  me,
}: {
  /** Null while no round of recruiting is registered for a next generation. */
  transition: Transition | null;
  officers: { office: Officers; next: Officers } | null;
  /** Who is signed in. */
  me: string;
}) {
  const router = useRouter();
  const mayWrite = useCan()("transition:write");
  // What is open, over the transition as it stood when it was opened.
  const [open, setOpen] = useState<{ panel: Panel; transition: Transition } | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!transition || !officers)
    return (
      <>
        <ManageHead title="기수 전환" />
        <EmptyNotice>
          차기 기수의 리크루팅 일정을 등록하면 전환을 준비할 수 있습니다. <RecruitingLink />
        </EmptyNotice>
      </>
    );

  const number = transition.generation_number;
  /**
   * Opens a panel over the record as it stands now: each saves a whole list, so one that
   * began from the page would take out what was added elsewhere since the page was loaded.
   */
  const start = async (panel: Panel) => {
    setReading(true);
    setProblem(null);
    const answer = await runOp("transition.get", {});
    setReading(false);
    if (!answer.ok) return setProblem(answer.message);
    const now = readTransition(answer.data);
    if (now?.generation_number === number) setOpen({ panel, transition: now });
    else router.refresh();
  };
  const panel = open && {
    transition: open.transition,
    onSaved: router.refresh,
    onClose: () => setOpen(null),
  };

  /** What a step's line has at its right. */
  const control = ({ code, phase, label, day }: TransitionStep): ReactNode => {
    if (phase === "day")
      return (
        <span className="text-small font-semibold whitespace-nowrap text-body tabular-nums">
          {day ? formatDay(day) : "미정"}
        </span>
      );
    if (phase === "run" || !mayWrite) return null;
    if (code === "officers") return <TextLink href={`#${CHART}`}>조직도</TextLink>;
    const editable =
      code === "active_ob"
        ? transition.active_ob.candidates.length > 0
        : code === "new_members"
          ? !transition.new_members.some((row) => row.carried_out)
          : transition.sessions.some((row) => row.dates.length || row.draft.length);
    if (editable)
      return (
        <ManageButton
          kind="edit"
          label={`${label} 입력`}
          disabled={reading}
          onClick={() => void start(code as Panel)}
        />
      );
    return code === "sessions" ? null : <TextLink href="/manage/members">회원</TextLink>;
  };

  return (
    <>
      <ManageHead
        title="기수 전환"
        beside={
          <span className="inline-flex items-center gap-1.5 self-end pb-1 text-small text-muted tabular-nums">
            {number - 1}기 <ArrowRightIcon className="size-3.5" /> {number}기
          </span>
        }
      />
      <TransitionCountdown generation={number} days={transition.days} />
      {problem ? (
        <p role="alert" className="mt-6 text-center text-small text-danger">
          {problem}
        </p>
      ) : null}

      <div className="mx-auto mt-12 grid max-w-3xl gap-10 border-t border-line pt-10 max-sm:mt-9 max-sm:gap-8 max-sm:pt-7">
        {PHASES.map(({ phase, title, about }) => {
          const steps = stepsOf(transition, phase);
          const before = transition.steps.findIndex((step) => step.phase === phase);
          const done = steps.filter(({ state }) => state === "done").length;
          return (
            <section key={phase} aria-labelledby={`phase-${phase}`}>
              <div className="flex items-baseline justify-between gap-4">
                <h3 id={`phase-${phase}`} className="text-subheading text-ink">
                  {title}
                </h3>
                <span className="text-small font-semibold text-muted tabular-nums">
                  {done} / {steps.length} 완료
                </span>
              </div>
              <p className="mt-0.5 text-small text-muted">{about}</p>
              <ol className="mt-4">
                {steps.map((step, at) => (
                  <StepLine
                    key={step.code}
                    step={step}
                    number={before + at + 1}
                    last={at === steps.length - 1}
                  >
                    {control(step)}
                  </StepLine>
                ))}
              </ol>
              {phase === "run" ? (
                <RunStart
                  transition={transition}
                  mayRun={mayWrite}
                  disabled={reading}
                  onStart={() => void start("run")}
                />
              ) : null}
            </section>
          );
        })}
      </div>

      <HandoverChart id={CHART} {...officers} me={me} />

      {panel && open.panel === "active_ob" ? <ActiveObEditor {...panel} /> : null}
      {panel && open.panel === "new_members" ? <NewMembersPlanEditor {...panel} /> : null}
      {panel && open.panel === "sessions" ? <SessionsPlanEditor {...panel} /> : null}
      {panel && open.panel === "run" ? <TransitionRun {...panel} /> : null}
    </>
  );
}

/** One step: its number, or a check once it is done, joined to the next by a line. */
function StepLine({
  step: { label, detail, state },
  number,
  last,
  children,
}: {
  step: TransitionStep;
  number: number;
  last: boolean;
  children: ReactNode;
}) {
  const done = state === "done";
  return (
    <li className="relative flex gap-4 pb-5 last:pb-0 max-sm:gap-3">
      {last ? null : (
        <span
          aria-hidden="true"
          className={clsx(
            "absolute top-8 bottom-1 left-[calc(0.875rem-1px)] w-0.5 rounded-full",
            done ? "bg-green-300" : "bg-line",
          )}
        />
      )}
      <span
        className={clsx(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-label font-semibold tabular-nums",
          done ? "bg-green-500 text-aiku-black" : "border border-line-strong text-muted",
        )}
      >
        {done ? <CheckIcon className="size-4 stroke-[2.4]" /> : number}
        <span className="sr-only">
          {done ? "완료" : state === "waiting" ? "날짜 대기" : "미완료"}
        </span>
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-small text-pretty text-muted">{detail}</p>
      </div>
      {children ? <div className="flex h-8 shrink-0 items-center">{children}</div> : null}
    </li>
  );
}

/** The button of the run, and why it cannot be pressed yet. */
function RunStart({
  transition: { generation_number: number, run },
  mayRun,
  disabled,
  onStart,
}: {
  transition: Transition;
  mayRun: boolean;
  disabled: boolean;
  onStart: () => void;
}) {
  if (!mayRun || run.state === "done") return null;
  return (
    <div className="mt-6 grid justify-items-start gap-3 rounded-card border border-line p-5 max-sm:p-4">
      <p className="text-small text-pretty text-body">
        {run.state === "started"
          ? `실행하지 않은 단계가 ${run.pending.length}개 있습니다. 이어서 실행해 주세요.`
          : run.state === "ready"
            ? "준비가 완료되었습니다. 실행한 전환은 한 번에 되돌릴 수 없으므로 내용을 확인한 후 실행해 주세요."
            : "아직 실행할 수 없습니다."}
      </p>
      {run.blocked_by.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-small text-muted">
          {run.blocked_by.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
      <Button size="sm" disabled={disabled || run.state === "waiting"} onClick={onStart}>
        {run.state === "started" ? "전환 이어서 실행" : `${number}기로 전환`}
      </Button>
    </div>
  );
}

const TextLink = ({ href, children }: { href: string; children: string }) => {
  const look =
    "inline-flex items-center gap-1 text-small font-semibold whitespace-nowrap text-green-800 underline-offset-4 hover:underline";
  return href.startsWith("#") ? (
    <a href={href} className={look}>
      {children}
    </a>
  ) : (
    <SiteNavLink href={href} prefetch={false} className={look}>
      {children}
    </SiteNavLink>
  );
};
