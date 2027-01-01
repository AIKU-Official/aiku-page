"use client";

import { type ReactNode, useState } from "react";

import { PdfField } from "@/components/edit/PdfField";
import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { TextField } from "@/components/ui/fields";
import { PencilIcon, UploadIcon } from "@/components/ui/icons";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { ONE_TALK_FILE, TALK_LIMITS } from "@/lib/studio/session-page";
import {
  emptyFieldsNotice,
  type KeptDraft,
  type RequiredField,
  TALK_KEYWORD_LIMITS,
} from "@/lib/studio/talk-draft";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";

import { useTalkForm } from "./use-talk-form";

/**
 * The presenter's form over any page that lists sessions (a session's own
 * page, the schedule): `openForm` with one of the member's own talks opens it,
 * `form` is rendered at the end of the page. What was typed and not saved is
 * there again when the same talk is reopened, unless the talk has changed since.
 */
export function useTalkUpload(
  sessions: ProgramSession[],
  onChange: (session: ProgramSession) => void,
): { openForm: (talkId: string | null) => void; form: ReactNode } {
  const [editing, setEditing] = useState<string | null>(null);
  const [stash, setStash] = useState<KeptDraft | null>(null);
  const session = sessions.find((row) => row.talks.some((talk) => talk.id === editing));
  const talk = session?.talks.find((row) => row.mine && row.id === editing);
  return {
    openForm: setEditing,
    form:
      session && talk ? (
        <TalkUpload
          key={talk.id}
          session={session}
          talk={talk}
          stash={stash}
          onStash={setStash}
          onChange={onChange}
          onClose={() => setEditing(null)}
        />
      ) : null,
  };
}

/** What the button that opens the form says: 업로드, then 수정 once there are slides. */
export function UploadLabel({ talk }: { talk: ProgramTalk }) {
  const Icon = talk.files.length ? PencilIcon : UploadIcon;
  return (
    <>
      <Icon className="size-4" />
      {talk.files.length ? "수정" : "업로드"}
    </>
  );
}

/**
 * The presenter's form for their talk, in a panel opened from its 업로드 (or
 * 수정) button: title, keywords and slides (one PDF), all required. 삭제 on a
 * PDF asks first; 저장 takes down the slides they removed, uploads the one they
 * picked and saves the rest, then closes; with a field empty the panel shakes in
 * red and names it. 초기화,
 * once confirmed, deletes the slides and clears the title and keywords, so
 * the button reads 업로드 again. A presenter does not delete their talk (an
 * admin can).
 */
function TalkUpload({
  session,
  talk,
  stash,
  onStash,
  onChange,
  onClose,
}: {
  session: ProgramSession;
  talk: ProgramTalk;
  stash: KeptDraft | null;
  onStash: (kept: KeptDraft | null) => void;
  onChange: (session: ProgramSession) => void;
  onClose: () => void;
}) {
  const {
    draft,
    update,
    missing,
    task,
    progress,
    error,
    setError,
    alarm,
    closing,
    titleInput,
    keywordInput,
    save,
    reset,
  } = useTalkForm({ talk, stash, onStash, onChange });
  const [confirmingReset, setConfirmingReset] = useState(false);
  const busy = task !== null || closing;
  const heading = talk.files.length ? "발표 수정" : "발표 업로드";

  const fieldError = (field: RequiredField, message: string) =>
    missing.includes(field) ? (
      <p className="text-small font-medium text-danger">{message}</p>
    ) : null;

  return (
    <CenterPeek
      label={heading}
      onClose={onClose}
      blend="focus"
      expandable={false}
      width="max-w-[640px]"
      alarm={alarm}
      closing={closing}
      // While slides go up the panel stays, as every editor's does: what goes wrong is said in it.
      hold={() => task !== null}
      className="p-8 max-sm:p-5"
    >
      <form
        noValidate
        aria-label="내 발표"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="grid gap-5"
      >
        <div>
          <h2 className="text-heading font-bold text-ink">{heading}</h2>
          <p className="mt-1 text-small font-semibold text-body tabular-nums">
            {session.title} · {formatDay(session.date)}
          </p>
          <p className="mt-1 text-small text-muted">
            제목, 키워드, 발표자료(PDF)를 모두 입력한 후 저장해 주세요. 키워드는 쉼표나 Enter로
            하나씩 입력합니다.
          </p>
        </div>
        <div className="grid gap-2">
          <TextField
            ref={titleInput}
            label="제목"
            value={draft.title}
            maxLength={TALK_LIMITS.title}
            placeholder="발표 제목"
            aria-invalid={missing.includes("title") || undefined}
            disabled={busy}
            onChange={(event) => update({ title: event.target.value })}
          />
          {fieldError("title", "제목을 입력해 주세요.")}
        </div>
        <div className="grid gap-2">
          <KeywordInput
            label="키워드"
            value={draft.keywords}
            onChange={(keywords) => update({ keywords })}
            limits={TALK_KEYWORD_LIMITS}
            placeholder="예: VLA, Robotics"
            invalid={missing.includes("keywords")}
            inputRef={keywordInput}
            disabled={busy}
          />
          {fieldError("keywords", "키워드를 하나 이상 입력해 주세요.")}
        </div>
        <div className="grid gap-2">
          <PdfField
            label="발표자료 (PDF)"
            saved={talk.files}
            drop={draft.drop}
            added={draft.added}
            limit={1}
            tooMany={ONE_TALK_FILE}
            disabled={busy}
            invalid={missing.includes("files")}
            onChange={update}
            onError={setError}
          />
          {fieldError("files", "발표자료를 PDF로 업로드해 주세요.")}
        </div>
        {missing.length ? (
          <ErrorNotice>{emptyFieldsNotice(missing)}</ErrorNotice>
        ) : error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : null}
        {/* As EditorPeek's bar: 저장 at the left, what empties the form at the right. */}
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="submit" size="sm" fullWidthOnMobile={false} disabled={busy}>
            {task === "save" ? progress : "저장"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            fullWidthOnMobile={false}
            disabled={busy}
            onClick={() => setConfirmingReset(true)}
          >
            {task === "reset" ? "초기화 중…" : "초기화"}
          </Button>
        </div>
      </form>
      {confirmingReset ? (
        <ConfirmDialog
          title="내 발표를 초기화하시겠습니까?"
          confirmLabel="초기화"
          tone="danger"
          onCancel={() => setConfirmingReset(false)}
          onConfirm={() => {
            setConfirmingReset(false);
            void reset();
          }}
        >
          업로드한 발표자료를 삭제하고 제목과 키워드를 비웁니다. 삭제한 발표자료는 복원할 수
          없습니다.
        </ConfirmDialog>
      ) : null}
    </CenterPeek>
  );
}
