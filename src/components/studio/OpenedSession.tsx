"use client";

import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { Button } from "@/components/ui/Button";
import { useCan } from "@/lib/ops/client";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { editableSession } from "@/lib/studio/session-edits";
import { presentersWrite } from "@/lib/studio/session-page";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/types";

import { AddTalk } from "./AddTalk";
import { SessionEditor } from "./edit/SessionEditor";
import { TalkEditor } from "./edit/TalkEditor";
import { SessionFace } from "./SessionFace";
import { UploadLabel, useTalkUpload } from "./TalkUpload";
import { TrackPicker } from "./TrackPicker";
import { useSessionTrack } from "./use-session-track";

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
        as={peek ? "h2" : "h1"}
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
          session={editableSession(slug, session)}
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
