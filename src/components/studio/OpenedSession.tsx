"use client";

import { useState } from "react";

import { addMyTalk } from "@/actions/session-talks";
import { ManageButton } from "@/components/edit/ManageButton";
import { SessionEditor } from "@/components/studio/edit/SessionEditor";
import { TalkEditor } from "@/components/studio/edit/TalkEditor";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { useCan } from "@/lib/ops/client";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { presentersWrite, talksOpen } from "@/lib/studio/session-page";

import { SessionFace } from "./SessionFace";
import { UploadLabel, useTalkUpload } from "./TalkUpload";
import { TrackPicker, useSessionTrack } from "./TrackPicker";

type OpenedProps = {
  slug: ProgramSlug;
  session: ProgramSession;
  now: string;
  /** The session as it stands after the member changed their talk. */
  onChange: (session: ProgramSession) => void;
  /** Reads the page again after an editor saved; `removed` when the session itself was deleted. */
  onEdited: (removed: boolean) => Promise<void>;
  /** Opened over the list of sessions rather than on its own page. */
  peek?: boolean;
};

/**
 * A session opened, over its list or on its own page, the one template of every program's sessions
 * (PROGRAMS.sessionPage). Where the run has tracks (Momentum), a choice of
 * track at the top narrows the page to that track's talks and where a talk
 * is added. Where members write the page (session_kinds
 * .members_write) its talks are listed, the member's own with a button on its
 * right that opens the form to fill it in (업로드, then 수정). Below the
 * talks is the button to add one, while talks are taken. Those who run the
 * program (sessions:write) have a pencil by the session's number and by each
 * talk, and add anyone's talk where a presenter adds their own.
 */
export function OpenedSession({
  slug,
  session,
  now,
  onChange,
  onEdited,
  peek = false,
}: OpenedProps) {
  const [track, chooseTrack] = useSessionTrack(slug, session, !peek);
  const { openForm, form } = useTalkUpload([session], onChange);
  const edits = useCan()("sessions:write");
  // What is being edited: the session, one of its talks, or a new talk.
  const [editing, setEditing] = useState<"session" | "talk" | ProgramTalk | null>(null);
  const written = presentersWrite(session);
  const noun = PROGRAMS[slug].lecture ? "강의" : "발표";

  // Once the slides are up, an editor's pencil changes them as the presenter's 수정 would.
  const aside = (talk: ProgramTalk) =>
    talk.mine && !(edits && talk.files.length) ? (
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
        picker={<TrackPicker session={session} track={track} onChoose={chooseTrack} />}
        aside={written ? aside : undefined}
        manage={
          edits
            ? (talk) => (
                <ManageButton kind="edit" label={`${noun} 수정`} onClick={() => setEditing(talk)} />
              )
            : undefined
        }
        action={
          edits ? (
            <ManageButton kind="edit" label="회차 수정" onClick={() => setEditing("session")} />
          ) : null
        }
      />
      {edits ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          className="mt-5 justify-self-start"
          onClick={() => setEditing("talk")}
        >
          {noun} 추가
        </Button>
      ) : null}
      {written && !edits ? (
        <AddTalk session={session} track={track} now={now} onChange={onChange} onAdded={openForm} />
      ) : null}
      {form}
      {editing === "session" ? (
        <SessionEditor
          session={{
            id: session.id,
            kind: PROGRAMS[slug].kind,
            title: session.title,
            number: session.number,
            date: session.date,
            until: session.until,
            note: session.note,
            season: session.season,
          }}
          onSaved={({ removed = false }) => onEdited(removed)}
          onClose={() => setEditing(null)}
        />
      ) : editing ? (
        <TalkEditor
          slug={slug}
          session={session}
          talk={editing === "talk" ? null : editing}
          track={track}
          onSaved={() => onEdited(false)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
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
