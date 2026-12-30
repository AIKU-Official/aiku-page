"use client";

import { useEffect, useState } from "react";

import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PdfField } from "@/components/edit/PdfField";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useFileChanges } from "@/components/edit/use-file-changes";
import { useOperations } from "@/components/edit/use-operations";
import { useSaveInParts } from "@/components/edit/use-save-in-parts";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { SelectField, TextField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import type { ActionResult } from "@/lib/result";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { getSchedule, readTalk } from "@/lib/studio/session-edits";
import { TALK_LIMITS } from "@/lib/studio/session-page";
import { TALK_KEYWORD_LIMITS } from "@/lib/studio/talk-draft";
import {
  addTalk,
  newTalk,
  talkForm,
  type TalkForm,
  talkProblem,
  updateTalk,
} from "@/lib/studio/talk-edits";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

/** As many as talks.files_add takes; a presenter's own form keeps one. */
const MAX_FILES = 5;

async function openTalk(
  session: ProgramSession,
  talk: ProgramTalk,
): Promise<ActionResult<TalkForm>> {
  const result = await readTalk(session.id, talk.id);
  return result.ok ? { ...result, data: talkForm(session, result.data, talk.files) } : result;
}

/**
 * A talk as those who run the program edit it: who presents (people off the
 * roster too), title, keywords, track, slides and which session it is in. A
 * presenter fills in their own through TalkUpload instead, where all of it is
 * required. Saves through talks.add, update, move, files_add, files_remove and
 * remove, only for what changed.
 */
export function TalkEditor({
  slug,
  session,
  talk,
  track,
  onSaved,
  onClose,
}: {
  slug: ProgramSlug;
  session: ProgramSession;
  /** The talk to change, as it was on the page; null for a new one in this session. */
  talk: ProgramTalk | null;
  /** The track shown on the page, which a new talk starts in. */
  track: string | null;
  /** Reads the page again. */
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { kind, lecture } = PROGRAMS[slug];
  const { before, form, set, problem } = useEditForm<TalkForm>(
    talk ? null : newTalk(session, track),
    () => openTalk(session, talk!),
  );
  const [numbers, setNumbers] = useState<{ number: number; date: string }[]>([]);
  const files = useFileChanges();
  const [fileError, setFileError] = useState<string | null>(null);
  const { removal } = useOperations(onSaved);
  const saveInParts = useSaveInParts<{ talks: { id: string }[] }, TalkForm>({
    id: talk?.id ?? null,
    idOf: (added) => added.talks[0].id,
    onSaved,
  });

  const exists = talk !== null;
  useEffect(() => {
    if (!exists) return;
    let cancelled = false;
    void getSchedule(kind, session.season).then((result) => {
      if (cancelled || !result.ok) return;
      const days = new Map(result.data.rows.map((row) => [row.number, row.date]));
      setNumbers([...days].map(([number, date]) => ({ number, date })));
    });
    return () => {
      cancelled = true;
    };
  }, [exists, kind, session.season]);

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return problem ?? NOT_READ;
    set({ keywords: keywordDraft(draftKeywords(form.keywords, TALK_KEYWORD_LIMITS)) });
    return saveInParts({
      before,
      form,
      problem: () => talkProblem(form, lecture),
      add: addTalk(session.id, form),
      steps: (id, saved) => updateTalk(id, saved, form, files.drop),
      onSteps: () => {
        set({ files: form.files.filter((file) => !files.drop.includes(file.id)) });
        files.change({ drop: [] });
      },
      uploads: (id) => [
        {
          step: { name: "talks.files_add", args: { talk: id } },
          arg: "files",
          files: files.added,
          onDone: () => files.change({ added: [] }),
        },
      ],
    });
  };

  /** What its PDFs are called. */
  const slides = lecture ? "강의자료" : "발표자료";

  return (
    <EditorPeek
      title={`${lecture ? "강의" : "발표"} ${talk ? "수정" : "추가"}`}
      about={`${PROGRAMS[slug].label} ${session.title} · ${formatDay(session.date)}`}
      onSave={save}
      remove={
        talk
          ? removal<{ files_removed: number }>({
              question: lecture ? "이 강의를 삭제하시겠습니까?" : "이 발표를 삭제하시겠습니까?",
              step: { name: "talks.remove", args: { talk: talk.id, force: true } },
              consequence: ({ files_removed: count }) =>
                count
                  ? `${slides} ${count}개도 함께 삭제됩니다.`
                  : "제목과 키워드도 함께 삭제됩니다.",
            })
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => (
          <>
            <PeopleInput
              label={lecture ? "강의자" : "발표자"}
              value={now.people}
              onChange={(people) => set({ people })}
              guests
            />
            <TextField
              label={lecture ? "주제" : "제목"}
              value={now.title}
              maxLength={TALK_LIMITS.title}
              placeholder="미정인 경우 생략"
              onChange={(event) => set({ title: event.target.value })}
            />
            <KeywordInput
              label="키워드"
              value={now.keywords}
              onChange={(keywords) => set({ keywords })}
              limits={TALK_KEYWORD_LIMITS}
              placeholder="예: VLA, Robotics"
            />
            {session.tracks.length || numbers.length > 1 ? (
              <FieldPair stack>
                {session.tracks.length ? (
                  <SelectField
                    label="트랙"
                    value={now.track}
                    onChange={(event) => set({ track: event.target.value })}
                  >
                    {session.tracks.map((row) => (
                      <option key={row.id} value={row.name}>
                        {row.label}
                      </option>
                    ))}
                  </SelectField>
                ) : null}
                {numbers.length > 1 ? (
                  <SelectField
                    label="회차"
                    value={now.number ?? ""}
                    onChange={(event) => set({ number: Number(event.target.value) })}
                  >
                    {numbers.map((row) => (
                      <option key={row.number} value={row.number}>
                        {row.number}회 · {formatDay(row.date)}
                      </option>
                    ))}
                  </SelectField>
                ) : null}
              </FieldPair>
            ) : null}
            <div className="grid gap-2">
              <PdfField
                label={`${slides} (PDF)`}
                noun={slides}
                saved={now.files}
                drop={files.drop}
                added={files.added}
                limit={MAX_FILES}
                tooMany={`${slides}는 ${MAX_FILES}개까지 업로드할 수 있습니다.`}
                onChange={files.change}
                onError={setFileError}
              />
              {fileError ? <ErrorNotice>{fileError}</ErrorNotice> : null}
            </div>
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
