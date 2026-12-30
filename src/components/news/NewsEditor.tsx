"use client";

import clsx from "clsx";

import { EditFields, FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useOperations } from "@/components/edit/use-operations";
import { focusRingClassName, SelectField, TextAreaField } from "@/components/ui/fields";
import type { Person } from "@/lib/members/people";
import { newsHeading } from "@/lib/news/heading";
import { NEWS_KINDS } from "@/lib/news/kinds";
import {
  addNews,
  newNews,
  newsForm,
  type NewsForm,
  newsProblem,
  removeNews,
  type StoredNews,
  updateNews,
} from "@/lib/news/news-edits";
import type { NewsItem } from "@/lib/news/types";
import { runOp } from "@/lib/ops/client";
import type { ActionResult } from "@/lib/result";
import { useToday } from "@/lib/time/use-today";

/** The whole record of an item the page shows, found by one of its people or its venue. */
async function readItem(item: NewsItem, paper: boolean): Promise<ActionResult<NewsForm>> {
  const member = item.people.find((person) => person.member)?.member?.id;
  const result = await runOp<{ publications?: StoredNews[]; news?: StoredNews[] }>(
    paper ? "publications.list" : "news.list",
    { ...(member ? { member } : item.venue ? { venues: [item.venue] } : {}), limit: 100 },
  );
  if (!result.ok) return result;
  const row = (result.data.publications ?? result.data.news ?? []).find(({ id }) => id === item.id);
  return row
    ? { ok: true, message: "", data: newsForm(row) }
    : {
        ok: false,
        message: "이미 삭제되었거나 찾을 수 없습니다. 새로고침한 후 다시 시도해 주세요.",
      };
}

/**
 * A paper, or an award or notice, as those who keep the page edit it, new or
 * not: publications.* and news.*, two faces of one table. Only members are
 * named; how many there were in all is a number.
 */
export function NewsEditor({
  item,
  paper,
  onSaved,
  onClose,
}: {
  /** The item to change; null for a new one. */
  item: NewsItem | null;
  /** A paper on /publications, else an award or a notice on /news. */
  paper: boolean;
  /** Reads the page again. */
  onSaved: () => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { before, form, set, problem } = useEditForm<NewsForm>(
    item ? null : newNews(paper, today),
    () => readItem(item!, paper),
  );
  const { save: run, removal } = useOperations(onSaved);
  const noun = paper ? "논문" : "소식";

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    return (
      newsProblem(form) ??
      run(item ? updateNews(item.id, before, form, paper) : [addNews(form, paper)])
    );
  };

  return (
    <EditorPeek
      title={`${noun} ${item ? "수정" : "추가"}`}
      about={item ? newsHeading(item).heading : undefined}
      onSave={save}
      remove={
        item
          ? removal({
              question: `이 ${noun}을 삭제하시겠습니까?`,
              step: removeNews(item.id, paper),
              consequence: () => "홈의 최근 소식과 학회원 프로필에서도 함께 삭제됩니다.",
            })
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => {
          const text = textFields(now, set);
          return (
            <>
              {paper ? null : (
                <SelectField
                  label="종류"
                  value={now.kind}
                  onChange={(event) => set({ kind: event.target.value })}
                >
                  <option value="award">{NEWS_KINDS.award}</option>
                  <option value="notice">{NEWS_KINDS.notice}</option>
                </SelectField>
              )}
              {now.kind === "award" ? (
                <>
                  {text("venue", "대회", { placeholder: "예: 2026 연고전 AI 해커톤" })}
                  {text("title", "수상 내용", { placeholder: "예: 최우수상" })}
                </>
              ) : (
                text("title", "제목")
              )}
              <FieldPair>
                {paper
                  ? text("venue", "학회 또는 학술지", { placeholder: "예: CVPR 2026 Highlight" })
                  : null}
                {text("date", "날짜", { placeholder: "2026, 2026-06 또는 2026-06-18" })}
                {paper
                  ? null
                  : text("count", "전체 인원 (선택)", { placeholder: "명단 외 인원 포함" })}
              </FieldPair>
              <PeopleInput
                label={paper ? "저자 (학회원)" : now.kind === "award" ? "수상자" : "관련 학회원"}
                value={now.people}
                onChange={(people) => set({ people })}
              />
              {paper ? (
                <>
                  {now.people.length ? (
                    <AuthorPlaces
                      people={now.people}
                      positions={now.positions}
                      onChange={(positions) => set({ positions })}
                    />
                  ) : null}
                  {text("count", "전체 저자 수", { placeholder: "명단 외 저자 포함" })}
                  {text("link", "논문 페이지", { placeholder: "https://…" })}
                  <FieldPair stack>
                    {text("arxiv", "arXiv (선택)", { placeholder: "https://arxiv.org/abs/…" })}
                    {text("huggingface", "Hugging Face (선택)", {
                      placeholder: "https://huggingface.co/papers/…",
                    })}
                    {text("github", "GitHub (선택)", { placeholder: "https://github.com/…" })}
                    {text("project", "프로젝트 페이지 (선택)", { placeholder: "https://…" })}
                  </FieldPair>
                </>
              ) : (
                <FieldPair stack>
                  {text("link", "링크 (선택)", { placeholder: "https://… 또는 /aikuthon" })}
                  {text("linkLabel", "링크 문구 (선택)", { placeholder: "보기" })}
                </FieldPair>
              )}
              <TextAreaField
                label="요약 (선택)"
                value={now.summary}
                className="!min-h-20"
                onChange={(event) => set({ summary: event.target.value })}
              />
            </>
          );
        }}
      </EditFields>
    </EditorPeek>
  );
}

/** Which author each member of a paper is: "3", or "1*" for every co-first author. */
function AuthorPlaces({
  people,
  positions,
  onChange,
}: {
  people: Person[];
  positions: Record<string, string>;
  onChange: (positions: Record<string, string>) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-small font-semibold text-ink">
        저자 순서 <span className="font-normal text-muted">공동 1저자는 모두 1*</span>
      </p>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {people.map((person) => (
          <li key={person.ref}>
            <label className="flex items-center gap-2 text-small text-body">
              {person.name}
              <input
                value={positions[person.ref] ?? ""}
                maxLength={5}
                aria-label={`${person.name} 저자 순서`}
                onChange={(event) => onChange({ ...positions, [person.ref]: event.target.value })}
                className={clsx(
                  "h-9 !min-h-0 w-14 rounded-control border border-line bg-surface px-2 text-center text-ink tabular-nums",
                  focusRingClassName,
                )}
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
