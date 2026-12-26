"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

import { controlClassName } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { CloseIcon } from "@/components/ui/icons";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { runOp } from "@/lib/ops/client";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import {
  changedRows,
  draftRows,
  nextRow,
  NO_TRACK,
  withoutTalk,
  type DraftRow,
} from "@/lib/studio/schedule-draft";
import { getSchedule, sessionsRemoval, type Schedule } from "@/lib/studio/session-edits";
import { MEMBER_GRADE_LABELS } from "@/lib/types";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

const TRACK_LIMITS = { max: 8, length: 40 };

/**
 * A season's schedule edited as one table: each session's day, presenters (by
 * track where the run has tracks) and remark, sessions added at the end and
 * deleted, all saved at once through schedule.set (and sessions.remove). A talk
 * moves with its presenter, keeping its title and slides.
 */
export function ScheduleEditor({
  slug,
  season,
  onSaved,
  onClose,
}: {
  slug: ProgramSlug;
  season: string;
  /** Reads the page again. */
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { kind, grade, label } = PROGRAMS[slug];
  // The schedule as it was opened, which a save is compared with.
  const [stored, setStored] = useState<Schedule | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [tracks, setTracks] = useState(() => keywordDraft([]));
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ number: number; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getSchedule(kind, season).then((result) => {
      if (cancelled) return;
      if (!result.ok) return setError(result.message);
      setStored(result.data);
      setRows(draftRows(result.data));
      setTracks(keywordDraft(result.data.tracks));
    });
    return () => {
      cancelled = true;
    };
  }, [kind, season]);

  const before = stored ? draftRows(stored) : [];
  // Only Senior Momentum's runs are held in tracks.
  const tracked = slug === "senior-momentum";
  const places = tracks.keywords.length ? tracks.keywords : [NO_TRACK];
  const change = (number: number, next: Partial<DraftRow>) =>
    setRows((all) => all.map((row) => (row.number === number ? { ...row, ...next } : row)));

  const askRemoval = async (row: DraftRow) => {
    setError(null);
    // One added here and not saved yet is only taken off the table.
    if (!before.some((old) => old.number === row.number)) {
      return setRows((all) => all.filter((other) => other !== row));
    }
    const answer = await sessionsRemoval({ season, kind, numbers: [row.number] });
    if ("refused" in answer) setError(answer.refused);
    else setAsking({ number: row.number, text: answer.text });
  };

  const save = async (): Promise<EditOutcome> => {
    if (!stored) return "일정표를 아직 불러오지 못했습니다.";
    setError(null);
    const labels = draftKeywords(tracks, TRACK_LIMITS);
    setTracks(keywordDraft(labels));
    const undated = rows.find((row) => !row.gone && !row.date);
    if (undated) return `${undated.number}회의 날짜를 골라 주세요.`;
    const changed = changedRows(before, rows, labels);
    const retracked = labels.join("\n") !== stored.tracks.join("\n");
    if (changed.length || retracked) {
      const result = await runOp("schedule.set", {
        season,
        kind,
        ...(retracked ? { tracks: labels } : {}),
        ...(changed.length ? { rows: changed } : {}),
      });
      if (!result.ok) return result.message;
    }
    // After the talks that moved off them, so only what is still there is deleted.
    const gone = rows.filter((row) => row.gone).map((row) => row.number);
    if (gone.length) {
      const result = await runOp("sessions.remove", { season, kind, numbers: gone });
      if (!result.ok) return result.message;
    }
    await onSaved();
    return null;
  };

  const waiting = (["senior", "junior"] as const)
    .filter((name) => !grade || grade === name)
    .map((name) => ({
      name,
      people: withoutTalk(stored?.without_talk[name] ?? [], before, rows),
    }))
    // People taken off are of either grade, so with both shown they are listed under the first only.
    .map((group, i, all) => ({
      ...group,
      people: i ? group.people.filter((person) => !all[0].people.includes(person)) : group.people,
    }))
    .filter((group) => group.people.length);

  return (
    <EditorPeek
      title="일정표 전체 수정"
      about={`${season} ${label}`}
      width="max-w-[1240px]"
      onSave={save}
      onClose={onClose}
    >
      {!stored && !error ? (
        <p role="status" className="text-muted">
          일정표를 불러오는 중입니다…
        </p>
      ) : null}
      {stored ? (
        <>
          {tracked ? (
            <KeywordInput
              label="트랙"
              value={tracks}
              onChange={setTracks}
              limits={TRACK_LIMITS}
              placeholder="예: CV, NLP, RL"
            />
          ) : null}
          <ol className="grid gap-2 max-sm:gap-0 max-sm:divide-y max-sm:divide-soft-line">
            {rows.map((row) => (
              <li
                key={row.number}
                className={clsx(
                  "flex items-start gap-3 max-sm:flex-wrap max-sm:gap-2 max-sm:py-3.5 max-sm:first:pt-0",
                  row.gone && "opacity-50",
                )}
              >
                <span
                  className={clsx(
                    "w-12 shrink-0 pt-2.5 font-semibold text-ink tabular-nums",
                    row.gone && "line-through",
                  )}
                >
                  {row.number}회
                </span>
                <input
                  type="date"
                  aria-label={`${row.number}회 날짜`}
                  value={row.date}
                  disabled={row.gone}
                  onChange={(event) => change(row.number, { date: event.target.value })}
                  className={clsx(controlClassName, "!w-40 shrink-0 max-sm:!w-auto max-sm:flex-1")}
                />
                <div
                  className="grid min-w-0 flex-1 grid-cols-[repeat(var(--places),minmax(0,1fr))] gap-3 max-sm:order-1 max-sm:basis-full max-sm:grid-cols-1 max-sm:gap-2"
                  style={{ "--places": places.length } as React.CSSProperties}
                  inert={row.gone}
                >
                  {places.map((place) => (
                    <div key={place} className="flex min-w-0 items-start gap-2">
                      {place ? (
                        <span
                          aria-hidden="true"
                          title={place}
                          className="w-9 shrink-0 truncate pt-3 text-label font-semibold text-muted"
                        >
                          {place}
                        </span>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <PeopleInput
                          label={
                            place ? `${row.number}회 ${place} 발표자` : `${row.number}회 발표자`
                          }
                          hideLabel
                          guests
                          value={row.people[place] ?? []}
                          placeholder="발표자"
                          onChange={(people) =>
                            change(row.number, { people: { ...row.people, [place]: people } })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <input
                  aria-label={`${row.number}회 비고`}
                  value={row.note}
                  maxLength={200}
                  placeholder="비고"
                  disabled={row.gone}
                  onChange={(event) => change(row.number, { note: event.target.value })}
                  className={clsx(controlClassName, "!w-36 shrink-0 max-sm:order-2 max-sm:!w-full")}
                />
                {row.gone ? (
                  <button
                    type="button"
                    onClick={() => change(row.number, { gone: false })}
                    className="shrink-0 cursor-pointer pt-2.5 text-small font-medium text-body underline-offset-4 hover:underline"
                  >
                    되돌리기
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`${row.number}회 삭제`}
                    title={`${row.number}회 삭제`}
                    onClick={() => void askRemoval(row)}
                    className="mt-1.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ink/6 hover:text-ink"
                  >
                    <CloseIcon className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ol>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            fullWidthOnMobile={false}
            className="justify-self-start"
            onClick={() => setRows((all) => [...all, nextRow(all)])}
          >
            회차 추가
          </Button>
          {waiting.length ? (
            <dl className="grid gap-2 border-t border-soft-line pt-5 text-small">
              <dt className="font-semibold text-ink">이 시즌에 발표가 없는 학회원</dt>
              {waiting.map((group) => (
                <dd key={group.name} className="text-body">
                  {waiting.length > 1 ? (
                    <span className="mr-2 font-semibold text-muted">
                      {MEMBER_GRADE_LABELS[group.name]}
                    </span>
                  ) : null}
                  {group.people.join(", ")}
                </dd>
              ))}
            </dl>
          ) : null}
        </>
      ) : null}
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      {asking ? (
        <ConfirmDialog
          title={`${asking.number}회를 삭제할까요?`}
          confirmLabel="삭제"
          tone="danger"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            change(asking.number, { gone: true });
            setAsking(null);
          }}
        >
          {asking.text} 저장하기 전까지는 그대로 남아 있습니다.
        </ConfirmDialog>
      ) : null}
    </EditorPeek>
  );
}
