"use client";

import clsx from "clsx";
import { type MouseEvent as ReactMouseEvent, useRef, useState } from "react";

import { getActivity } from "@/actions/activity";
import { PointsPeek } from "@/components/points/PointsPeek";
import { PointsValue } from "@/components/points/PointsValue";
import { CursorTip, useCursorPoint } from "@/components/ui/CursorTip";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { IconNote } from "@/components/ui/IconNote";
import { LockIcon } from "@/components/ui/icons";
import { StepButton } from "@/components/ui/StepButton";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES } from "@/lib/activity/calendar";
import { useMemberAccount } from "@/lib/auth/member";
import { useSignedInData } from "@/lib/auth/signed-in-data";
import { periodsOf } from "@/lib/points/period";
import { type ActivitySemester as Activity, type ActivitySession } from "@/lib/points/types";
import { pointsDay } from "@/lib/seasons/name";
import { formatDay } from "@/lib/time/days";
import { useToday } from "@/lib/time/use-today";

/**
 * The member's own attendance calendar and points, at the foot of their
 * profile's side column. Rendered only when the viewer is signed in as this
 * member; the records come from a server action that reads the member from
 * the session, so a public profile never carries them.
 */
export function MyActivity({ memberId, name }: { memberId: string; name: string }) {
  const account = useMemberAccount();
  const isMe = Boolean(account?.member && account.member.id === memberId);
  // The member themselves, or an admin (a current officer) looking at anyone.
  const allowed = isMe || Boolean(account?.admin);
  const [state, , reload] = useSignedInData(allowed ? memberId : null, (token) =>
    getActivity(token, memberId),
  );
  const ob = state.status === "ready" && state.data.ob;
  const semesters = state.status === "ready" ? state.data.semesters : [];
  const seasons = state.status === "ready" ? state.data.seasons : [];
  const today = useToday();
  // 0 is the newest semester; ">" moves towards it, "<" back in time.
  const [page, setPage] = useState(0);

  const activity = semesters[page];
  if (!allowed) return null;
  if (state.status === "error") {
    return (
      <section className="border-t border-soft-line pt-6" aria-label="내 출결과 활동 점수">
        <ErrorNotice>{state.message}</ErrorNotice>
      </section>
    );
  }
  // OB members are outside attendance and points, so they get no panel at all.
  if (ob) return null;
  if (!activity) return null;
  const period = periodsOf(seasons).find(({ label }) => label === activity.semester);
  return (
    <section className="grid gap-4 border-t border-soft-line pt-6" aria-label="내 출결과 활동 점수">
      {/* The period (two seasons) between its arrows, then a lock that says who sees this. */}
      <div className="flex items-center gap-1">
        <StepButton
          to="previous"
          label="이전 기간"
          disabled={page >= semesters.length - 1}
          onClick={() => setPage((value) => value + 1)}
        />
        <h3 className="text-center text-label font-semibold tracking-[0.04em] whitespace-nowrap text-muted">
          출결 · {activity.semester}
        </h3>
        <StepButton
          to="next"
          label="다음 기간"
          disabled={page === 0}
          onClick={() => setPage((value) => value - 1)}
        />
        <IconNote
          text={isMe ? "본인에게만 보입니다." : "운영자에게만 보입니다."}
          className="text-muted"
        >
          <LockIcon className="size-4" />
        </IconNote>
      </div>
      {activity.sessions.length ? (
        <AttendanceCalendar key={activity.semester} sessions={activity.sessions} />
      ) : (
        <p className="text-small text-muted">이 기간의 출결 기록이 없습니다.</p>
      )}
      <PointsButton
        memberId={memberId}
        name={name}
        activity={activity}
        day={period ? pointsDay(seasons, period.key, today) : null}
        onChanged={() => void reload()}
      />
    </section>
  );
}

/**
 * One square per session, in the order they were held: two sessions on the
 * same day are two squares, and days without a session have none.
 */
function AttendanceCalendar({ sessions }: { sessions: ActivitySession[] }) {
  const { point, follow, hide } = useCursorPoint();
  const [shown, setShown] = useState<number | null>(null);
  const show = (event: ReactMouseEvent<HTMLElement>, index: number) => {
    follow(event);
    setShown(index);
  };

  return (
    <div onMouseLeave={hide}>
      <ul className="flex flex-wrap gap-1" aria-label="출결 기록">
        {sessions.map((session, index) => (
          <li key={index}>
            <button
              type="button"
              aria-label={`${formatDay(session.date)} ${session.title}: ${ATTENDANCE_LABELS[session.status]}${session.reason ? `, ${session.reason}` : ""}`}
              onMouseEnter={(event) => show(event, index)}
              onMouseMove={(event) => show(event, index)}
              onClick={(event) => (point && shown === index ? hide() : show(event, index))}
              className={clsx(
                "block size-4 cursor-default rounded-[4px] outline-offset-1 hover:outline hover:outline-ink/40",
                ATTENDANCE_TONES[session.status],
              )}
            />
          </li>
        ))}
      </ul>
      {point && shown !== null ? (
        <CursorTip point={point} role="tooltip" className="grid max-w-64 gap-1 text-small">
          <SessionDetail session={sessions[shown]} />
        </CursorTip>
      ) : null}
    </div>
  );
}

/** What the session was, how it went, and why. */
function SessionDetail({ session }: { session: ActivitySession }) {
  return (
    <>
      <p className="text-label text-muted">
        {formatDay(session.date)} · {session.kindLabel}
      </p>
      <p className="font-semibold text-ink">{session.title}</p>
      <p className="flex items-center gap-1.5 text-body">
        <span
          className={clsx("size-2 shrink-0 rounded-[2px]", ATTENDANCE_TONES[session.status])}
          aria-hidden="true"
        />
        {ATTENDANCE_LABELS[session.status]}
        {session.reason ? <span className="text-muted">· {session.reason}</span> : null}
      </p>
    </>
  );
}

/** The total on a button that opens the entries. */
function PointsButton({
  memberId,
  name,
  activity,
  day,
  onChanged,
}: {
  memberId: string;
  name: string;
  activity: Activity;
  /** The day points given here begin with; null where the period counts none. */
  day: string | null;
  onChanged: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 items-center justify-between rounded-control border border-line bg-surface px-4 text-small font-semibold text-ink transition-colors hover:border-line-strong hover:bg-surface-soft"
      >
        활동 점수 내역
        <PointsValue points={activity.total} unit />
      </button>
      {open ? (
        <PointsPeek
          origin={() => button.current?.getBoundingClientRect()}
          originRadius="10px"
          onClose={() => setOpen(false)}
          memberId={memberId}
          name={name}
          points={activity}
          day={day}
          onChanged={onChanged}
        />
      ) : null}
    </>
  );
}
