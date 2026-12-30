"use client";

import { useEffect, useState } from "react";

import { SelectField, TextField } from "@/components/admin/ui";
import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { runOp } from "@/lib/ops/client";
import { loadTags, type TagRow } from "@/lib/projects/tag-rows";

/** "프로젝트 6개, AIKUTHON 1개", or that nothing carries it. */
const uses = (tag: TagRow) =>
  [
    tag.projects ? `프로젝트 ${tag.projects}개` : "",
    tag.aikuthons ? `AIKUTHON ${tag.aikuthons}개` : "",
    tag.tracks ? `트랙 ${tag.tracks}개` : "",
    tag.talks ? `발표 ${tag.talks}개` : "",
  ]
    .filter(Boolean)
    .join(", ");

/** One field tag: its name and short form, putting it together with another, or deleting it (tags.rename, merge, remove). */
export function TagEditor({
  onSaved,
  onClose,
}: {
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [tags, setTags] = useState<TagRow[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [into, setInto] = useState("");
  const tag = tags.find((row) => row.id === id);

  useEffect(() => {
    let cancelled = false;
    loadTags().then(
      (rows) => !cancelled && setTags(rows),
      (error: Error) => !cancelled && setProblem(error.message),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (): Promise<EditOutcome> => {
    if (!tag) return "수정할 태그를 선택해 주세요.";
    if (!name.trim()) return "이름을 입력해 주세요.";
    const renamed = {
      ...(name.trim() !== tag.name ? { name: name.trim() } : {}),
      ...(short.trim() !== (tag.abbreviation ?? "") ? { abbreviation: short.trim() } : {}),
    };
    if (into) {
      const target = tags.find((row) => row.id === into)!;
      const result = await runOp("tags.merge", { tags: [tag.id], into: target.name });
      if (!result.ok) return result.message;
    } else if (Object.keys(renamed).length) {
      const result = await runOp("tags.rename", { tag: tag.id, ...renamed });
      if (!result.ok) return result.message;
    }
    await onSaved();
    return null;
  };

  return (
    <EditorPeek
      title="태그 수정"
      about={tag ? uses(tag) || "사용 중인 항목 없음" : undefined}
      onSave={save}
      remove={
        tag
          ? {
              question: `${tag.name} 태그를 삭제하시겠습니까?`,
              consequence: async () => {
                const plan = await runOp("tags.remove", {
                  tags: [tag.id],
                  force: true,
                  dry_run: true,
                });
                if (!plan.ok) return { refused: plan.message };
                const used = uses(tag);
                return {
                  text: used ? `${used}에서 이 태그가 제외됩니다.` : "사용되지 않는 태그입니다.",
                };
              },
              run: async () => {
                const result = await runOp("tags.remove", { tags: [tag.id], force: true });
                if (!result.ok) return result.message;
                await onSaved();
                return null;
              },
            }
          : undefined
      }
      onClose={onClose}
    >
      <SelectField
        label="태그"
        required
        value={id}
        onChange={(event) => {
          const chosen = tags.find((row) => row.id === event.target.value);
          setId(event.target.value);
          setName(chosen?.name ?? "");
          setShort(chosen?.abbreviation ?? "");
          setInto("");
        }}
      >
        <option value="" disabled>
          {tags.length ? "선택" : "불러오는 중입니다…"}
        </option>
        {tags.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </SelectField>
      {tag ? (
        <>
          <FieldPair>
            <TextField
              label="이름"
              value={name}
              disabled={into !== ""}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              label="약어 (선택)"
              value={short}
              disabled={into !== ""}
              placeholder="예: RL"
              onChange={(event) => setShort(event.target.value)}
            />
          </FieldPair>
          <SelectField
            label="다른 태그로 병합 (선택)"
            value={into}
            onChange={(event) => setInto(event.target.value)}
          >
            <option value="">병합하지 않음</option>
            {tags
              .filter((row) => row.id !== tag.id)
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
          </SelectField>
        </>
      ) : null}
      {problem ? <ErrorNotice>{problem}</ErrorNotice> : null}
    </EditorPeek>
  );
}
