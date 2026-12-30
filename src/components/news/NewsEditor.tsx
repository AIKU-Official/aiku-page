"use client";

import clsx from "clsx";
import { focusRingClassName, SelectField, TextAreaField, TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { changedArgs, filledArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import type { ActionResult } from "@/lib/actions/result";
import { samePeople, storedPerson, type Person } from "@/lib/members/people";
import { newsHeading } from "@/lib/news/heading";
import { NEWS_KINDS } from "@/lib/news/kinds";
import { runOp } from "@/lib/ops/client";
import { useToday } from "@/lib/studio/use-today";
import type { NewsItem } from "@/lib/types";

type Form = {
  /** award or notice; a paper stays one. */
  kind: string;
  title: string;
  venue: string;
  date: string;
  people: Person[];
  /** Which author each member is, by their ref: "1*", "3", "" when not known. */
  positions: Record<string, string>;
  count: string;
  summary: string;
  link: string;
  linkLabel: string;
  arxiv: string;
  huggingface: string;
  github: string;
  project: string;
};

type StoredItem = {
  id: string;
  kind?: string;
  title: string;
  venue: string;
  members: { name: string; member_id: string; author_position?: string | null }[];
  summary: string;
  link_url: string | null;
  link_label?: string;
  arxiv_url?: string | null;
  huggingface_url?: string | null;
  github_url?: string | null;
  project_url?: string | null;
  people_count: number | null;
  published_on: string | null;
};

const toForm = (stored: StoredItem): Form => ({
  kind: stored.kind ?? "paper",
  title: stored.title,
  venue: stored.venue ?? "",
  date: stored.published_on ?? "",
  people: stored.members.map(storedPerson),
  positions: Object.fromEntries(
    stored.members.map((row) => [row.member_id, row.author_position ?? ""]),
  ),
  count: stored.people_count ? String(stored.people_count) : "",
  summary: stored.summary ?? "",
  link: stored.link_url ?? "",
  linkLabel: stored.link_label ?? "",
  arxiv: stored.arxiv_url ?? "",
  huggingface: stored.huggingface_url ?? "",
  github: stored.github_url ?? "",
  project: stored.project_url ?? "",
});

/** The arguments of publications.* or news.*, but for the members. */
const fieldsOf = (form: Form, paper: boolean) => ({
  title: form.title.trim(),
  venue: form.venue.trim(),
  published_on: form.date.trim(),
  people_count: Number(form.count) || 0,
  summary: form.summary.trim(),
  link_url: form.link.trim(),
  ...(paper
    ? {
        arxiv_url: form.arxiv.trim(),
        huggingface_url: form.huggingface.trim(),
        github_url: form.github.trim(),
        project_url: form.project.trim(),
      }
    : { kind: form.kind, link_label: form.linkLabel.trim() }),
});

const membersOf = (form: Form, paper: boolean) => ({
  members: form.people.map((person) => person.ref),
  ...(paper && form.people.length
    ? { author_positions: form.people.map((person) => form.positions[person.ref]?.trim() || "0") }
    : {}),
});

/** The whole record of an item the page shows, found by one of its people or its venue. */
async function readItem(item: NewsItem, paper: boolean): Promise<ActionResult<Form>> {
  const member = item.people.find((person) => person.member)?.member?.id;
  const result = await runOp<{ publications?: StoredItem[]; news?: StoredItem[] }>(
    paper ? "publications.list" : "news.list",
    { ...(member ? { member } : item.venue ? { venues: [item.venue] } : {}), limit: 100 },
  );
  if (!result.ok) return result;
  const row = (result.data.publications ?? result.data.news ?? []).find(({ id }) => id === item.id);
  return row
    ? { ok: true, message: "", data: toForm(row) }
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
  const { before, form, set, problem } = useEditForm<Form>(
    item
      ? null
      : {
          kind: paper ? "paper" : "award",
          title: "",
          venue: "",
          date: today,
          people: [],
          positions: {},
          count: "",
          summary: "",
          link: "",
          linkLabel: "",
          arxiv: "",
          huggingface: "",
          github: "",
          project: "",
        },
    () => readItem(item!, paper),
  );
  const noun = paper ? "논문" : "소식";

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    if (!form.title.trim())
      return form.kind === "award" ? "수상 내용을 입력해 주세요." : "제목을 입력해 주세요.";
    const wrong = form.people.find(
      (person) => !/^([1-9]\d{0,3}\*?|0)?$/.test(form.positions[person.ref]?.trim() ?? ""),
    );
    if (wrong) return `${wrong.name}의 저자 순서는 3 또는 1*처럼 입력해 주세요.`;
    if (item) {
      const people =
        !samePeople(form.people, before.people) ||
        form.people.some(({ ref }) => form.positions[ref] !== before.positions[ref]);
      const args = {
        ...changedArgs(fieldsOf(before, paper), fieldsOf(form, paper)),
        ...(people ? membersOf(form, paper) : {}),
      };
      if (Object.keys(args).length) {
        const result = await (paper
          ? runOp("publications.update", { publication: item.id, ...args })
          : runOp("news.update", { news: item.id, ...args }));
        if (!result.ok) return result.message;
      }
    } else {
      const args = filledArgs({ ...fieldsOf(form, paper), ...membersOf(form, paper) });
      if (!args.people_count) delete args.people_count;
      const result = await runOp(paper ? "publications.add" : "news.add", {
        ...args,
        // Left empty on purpose: without it the day would be today's.
        published_on: form.date.trim(),
      });
      if (!result.ok) return result.message;
    }
    onSaved();
    return null;
  };

  const text = (key: keyof Form, label: string, placeholder?: string) =>
    form ? (
      <TextField
        label={label}
        value={form[key] as string}
        placeholder={placeholder}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    ) : null;

  return (
    <EditorPeek
      title={`${noun} ${item ? "수정" : "추가"}`}
      about={item ? newsHeading(item).heading : undefined}
      onSave={save}
      remove={
        item
          ? {
              question: `이 ${noun}을 삭제하시겠습니까?`,
              consequence: async () => ({
                text: "홈의 최근 소식과 학회원 프로필에서도 함께 삭제됩니다.",
              }),
              run: async () => {
                const result = await (paper
                  ? runOp("publications.remove", { publications: [item.id] })
                  : runOp("news.remove", { news: [item.id] }));
                if (!result.ok) return result.message;
                onSaved();
                return null;
              },
            }
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => (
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
                {text("venue", "대회", "예: 2026 연고전 AI 해커톤")}
                {text("title", "수상 내용", "예: 최우수상")}
              </>
            ) : (
              text("title", "제목")
            )}
            <FieldPair>
              {paper ? text("venue", "학회 또는 학술지", "예: CVPR 2026 Highlight") : null}
              {text("date", "날짜", "2026, 2026-06 또는 2026-06-18")}
              {paper ? null : text("count", "전체 인원 (선택)", "명단 외 인원 포함")}
            </FieldPair>
            <PeopleInput
              label={paper ? "저자 (학회원)" : now.kind === "award" ? "수상자" : "관련 학회원"}
              value={now.people}
              onChange={(people) => set({ people })}
            />
            {paper ? (
              <>
                {now.people.length ? (
                  <div className="grid gap-2">
                    <p className="text-small font-semibold text-ink">
                      저자 순서 <span className="font-normal text-muted">공동 1저자는 모두 1*</span>
                    </p>
                    <ul className="flex flex-wrap gap-x-5 gap-y-2">
                      {now.people.map((person) => (
                        <li key={person.ref}>
                          <label className="flex items-center gap-2 text-small text-body">
                            {person.name}
                            <input
                              value={now.positions[person.ref] ?? ""}
                              maxLength={5}
                              aria-label={`${person.name} 저자 순서`}
                              onChange={(event) =>
                                set({
                                  positions: {
                                    ...now.positions,
                                    [person.ref]: event.target.value,
                                  },
                                })
                              }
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
                ) : null}
                {text("count", "전체 저자 수", "명단 외 저자 포함")}
                {text("link", "논문 페이지", "https://…")}
                <FieldPair stack>
                  {text("arxiv", "arXiv (선택)", "https://arxiv.org/abs/…")}
                  {text("huggingface", "Hugging Face (선택)", "https://huggingface.co/papers/…")}
                  {text("github", "GitHub (선택)", "https://github.com/…")}
                  {text("project", "프로젝트 페이지 (선택)", "https://…")}
                </FieldPair>
              </>
            ) : (
              <FieldPair stack>
                {text("link", "링크 (선택)", "https://… 또는 /aikuthon")}
                {text("linkLabel", "링크 문구 (선택)", "보기")}
              </FieldPair>
            )}
            <TextAreaField
              label="요약 (선택)"
              value={now.summary}
              className="!min-h-20"
              onChange={(event) => set({ summary: event.target.value })}
            />
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
