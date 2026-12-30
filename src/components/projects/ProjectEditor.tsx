"use client";

import { useEffect, useState } from "react";

import { SelectField, TextAreaField, TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ImageField, type PickedImage } from "@/components/edit/ImageField";
import { PdfField } from "@/components/edit/PdfField";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { changedArgs, filledArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { rankLabel, RANKS } from "@/components/ui/ranks";
import { peopleArgs, samePeople, storedPerson, type Person } from "@/lib/members/people";
import { runOp, runOpWithFiles, useCan } from "@/lib/ops/client";
import { loadTags } from "@/lib/projects/tag-rows";
import type { Project } from "@/lib/types";
import { objectParticle } from "@/lib/ui/korean";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

const TAG_LIMITS = { max: 10, length: 60 };

type Form = {
  season: string;
  title: string;
  oneLine: string;
  markdown: string;
  github: string;
  /** "1", "2", "3", or "" without a prize. */
  rank: string;
  leaders: Person[];
  others: Person[];
  tags: KeywordDraft;
  /** The saved slides, as the PDF field shows them. */
  slides: { id: string; path: string; name: string; bytes: number | null }[];
  images: string[];
};

type StoredProject = {
  season: string;
  title: string;
  one_line: string;
  markdown: string;
  github_url: string | null;
  award_rank: number | null;
  members: { name: string; role: string; member_id: string | null }[];
  tags: string[];
  presentation_path: string | null;
  presentation_name: string | null;
  image_paths: string[];
};

const toForm = (stored: StoredProject): Form => ({
  season: stored.season,
  title: stored.title,
  oneLine: stored.one_line,
  markdown: stored.markdown,
  github: stored.github_url ?? "",
  rank: stored.award_rank ? String(stored.award_rank) : "",
  leaders: stored.members.filter((row) => row.role === "leader").map(storedPerson),
  others: stored.members.filter((row) => row.role !== "leader").map(storedPerson),
  tags: keywordDraft(stored.tags),
  slides: stored.presentation_path
    ? [
        {
          id: stored.presentation_path,
          path: stored.presentation_path,
          name: stored.presentation_name ?? "발표자료.pdf",
          bytes: null,
        },
      ]
    : [],
  images: stored.image_paths,
});

/** The fields that are one argument each. */
const fieldsOf = (form: Form) => ({
  season: form.season,
  title: form.title.trim(),
  one_line: form.oneLine.trim(),
  markdown: form.markdown,
  github_url: form.github.trim(),
  award_rank: form.rank ? Number(form.rank) : null,
});

const participants = (form: Form) => [...form.leaders, ...form.others];

/**
 * A project as those who keep the archive edit it, new or not: its season,
 * title, write-up, link, who took part (people off the roster too), field tags,
 * slides and pictures, and its prize for those who may give points. Saves
 * through projects.add, update, files_set and remove, only what changed.
 */
export function ProjectEditor({
  project,
  seasons,
  season,
  onSaved,
  onClose,
}: {
  /** The project to change; null for a new one. */
  project: Project | null;
  /** The seasons' names, newest first. */
  seasons: string[];
  /** The season a new project starts in. */
  season: string;
  /** Reads the page again; `removed` when the project was deleted. */
  onSaved: (removed: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const ranks = useCan()("points:write");
  const { before, form, set, problem } = useEditForm<Form>(
    project
      ? null
      : {
          season,
          title: "",
          oneLine: "",
          markdown: "",
          github: "",
          rank: "",
          leaders: [],
          others: [],
          tags: keywordDraft([]),
          slides: [],
          images: [],
        },
    async () => {
      const result = await runOp<StoredProject>("projects.get", { project: project!.id });
      return result.ok ? { ...result, data: toForm(result.data) } : result;
    },
  );
  const [slides, setSlides] = useState<{ drop: string[]; added: File[] }>({ drop: [], added: [] });
  const [images, setImages] = useState<{ drop: string[]; added: PickedImage[] }>({
    drop: [],
    added: [],
  });
  const [fileError, setFileError] = useState<string | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  // A new project that was made while its files failed to go up: saving again only adds those.
  const [made, setMade] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTags().then(
      (rows) => !cancelled && setKnown(rows.map((row) => row.name)),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const saveFiles = async (id: string): Promise<EditOutcome> => {
    const gone = {
      ...(slides.drop.length && !slides.added.length ? { presentation: null } : {}),
      ...(images.drop.length ? { images_remove: images.drop } : {}),
    };
    if (Object.keys(gone).length) {
      const result = await runOp("projects.files_set", { project: id, ...gone });
      if (!result.ok) return result.message;
      setImages((now) => ({ ...now, drop: [] }));
    }
    if (slides.added.length) {
      const result = await runOpWithFiles(
        "projects.files_set",
        { project: id },
        "presentation",
        slides.added,
        true,
      );
      if (!result.ok) return result.message;
      setSlides({ drop: [], added: [] });
    }
    if (images.added.length) {
      const result = await runOpWithFiles(
        "projects.files_set",
        { project: id },
        "images_add",
        images.added.map((image) => image.file),
      );
      if (!result.ok) return result.message;
      setImages({ drop: [], added: [] });
    }
    return null;
  };

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    if (!form.title.trim()) return "제목을 입력해 주세요.";
    const tags = draftKeywords(form.tags, TAG_LIMITS);
    set({ tags: keywordDraft(tags) });
    const people = participants(form);
    const leaders = form.leaders.map((person) => person.ref);
    let id = project?.id ?? made;
    if (!id) {
      const result = await runOp<{ project: { id: string } }>(
        "projects.add",
        filledArgs({ ...fieldsOf(form), ...peopleArgs(people, "members"), leaders, tags }),
      );
      if (!result.ok) return result.message;
      id = result.data.project.id;
      setMade(id);
    } else if (project) {
      const led = !samePeople(form.leaders, before.leaders);
      if (led && !leaders.length) return "팀장을 한 명 이상 입력해 주세요.";
      const args = {
        ...changedArgs(fieldsOf(before), fieldsOf(form)),
        ...(led || !samePeople(form.others, before.others)
          ? { ...peopleArgs(people, "members"), ...(leaders.length ? { leaders } : {}) }
          : {}),
        ...(tags.join("\n") !== before.tags.keywords.join("\n")
          ? tags.length
            ? { tags }
            : { remove_tags: before.tags.keywords }
          : {}),
      };
      if (Object.keys(args).length) {
        const result = await runOp("projects.update", { project: id, ...args });
        if (!result.ok) return result.message;
      }
    }
    const failed = await saveFiles(id);
    // What was saved so far shows on the page; the files stay picked to try again.
    await onSaved(false);
    return failed;
  };

  return (
    <EditorPeek
      title={`프로젝트 ${project ? "수정" : "추가"}`}
      about={project ? `${project.period} · ${project.title}` : undefined}
      width="max-w-[760px]"
      onSave={save}
      remove={
        project
          ? {
              question: `${project.title}${objectParticle(project.title)} 삭제하시겠습니까?`,
              consequence: async () => {
                const plan = await runOp<{ files_removed: number }>("projects.remove", {
                  project: project.id,
                  force: true,
                  dry_run: true,
                });
                if (!plan.ok) return { refused: plan.message };
                const files = plan.data.files_removed;
                return {
                  text: files
                    ? `참여 기록과 발표자료·사진 ${files}개도 함께 삭제됩니다.`
                    : "참여 기록도 함께 삭제됩니다.",
                };
              },
              run: async () => {
                const result = await runOp("projects.remove", { project: project.id, force: true });
                if (!result.ok) return result.message;
                await onSaved(true);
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
            <FieldPair>
              <SelectField
                label="시즌"
                value={now.season}
                onChange={(event) => set({ season: event.target.value })}
              >
                {[...new Set([now.season, ...seasons])].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </SelectField>
              {ranks ? (
                <SelectField
                  label="수상"
                  value={now.rank}
                  onChange={(event) => set({ rank: event.target.value })}
                >
                  <option value="">없음</option>
                  {RANKS.map((rank) => (
                    <option key={rank} value={rank}>
                      {rankLabel(rank)}
                    </option>
                  ))}
                </SelectField>
              ) : null}
            </FieldPair>
            <TextField
              label="제목"
              value={now.title}
              onChange={(event) => set({ title: event.target.value })}
            />
            <TextField
              label="한 줄 소개"
              value={now.oneLine}
              maxLength={300}
              onChange={(event) => set({ oneLine: event.target.value })}
            />
            <PeopleInput
              label="팀장"
              guests
              value={now.leaders}
              onChange={(leaders) => set({ leaders })}
            />
            <PeopleInput
              label="팀원"
              guests
              value={now.others}
              onChange={(others) => set({ others })}
            />
            <KeywordInput
              label="태그"
              value={now.tags}
              onChange={(tags) => set({ tags })}
              limits={TAG_LIMITS}
              options={known}
              placeholder="예: NLP, LLM"
            />
            <TextField
              label="GitHub"
              type="url"
              value={now.github}
              placeholder="https://github.com/…"
              onChange={(event) => set({ github: event.target.value })}
            />
            <TextAreaField
              label="본문 (Markdown)"
              value={now.markdown}
              className="min-h-72"
              onChange={(event) => set({ markdown: event.target.value })}
            />
            <div className="grid gap-2">
              <PdfField
                label="발표자료 (PDF)"
                saved={now.slides}
                drop={slides.drop}
                added={slides.added}
                limit={1}
                tooMany="발표자료는 PDF 하나만 업로드할 수 있습니다."
                onChange={(change) => setSlides((all) => ({ ...all, ...change }))}
                onError={setFileError}
              />
            </div>
            <ImageField
              label="사진"
              saved={now.images}
              drop={images.drop}
              added={images.added}
              onChange={(change) => setImages((all) => ({ ...all, ...change }))}
              onError={setFileError}
            />
            {fileError ? <ErrorNotice>{fileError}</ErrorNotice> : null}
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
