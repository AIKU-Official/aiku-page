"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { GenerationEditor } from "@/components/members/GenerationEditor";
import { NewMembersEditor } from "@/components/members/NewMembersEditor";
import { OB_AFTER_GENERATIONS } from "@/lib/members/roster-edits";
import { useCan } from "@/lib/ops/client";

/** The roster's "+", or with `generation` the pencil of one generation. */
export function ManageRoster({
  generations,
  generation,
}: {
  /** The numbers of the generations, newest first. */
  generations: number[];
  generation?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const newest = generations[0] ?? 0;
  const can = useCan()("members:write");
  // Further back everyone is OB, and one person's grade is changed from their name.
  if (!can || (generation !== undefined && newest - generation > OB_AFTER_GENERATIONS)) return null;
  const shared = { newest, onSaved: router.refresh, onClose: () => setOpen(false) };
  return (
    <>
      <ManageButton
        kind={generation === undefined ? "add" : "edit"}
        label={generation === undefined ? "학회원 추가" : `${generation}기 등급 변경`}
        onClick={() => setOpen(true)}
      />
      {!open ? null : generation === undefined ? (
        <NewMembersEditor generations={generations} {...shared} />
      ) : (
        <GenerationEditor generation={generation} {...shared} />
      )}
    </>
  );
}
