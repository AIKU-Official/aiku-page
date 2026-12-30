"use client";

import { useEffect, useState } from "react";

import { EditFields, FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ImageField, type PickedImage } from "@/components/edit/ImageField";
import { PdfField } from "@/components/edit/PdfField";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useFileChanges } from "@/components/edit/use-file-changes";
import { useOperations } from "@/components/edit/use-operations";
import { useSaveInParts } from "@/components/edit/use-save-in-parts";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { SelectField, TextAreaField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { rankLabel, RANKS } from "@/components/ui/ranks";
import { runOp, useCan } from "@/lib/ops/client";
import type { Step } from "@/lib/ops/steps";
import { loadTags } from "@/lib/ops/tag-rows";
import {
  addProject,
  newProject,
  projectFiles,
  projectForm,
  type ProjectForm,
  projectProblem,
  removeProjectFiles,
  type StoredProject,
  TAG_LIMITS,
  updateProject,
  withoutFiles,
} from "@/lib/projects/project-edits";
import type { Project } from "@/lib/projects/types";
import type { ActionResult } from "@/lib/result";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";
import { objectParticle } from "@/lib/ui/korean";

async function readProject(id: string): Promise<ActionResult<ProjectForm>> {
  const result = await runOp<StoredProject>("projects.get", { project: id });
  return result.ok ? { ...result, data: projectForm(result.data) } : result;
}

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
  const { before, form, set, problem } = useEditForm<ProjectForm>(
    project ? null : newProject(season),
    () => readProject(project!.id),
  );
  const slides = useFileChanges();
  const images = useFileChanges<PickedImage>();
  const [fileError, setFileError] = useState<string | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  const { removal } = useOperations(() => onSaved(true));
  const saveInParts = useSaveInParts<{ project: { id: string } }, ProjectForm>({
    id: project?.id ?? null,
    idOf: (added) => added.project.id,
    onSaved: () => onSaved(false),
  });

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

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    set({ tags: keywordDraft(draftKeywords(form.tags, TAG_LIMITS)) });
    const taken = slides.drop.length > 0 && !slides.added.length;
    return saveInParts({
      before,
      form,
      problem: (saved) => projectProblem(saved, form),
      add: addProject(form),
      steps: (id, saved) => [
        ...updateProject(id, saved, form),
        ...removeProjectFiles(id, taken, images.drop),
      ],
      onSteps: () => {
        set(withoutFiles(form, taken, images.drop));
        images.change({ drop: [] });
        if (taken) slides.change({ drop: [] });
      },
      uploads: (id) => {
        const step: Step = { name: "projects.files_set", args: { project: id } };
        // What went up is among the saved files from then on.
        const keep = (answer: unknown) =>
          set(projectFiles((answer as { project: StoredProject }).project));
        return [
          {
            step,
            arg: "presentation",
            one: true,
            files: slides.added,
            onDone: (answer) => {
              keep(answer);
              slides.change({ drop: [], added: [] });
            },
          },
          {
            step,
            arg: "images_add",
            files: images.added.map((image) => image.file),
            onDone: (answer) => {
              keep(answer);
              images.change({ added: [] });
            },
          },
        ];
      },
    });
  };

  return (
    <EditorPeek
      title={`프로젝트 ${project ? "수정" : "추가"}`}
      about={project ? `${project.period} · ${project.title}` : undefined}
      width="max-w-[760px]"
      onSave={save}
      remove={
        project
          ? removal<{ files_removed: number }>({
              question: `${project.title}${objectParticle(project.title)} 삭제하시겠습니까?`,
              step: { name: "projects.remove", args: { project: project.id, force: true } },
              consequence: ({ files_removed: files }) =>
                files
                  ? `참여 기록과 발표자료·사진 ${files}개도 함께 삭제됩니다.`
                  : "참여 기록도 함께 삭제됩니다.",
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
              {text("title", "제목")}
              {text("oneLine", "한 줄 소개", { maxLength: 300 })}
              <PeopleInput
                label="팀장"
                guests
                value={now.leads}
                onChange={(leads) => set({ leads })}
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
              {text("github", "GitHub", { type: "url", placeholder: "https://github.com/…" })}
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
                  onChange={slides.change}
                  onError={setFileError}
                />
              </div>
              <ImageField
                label="사진"
                saved={now.images}
                drop={images.drop}
                added={images.added}
                onChange={images.change}
                onError={setFileError}
              />
              {fileError ? <ErrorNotice>{fileError}</ErrorNotice> : null}
            </>
          );
        }}
      </EditFields>
    </EditorPeek>
  );
}
