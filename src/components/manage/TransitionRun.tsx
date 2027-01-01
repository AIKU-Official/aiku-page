"use client";

import clsx from "clsx";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { TextField } from "@/components/ui/fields";
import { CheckIcon, WarningIcon } from "@/components/ui/icons";
import { Loading } from "@/components/ui/Loading";
import { phraseMatches, runPhrase, stepsOf, type Transition } from "@/lib/manage/transition";
import { formatDay } from "@/lib/time/days";

import { useTransitionRun } from "./use-transition-run";

/**
 * The run of a transition. What it will do and that it cannot be taken back is read first, and a
 * phrase typed before the button can be pressed; then the panel stays, closed by nothing, until
 * the last step is done or one was refused.
 */
export function TransitionRun({
  transition,
  onSaved,
  onClose,
}: {
  transition: Transition;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { stage, steps, error, warnings, run } = useTransitionRun(transition);
  const [typed, setTyped] = useState("");
  const [closing, setClosing] = useState(false);
  const number = transition.generation_number;
  const phrase = runPhrase(transition);
  const ready = warnings !== null && phraseMatches(typed, phrase);
  const done = steps.filter(({ state }) => state === "done").length;
  const title = {
    ask: `${number}기로 전환하시겠습니까?`,
    running: `${number}기로 전환하는 중입니다`,
    stopped: "전환이 중단되었습니다",
    done: `${number}기 전환이 완료되었습니다`,
  }[stage];

  return (
    <CenterPeek
      label={title}
      blend="focus"
      expandable={false}
      width="max-w-[600px]"
      closing={closing}
      hold={() => stage === "running"}
      onClose={() => {
        // The page is read again whatever was carried out.
        if (stage !== "ask") onSaved();
        onClose();
      }}
      className="p-8 max-sm:p-5"
    >
      <div className="grid gap-6">
        <h2 className="pr-10 text-heading font-bold text-ink">{title}</h2>

        {stage === "ask" || stage === "running" ? (
          <div
            role={stage === "running" ? "alert" : undefined}
            className="flex gap-3 rounded-control bg-danger-soft px-4 py-3.5 text-danger"
          >
            <WarningIcon className="mt-0.5 size-5 shrink-0" />
            <div className="grid gap-1 text-small text-pretty">
              <p className="font-bold">
                {stage === "running"
                  ? "창을 닫거나 새로 고치지 마십시오."
                  : "전환은 한 번에 되돌릴 수 없습니다."}
              </p>
              <p>
                {stage === "running"
                  ? "전환이 진행 중입니다. 완료될 때까지 이 화면을 유지해 주세요."
                  : "잘못 등록된 회원과 일정은 전환 후 하나씩 직접 수정해야 합니다. 실행 중에는 창을 닫거나 새로 고치지 마십시오."}
              </p>
            </div>
          </div>
        ) : null}

        {stage === "ask" ? null : (
          <div className="grid gap-2">
            <div className="flex justify-between text-small font-semibold text-body tabular-nums">
              <span>
                {done} / {steps.length}단계
              </span>
              <span>{Math.round((done / steps.length) * 100)}%</span>
            </div>
            <div
              role="progressbar"
              aria-label="전환 진행률"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={done}
              className="h-2.5 overflow-hidden rounded-full bg-line"
            >
              <div
                style={{ width: `${(done / steps.length) * 100}%` }}
                className={clsx(
                  "h-full rounded-full transition-[width] duration-500",
                  stage === "stopped" ? "bg-danger" : "bg-linear-to-r from-green-300 to-green-500",
                )}
              />
            </div>
          </div>
        )}

        <ol className="grid gap-3">
          {steps.map(({ code, label, detail, state }) => (
            <li key={code} className="flex items-center gap-3">
              <StepMark state={stage === "ask" ? "left" : state} />
              <span
                className={clsx(
                  "flex-1",
                  state === "left" && stage !== "ask" ? "text-muted" : "text-ink",
                )}
              >
                {label}
              </span>
              <span className="text-right text-small text-muted tabular-nums">
                {state === "running" ? "진행 중…" : code === "generation" ? null : detail}
              </span>
            </li>
          ))}
        </ol>

        {stage === "ask" ? (
          <>
            <p className="text-small text-pretty text-muted">
              등록된 회원과 일정은 즉시 사이트에 표시되며, {number}기 회원은 공개 Members 페이지에도
              표시됩니다.
            </p>
            {warnings?.length ? (
              <ul className="grid list-disc gap-1 pl-5 text-small text-danger">
                {warnings.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
            {error ? (
              <ErrorNotice>{error}</ErrorNotice>
            ) : warnings === null ? (
              <Loading>실행할 내용을 확인하는 중입니다…</Loading>
            ) : (
              <form
                className="grid gap-5 border-t border-line pt-6"
                onSubmit={(event: FormEvent) => {
                  event.preventDefault();
                  if (ready) void run();
                }}
              >
                <TextField
                  label={`실행하려면 ‘${phrase}’을 입력해 주세요.`}
                  value={typed}
                  autoComplete="off"
                  placeholder={phrase}
                  onChange={(event) => setTyped(event.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    variant="danger"
                    size="sm"
                    fullWidthOnMobile={false}
                    disabled={!ready}
                  >
                    전환 실행
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidthOnMobile={false}
                    onClick={() => setClosing(true)}
                  >
                    돌아가기
                  </Button>
                </div>
              </form>
            )}
          </>
        ) : null}

        {stage === "stopped" ? (
          <ErrorNotice
            actions={
              <Button
                variant="danger"
                size="sm"
                fullWidthOnMobile={false}
                onClick={() => void run()}
              >
                이어서 실행
              </Button>
            }
          >
            {error} 완료된 단계는 저장되어 있으며 남은 단계부터 이어서 실행합니다.
          </ErrorNotice>
        ) : null}

        {stage === "done" ? (
          <>
            <ul className="grid gap-1.5 border-t border-line pt-5 text-small text-muted">
              {stepsOf(transition, "day")
                .filter(({ state, day }) => state === "waiting" && day)
                .map(({ code, label, day }) => (
                  <li key={code} className="flex justify-between gap-4">
                    <span>{label}</span>
                    <span className="tabular-nums">{formatDay(day!)} 자동 적용</span>
                  </li>
                ))}
            </ul>
            <div>
              <Button size="sm" fullWidthOnMobile={false} onClick={() => setClosing(true)}>
                닫기
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </CenterPeek>
  );
}

/** A step's place in the run: an empty ring, one that turns, or a check. */
const StepMark = ({ state }: { state: "done" | "running" | "left" }) =>
  state === "done" ? (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-green-500 text-aiku-black">
      <CheckIcon className="size-3.5 stroke-[2.6]" />
      <span className="sr-only">완료</span>
    </span>
  ) : (
    <span
      className={clsx(
        "size-6 shrink-0 rounded-full border-2",
        state === "running" ? "animate-spin border-line border-t-green-500" : "border-line",
      )}
    />
  );
