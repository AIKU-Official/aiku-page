"use client";

import { useEffect, useState } from "react";

import { SelectField, TextField } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PdfField } from "@/components/edit/PdfField";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { formatDay } from "@/lib/activity/calendar";
import { peopleArgs, samePeople, type Person } from "@/lib/members/people";
import { runOp, runOpWithFiles } from "@/lib/ops/client";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { getSchedule } from "@/lib/studio/session-edits";
import { TALK_LIMITS } from "@/lib/studio/session-page";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

const KEYWORD_LIMITS = { max: TALK_LIMITS.keywords, length: TALK_LIMITS.keyword };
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
  const [drop, setDrop] = useState<string[]>([]);
  const [added, setAdded] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  // A new talk that was made while its slides failed to go up: saving again only adds those.
  const [made, setMade] = useState<string | null>(null);

  useEffect(() => {
    if (!talk) return;
    let cancelled = false;
    void runOp<{ sessions: { talks: ListedTalk[] }[] }>("talks.list", { session: session.id }).then(
      (result) => {
        const row = result.ok
          ? result.data.sessions.flatMap((s) => s.talks).find((t) => t.id === talk.id)
          : null;
        if (cancelled || !row) return;
        const stored = row.speakers.map((person) => ({
          ref: person.member_id ?? person.name,
          name: person.name,
          guest: person.member_id === null,
        }));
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
    const words = draftKeywords(keywords, KEYWORD_LIMITS);
    setKeywords(keywordDraft(words));
    if (before && !people.length)
      return `${lecture ? "강의자" : "발표자"}를 한 명 이상 넣어 주세요.`;
    const speakers = peopleArgs(people, "speakers");
    const trackName = session.tracks.find((row) => row.id === trackId)?.name;
    let id = talk?.id ?? made;
    if (!id) {
      const result = await runOp<{ talks: { id: string }[] }>("talks.add", {
        session: session.id,
        ...speakers,
        title: title.trim(),
        keywords: words,
        ...(trackName ? { track: trackName } : {}),
      });
      if (!result.ok) return result.message;
      id = result.data.talks[0].id;
      setMade(id);
    } else {
      const changes = {
        ...(!talk || title.trim() !== talk.title ? { title: title.trim() } : {}),
        ...(!talk || words.join("\n") !== talk.keywords.join("\n") ? { keywords: words } : {}),
        ...(trackName && trackId !== talk?.track?.id ? { track: trackName } : {}),
        ...(before && !samePeople(people, before) ? speakers : {}),
      };
      if (Object.keys(changes).length) {
        const result = await runOp("talks.update", { talk: id, ...changes });
        if (!result.ok) return result.message;
      }
    }
    if (drop.length) {
      const result = await runOp("talks.files_remove", { talk: id, files: drop });
      if (!result.ok) return result.message;
      setDrop([]);
    }
    if (added.length) {
      const result = await runOpWithFiles("talks.files_add", { talk: id }, "files", added);
      if (!result.ok) {
        // What was saved so far is on the page; the slides stay picked to try again.
        await onSaved();
        return result.message;
      }
      setAdded([]);
    }
    if (talk && number !== session.number) {
      const result = await runOp("talks.move", { talk: id, to: number });
      if (!result.ok) return result.message;
    }
    await onSaved();
    return null;
  };

  return (
    <EditorPeek
      title={`${lecture ? "강의" : "발표"} ${talk ? "수정" : "추가"}`}
      about={`${PROGRAMS[slug].label} ${session.title} · ${formatDay(session.date)}`}
      onSave={save}
      remove={
        talk
          ? {
              question: lecture ? "이 강의를 삭제할까요?" : "이 발표를 삭제할까요?",
              consequence: async () => ({
                text: talk.files.length
                  ? `발표자료 ${talk.files.length}개도 함께 삭제됩니다.`
                  : "제목과 키워드도 함께 삭제됩니다.",
              }),
              run: async () => {
                const result = await runOp("talks.remove", { talk: talk.id, force: true });
                if (!result.ok) return result.message;
                await onSaved();
                return null;
              },
            }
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
        placeholder="정해지지 않았으면 비워 두세요"
        onChange={(event) => setTitle(event.target.value)}
      />
      <KeywordInput
        label="키워드"
        value={keywords}
        onChange={setKeywords}
        limits={KEYWORD_LIMITS}
        placeholder="예: VLA, Robotics"
      />
      {session.tracks.length || numbers.length > 1 ? (
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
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
        </div>
      ) : null}
      <div className="grid gap-2">
        <PdfField
          label={lecture ? "강의자료 (PDF)" : "발표자료 (PDF)"}
          saved={talk?.files ?? []}
          drop={drop}
          added={added}
          limit={MAX_FILES}
          tooMany={`발표자료는 ${MAX_FILES}개까지 올릴 수 있습니다.`}
          onChange={(change) => {
            if (change.drop) setDrop(change.drop);
            if (change.added) setAdded(change.added);
          }}
          onError={setFileError}
        />
        {fileError ? <ErrorNotice>{fileError}</ErrorNotice> : null}
      </div>
    </EditorPeek>
  );
}
