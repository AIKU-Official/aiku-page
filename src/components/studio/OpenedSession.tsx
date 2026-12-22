"use client";

import clsx from "clsx";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { addMyTalk } from "@/actions/session-talks";
import { getMyReviews } from "@/actions/studio";
import { controlBoxClassName } from "@/components/admin/ui";
import { useDismiss } from "@/components/layout/header-menu";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { ChevronDownIcon } from "@/components/ui/icons";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { formatDay } from "@/lib/activity/calendar";
import { currentAccessToken, useSignedInData } from "@/lib/auth/signed-in-data";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import type { ProgramSlug } from "@/lib/studio/programs";
import { useReviewAutosave, type ReviewSaveState } from "@/lib/studio/review-autosave";
import {
  NO_REVIEW,
  presentersWrite,
  REVIEW_MAX_LENGTH,
  reviewsOpen,
  talksOpen,
  type MyReviews,
  type ReviewSnapshot,
} from "@/lib/studio/session-page";
import { todayInKorea } from "@/lib/studio/timeline";

import { SessionFace } from "./SessionFace";
import { UploadLabel, useTalkUpload } from "./TalkUpload";
import { TrackPicker, useSessionTrack } from "./TrackPicker";

type OpenedProps = {
  slug: ProgramSlug;
  session: ProgramSession;
  now: string;
  memberId: string;
  /** The session as it stands after the member changed their talk. */
  onChange: (session: ProgramSession) => void;
};

/**
 * A session on its own page, the one template of every program's sessions
 * (PROGRAMS.sessionPage). Where the run has tracks (Momentum), a choice of
 * track at the top narrows the page to that track's talks, its reviews and
 * where a talk is added. Where members write the page (session_kinds
 * .members_write) its talks are listed, the member's own with a button on its
 * right that opens the form to fill it in (업로드, then 수정). Below the
 * talks: one large review box whose top picks the talk it is about; every
 * talk's review is saved as it is typed, and switching keeps each where it
 * was. Then the button to add a talk, while talks are taken.
 */
export function OpenedSession(props: OpenedProps) {
  const [track, chooseTrack] = useSessionTrack(props.slug, props.session);
  const picker = <TrackPicker session={props.session} track={track} onChoose={chooseTrack} />;
  if (!presentersWrite(props.session)) {
    const { slug, session, now } = props;
    return (
      <SessionFace slug={slug} session={session} now={now} opened track={track} picker={picker} />
    );
  }
  return <WrittenSession {...props} track={track} picker={picker} />;
}

function WrittenSession({
  slug,
  session,
  now,
  memberId,
  onChange,
  track,
  picker,
}: OpenedProps & { track: string | null; picker: ReactNode }) {
  const open = reviewsOpen(session, now);
  const [reviews] = useSignedInData(open ? memberId : null, (accessToken) =>
    getMyReviews(accessToken, session.id),
  );
  const { openForm, form } = useTalkUpload([session], onChange);

  const aside = (talk: ProgramTalk) =>
    talk.mine ? (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => openForm(talk.id)}
        className="gap-1.5"
      >
        <UploadLabel talk={talk} />
      </Button>
    ) : null;

  return (
    <>
      <SessionFace
        slug={slug}
        session={session}
        now={now}
        opened
        track={track}
        picker={picker}
        aside={aside}
      />
      {/* Its own section: a heavier rule than the hairlines between talks, and more room, so it does not read as one more talk. */}
      <section className="mt-14 grid grid-cols-1 gap-4 border-t-2 border-line-strong pt-12 max-sm:mt-10 max-sm:pt-9">
        <div>
          <h2 className="text-heading font-bold text-ink">리뷰</h2>
          <p className="mt-1 text-small text-muted">
            {open
              ? "리뷰할 발표를 골라 적어 주시면 쓰는 대로 자동 저장되고, 좋은 리뷰는 평가를 거쳐 활동 점수를 받을 수 있습니다."
              : `리뷰는 이 회차 당일인 ${formatDay(session.date)}부터 쓸 수 있습니다.`}
          </p>
        </div>
        {!open ? null : reviews.status === "loading" ? (
          <p role="status" className="text-small text-muted">
            리뷰를 불러오는 중입니다…
          </p>
        ) : reviews.status === "error" ? (
          <ErrorNotice>{reviews.message}</ErrorNotice>
        ) : reviews.status === "ready" ? (
          <Reviews session={session} track={track} memberId={memberId} mine={reviews.data} />
        ) : null}
      </section>
      <AddTalk session={session} track={track} now={now} onChange={onChange} onAdded={openForm} />
      {form}
    </>
  );
}

