"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import {
  addMyTalkFile,
  removeMyTalkFile,
  requestTalkUpload,
  resetMyTalk,
  saveMyTalk,
} from "@/actions/session-talks";
import { fieldLabelClassName, TextField } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { PencilIcon, UploadIcon } from "@/components/ui/icons";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { formatDay } from "@/lib/activity/calendar";
import type { ActionResult } from "@/lib/actions/result";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { fileExtension, MAX_PRESENTATION_BYTES, putUpload } from "@/lib/storage/keys";
import { storageDownloadUrl } from "@/lib/storage/public-url";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { ONE_TALK_FILE, TALK_LIMITS } from "@/lib/studio/session-page";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";
import { isPhone } from "@/lib/ui/viewport";

const KEYWORD_LIMITS = { max: TALK_LIMITS.keywords, length: TALK_LIMITS.keyword };

/**
 * The presenter's form over any page that lists sessions (a session's own
 * page, the schedule): `openForm` with one of the member's own talks opens it,
 * `form` is rendered at the end of the page. What was typed and not saved is
 * there again when the same talk is reopened.
 */
export function useTalkUpload(
  sessions: ProgramSession[],
  onChange: (session: ProgramSession) => void,
): { openForm: (talkId: string | null) => void; form: ReactNode } {
  const [editing, setEditing] = useState<string | null>(null);
  const [stash, setStash] = useState<TalkDraft | null>(null);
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
          stash={stash?.talkId === talk.id ? stash : null}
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

/** "820KB", "3.4MB". */
const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))}KB`
    : `${(bytes / 1024 / 1024).toFixed(1)}MB`;

/**
 * What the presenter has typed in their talk's form and not saved: its title
 * and keywords, the saved slides they took down (`drop`) and the new one
 * picked (`added`), which goes up on 저장. Kept when the form is closed unsaved,
 * so opening it again picks up there.
 */
type TalkDraft = {
  talkId: string;
  title: string;
  keywords: KeywordDraft;
  drop: string[];
  added: File[];
};

const draftOf = (talk: ProgramTalk): TalkDraft => ({
  talkId: talk.id,
  title: talk.title,
  keywords: keywordDraft(talk.keywords),
  drop: [],
  added: [],
});

type Required = "title" | "keywords" | "files";
const REQUIRED_LABELS: Record<Required, string> = {
  title: "제목",
  keywords: "키워드",
  files: "발표자료",
};
/** The same, with the object particle it takes when it ends the list. */
const REQUIRED_OBJECTS: Record<Required, string> = {
  title: "제목을",
  keywords: "키워드를",
  files: "발표자료를",
};

/** What one empty field asks for alone; several are all "채워". */
const REQUIRED_VERBS: Record<Required, string> = {
  title: "적어",
  keywords: "넣어",
  files: "올려",
};

/** "제목, 키워드, 발표자료를", "제목을". */
const missingList = (fields: Required[]) =>
  [
    ...fields.slice(0, -1).map((field) => REQUIRED_LABELS[field]),
    REQUIRED_OBJECTS[fields.at(-1)!],
  ].join(", ");

/** The fields still empty: a talk is saved with a title, a keyword and a PDF at least. */
function missingOf(draft: TalkDraft, kept: number): Required[] {
  return [
    ...(draft.title.trim() ? [] : (["title"] as const)),
    ...(draftKeywords(draft.keywords, KEYWORD_LIMITS).length ? [] : (["keywords"] as const)),
    ...(kept + draft.added.length ? [] : (["files"] as const)),
  ];
}

/** Uploads one PDF of a talk straight to storage, then lists it under the talk. */
async function uploadTalkFile(
  accessToken: string,
  talkId: string,
  file: File,
): Promise<ActionResult<ProgramSession>> {
  const request = await requestTalkUpload({
    accessToken,
    talkId,
    name: file.name,
    size: file.size,
  });
  if (!request.ok) return request;
  const sent = await putUpload(request.data, file).then(
    () => true,
    () => false,
  );
  if (!sent) return { ok: false, message: `${file.name}을 올리지 못했습니다. 다시 시도해주세요.` };
  return addMyTalkFile({
    accessToken,
    talkId,
    path: request.data.path,
    name: file.name,
    bytes: file.size,
  });
}

/**
 * The presenter's form for their talk, in a panel opened from its 업로드 (or
 * 수정) button: title, keywords and slides (one PDF), all required. 내리기
 * asks first; 저장 takes down the slides they removed, uploads the one they picked and saves the rest, then
 * closes; with a field empty the panel shakes in red and names it. 초기화,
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
  stash: TalkDraft | null;
  onStash: (draft: TalkDraft | null) => void;
  onChange: (session: ProgramSession) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TalkDraft>(() => stash ?? draftOf(talk));
  // Which action runs; its button shows the progress and the form's buttons wait meanwhile.
  const [task, setTask] = useState<"save" | "reset" | null>(null);
  const [progress, setProgress] = useState("저장하는 중…");
  const [error, setError] = useState<string | null>(null);
  // After a refused save the empty fields stay red until filled.
  const [tried, setTried] = useState(false);
  const [alarm, setAlarm] = useState(0);
  const [closing, setClosing] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  // The PDF whose 내리기 was pressed, until that is confirmed.
  const [removing, setRemoving] = useState<{
    name: string;
    saved: boolean;
    remove: () => void;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const keywordInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = task !== null;

  useEffect(() => onStash(draft), [draft, onStash]);
  useEffect(() => {
    // The cursor in the title once the panel is open (not on phones, where the keyboard would cover it).
    if (isPhone()) return;
    const frame = window.requestAnimationFrame(() => titleInput.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const kept = talk.files.filter((file) => !draft.drop.includes(file.id));
  const missing = tried ? missingOf(draft, kept.length) : [];
  const empty = !talk.title && !talk.keywords.length && !talk.files.length;
  const update = (change: Partial<TalkDraft>) => setDraft((current) => ({ ...current, ...change }));

  const pick = (files: FileList | null) => {
    setError(null);
    const picked = [...(files ?? [])];
    for (const file of picked) {
      if (fileExtension(file.name) !== ".pdf") return setError("발표자료는 PDF로 올려주세요.");
      if (file.size > MAX_PRESENTATION_BYTES) {
        return setError(
          `${file.name}이 너무 큽니다. (최대 ${Math.round(MAX_PRESENTATION_BYTES / 1024 / 1024)}MB)`,
        );
      }
    }
    if (kept.length + draft.added.length + picked.length > 1) return setError(ONE_TALK_FILE);
    update({ added: [...draft.added, ...picked] });
  };

  const save = async () => {
    // What is still typed in the keywords is saved as one, and shown as a pill.
    const keywords = draftKeywords(draft.keywords, KEYWORD_LIMITS);
    const next = { ...draft, keywords: keywordDraft(keywords) };
    setDraft(next);
    setError(null);
    const empties = missingOf(next, kept.length);
    if (empties.length) {
      setTried(true);
      setAlarm((count) => count + 1);
      if (empties[0] === "title") titleInput.current?.focus();
      else if (empties[0] === "keywords") keywordInput.current?.focus();
      return;
    }
    setTask("save");
    setProgress("저장하는 중…");
    const accessToken = await currentAccessToken();
    let latest: ProgramSession | null = null;
    let failed: string | null = null;
    let sent = 0;
    for (const fileId of next.drop) {
      const result = await removeMyTalkFile({ accessToken, fileId });
      if (!result.ok) {
        failed = result.message;
        break;
      }
      latest = result.data;
    }
    for (const file of failed ? [] : next.added) {
      setProgress("올리는 중…");
      const result = await uploadTalkFile(accessToken, talk.id, file);
      if (!result.ok) {
        failed = result.message;
        break;
      }
      latest = result.data;
      sent += 1;
    }
    if (!failed) {
      setProgress("저장하는 중…");
      const result = await saveMyTalk({
        accessToken,
        talkId: talk.id,
        title: next.title,
        keywords,
      });
      if (result.ok) latest = result.data;
      else failed = result.message;
    }
    setTask(null);
    if (latest) onChange(latest);
    if (failed) {
      // What went through is saved; what did not stays in the form to try again.
      const now = latest?.talks.find((row) => row.id === talk.id);
      setDraft({
        ...next,
        drop: now ? next.drop.filter((id) => now.files.some((file) => file.id === id)) : next.drop,
        added: next.added.slice(sent),
      });
      setError(failed);
      return;
    }
    onStash(null);
    setClosing(true);
  };

  const reset = async () => {
    setConfirmingReset(false);
    setError(null);
    if (!empty) {
      setTask("reset");
      const result = await resetMyTalk({
        accessToken: await currentAccessToken(),
        talkId: talk.id,
      });
      setTask(null);
      if (!result.ok) return setError(result.message);
      onChange(result.data);
    }
    setTried(false);
    setDraft({ ...draftOf(talk), title: "", keywords: keywordDraft([]), drop: [], added: [] });
  };

  const fieldError = (field: Required, message: string) =>
    missing.includes(field) ? (
      <p className="text-small font-medium text-danger">{message}</p>
    ) : null;

  return (
    <CenterPeek
      label={talk.files.length ? "발표 수정" : "발표 업로드"}
      onClose={onClose}
      blend="focus"
      expandable={false}
      width="max-w-[640px]"
      alarm={alarm}
      closing={closing}
      className="p-8 max-sm:p-5 max-sm:pt-14"
    >
      <form
        noValidate
        aria-label="내 발표"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void save();
        }}
        className="grid gap-5"
      >
        <div>
          <h2 className="text-heading font-bold text-ink">
            {talk.files.length ? "발표 수정" : "발표 업로드"}
          </h2>
          <p className="mt-1 text-small font-semibold text-body tabular-nums">
            {session.title} · {formatDay(session.date)}
          </p>
          <p className="mt-1 text-small text-muted">
            제목, 키워드, 발표자료(PDF)를 모두 채워 저장해 주세요. 키워드는 쉼표나 Enter로 하나씩
            넣습니다.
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
          {fieldError("title", "제목을 적어 주세요.")}
        </div>
        <div className="grid gap-2">
          <KeywordInput
            label="키워드"
            value={draft.keywords}
            onChange={(keywords) => update({ keywords })}
            limits={KEYWORD_LIMITS}
            placeholder="예: VLA, Robotics"
            invalid={missing.includes("keywords")}
            inputRef={keywordInput}
            disabled={busy}
          />
          {fieldError("keywords", "키워드를 하나 이상 넣어 주세요.")}
        </div>
        <div className="grid gap-2">
          <span className={fieldLabelClassName}>발표자료 (PDF)</span>
          {kept.length || draft.added.length ? (
            <ul className="grid gap-1.5">
              {kept.map((file) => (
                <FileRow
                  key={file.id}
                  name={file.name}
                  href={storageDownloadUrl(file.path, file.name)}
                  size={file.bytes}
                  disabled={busy}
                  onRemove={() =>
                    setRemoving({
                      name: file.name,
                      saved: true,
                      remove: () => update({ drop: [...draft.drop, file.id] }),
                    })
                  }
                />
              ))}
              {draft.added.map((file, index) => (
                <FileRow
                  key={`${index}:${file.name}`}
                  name={file.name}
                  size={file.size}
                  note="저장하면 올라갑니다"
                  disabled={busy}
                  onRemove={() =>
                    setRemoving({
                      name: file.name,
                      saved: false,
                      remove: () => update({ added: draft.added.filter((_, i) => i !== index) }),
                    })
                  }
                />
              ))}
            </ul>
          ) : null}
          {!kept.length && !draft.added.length ? (
            <button
              type="button"
              disabled={busy}
              data-invalid={missing.includes("files") || undefined}
              onClick={() => fileInput.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                pick(event.dataTransfer.files);
              }}
              className={clsx(
                "cursor-pointer rounded-control border border-dashed px-4 py-7 text-small transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                dragging
                  ? "border-green-500 bg-green-50 text-ink"
                  : "border-line-strong text-muted hover:border-ink/40 hover:text-ink",
                "data-invalid:border-danger data-invalid:text-danger",
              )}
            >
              PDF를 여기에 끌어 놓거나 눌러서 고르세요
            </button>
          ) : null}
          {fieldError("files", "발표자료를 PDF로 올려 주세요.")}
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            tabIndex={-1}
            aria-label="발표자료 PDF 파일"
            onChange={(event) => {
              pick(event.target.files);
              event.target.value = "";
            }}
          />
        </div>
        {missing.length ? (
          <ErrorNotice>
            저장하려면 {missingList(missing)}{" "}
            {missing.length > 1 ? "채워" : REQUIRED_VERBS[missing[0]]} 주세요.
          </ErrorNotice>
        ) : error ? (
          <ErrorNotice>{error}</ErrorNotice>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={busy}>
            {task === "save" ? progress : "저장"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => setConfirmingReset(true)}
          >
            {task === "reset" ? "초기화하는 중…" : "초기화"}
          </Button>
        </div>
      </form>
      {confirmingReset ? (
        <ConfirmDialog
          title="내 발표를 초기화할까요?"
          confirmLabel="초기화"
          tone="danger"
          onCancel={() => setConfirmingReset(false)}
          onConfirm={() => void reset()}
        >
          올린 발표자료를 지우고 제목과 키워드를 비웁니다. 지운 발표자료는 되살릴 수 없습니다.
        </ConfirmDialog>
      ) : null}
      {removing ? (
        <ConfirmDialog
          title="발표자료를 내릴까요?"
          confirmLabel="내리기"
          tone="danger"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            removing.remove();
            setRemoving(null);
          }}
        >
          <span className="font-semibold break-all text-ink">{removing.name}</span>
          <br />
          {removing.saved
            ? "새 PDF를 고르고 저장하면 이 파일은 지워지고 되살릴 수 없습니다. 저장하기 전까지는 그대로 남아 있습니다."
            : "고른 파일을 목록에서 뺍니다. 아직 올라가지 않은 파일입니다."}
        </ConfirmDialog>
      ) : null}
    </CenterPeek>
  );
}

/** One PDF in the form: its name (a download once saved), size, and 내리기 to take it down. */
function FileRow({
  name,
  href,
  size,
  note,
  disabled,
  onRemove,
}: {
  name: string;
  href?: string;
  size: number | null;
  note?: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-small">
      {href ? (
        <a
          href={href}
          className="min-w-0 flex-1 truncate text-ink underline-offset-4 hover:underline"
        >
          {name}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-ink">{name}</span>
      )}
      {note ? <span className="shrink-0 text-muted max-sm:hidden">{note}</span> : null}
      {size ? <span className="shrink-0 text-muted tabular-nums">{fileSize(size)}</span> : null}
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        className="shrink-0 cursor-pointer font-medium text-danger underline-offset-4 hover:underline disabled:pointer-events-none disabled:opacity-50"
      >
        내리기
      </button>
    </li>
  );
}
