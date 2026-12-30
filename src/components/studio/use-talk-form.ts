import { useEffect, useRef, useState } from "react";

import {
  addMyTalkFile,
  removeMyTalkFile,
  requestTalkUpload,
  resetMyTalk,
  saveMyTalk,
} from "@/actions/session-talks";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { type ActionResult, answerOf, OFFLINE } from "@/lib/result";
import { putUpload } from "@/lib/storage/keys";
import {
  emptyFields,
  keepDraft,
  type KeptDraft,
  reopenedDraft,
  TALK_KEYWORD_LIMITS,
  type TalkDraft,
  talkDraft,
  unsavedDraft,
} from "@/lib/studio/talk-draft";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/types";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";
import { isPhone } from "@/lib/ui/viewport";

const SAVING = "저장 중…";

/** Asks one of the presenter's actions as the signed-in member. */
const ask = <T>(
  action: (input: unknown) => Promise<ActionResult<T>>,
  input: object,
): Promise<ActionResult<T>> =>
  answerOf(currentAccessToken().then((accessToken) => action({ accessToken, ...input })));

/**
 * PDFs that are in storage while nobody knows whether they are listed under their talk,
 * the answer being lost: trying again lists them as they are, rather than a second time.
 */
const unanswered = new WeakMap<File, string>();

/** Uploads one PDF of a talk straight to storage, then lists it under the talk. */
async function uploadTalkFile(talkId: string, file: File): Promise<ActionResult<ProgramSession>> {
  let path = unanswered.get(file);
  if (!path) {
    const request = await ask(requestTalkUpload, { talkId, name: file.name, size: file.size });
    if (!request.ok) return request;
    const sent = await putUpload(request.data, file).then(
      () => true,
      () => false,
    );
    if (!sent) {
      const message = `${file.name} 파일을 업로드하지 못했습니다. 다시 시도해 주세요.`;
      return { ok: false, message };
    }
    path = request.data.path;
  }
  const listed = await ask(addMyTalkFile, { talkId, path, name: file.name, bytes: file.size });
  if (!listed.ok && listed.message === OFFLINE) unanswered.set(file, path);
  else unanswered.delete(file);
  return listed;
}

/**
 * Saves what the form holds, one thing at a time: takes down the slides removed,
 * uploads the ones picked, then the title and keywords. Stops at the first that is
 * refused (`failed`) and answers with the session as it then stands, null when
 * nothing went through, and how many slides did (`sent`).
 */
async function saveDraft(
  { talkId, title, keywords, drop, added }: TalkDraft,
  onProgress: (label: string) => void,
) {
  let session: ProgramSession | null = null;
  let sent = 0;
  for (const fileId of drop) {
    const result = await ask(removeMyTalkFile, { talkId, fileId });
    if (!result.ok) return { session, sent, failed: result.message };
    session = result.data;
  }
  for (const file of added) {
    onProgress("업로드 중…");
    const result = await uploadTalkFile(talkId, file);
    if (!result.ok) return { session, sent, failed: result.message };
    session = result.data;
    sent += 1;
  }
  onProgress(SAVING);
  const result = await ask(saveMyTalk, { talkId, title, keywords: keywords.keywords });
  return result.ok
    ? { session: result.data, sent, failed: null }
    : { session, sent, failed: result.message };
}

/**
 * The state of a presenter's form for their talk, and its two actions: `save`,
 * which closes the panel (`closing`) or shakes it (`alarm`) with a field empty,
 * and `reset`, which empties the talk itself.
 */
export function useTalkForm({
  talk,
  stash,
  onStash,
  onChange,
}: {
  talk: ProgramTalk;
  /** What was typed here before and not saved. */
  stash: KeptDraft | null;
  onStash: (kept: KeptDraft | null) => void;
  /** The session as it stands after some of it was saved. */
  onChange: (session: ProgramSession) => void;
}) {
  const [draft, setDraft] = useState<TalkDraft>(() => reopenedDraft(stash, talk));
  // Which action runs; its button shows the progress and the form's buttons wait meanwhile.
  const [task, setTask] = useState<"save" | "reset" | null>(null);
  const [progress, setProgress] = useState(SAVING);
  const [error, setError] = useState<string | null>(null);
  // After a refused save the empty fields stay red until filled.
  const [tried, setTried] = useState(false);
  const [alarm, setAlarm] = useState(0);
  const [closing, setClosing] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const keywordInput = useRef<HTMLInputElement>(null);

  useEffect(() => onStash(keepDraft(draft, talk)), [draft, talk, onStash]);
  useEffect(() => {
    // The cursor in the title once the panel is open (not on phones, where the keyboard would cover it).
    if (isPhone()) return;
    const frame = window.requestAnimationFrame(() => titleInput.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const save = async () => {
    // What is still typed in the keywords is saved as one, and shown as a pill.
    const next = {
      ...draft,
      keywords: keywordDraft(draftKeywords(draft.keywords, TALK_KEYWORD_LIMITS)),
    };
    setDraft(next);
    setError(null);
    const [firstEmpty] = emptyFields(next, talk);
    if (firstEmpty) {
      setTried(true);
      setAlarm((count) => count + 1);
      if (firstEmpty === "title") titleInput.current?.focus();
      else if (firstEmpty === "keywords") keywordInput.current?.focus();
      return;
    }
    setTask("save");
    setProgress(SAVING);
    const { session, sent, failed } = await saveDraft(next, setProgress);
    setTask(null);
    if (session) onChange(session);
    const now = session?.talks.find((row) => row.id === talk.id) ?? null;
    if (failed !== null) {
      // What went through is saved; what did not stays in the form to try again.
      setDraft(unsavedDraft(next, now, sent));
      setError(failed);
      return;
    }
    if (now) setDraft(talkDraft(now));
    setClosing(true);
  };

  const reset = async () => {
    setError(null);
    // A talk with nothing in it has only the form to empty.
    if (talk.title || talk.keywords.length || talk.files.length) {
      setTask("reset");
      const result = await ask(resetMyTalk, { talkId: talk.id });
      setTask(null);
      if (!result.ok) return setError(result.message);
      onChange(result.data);
    }
    setTried(false);
    setDraft(talkDraft({ id: talk.id, title: "", keywords: [] }));
  };

  return {
    draft,
    update: (change: Partial<TalkDraft>) => setDraft((current) => ({ ...current, ...change })),
    /** The fields to fill, from the first refused save on. */
    missing: tried ? emptyFields(draft, talk) : [],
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
  };
}