/**
 * What a review box is about: a talk (with its track's id in a run with
 * tracks), or (talkId null) the whole session, kept from Notion.
 */
type ReviewTarget = {
  key: string;
  talkId: string | null;
  track: string | null;
  name: string;
  detail: string;
};

const speakerNames = (talk: ProgramTalk) => talk.speakers.map((speaker) => speaker.name).join(", ");

/**
 * The member's reviews of this session in one box, its top a list of what to
 * review: every talk but their own (those of the chosen `track` when one is
 * chosen), and the whole session when they reviewed it on Notion. Every box
 * stays mounted and only the chosen one shows, so each keeps saving and
 * resumes where it was, whatever track is shown.
 */
function Reviews({
  session,
  track,
  memberId,
  mine,
}: {
  session: ProgramSession;
  track: string | null;
  memberId: string;
  mine: MyReviews;
}) {
  const targets: ReviewTarget[] = [
    ...session.talks
      .filter((talk) => !talk.mine)
      .map((talk) => ({
        key: talk.id,
        talkId: talk.id,
        track: talk.track?.id ?? null,
        // A talk whose speakers are not on the roster is named by its title.
        name: speakerNames(talk) || talk.title || "발표자 미정",
        detail: [talk.track?.label, speakerNames(talk) ? talk.title || "제목 없음" : null]
          .filter(Boolean)
          .join(" · "),
      })),
    ...(mine.session
      ? [
          {
            key: "session",
            talkId: null,
            track: null,
            name: "백업 리뷰",
            detail: "Notion에서 작성된 리뷰",
          },
        ]
      : []),
  ];
  // The chosen track's talks, and the whole session's review, which is of every track.
  const choices = targets.filter(
    (target) => !track || target.talkId === null || target.track === track,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [written, setWritten] = useState<Record<string, boolean>>({});
  const onWritten = useCallback(
    (key: string, value: boolean) =>
      setWritten((all) => (all[key] === value ? all : { ...all, [key]: value })),
    [],
  );
  if (!targets.length) {
    return <p className="text-small text-muted">리뷰를 쓸 다른 발표가 아직 없습니다.</p>;
  }
  const current: ReviewTarget | undefined =
    choices.find((target) => target.key === chosen) ?? choices[0];
  const savedOf = (target: ReviewTarget) =>
    (target.talkId ? mine.talks[target.talkId] : mine.session) ?? NO_REVIEW;

  return (
    <div>
      {current ? null : (
        <p className="text-small text-muted">이 트랙에는 리뷰를 쓸 다른 발표가 아직 없습니다.</p>
      )}
      {targets.map((target) => (
        <ReviewEditor
          key={target.key}
          hidden={target.key !== current?.key}
          sessionId={session.id}
          talkId={target.talkId}
          memberId={memberId}
          saved={savedOf(target)}
          label={target.talkId ? `${target.name} 발표 리뷰` : "회차 리뷰"}
          placeholder={
            target.talkId ? "이 발표에서 배운 점, 궁금한 점, 좋았던 점을 적어 주세요." : undefined
          }
          onWritten={(value) => onWritten(target.key, value)}
          top={
            target.key === current?.key ? (
              <ReviewPicker
                targets={choices}
                current={current}
                written={(key) =>
                  written[key] ??
                  Boolean(savedOf(targets.find((target) => target.key === key)!).body.trim())
                }
                onChoose={setChosen}
              />
            ) : null
          }
        />
      ))}
    </div>
  );
}

/** The top of the review box: what it is about, and on a click the list to switch to another. */
function ReviewPicker({
  targets,
  current,
  written,
  onChoose,
}: {
  targets: ReviewTarget[];
  current: ReviewTarget;
  written: (key: string) => boolean;
  onChoose: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  useDismiss(open, setOpen, root);

  return (
    // Floats over the top of the box, inset from its edge: frosted glass like
    // the site header (the blur on a pseudo-element, as there), so a long
    // review scrolled up passes faintly behind it.
    <div ref={root} className="absolute inset-x-2.5 top-2.5 z-10">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`리뷰할 발표: ${current.name}`}
        onClick={() => setOpen((value) => !value)}
        className={clsx(
          "relative isolate flex w-full cursor-pointer items-center gap-3 rounded-control border border-line/70 px-3.5 py-2.5 text-left",
          // Lifted a little: a soft shadow below (no light edge, which glows on the dark theme).
          "shadow-[0_1px_2px_rgb(29_29_29/0.04),0_6px_16px_rgb(29_29_29/0.055)] transition-[box-shadow,border-color,transform] duration-200",
          // Thin frosted glass: the text under it stays faintly readable.
          "before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-surface/45 before:backdrop-blur-[3px] before:backdrop-saturate-150 before:transition-colors",
          "hover:-translate-y-px hover:border-line-strong hover:shadow-[0_2px_4px_rgb(29_29_29/0.05),0_10px_22px_rgb(29_29_29/0.08)] hover:before:bg-surface/60",
          "focus-visible:border-green-500 focus-visible:outline-none",
          open && "border-line-strong before:bg-surface/60",
        )}
      >
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="shrink-0 font-bold text-ink">{current.name}</span>
          <span className="truncate text-small text-body">{current.detail}</span>
        </span>
        <span className="shrink-0 text-small font-semibold text-body max-sm:hidden">
          발표 바꾸기
        </span>
        <ChevronDownIcon
          className={clsx("size-4 shrink-0 text-body transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="리뷰할 발표"
          className="absolute inset-x-0 top-full z-20 mt-1.5 grid gap-0.5 rounded-card border border-line/80 bg-surface/90 p-1.5 shadow-[0_12px_32px_rgb(29_29_29/0.12)] backdrop-blur-md"
        >
          {targets.map((target) => (
            <li key={target.key}>
              <button
                type="button"
                role="option"
                aria-selected={target.key === current.key}
                onClick={() => {
                  onChoose(target.key);
                  setOpen(false);
                }}
                className={clsx(
                  "flex w-full cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 text-left transition-colors hover:bg-surface-soft",
                  target.key === current.key && "bg-surface-soft",
                )}
              >
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold text-ink">{target.name}</span>
                  <span className="truncate text-small text-muted">{target.detail}</span>
                </span>
                <span
                  className={clsx(
                    "shrink-0 text-small",
                    written(target.key) ? "font-semibold text-green-800" : "text-muted",
                  )}
                >
                  {written(target.key) ? "작성 완료" : "미작성"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// The review ----------------------------------------------------------------------

/**
 * One review box, saved as it is typed: of a talk, or (`talkId` null) of the
 * whole session. `top` goes inside the box above the text (the picker);
 * `onWritten` hears whether it holds any text.
 */
function ReviewEditor({
  sessionId,
  talkId,
  memberId,
  saved,
  label,
  placeholder,
  hidden = false,
  top,
  onWritten,
}: {
  sessionId: string;
  talkId: string | null;
  memberId: string;
  saved: ReviewSnapshot;
  label: string;
  placeholder?: string;
  hidden?: boolean;
  top?: ReactNode;
  onWritten?: (written: boolean) => void;
}) {
  const { text, setText, state, resolve } = useReviewAutosave({
    sessionId,
    talkId,
    memberId,
    saved,
  });
  const written = text.trim() !== "";
  useEffect(() => onWritten?.(written), [written, onWritten]);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  return (
    <div className="grid grid-cols-1 gap-2" hidden={hidden}>
      {/* White, its edges shaded inward so the writing area looks pressed into the page. */}
      <div
        className={clsx(
          controlBoxClassName,
          "relative px-0 py-0 shadow-[inset_0_2px_6px_rgb(29_29_29/0.08),inset_0_0_2px_rgb(29_29_29/0.05)]",
          "focus-within:shadow-[inset_0_2px_6px_rgb(29_29_29/0.08),inset_0_0_2px_rgb(29_29_29/0.05),0_0_0_3px_rgb(33_208_129/0.14)]",
        )}
      >
        {top}
        <div
          ref={setScroller}
          className={clsx(
            "flex h-[24.5rem] min-h-72 resize-y flex-col overflow-y-auto rounded-control px-3 pb-2.5",
            // Room for the floating picker over the top; scrolled text passes under
            // it. A clear top border as deep as the picker's inset clips the text at
            // the picker's top edge, so none shows in the gap above it.
            top ? "border-t-[0.625rem] border-transparent pt-[4.125rem]" : "pt-2.5",
          )}
        >
          <RichTextEditor
            label={label}
            value={text}
            onChange={setText}
            limit={REVIEW_MAX_LENGTH}
            placeholder={placeholder}
            scroller={scroller}
          />
        </div>
      </div>
      <SaveLine state={state} />
      {state.kind === "conflict" ? (
        <ErrorNotice
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => resolve("theirs", state.theirs)}
              >
                저장된 리뷰 불러오기
              </Button>
              <Button type="button" size="sm" onClick={() => resolve("mine", state.theirs)}>
                지금 쓴 내용으로 저장
              </Button>
            </>
          }
        >
          다른 창이나 기기에서 이 리뷰를 더 나중에 저장했습니다. 지금 보이는 내용은 아직 저장되지
          않았습니다. 어느 쪽을 남길지 골라 주세요.
        </ErrorNotice>
      ) : null}
    </div>
  );
}

const timeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const dayTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "오후 7:42:13" today, "12월 3일 오후 9:10" before. */
function savedAt(iso: string) {
  const at = new Date(iso);
  return todayInKorea(at) === todayInKorea() ? timeFormat.format(at) : dayTimeFormat.format(at);
}

/** How saving stands, under the box: quiet while it goes well, red when it cannot. */
function SaveLine({ state }: { state: ReviewSaveState }) {
  const [message, failing] = (() => {
    switch (state.kind) {
      case "saved":
        return [
          state.at ? `저장됨 · ${savedAt(state.at)}` : "쓰기 시작하면 자동으로 저장됩니다.",
          false,
        ];
      case "saving":
        return ["저장하는 중…", false];
      case "offline":
        return [
          "연결이 끊겼습니다. 쓴 내용은 이 기기에 보관하고, 다시 연결되면 바로 저장합니다.",
          true,
        ];
      case "signedOut":
        return [
          "로그인이 풀렸습니다. 쓴 내용은 이 기기에 보관돼 있어, 다시 로그인하면 이어서 저장됩니다.",
          true,
        ];
      case "error":
        return [state.message, true];
      case "conflict":
        return ["저장을 멈췄습니다.", true];
    }
  })();
  return (
    <p aria-live="polite" className={clsx("text-small", failing ? "text-danger" : "text-muted")}>
      {message}
    </p>
  );
}

// The presenter's own talk ---------------------------------------------------------

/**
 * For a member who gives no talk here, while talks are taken: adding
 * themselves as a presenter, asked once more since a presenter's talk is not
 * deleted here. In a run with tracks the talk goes in a track, the one shown
 * (`track`) unless they pick another in the question. The talk then gets its
 * own row, with its form.
 */
function AddTalk({
  session,
  track,
  now,
  onChange,
  onAdded,
}: {
  session: ProgramSession;
  track: string | null;
  now: string;
  onChange: (session: ProgramSession) => void;
  onAdded: (talkId: string | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The track the talk goes in, asked in the question; null in a run without tracks.
  const [into, setInto] = useState<string | null>(null);

  if (session.talks.some((talk) => talk.mine) || !talksOpen(session, now)) return null;

  const ask = () => {
    setInto(track ?? session.tracks[0]?.id ?? null);
    setConfirming(true);
  };

  const add = async () => {
    setAdding(true);
    setError(null);
    const result = await addMyTalk({
      accessToken: await currentAccessToken(),
      sessionId: session.id,
      trackId: into,
    });
    setAdding(false);
    if (result.ok) {
      onAdded(result.data.talks.find((talk) => talk.mine)?.id ?? null);
      onChange(result.data);
    } else setError(result.message);
  };

  return (
    <section className="grid gap-3 border-t border-soft-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-small text-muted">
          이 회차에 발표한다면 발표자로 나를 추가하고 제목, 키워드, 발표자료(PDF)를 채워 주세요.
        </p>
        <Button type="button" variant="secondary" size="sm" disabled={adding} onClick={ask}>
          {adding ? "추가하는 중…" : "내 발표 추가"}
        </Button>
      </div>
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      {confirming ? (
        <ConfirmDialog
          title="이 회차 발표자로 나를 추가할까요?"
          confirmLabel="발표자로 추가"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void add();
          }}
        >
          발표 목록에 내 이름이 올라가고, 제목과 키워드, 발표자료를 채울 수 있습니다. 잘못
          추가했다면 운영진에게 알려 주세요.
          {session.tracks.length ? (
            <span className="mt-4 grid gap-2">
              <span className="text-small font-semibold text-ink">발표할 트랙</span>
              <span role="group" aria-label="발표할 트랙" className="flex flex-wrap gap-2">
                {session.tracks.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    aria-pressed={into === row.id}
                    title={row.name}
                    onClick={() => setInto(row.id)}
                    className={filterChipClassName(into === row.id)}
                  >
                    {row.label}
                  </button>
                ))}
              </span>
            </span>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
