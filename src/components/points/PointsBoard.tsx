"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { SelectField } from "@/components/admin/ui";
import { ManageButton } from "@/components/edit/ManageButton";
import { RoundButton } from "@/components/studio/RoundButton";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { formatPoints } from "@/lib/activity/calendar";
import { runOp, useCan } from "@/lib/ops/client";
import type { MemberPoints } from "@/lib/points/load";
import type { Period } from "@/lib/points/period";

import { GivePointsEditor } from "./GivePointsEditor";
import { PointsPanel } from "./PointsPanel";

type ResetPlan = { through: string; seasons: string[]; count: number; events_removed: number };

/**
 * Everyone's points of one period, the lowest first; a press on a name opens the
 * entries. "+" gives points, and 초기화 starts everyone again from zero.
 */
export function PointsBoard({
  periods,
  period,
  members,
  today,
  resetThrough,
}: {
  periods: Period[];
  period: Period;
  members: MemberPoints[];
  today: string;
  /** The season under way when it counts points: what 초기화 goes up to. */
  resetThrough: string | null;
}) {
  const router = useRouter();
  const manage = useCan()("points:write");
  const [pending, start] = useTransition();
  const [giving, setGiving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const card = useRef<HTMLElement | null>(null);
  const [reset, setReset] = useState<ResetPlan | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opened = members.find((member) => member.id === openId);
  const atRisk = members.filter((member) => member.points.atRisk).length;
  const { countsFrom } = period;
  /** Where points given on this page begin: today, or the first day that counts. */
  const day = countsFrom && today < countsFrom ? countsFrom : today;

  const askReset = async () => {
    setError(null);
    setResetting(true);
    const plan = await runOp<ResetPlan>("points.reset", { through: resetThrough, dry_run: true });
    setResetting(false);
    if (plan.ok) setReset(plan.data);
    else setError(plan.message);
  };
  const runReset = async () => {
    setReset(null);
    setResetting(true);
    const result = await runOp("points.reset", { through: resetThrough });
    setResetting(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  };

  return (
    <>
      <div className="mb-10 flex items-end justify-between gap-8 max-sm:mb-8 max-sm:flex-col max-sm:items-stretch max-sm:gap-6">
        <div>
          <Eyebrow>활동 점수</Eyebrow>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="text-title leading-tight">{period.label}</h1>
            {manage && countsFrom ? (
              <ManageButton kind="add" label="활동 점수 주기" onClick={() => setGiving(true)} />
            ) : null}
          </div>
        </div>
        <div className="w-60 max-sm:w-full" aria-busy={pending}>
          <SelectField
            label="기간"
            value={period.key}
            disabled={pending}
            onChange={(event) => {
              const key = event.target.value;
              start(() => router.replace(`/points?period=${key}`, { scroll: false }));
            }}
          >
            {periods.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
      </div>

      {error ? <ErrorNotice className="mb-6">{error}</ErrorNotice> : null}

      {countsFrom ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted">
            <p>
              {members.length}명 · 재이수 기준(-5점 이하){" "}
              <span className={clsx(atRisk > 0 && "font-semibold text-danger")}>{atRisk}명</span>
            </p>
            {manage && resetThrough ? (
              <RoundButton className="ml-auto" disabled={resetting} onClick={() => void askReset()}>
                {resetting ? "확인하는 중…" : "초기화"}
              </RoundButton>
            ) : null}
          </div>
          <ul className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-sm:grid-cols-2 max-sm:gap-2">
            {members.map(({ id, name, generation, points }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-label={`${name} 활동 점수 ${formatPoints(points.total)}점, 내역 보기`}
                  onClick={(event) => {
                    card.current = event.currentTarget;
                    setOpenId(id);
                  }}
                  className={clsx(
                    "flex min-h-16 w-full cursor-pointer items-center justify-between gap-2 rounded-card border bg-surface px-4 text-left transition-colors max-sm:px-3",
                    points.atRisk
                      ? "border-danger/40 hover:border-danger"
                      : "border-line hover:border-line-strong",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{name}</span>
                    <span className="block text-label text-muted">{generation}</span>
                  </span>
                  <span
                    className={clsx(
                      "shrink-0 font-semibold tabular-nums",
                      points.total === 0
                        ? "text-muted"
                        : points.total < 0
                          ? "text-danger"
                          : "text-green-800",
                    )}
                  >
                    {formatPoints(points.total)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyNotice>이 기간은 활동 점수를 세지 않습니다.</EmptyNotice>
      )}

      {opened ? (
        <CenterPeek
          label={`${opened.name} 활동 점수`}
          origin={() => card.current?.getBoundingClientRect()}
          onClose={() => setOpenId(null)}
          blend="fade"
          expandable={false}
          width="max-w-[44rem]"
          className="p-10 max-lg:p-8 max-sm:p-5 max-sm:pt-14"
        >
          <PointsPanel
            memberId={opened.id}
            name={opened.name}
            named
            points={opened.points}
            day={day}
            onChanged={router.refresh}
          />
        </CenterPeek>
      ) : null}
      {giving && countsFrom ? (
        <GivePointsEditor date={day} onSaved={router.refresh} onClose={() => setGiving(false)} />
      ) : null}
      {reset ? (
        <ConfirmDialog
          title="모두의 활동 점수를 0점으로 할까요?"
          confirmLabel="초기화"
          tone="danger"
          onCancel={() => setReset(null)}
          onConfirm={() => void runReset()}
        >
          {`점수가 있는 ${reset.count}명이 0점이 되고, 직접 준 점수 ${reset.events_removed}건은 삭제됩니다. ${reset.seasons.join(", ")} 시즌은 끝날 때까지 점수를 세지 않으며, 출결 기록은 그대로 남습니다. 관리자 페이지의 변경 기록에서 되돌릴 수 있습니다.`}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
