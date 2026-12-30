"use client";

import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { useCan } from "@/lib/ops/client";
import type { Project } from "@/lib/projects/types";

import { ProjectEditor } from "./ProjectEditor";

/** The pencil of an opened project, in its panel and on its page alike; nothing for those who may not edit it. */
export function EditProject({
  project,
  seasons,
  onSaved,
}: {
  project: Project;
  seasons: string[];
  onSaved: (removed: boolean) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  if (!useCan()("projects:write")) return null;
  return (
    <>
      <ManageButton kind="edit" label="프로젝트 수정" onClick={() => setEditing(true)} />
      {editing ? (
        <ProjectEditor
          project={project}
          seasons={seasons}
          season={project.period}
          onSaved={onSaved}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
