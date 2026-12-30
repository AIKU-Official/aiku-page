"use client";

import clsx from "clsx";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { controlClassName } from "@/components/ui/fields";
import { IconButton } from "@/components/ui/IconButton";
import { CloseIcon } from "@/components/ui/icons";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { Loading } from "@/components/ui/Loading";
import { MEMBER_GRADE_LABELS } from "@/lib/members/types";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { placesOf } from "@/lib/studio/session-form";

import { TRACK_LIMITS, useScheduleDraft } from "./use-schedule-draft";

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
  const draft = useScheduleDraft(slug, season, onSaved);
  const { loaded, error, rows, change, tracks, asking, waiting } = draft;
  // Only Senior Momentum's runs are held in tracks.
  const tracked = slug === "senior-momentum";
  const places = placesOf(tracks.keywords);

  return (
    <EditorPeek
      title="일정표 전체 수정"
      about={`${season} ${PROGRAMS[slug].label}`}
      width="max-w-[1240px]"
      tall
      onSave={draft.save}
      onClose={onClose}
    >
      {!loaded && !error ? <Loading>일정표를 불러오는 중입니다…</Loading> : null}
      {loaded ? (
        <>
          {tracked ? (
            <KeywordInput
              label="트랙"
              value={tracks}
              onChange={draft.setTracks}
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
                  <IconButton
                    label={`${row.number}회 삭제`}
                    title={`${row.number}회 삭제`}
                    className="mt-1.5"
                    onClick={() => void draft.askRemoval(row)}
                  >
                    <CloseIcon className="size-4" />
                  </IconButton>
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
            onClick={draft.add}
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
          title={`${asking.number}회를 삭제하시겠습니까?`}
          confirmLabel="삭제"
          tone="danger"
          onCancel={() => draft.answer(false)}
          onConfirm={() => draft.answer(true)}
        >
          {asking.text} 저장 전까지는 유지됩니다.
        </ConfirmDialog>
      ) : null}
    </EditorPeek>
  );
}
