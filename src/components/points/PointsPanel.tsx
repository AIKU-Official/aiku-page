"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import { useState } from "react";

import type { ActivitySemester, PointEntry } from "@/actions/activity";
import { Checkbox } from "@/components/admin/ui";
import { ManageButton } from "@/components/edit/ManageButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { CloseIcon } from "@/components/ui/icons";
import { formatPoints } from "@/lib/activity/calendar";
import { runOp, useCan } from "@/lib/ops/client";
import { useToday } from "@/lib/studio/use-today";

// Downloaded only by those who open it; members see this panel on their own profile.
const GivePointsEditor = dynamic(() =>
  import("./GivePointsEditor").then((module) => module.GivePointsEditor),
);

/**
 * A member's points of one period: the total, whether it is the 재이수 threshold, and
 * every entry. Those who may write take back an entry given by hand here, from
 * this member or from everyone it was given to.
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
  /** The day points given here begin with, when it is not today. */
  day?: string;
  onChanged: () => void;
}) {
  const manage = useCan()("points:write");
  const [taking, setTaking] = useState<{ entry: PointEntry; count: number } | null>(null);
  const [everyone, setEveryone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [giving, setGiving] = useState(false);
  const today = useToday();

  // How many it was given to is asked first, so that the question can offer them all.
  const ask = async (entry: PointEntry) => {
    setBusy(entry.event);
    setError(null);
    const plan = await runOp<{ members: unknown[] }>("points.remove", {
      event: entry.event,
      dry_run: true,
    });
    setBusy(null);
    if (!plan.ok) return setError(plan.message);
    setEveryone(false);
    setTaking({ entry, count: plan.data.members.length });
  };
  const take = async (entry: PointEntry) => {
    setTaking(null);
    setBusy(entry.event);
    const result = await runOp("points.remove", {
      event: entry.event,
      ...(everyone ? {} : { members: [memberId] }),
    });
    setBusy(null);
    if (!result.ok) return setError(result.message);
    onChanged();
  };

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
          <p
            className={clsx(
              "mt-1 text-[2rem] leading-tight font-extrabold tabular-nums",
              activity.total < 0 ? "text-danger" : "text-ink",
            )}
          >
            {formatPoints(activity.total)}점
          </p>
          {manage ? (
            <ManageButton kind="add" label="활동 점수 부여" onClick={() => setGiving(true)} />
          ) : null}
        </div>
        {activity.atRisk ? (
          <p className="mt-2 rounded-control bg-danger-soft px-3 py-2 text-small text-danger">
            누적 활동 점수가 -5점 이하라 이번 기간의 재이수 기준에 해당합니다.
          </p>
        ) : null}
      </div>
      {activity.entries.length ? (
        <ul className="divide-y divide-soft-line border-y border-soft-line">
          {activity.entries.map((entry, index) => (
            <li key={index} className="flex items-baseline gap-3 py-3">
              <span className="w-12 shrink-0 text-small text-muted tabular-nums">
                {entry.date ? entry.date.slice(5).replace("-", "/") : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{entry.title}</span>
                <span className="block text-small text-muted">{entry.label}</span>
              </span>
              <span
                className={clsx(
                  "shrink-0 font-semibold tabular-nums",
                  entry.points < 0 ? "text-danger" : "text-green-800",
                )}
              >
                {formatPoints(entry.points)}
              </span>
              {manage && entry.event ? (
                <button
                  type="button"
                  aria-label={`${entry.title} 점수 취소`}
                  title="점수 취소"
                  disabled={busy !== null}
                  onClick={() => void ask(entry)}
                  className="-my-1.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center self-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink disabled:cursor-default disabled:opacity-50"
                >
                  <CloseIcon className="size-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-muted">이 기간의 활동 점수 기록이 없습니다.</p>
      )}
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      <p className="text-label text-muted">
        점수는 두 시즌(한 학기)마다 0점으로 초기화됩니다.
        {manage ? null : " 기록에 오류가 있는 경우 운영진에게 문의해 주세요."}
      </p>
      {giving ? (
        <GivePointsEditor
          to={[{ ref: memberId, name, guest: false }]}
          date={day ?? today}
          onSaved={onChanged}
          onClose={() => setGiving(false)}
        />
      ) : null}
      {taking ? (
        <ConfirmDialog
          title="이 활동 점수를 취소하시겠습니까?"
          confirmLabel="점수 취소"
          tone="danger"
          onCancel={() => setTaking(null)}
          onConfirm={() => void take(taking.entry)}
        >
          <p>
            {taking.entry.title} · {formatPoints(taking.entry.points)}점
          </p>
          {taking.count > 1 ? (
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-body">
              <Checkbox
                checked={everyone}
                onChange={(event) => setEveryone(event.target.checked)}
              />
              함께 부여된 {taking.count}명 모두 취소
            </label>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
