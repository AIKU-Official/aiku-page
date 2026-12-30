"use client";

import { useEffect, useState } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PdfField } from "@/components/edit/PdfField";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { useFileChanges } from "@/components/edit/use-file-changes";
import { useOperations } from "@/components/edit/use-operations";
import { useSaveInParts } from "@/components/edit/use-save-in-parts";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { SelectField, TextField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { peopleArgs, type Person, samePeople, storedPerson } from "@/lib/members/people";
import { changeSteps } from "@/lib/ops/args";
import { runOp } from "@/lib/ops/client";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { getSchedule } from "@/lib/studio/session-edits";
import { TALK_LIMITS } from "@/lib/studio/session-page";
import { TALK_KEYWORD_LIMITS } from "@/lib/studio/talk-draft";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

/** As many as talks.files_add takes; a presenter's own form keeps one. */
const MAX_FILES = 5;

type ListedTalk = { id: string; speakers: { name: string; member_id: string | null }[] };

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
  /** The talk to change; null for a new one in this session. */
  talk: ProgramTalk | null;
  /** The track shown on the page, which a new talk starts in. */
  track: string | null;
  /** Reads the page again. */
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { kind, lecture } = PROGRAMS[slug];
  // The presenters as stored: the page shows only those on the roster, so they are asked for.
  const [before, setBefore] = useState<Person[] | null>(talk ? null : []);
  const [people, setPeople] = useState<Person[]>([]);
  const [title, setTitle] = useState(talk?.title ?? "");
  const [keywords, setKeywords] = useState(() => keywordDraft(talk?.keywords ?? []));
  const [trackId, setTrackId] = useState(talk?.track?.id ?? track ?? session.tracks[0]?.id ?? "");
  const [number, setNumber] = useState(session.number);
  const [numbers, setNumbers] = useState<{ number: number; date: string }[]>([]);
  const files = useFileChanges();
  const [fileError, setFileError] = useState<string | null>(null);
  const { removal } = useOperations(onSaved);
  const saveInParts = useSaveInParts<{ talks: { id: string }[] }>({
    id: talk?.id ?? null,
    idOf: (added) => added.talks[0].id,
    onSaved,
  });

  useEffect(() => {
    if (!talk) return;
    let cancelled = false;
    void runOp<{ sessions: { talks: ListedTalk[] }[] }>("talks.list", { session: session.id }).then(
      (result) => {
        const row = result.ok
          ? result.data.sessions.flatMap((s) => s.talks).find((t) => t.id === talk.id)
          : null;
        if (cancelled || !row) return;
        const stored = row.speakers.map(storedPerson);
        setBefore(stored);
        setPeople(stored);
      },
    );
    void getSchedule(kind, session.season).then((result) => {
      if (cancelled || !result.ok) return;
      const days = new Map(result.data.rows.map((row) => [row.number, row.date]));
      setNumbers([...days].map(([n, date]) => ({ number: n, date })));
    });
    return () => {
      cancelled = true;
    };
  }, [talk, kind, session.id, session.season]);

  const save = async (): Promise<EditOutcome> => {
    const words = draftKeywords(keywords, TALK_KEYWORD_LIMITS);
    setKeywords(keywordDraft(words));
    if (before && !people.length)
      return `${lecture ? "강의자" : "발표자"}를 한 명 이상 입력해 주세요.`;
    const speakers = peopleArgs(people, "speakers");
    const trackName = session.tracks.find((row) => row.id === trackId)?.name;
    const changes = {
      ...(!talk || title.trim() !== talk.title ? { title: title.trim() } : {}),
      ...(!talk || words.join("\n") !== talk.keywords.join("\n") ? { keywords: words } : {}),
      ...(trackName && trackId !== talk?.track?.id ? { track: trackName } : {}),
      ...(before && !samePeople(people, before) ? speakers : {}),
    };
    return saveInParts({
      add: {
        name: "talks.add",
        args: {
          session: session.id,
          ...speakers,
          title: title.trim(),
          keywords: words,
          ...(trackName ? { track: trackName } : {}),
        },
      },
      steps: (id, made) => {
        const of = { talk: id };
        const moved = talk && number !== session.number;
        return [
          ...(made ? [] : changeSteps("talks.update", of, changes)),
          ...changeSteps("talks.files_remove", of, files.drop.length ? { files: files.drop } : {}),
          ...changeSteps("talks.move", of, moved ? { to: number } : {}),
        ];
      },
      onSteps: () => files.change({ drop: [] }),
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
          ? removal({
              question: lecture ? "이 강의를 삭제하시겠습니까?" : "이 발표를 삭제하시겠습니까?",
              step: { name: "talks.remove", args: { talk: talk.id, force: true } },
              consequence: () =>
                talk.files.length
                  ? `${slides} ${talk.files.length}개도 함께 삭제됩니다.`
                  : "제목과 키워드도 함께 삭제됩니다.",
            })
          : undefined
      }
      onClose={onClose}
    >
      <PeopleInput
        label={lecture ? "강의자" : "발표자"}
        value={people}
        onChange={setPeople}
        guests
        placeholder={before ? undefined : "불러오는 중입니다…"}
      />
      <TextField
        label={lecture ? "주제" : "제목"}
        value={title}
        maxLength={TALK_LIMITS.title}
        placeholder="미정인 경우 생략"
        onChange={(event) => setTitle(event.target.value)}
      />
      <KeywordInput
        label="키워드"
        value={keywords}
        onChange={setKeywords}
        limits={TALK_KEYWORD_LIMITS}
        placeholder="예: VLA, Robotics"
      />
      {session.tracks.length || numbers.length > 1 ? (
        <FieldPair stack>
          {session.tracks.length ? (
            <SelectField
              label="트랙"
              value={trackId}
              onChange={(event) => setTrackId(event.target.value)}
            >
              {session.tracks.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.label}
                </option>
              ))}
            </SelectField>
          ) : null}
          {numbers.length > 1 ? (
            <SelectField
              label="회차"
              value={number ?? ""}
              onChange={(event) => setNumber(Number(event.target.value))}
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
          saved={talk?.files ?? []}
          drop={files.drop}
          added={files.added}
          limit={MAX_FILES}
          tooMany={`${slides}는 ${MAX_FILES}개까지 업로드할 수 있습니다.`}
          onChange={files.change}
          onError={setFileError}
        />
        {fileError ? <ErrorNotice>{fileError}</ErrorNotice> : null}
      </div>
    </EditorPeek>
  );
}
