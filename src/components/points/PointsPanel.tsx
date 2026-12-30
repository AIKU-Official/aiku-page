"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { CheckboxField } from "@/components/ui/fields";
import { IconButton } from "@/components/ui/IconButton";
import { CloseIcon } from "@/components/ui/icons";
import { runOp, useCan } from "@/lib/ops/client";
import { formatPoints, RETAKE_THRESHOLD } from "@/lib/points/rules";
import type { ActivitySemester, PointEntry } from "@/lib/points/types";
import { formatDay } from "@/lib/time/days";
import { usePlanned } from "@/lib/ui/use-planned";

import { PointsValue } from "./PointsValue";

// Downloaded only by those who open it; members see this panel on their own profile.
const GivePointsEditor = dynamic(() =>
  import("./GivePointsEditor").then((module) => module.GivePointsEditor),
);

/**
 * A member's points of one period: the total, whether it is the 재이수 threshold, and
 * every entry. Those who may write give points here while the period counts them, and
 * take back an entry given by hand, from this member or from everyone it was given to.
 */
export function PointsPanel({
  memberId,
  name,
  named = false,
  points: activity,
  day,
  onChanged,
}: {
  memberId: string;
  name: string;
  /** Says whose they are, where that is not plain from the page. */
  named?: boolean;
  points: Omit<ActivitySemester, "sessions">;
  /** The day points given here begin with (pointsDay); null where the period counts none. */
  day: string | null;
  onChanged: () => void;
}) {
  const manage = useCan()("points:write");
  const removal = usePlanned<{ entry: PointEntry; count: number }>(onChanged);
  const taking = removal.plan;
  const [everyone, setEveryone] = useState(false);
  const [giving, setGiving] = useState(false);

  // How many it was given to is asked first, so that the question can offer them all.
  const ask = (entry: PointEntry) => {
    setEveryone(false);
    return removal.ask(async () => {
      const plan = await runOp<{ members: unknown[] }>("points.remove", {
        event: entry.event,
        dry_run: true,
      });
      return plan.ok ? { ok: true, data: { entry, count: plan.data.members.length } } : plan;
    });
  };
  const take = (entry: PointEntry) =>
    removal.run(() =>
      runOp("points.remove", {
        event: entry.event,
        ...(everyone ? {} : { members: [memberId] }),
      }),
    );

  return (
    // Fades out early as the panel shrinks back into the button, and in once
    // it has room, so nothing is cut off at the end of the motion.
    <div data-peek-panel-only className="grid gap-5">
      <div>
        <p className="text-label font-semibold tracking-[0.08em] text-muted uppercase">
          {named ? `${name} · ` : ""}
          {activity.semester} 활동 점수
        </p>
        <div className="flex items-center gap-2">
          <p className="mt-1 text-[2rem] leading-tight">
            <PointsValue points={activity.total} unit className="font-extrabold!" />
          </p>
          {manage && day ? (
            <ManageButton kind="add" label="활동 점수 부여" onClick={() => setGiving(true)} />
          ) : null}
        </div>
        {activity.atRisk ? (
          <p className="mt-2 rounded-control bg-danger-soft px-3 py-2 text-small text-danger">
            누적 활동 점수가 {RETAKE_THRESHOLD}점 이하로, 이 기간의 재이수 기준에 해당합니다.
          </p>
        ) : null}
      </div>
      {activity.entries.length ? (
        <ul className="divide-y divide-soft-line border-y border-soft-line">
          {activity.entries.map((entry, index) => (
            <li key={index} className="flex items-baseline gap-3 py-3">
              <span className="w-24 shrink-0 text-small text-muted tabular-nums max-sm:w-[5.75rem]">
                {entry.date ? formatDay(entry.date) : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{entry.title}</span>
                <span className="block text-small text-muted">{entry.label}</span>
              </span>
              <PointsValue points={entry.points} className="shrink-0" />
              {manage && entry.event ? (
                <IconButton
                  label={`${entry.title} 점수 취소`}
                  title="점수 취소"
                  className="-my-1.5 self-center"
                  disabled={removal.busy}
                  onClick={() => void ask(entry)}
                >
                  <CloseIcon className="size-4" />
                </IconButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-muted">이 기간의 활동 점수 기록이 없습니다.</p>
      )}
      {removal.error ? <ErrorNotice>{removal.error}</ErrorNotice> : null}
      <p className="text-label text-muted">
        점수는 두 시즌마다 0점으로 초기화됩니다.
        {manage ? null : " 기록에 오류가 있는 경우 운영자에게 문의해 주세요."}
      </p>
      {giving && day ? (
        <GivePointsEditor
          to={[{ ref: memberId, name, guest: false }]}
          date={day}
          onSaved={onChanged}
          onClose={() => setGiving(false)}
        />
      ) : null}
      {taking ? (
        <ConfirmDialog
          title="이 활동 점수를 취소하시겠습니까?"
          confirmLabel="점수 취소"
          tone="danger"
          onCancel={removal.cancel}
          onConfirm={() => void take(taking.entry)}
        >
          <p>
            {taking.entry.title} · {formatPoints(taking.entry.points)}점
          </p>
          {taking.count > 1 ? (
            <CheckboxField
              label={`함께 부여된 ${taking.count}명 모두 취소`}
              className="mt-3"
              checked={everyone}
              onChange={(event) => setEveryone(event.target.checked)}
            />
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
